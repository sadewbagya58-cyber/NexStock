import type {
  BarcodeType,
  BatchAllocationPolicy,
  CategoryResponse,
  CreateCategoryRequest,
  CreateProductRequest,
  ListCategoriesQuery,
  ListProductsQuery,
  MeasurementCategory,
  ProductBarcodeResponse,
  ProductQtyMode,
  ProductResponse,
  ProductType,
  ProductUnitConversionResponse,
  RecordLifecycleStatus,
  TrackingMode,
  UnitOfMeasureResponse,
  UomCorrectionExecuteRequest,
  UomCorrectionExecuteResponse,
  UomCorrectionPreviewRequest,
  UomCorrectionPreviewResponse,
  UpdateCategoryRequest,
  UpdateProductRequest,
  ValuationMethod,
} from '@nexstock/contracts';
import {
  CANONICAL_UOM_CATALOG,
  Money,
  QUANTITY_SCALE_FACTOR,
  Quantity,
  UomConversionError,
  divideAndRoundBigInt,
  formatQuantityForDisplay,
  resolveUomRationalFactor,
} from '@nexstock/domain-core';
import {
  AppError,
  type TenantTransactionContext,
  appendAuditLog,
  enqueueOutboxEvent,
  generateUuidV7,
  realtimeEventHub,
} from '../../shared/index.js';
import { sql } from 'kysely';
import { triggerCostChangeSuggestionIfApplicable } from './pricing.service.js';
import { assertSubscriptionEntitlement } from '../../sub/index.js';
import { assertAuthorized, resolveMemberAuthorizationContext } from '../../iam/index.js';

export type ProductBranchAssignmentSource =
  | 'CREATED'
  | 'STOCK_MOVEMENT'
  | 'GRN'
  | 'TRANSFER_IN'
  | 'MANUAL_ASSIGN'
  | 'LEGACY_BACKFILL';

export async function ensureCategoryAssignedToBranch(
  trx: TenantTransactionContext,
  categoryId: string,
  branchId: string,
): Promise<void> {
  const now = new Date();
  await trx.db
    .insertInto('category_branch_assignments')
    .values({
      id: generateUuidV7(),
      tenant_id: trx.tenantId,
      category_id: categoryId,
      branch_id: branchId,
      status: 'ACTIVE',
      created_at: now,
      updated_at: now,
    })
    .onConflict((oc) =>
      oc.columns(['tenant_id', 'category_id', 'branch_id']).doUpdateSet({
        status: 'ACTIVE',
        updated_at: now,
      }),
    )
    .execute();
}

export async function ensureProductAssignedToBranch(
  trx: TenantTransactionContext,
  params: {
    readonly productId: string;
    readonly branchId: string;
    readonly source: ProductBranchAssignmentSource;
    readonly categoryId?: string | null;
  },
): Promise<void> {
  const now = new Date();
  await trx.db
    .insertInto('product_branch_assignments')
    .values({
      id: generateUuidV7(),
      tenant_id: trx.tenantId,
      product_id: params.productId,
      branch_id: params.branchId,
      assignment_source: params.source,
      status: 'ACTIVE',
      created_at: now,
      updated_at: now,
    })
    .onConflict((oc) =>
      oc.columns(['tenant_id', 'product_id', 'branch_id']).doUpdateSet({
        status: 'ACTIVE',
        updated_at: now,
      }),
    )
    .execute();

  let catId = params.categoryId ?? null;
  if (params.categoryId === undefined) {
    const prod = await trx.db
      .selectFrom('products')
      .select(['category_id'])
      .where('tenant_id', '=', trx.tenantId)
      .where('id', '=', params.productId)
      .executeTakeFirst();
    catId = prod?.category_id ?? null;
  }
  if (catId) {
    await ensureCategoryAssignedToBranch(trx, catId, params.branchId);
  }
}

export async function isProductVisibleInBranch(
  trx: TenantTransactionContext,
  productId: string,
  branchId: string,
  requireActive = true,
): Promise<boolean> {
  const [prod, branch, assignments] = await Promise.all([
    trx.db
      .selectFrom('products')
      .select(['id', 'status', 'origin_branch_id', 'created_at'])
      .where('tenant_id', '=', trx.tenantId)
      .where('id', '=', productId)
      .executeTakeFirst(),
    trx.db
      .selectFrom('branches')
      .select(['id', 'created_at'])
      .where('tenant_id', '=', trx.tenantId)
      .where('id', '=', branchId)
      .executeTakeFirst(),
    trx.db
      .selectFrom('product_branch_assignments')
      .select(['branch_id', 'status'])
      .where('tenant_id', '=', trx.tenantId)
      .where('product_id', '=', productId)
      .execute(),
  ]);

  if (!prod || !branch) {
    return false;
  }

  const branchAssignment = assignments.find((a) => a.branch_id === branchId);
  if (branchAssignment) {
    return requireActive ? branchAssignment.status === 'ACTIVE' : true;
  }

  // If product has explicit origin_branch_id or explicit branch assignments elsewhere,
  // it is NOT visible in unassigned branches (strict DI-001 isolation).
  if (prod.origin_branch_id !== null || assignments.length > 0) {
    return false;
  }

  // Un-scoped product with 0 assignments: only visible in branches created at or before product creation
  // (a newly created empty branch NEVER inherits pre-existing products!)
  return new Date(prod.created_at).getTime() >= new Date(branch.created_at).getTime();
}

export interface CursorPaginatedResult<T> {
  data: T[];
  readonly pageInfo: {
    readonly hasNextPage: boolean;
    readonly nextCursor: string | null;
  };
}

function mapCategoryRow(row: {
  id: string;
  tenant_id: string;
  origin_branch_id?: string | null;
  parent_id: string | null;
  name: string;
  description: string | null;
  color?: string | null;
  status: 'ACTIVE' | 'ARCHIVED';
  sync_version: string | number;
  created_at: Date | string;
  updated_at: Date | string;
  archived_at: Date | string | null;
}): CategoryResponse {
  return {
    id: row.id,
    tenantId: row.tenant_id,
    ...(row.origin_branch_id !== undefined ? { originBranchId: row.origin_branch_id } : {}),
    parentId: row.parent_id,
    name: row.name,
    description: row.description,
    color: row.color ?? '#6366f1',
    status: row.status,
    syncVersion: Number(row.sync_version),
    createdAt: new Date(row.created_at).toISOString(),
    updatedAt: new Date(row.updated_at).toISOString(),
    archivedAt: row.archived_at ? new Date(row.archived_at).toISOString() : null,
  };
}

async function assertValidCategoryParent(
  trx: TenantTransactionContext,
  parentId: string,
  currentCategoryId?: string,
): Promise<void> {
  if (currentCategoryId && parentId === currentCategoryId) {
    throw new AppError({
      statusCode: 409,
      errorCode: 'CAT_CIRCULAR_CATEGORY_HIERARCHY',
      title: 'Circular Category Hierarchy',
      detail: 'A category cannot be assigned as its own parent.',
    });
  }

  const parentRow = await trx.db
    .selectFrom('categories')
    .select(['id', 'parent_id', 'status'])
    .where('id', '=', parentId)
    .executeTakeFirst();

  if (!parentRow) {
    throw new AppError({
      statusCode: 404,
      errorCode: 'ERR_NOT_FOUND',
      title: 'Parent Category Not Found',
      detail: `Parent category "${parentId}" was not found in tenant "${trx.tenantId}".`,
    });
  }

  if (parentRow.status !== 'ACTIVE') {
    throw new AppError({
      statusCode: 400,
      errorCode: 'ERR_VALIDATION_FAILED',
      title: 'Archived Parent Category',
      detail: `Cannot assign archived category "${parentId}" as a parent category.`,
    });
  }

  // Walk ancestor chain to prevent multi-hop circular hierarchies
  if (currentCategoryId) {
    const visited = new Set<string>([currentCategoryId]);
    let cursorId: string | null = parentRow.id;

    while (cursorId) {
      if (visited.has(cursorId)) {
        throw new AppError({
          statusCode: 409,
          errorCode: 'CAT_CIRCULAR_CATEGORY_HIERARCHY',
          title: 'Circular Category Hierarchy',
          detail: `Assigning parent "${parentId}" to category "${currentCategoryId}" creates a cycle in the category hierarchy.`,
        });
      }
      visited.add(cursorId);

      const anc = await trx.db
        .selectFrom('categories')
        .select(['parent_id'])
        .where('id', '=', cursorId)
        .executeTakeFirst();

      cursorId = anc?.parent_id ?? null;
    }
  }
}

async function assertNoDuplicateCategoryName(
  trx: TenantTransactionContext,
  name: string,
  parentId: string | null,
  excludeCategoryId?: string,
  branchId?: string | null,
): Promise<void> {
  const normalizedName = name.trim().toLowerCase();
  let query = trx.db
    .selectFrom('categories')
    .select(['id', 'name'])
    .where('tenant_id', '=', trx.tenantId);

  if (parentId === null) {
    query = query.where('parent_id', 'is', null);
  } else {
    query = query.where('parent_id', '=', parentId);
  }

  if (branchId) {
    query = query.where('origin_branch_id', '=', branchId);
  } else {
    query = query.where('origin_branch_id', 'is', null);
  }

  if (excludeCategoryId) {
    query = query.where('id', '<>', excludeCategoryId);
  }

  const siblings = await query.execute();
  const duplicate = siblings.find(
    (s) => s.name.trim().toLowerCase() === normalizedName,
  );

  if (duplicate) {
    throw new AppError({
      statusCode: 409,
      errorCode: 'CAT_DUPLICATE_CATEGORY_NAME',
      title: 'Duplicate Category Name',
      detail: `A category named "${name.trim()}" already exists under the specified parent scope.`,
    });
  }
}

export async function createCategory(
  trx: TenantTransactionContext,
  input: CreateCategoryRequest,
): Promise<CategoryResponse> {
  const targetBranchId = input.branchId ?? null;
  await assertAuthorized(trx, {
    permission: 'cat:category:manage',
    ...(targetBranchId ? { branchId: targetBranchId } : {}),
  });

  await assertSubscriptionEntitlement(trx, {
    requireWriteAccess: true,
  });

  const name = input.name.trim();
  if (!name) {
    throw new AppError({
      statusCode: 400,
      errorCode: 'ERR_VALIDATION_FAILED',
      title: 'Invalid Category Name',
      detail: 'Category name cannot be blank.',
    });
  }

  const parentId = input.parentId ?? null;
  if (parentId) {
    await assertValidCategoryParent(trx, parentId);
  }

  await assertNoDuplicateCategoryName(trx, name, parentId, undefined, targetBranchId);

  const categoryId = generateUuidV7();
  const description = input.description?.trim() ?? null;
  const color = input.color?.trim() || '#6366f1';
  const now = new Date();

  await trx.db
    .insertInto('categories')
    .values({
      id: categoryId,
      tenant_id: trx.tenantId,
      origin_branch_id: targetBranchId,
      parent_id: parentId,
      name,
      description,
      color,
      status: 'ACTIVE',
      sync_version: 1,
      created_at: now,
      updated_at: now,
      archived_at: null,
    })
    .execute();

  if (targetBranchId) {
    await ensureCategoryAssignedToBranch(trx, categoryId, targetBranchId);
  }

  await appendAuditLog(trx, {
    action: 'CAT_CATEGORY_CREATED',
    resourceType: 'CATEGORY',
    resourceId: categoryId,
    metadata: { name, parentId, color, branchId: targetBranchId },
  });

  await enqueueOutboxEvent(trx, {
    aggregateType: 'CATEGORY',
    aggregateId: categoryId,
    eventType: 'CATEGORY_CREATED',
    payload: { categoryId, name, parentId, branchId: targetBranchId },
  });

  return {
    id: categoryId,
    tenantId: trx.tenantId,
    originBranchId: targetBranchId,
    parentId,
    name,
    description,
    color,
    status: 'ACTIVE',
    syncVersion: 1,
    createdAt: now.toISOString(),
    updatedAt: now.toISOString(),
    archivedAt: null,
  };
}

export async function getCategoryById(
  trx: TenantTransactionContext,
  categoryId: string,
): Promise<CategoryResponse> {
  await assertAuthorized(trx, {
    permission: 'cat:category:read',
  });

  await assertSubscriptionEntitlement(trx, {
    requireWriteAccess: false,
  });

  const row = await trx.db
    .selectFrom('categories')
    .selectAll()
    .where('id', '=', categoryId)
    .executeTakeFirst();

  if (!row) {
    throw new AppError({
      statusCode: 404,
      errorCode: 'ERR_NOT_FOUND',
      title: 'Category Not Found',
      detail: `Category "${categoryId}" was not found.`,
    });
  }

  return mapCategoryRow(row);
}

export async function updateCategory(
  trx: TenantTransactionContext,
  categoryId: string,
  input: UpdateCategoryRequest,
): Promise<CategoryResponse> {
  await assertAuthorized(trx, {
    permission: 'cat:category:manage',
  });

  await assertSubscriptionEntitlement(trx, {
    requireWriteAccess: true,
  });

  const existing = await trx.db
    .selectFrom('categories')
    .selectAll()
    .where('id', '=', categoryId)
    .executeTakeFirst();

  if (!existing) {
    throw new AppError({
      statusCode: 404,
      errorCode: 'ERR_NOT_FOUND',
      title: 'Category Not Found',
      detail: `Category "${categoryId}" was not found.`,
    });
  }

  const nextName = input.name !== undefined ? input.name.trim() : existing.name;
  if (!nextName) {
    throw new AppError({
      statusCode: 400,
      errorCode: 'ERR_VALIDATION_FAILED',
      title: 'Invalid Category Name',
      detail: 'Category name cannot be blank.',
    });
  }

  const nextParentId =
    input.parentId !== undefined ? input.parentId : existing.parent_id;

  if (nextParentId) {
    await assertValidCategoryParent(trx, nextParentId, categoryId);
  }

  await assertNoDuplicateCategoryName(
    trx,
    nextName,
    nextParentId,
    categoryId,
    existing.origin_branch_id ?? null,
  );

  const nextDescription =
    input.description !== undefined
      ? (input.description?.trim() ?? null)
      : existing.description;
  const nextColor =
    input.color !== undefined
      ? (input.color?.trim() || '#6366f1')
      : (existing.color ?? '#6366f1');
  const nextSyncVersion = Number(existing.sync_version) + 1;
  const now = new Date();

  await trx.db
    .updateTable('categories')
    .set({
      name: nextName,
      description: nextDescription,
      color: nextColor,
      parent_id: nextParentId,
      sync_version: nextSyncVersion,
      updated_at: now,
    })
    .where('tenant_id', '=', trx.tenantId)
    .where('id', '=', categoryId)
    .execute();

  await appendAuditLog(trx, {
    action: 'CAT_CATEGORY_UPDATED',
    resourceType: 'CATEGORY',
    resourceId: categoryId,
    metadata: {
      previousName: existing.name,
      nextName,
      previousParentId: existing.parent_id,
      nextParentId,
      color: nextColor,
    },
  });

  return {
    id: existing.id,
    tenantId: existing.tenant_id,
    parentId: nextParentId,
    name: nextName,
    description: nextDescription,
    color: nextColor,
    status: existing.status,
    syncVersion: nextSyncVersion,
    createdAt: new Date(existing.created_at).toISOString(),
    updatedAt: now.toISOString(),
    archivedAt: existing.archived_at
      ? new Date(existing.archived_at).toISOString()
      : null,
  };
}

export async function archiveCategory(
  trx: TenantTransactionContext,
  categoryId: string,
): Promise<CategoryResponse> {
  await assertAuthorized(trx, {
    permission: 'cat:category:manage',
  });

  await assertSubscriptionEntitlement(trx, {
    requireWriteAccess: true,
  });

  const existing = await trx.db
    .selectFrom('categories')
    .selectAll()
    .where('id', '=', categoryId)
    .executeTakeFirst();

  if (!existing) {
    throw new AppError({
      statusCode: 404,
      errorCode: 'ERR_NOT_FOUND',
      title: 'Category Not Found',
      detail: `Category "${categoryId}" was not found.`,
    });
  }

  const activeChild = await trx.db
    .selectFrom('categories')
    .select(['id'])
    .where('tenant_id', '=', trx.tenantId)
    .where('parent_id', '=', categoryId)
    .where('status', '=', 'ACTIVE')
    .executeTakeFirst();

  if (activeChild) {
    throw new AppError({
      statusCode: 409,
      errorCode: 'CAT_CATEGORY_HAS_ACTIVE_CHILDREN_OR_PRODUCTS',
      title: 'Category Has Active Child Categories',
      detail: `Category "${categoryId}" cannot be archived while it still has active child categories.`,
    });
  }

  const now = new Date();
  const nextSyncVersion = Number(existing.sync_version) + 1;

  await trx.db
    .updateTable('categories')
    .set({
      status: 'ARCHIVED',
      archived_at: now,
      sync_version: nextSyncVersion,
      updated_at: now,
    })
    .where('tenant_id', '=', trx.tenantId)
    .where('id', '=', categoryId)
    .execute();

  await appendAuditLog(trx, {
    action: 'CAT_CATEGORY_ARCHIVED',
    resourceType: 'CATEGORY',
    resourceId: categoryId,
    metadata: { name: existing.name },
  });

  return {
    id: existing.id,
    tenantId: existing.tenant_id,
    parentId: existing.parent_id,
    name: existing.name,
    description: existing.description,
    status: 'ARCHIVED',
    syncVersion: nextSyncVersion,
    createdAt: new Date(existing.created_at).toISOString(),
    updatedAt: now.toISOString(),
    archivedAt: now.toISOString(),
  };
}

export async function listCategories(
  trx: TenantTransactionContext,
  query: ListCategoriesQuery,
): Promise<CursorPaginatedResult<CategoryResponse>> {
  const authCtx = await resolveMemberAuthorizationContext(trx);
  await assertAuthorized(trx, {
    permission: 'cat:category:read',
    ...(query.branchId ? { branchId: query.branchId } : {}),
  });

  await assertSubscriptionEntitlement(trx, {
    requireWriteAccess: false,
  });

  const limit = Math.min(Math.max(Number(query.limit ?? 50), 1), 100);

  let targetBranches: Array<{ id: string; created_at: Date }> = [];
  if (query.branchId) {
    const branchRow = await trx.db
      .selectFrom('branches')
      .select(['id', 'created_at'])
      .where('tenant_id', '=', trx.tenantId)
      .where('id', '=', query.branchId)
      .executeTakeFirst();
    if (!branchRow) {
      throw new AppError({
        statusCode: 404,
        errorCode: 'ERR_NOT_FOUND',
        title: 'Branch Not Found',
        detail: `Branch "${query.branchId}" was not found.`,
      });
    }
    targetBranches = [branchRow];
  } else if (!authCtx.allLocationsAccess) {
    if (authCtx.allowedBranchIds.size === 0) {
      return { data: [], pageInfo: { hasNextPage: false, nextCursor: null } };
    }
    targetBranches = await trx.db
      .selectFrom('branches')
      .select(['id', 'created_at'])
      .where('tenant_id', '=', trx.tenantId)
      .where('id', 'in', [...authCtx.allowedBranchIds])
      .execute();
  }

  let dbQuery = trx.db
    .selectFrom('categories')
    .selectAll()
    .orderBy('id', 'asc');

  if (query.status) {
    dbQuery = dbQuery.where('status', '=', query.status);
  }
  if (query.parentId) {
    dbQuery = dbQuery.where('parent_id', '=', query.parentId);
  }
  if (query.cursor) {
    dbQuery = dbQuery.where('id', '>', query.cursor);
  }

  const [rows, allCatAssignments] = await Promise.all([
    dbQuery.execute(),
    targetBranches.length > 0
      ? trx.db
          .selectFrom('category_branch_assignments')
          .select(['category_id', 'branch_id', 'status'])
          .where('tenant_id', '=', trx.tenantId)
          .execute()
      : Promise.resolve([]),
  ]);

  let branchScopedRows = rows;
  if (targetBranches.length > 0) {
    const targetBranchIds = new Set(targetBranches.map((b) => b.id));
    const minCreatedAt = Math.min(
      ...targetBranches.map((b) => new Date(b.created_at).getTime()),
    );
    const assignByCat = new Map<string, Array<{ branch_id: string; status: string }>>();
    for (const a of allCatAssignments) {
      const list = assignByCat.get(a.category_id) ?? [];
      list.push(a);
      assignByCat.set(a.category_id, list);
    }

    branchScopedRows = rows.filter((c) => {
      const cAssigns = assignByCat.get(c.id) ?? [];
      const matching = cAssigns.find(
        (a) =>
          targetBranchIds.has(a.branch_id) &&
          (!query.status || a.status === query.status),
      );
      if (matching) return true;
      if (c.origin_branch_id !== null || cAssigns.length > 0) return false;
      return new Date(c.created_at).getTime() >= minCreatedAt;
    });
  }

  const searchLower = query.search?.trim().toLowerCase();
  const filtered = searchLower
    ? branchScopedRows.filter(
        (r) =>
          r.name.toLowerCase().includes(searchLower) ||
          (r.description?.toLowerCase().includes(searchLower) ?? false),
      )
    : branchScopedRows;

  const pageRows = filtered.slice(0, limit);
  const hasNextPage = filtered.length > limit;
  const nextCursor =
    hasNextPage && pageRows.length > 0
      ? pageRows[pageRows.length - 1]!.id
      : null;

  return {
    data: pageRows.map(mapCategoryRow),
    pageInfo: {
      hasNextPage,
      nextCursor,
    },
  };
}

// ============================================================================
// Product Management (Section 4A)
// ============================================================================

async function getTenantBaseCurrency(
  trx: TenantTransactionContext,
): Promise<string> {
  const cacheKey = `baseCurrency:${trx.tenantId}`;
  const cached = trx._trxCache?.get(cacheKey) as string | undefined;
  if (cached) {
    return cached;
  }

  const tenant = await trx.db
    .selectFrom('tenants')
    .select(['base_currency'])
    .where('id', '=', trx.tenantId)
    .executeTakeFirst();

  const resolved = tenant?.base_currency?.trim() ?? 'USD';
  trx._trxCache?.set(cacheKey, resolved);
  return resolved;
}

function validateAndNormalizeMoney(
  decimalStr: string,
  currencyCode: string,
  fieldName: string,
): string {
  let money: Money;
  try {
    money = Money.fromDecimalString(decimalStr, currencyCode);
  } catch {
    throw new AppError({
      statusCode: 400,
      errorCode: 'ERR_VALIDATION_FAILED',
      title: 'Invalid Monetary Value',
      detail: `Field "${fieldName}" contains an invalid monetary value "${decimalStr}".`,
    });
  }
  if (money.isNegative()) {
    throw new AppError({
      statusCode: 400,
      errorCode: 'ERR_VALIDATION_FAILED',
      title: 'Negative Price or Cost Not Permitted',
      detail: `Field "${fieldName}" cannot be negative ("${decimalStr}").`,
    });
  }
  return money.toDecimalString();
}

function validateAndNormalizeNonNegativeQuantity(
  decimalStr: string,
  fieldName: string,
): string {
  let qty: Quantity;
  try {
    qty = Quantity.fromDecimalString(decimalStr);
  } catch {
    throw new AppError({
      statusCode: 400,
      errorCode: 'ERR_VALIDATION_FAILED',
      title: 'Invalid Quantity Value',
      detail: `Field "${fieldName}" contains an invalid quantity value "${decimalStr}".`,
    });
  }
  if (qty.isNegative()) {
    throw new AppError({
      statusCode: 400,
      errorCode: 'ERR_VALIDATION_FAILED',
      title: 'Negative Threshold Quantity Not Permitted',
      detail: `Field "${fieldName}" cannot be negative ("${decimalStr}").`,
    });
  }
  return qty.toDecimalString();
}

type ProductRowForHydration = {
  id: string;
  tenant_id: string;
  origin_branch_id?: string | null;
  sku: string;
  name: string;
  description: string | null;
  product_type: ProductType;
  status: RecordLifecycleStatus;
  category_id: string | null;
  base_uom: string;
  product_qty_mode?: ProductQtyMode | null;
  measurement_category?: MeasurementCategory | null;
  purchase_uom?: string | null;
  price_uom?: string | null;
  allowed_selling_uoms?: unknown;
  qty_decimal_precision?: number | null;
  featured_pos?: boolean | null;
  density_g_per_ml?: string | null;
  purchase_cost: string;
  selling_price: string;
  tax_group_id: string | null;
  track_inventory: boolean;
  tracking_mode?: TrackingMode | null;
  valuation_method?: ValuationMethod | null;
  allocation_policy?: 'FEFO' | 'FIFO' | 'MANUAL' | null;
  require_batch_selling_price?: boolean | null;
  reorder_point: string;
  reorder_qty: string;
  image_url: string | null;
  image_alt: string | null;
  primary_barcode: string | null;
  sync_version: string | number;
  created_at: Date | string;
  updated_at: Date | string;
  archived_at: Date | string | null;
};

function parseAllowedSellingUomsJson(
  raw: unknown,
  fallbackBaseUom: string,
): string[] {
  let list: string[] = [];
  if (Array.isArray(raw)) {
    list = raw.map((u) => String(u).trim().toUpperCase()).filter(Boolean);
  } else if (typeof raw === 'string' && raw.trim().startsWith('[')) {
    try {
      const parsed = JSON.parse(raw) as unknown;
      if (Array.isArray(parsed)) {
        list = parsed.map((u) => String(u).trim().toUpperCase()).filter(Boolean);
      }
    } catch {
      list = [];
    }
  }
  const deduped = [...new Set(list)];
  return deduped.length > 0 ? deduped : [fallbackBaseUom];
}

function getDefaultAllowedSellingUoms(
  baseUom: string,
  qtyMode: ProductQtyMode,
  category: MeasurementCategory | null,
): string[] {
  if (qtyMode !== 'VARIABLE') {
    return [baseUom];
  }
  if (category === 'WEIGHT') {
    return [...new Set([baseUom, 'KG', 'G'])];
  }
  if (category === 'VOLUME') {
    return [...new Set([baseUom, 'L', 'ML'])];
  }
  if (category === 'LENGTH') {
    return [...new Set([baseUom, 'M', 'CM'])];
  }
  return [baseUom];
}

function resolveAndValidateProductUomConfig(params: {
  readonly baseUom: string;
  readonly productQtyMode?: ProductQtyMode | undefined;
  readonly measurementCategory?: MeasurementCategory | null | undefined;
  readonly purchaseUom?: string | null | undefined;
  readonly priceUom?: string | null | undefined;
  readonly allowedSellingUoms?: readonly string[] | undefined;
  readonly qtyDecimalPrecision?: number | undefined;
  readonly featuredPos?: boolean | undefined;
  readonly densityGPerMl?: string | null | undefined;
  readonly customConversions: ReadonlyArray<{
    readonly uomCode: string;
    readonly conversionFactorToBase: string;
  }>;
}): {
  readonly productQtyMode: ProductQtyMode;
  readonly measurementCategory: MeasurementCategory | null;
  readonly purchaseUom: string;
  readonly priceUom: string;
  readonly allowedSellingUoms: string[];
  readonly qtyDecimalPrecision: number;
  readonly featuredPos: boolean;
  readonly densityGPerMl: string | null;
} {
  const baseUom = params.baseUom.trim().toUpperCase();
  const productQtyMode: ProductQtyMode = params.productQtyMode ?? 'STANDARD';
  const canonicalBase = CANONICAL_UOM_CATALOG[baseUom];

  let normalizedDensity: string | null = null;
  if (params.densityGPerMl !== undefined && params.densityGPerMl !== null) {
    let parsedDensity: Quantity;
    try {
      parsedDensity = Quantity.fromDecimalString(params.densityGPerMl);
    } catch {
      throw new AppError({
        statusCode: 400,
        errorCode: 'CAT_INVALID_UOM_CONVERSION',
        title: 'Invalid Product Density',
        detail: `densityGPerMl "${params.densityGPerMl}" is not a valid positive decimal value.`,
      });
    }
    if (!parsedDensity.isPositive()) {
      throw new AppError({
        statusCode: 400,
        errorCode: 'CAT_INVALID_UOM_CONVERSION',
        title: 'Invalid Product Density',
        detail: 'densityGPerMl must be strictly greater than zero.',
      });
    }
    normalizedDensity = parsedDensity.toDecimalString();
  }

  let measurementCategory: MeasurementCategory | null =
    params.measurementCategory !== undefined
      ? params.measurementCategory
      : canonicalBase
        ? canonicalBase.category
        : null;

  if (
    params.measurementCategory &&
    canonicalBase &&
    canonicalBase.category !== params.measurementCategory &&
    canonicalBase.category !== 'COUNT'
  ) {
    throw new AppError({
      statusCode: 400,
      errorCode: 'CAT_INVALID_UOM_CONVERSION',
      title: 'Measurement Category Mismatch',
      detail: `Base UoM "${baseUom}" belongs to ${canonicalBase.category}, not ${params.measurementCategory}.`,
    });
  }

  if (measurementCategory === null && canonicalBase) {
    measurementCategory = canonicalBase.category;
  }

  const purchaseUom =
    params.purchaseUom?.trim().toUpperCase() || baseUom;
  const priceUom = params.priceUom?.trim().toUpperCase() || baseUom;

  const rawAllowed =
    params.allowedSellingUoms && params.allowedSellingUoms.length > 0
      ? params.allowedSellingUoms
          .map((u) => u.trim().toUpperCase())
          .filter(Boolean)
      : getDefaultAllowedSellingUoms(baseUom, productQtyMode, measurementCategory);
  const allowedSellingUoms = [...new Set(rawAllowed)];

  const unitsToValidate = [...new Set([purchaseUom, priceUom, ...allowedSellingUoms])];
  for (const unit of unitsToValidate) {
    try {
      resolveUomRationalFactor({
        fromUom: unit,
        toUom: baseUom,
        productBaseUom: baseUom,
        customConversions: params.customConversions,
        densityGPerMl: normalizedDensity,
      });
    } catch (err) {
      if (err instanceof UomConversionError) {
        throw new AppError({
          statusCode: 400,
          errorCode: 'CAT_INVALID_UOM_CONVERSION',
          title: 'Incompatible Unit of Measure',
          detail: err.message,
        });
      }
      throw err;
    }
  }

  const qtyDecimalPrecision =
    params.qtyDecimalPrecision !== undefined
      ? params.qtyDecimalPrecision
      : productQtyMode === 'VARIABLE'
        ? 3
        : 0;

  return {
    productQtyMode,
    measurementCategory,
    purchaseUom,
    priceUom,
    allowedSellingUoms,
    qtyDecimalPrecision,
    featuredPos: Boolean(params.featuredPos ?? false),
    densityGPerMl: normalizedDensity,
  };
}

export async function listUnitsOfMeasure(
  trx: TenantTransactionContext,
): Promise<UnitOfMeasureResponse[]> {
  await assertAuthorized(trx, {
    permission: 'cat:uom:read',
  });

  await assertSubscriptionEntitlement(trx, {
    requireWriteAccess: false,
  });

  const rows = await trx.db
    .selectFrom('units_of_measure')
    .selectAll()
    .where('is_active', '=', true)
    .orderBy('category', 'asc')
    .orderBy('code', 'asc')
    .execute();

  return rows.map((r) => ({
    code: r.code,
    name: r.name,
    category: r.category,
    baseUnitCode: r.base_unit_code,
    conversionToBase: Quantity.fromDecimalString(
      String(r.conversion_to_base),
    ).toDecimalString(),
    decimalPrecision: Number(r.decimal_precision),
    isFractional: Boolean(r.is_fractional),
    isActive: Boolean(r.is_active),
  }));
}

async function hydrateProductsBatch(
  trx: TenantTransactionContext,
  rows: readonly ProductRowForHydration[],
  branchId?: string | null,
): Promise<ProductResponse[]> {
  if (rows.length === 0) {
    return [];
  }

  const productIds = rows.map((r) => r.id);

  const [barcodeRows, uomRows, baseCurrency, assignmentRows, branchPriceRows] = await Promise.all([
    trx.db
      .selectFrom('product_barcodes')
      .selectAll()
      .where('tenant_id', '=', trx.tenantId)
      .where('product_id', 'in', productIds)
      .orderBy('is_primary', 'desc')
      .orderBy('barcode', 'asc')
      .execute(),
    trx.db
      .selectFrom('product_unit_conversions')
      .selectAll()
      .where('tenant_id', '=', trx.tenantId)
      .where('product_id', 'in', productIds)
      .orderBy('uom_code', 'asc')
      .execute(),
    getTenantBaseCurrency(trx),
    trx.db
      .selectFrom('product_branch_assignments')
      .select(['product_id', 'branch_id', 'status'])
      .where('tenant_id', '=', trx.tenantId)
      .where('product_id', 'in', productIds)
      .execute(),
    branchId
      ? trx.db
          .selectFrom('product_branch_prices')
          .select(['product_id', 'selling_price'])
          .where('tenant_id', '=', trx.tenantId)
          .where('branch_id', '=', branchId)
          .where('product_id', 'in', productIds)
          .where('is_active', '=', true)
          .execute()
      : Promise.resolve([]),
  ]);

  const branchPriceMap = new Map<string, string>();
  for (const bp of branchPriceRows) {
    branchPriceMap.set(bp.product_id, String(bp.selling_price));
  }

  const branchIdsByProductId = new Map<string, string[]>();
  const branchStatusByProductId = new Map<string, RecordLifecycleStatus>();
  for (const a of assignmentRows) {
    if (a.status === 'ACTIVE') {
      const list = branchIdsByProductId.get(a.product_id) ?? [];
      list.push(a.branch_id);
      branchIdsByProductId.set(a.product_id, list);
    }
    if (branchId && a.branch_id === branchId) {
      branchStatusByProductId.set(a.product_id, a.status);
    }
  }

  const barcodesByProductId = new Map<string, ProductBarcodeResponse[]>();
  for (const b of barcodeRows) {
    if (branchId && b.branch_id && b.branch_id !== branchId) {
      continue;
    }
    const list = barcodesByProductId.get(b.product_id) ?? [];
    list.push({
      id: b.id,
      barcode: b.barcode,
      barcodeType: b.barcode_type,
      uomCode: b.uom_code,
      isPrimary: b.is_primary,
      isActive: b.is_active ?? true,
    });
    barcodesByProductId.set(b.product_id, list);
  }

  const uomsByProductId = new Map<string, ProductUnitConversionResponse[]>();
  for (const u of uomRows) {
    const list = uomsByProductId.get(u.product_id) ?? [];
    list.push({
      id: u.id,
      uomCode: u.uom_code,
      uomName: u.uom_name,
      conversionFactorToBase: Quantity.fromDecimalString(
        String(u.conversion_factor_to_base),
      ).toDecimalString(),
      isDefaultPurchasing: Boolean(u.is_default_purchasing ?? false),
      isDefaultSelling: Boolean(u.is_default_selling ?? false),
      sellingPrice:
        u.selling_price != null
          ? Money.fromDecimalString(String(u.selling_price), baseCurrency).toDecimalString()
          : null,
      isActive: u.is_active,
    });
    uomsByProductId.set(u.product_id, list);
  }

  return rows.map((row) => {
    const branchSellOverride = branchPriceMap.get(row.id);
    const effectiveStatus = branchStatusByProductId.get(row.id) ?? row.status;
    return {
      id: row.id,
      tenantId: row.tenant_id,
      originBranchId: row.origin_branch_id ?? null,
      branchIds: branchIdsByProductId.get(row.id) ?? [],
      sku: row.sku,
      name: row.name,
      description: row.description,
      productType: row.product_type,
      status: effectiveStatus,
      categoryId: row.category_id,
      baseUom: row.base_uom,
      productQtyMode: (row.product_qty_mode ?? 'STANDARD') as ProductQtyMode,
      measurementCategory: (row.measurement_category ?? null) as MeasurementCategory | null,
      purchaseUom: row.purchase_uom ?? row.base_uom,
      priceUom: row.price_uom ?? row.base_uom,
      allowedSellingUoms: parseAllowedSellingUomsJson(
        row.allowed_selling_uoms,
        row.base_uom,
      ),
      qtyDecimalPrecision: row.qty_decimal_precision ?? 0,
      featuredPos: Boolean(row.featured_pos ?? false),
      densityGPerMl: row.density_g_per_ml
        ? Quantity.fromDecimalString(String(row.density_g_per_ml)).toDecimalString()
        : null,
      purchaseCost: Money.fromDecimalString(
        String(row.purchase_cost),
        baseCurrency,
      ).toDecimalString(),
      sellingPrice: Money.fromDecimalString(
        branchSellOverride ?? String(row.selling_price),
        baseCurrency,
      ).toDecimalString(),
      taxGroupId: row.tax_group_id,
      trackInventory: row.track_inventory,
      trackingMode: (row.tracking_mode ?? 'NONE') as TrackingMode,
      valuationMethod: (row.valuation_method ?? 'MOVING_AVG') as ValuationMethod,
      reorderPoint: Quantity.fromDecimalString(
        String(row.reorder_point),
      ).toDecimalString(),
      reorderQty: Quantity.fromDecimalString(
        String(row.reorder_qty),
      ).toDecimalString(),
      imageUrl: row.image_url,
      imageAlt: row.image_alt,
      primaryBarcode: row.primary_barcode,
      barcodes: barcodesByProductId.get(row.id) ?? [],
      unitConversions: uomsByProductId.get(row.id) ?? [],
      allocationPolicy: (
        row.allocation_policy === 'FIFO' || row.allocation_policy === 'MANUAL'
          ? row.allocation_policy
          : 'FEFO'
      ) as BatchAllocationPolicy,
      requireBatchSellingPrice: Boolean(row.require_batch_selling_price ?? false),
      syncVersion: Number(row.sync_version),
      createdAt: new Date(row.created_at).toISOString(),
      updatedAt: new Date(row.updated_at).toISOString(),
      archivedAt: row.archived_at ? new Date(row.archived_at).toISOString() : null,
    };
  });
}

async function hydrateProductDetails(
  trx: TenantTransactionContext,
  row: ProductRowForHydration,
  branchId?: string | null,
): Promise<ProductResponse> {
  const [hydrated] = await hydrateProductsBatch(trx, [row], branchId);
  return hydrated!;
}

interface NormalizedProductConversion {
  readonly uomCode: string;
  readonly uomName: string;
  readonly conversionFactorToBase: string;
  readonly isDefaultPurchasing: boolean;
  readonly isDefaultSelling: boolean;
  readonly sellingPrice: string | null;
}

function normalizeProductUnitConversionsInput(
  baseUom: string,
  unitConversions:
    | ReadonlyArray<{
        uomCode: string;
        uomName?: string;
        conversionFactorToBase: string;
        isDefaultPurchasing?: boolean;
        isDefaultSelling?: boolean;
        sellingPrice?: string | null;
      }>
    | undefined,
): NormalizedProductConversion[] {
  const entries = unitConversions ?? [];
  if (entries.length === 0) {
    return [];
  }

  const rawCodeCounts = new Map<string, number>();
  const parsed = entries.map((conv) => {
    const rawCode = conv.uomCode.trim().toUpperCase();
    if (!rawCode || rawCode === baseUom) {
      throw new AppError({
        statusCode: 400,
        errorCode: 'CAT_INVALID_UOM_CONVERSION',
        title: 'Invalid or Duplicate UoM Conversion',
        detail: `Additional UoM "${rawCode}" is invalid or duplicates baseUom "${baseUom}".`,
      });
    }

    let factor: Quantity;
    try {
      factor = Quantity.fromDecimalString(conv.conversionFactorToBase);
    } catch {
      throw new AppError({
        statusCode: 400,
        errorCode: 'CAT_INVALID_UOM_CONVERSION',
        title: 'Invalid UoM Conversion Factor',
        detail: `Conversion factor "${conv.conversionFactorToBase}" for UoM "${rawCode}" is not a valid fixed-point quantity.`,
      });
    }

    if (!factor.isPositive()) {
      throw new AppError({
        statusCode: 400,
        errorCode: 'CAT_INVALID_UOM_CONVERSION',
        title: 'Non-Positive UoM Conversion Factor',
        detail: `Conversion factor for UoM "${rawCode}" must be strictly greater than zero.`,
      });
    }

    rawCodeCounts.set(rawCode, (rawCodeCounts.get(rawCode) ?? 0) + 1);
    return {
      rawCode,
      rawName: conv.uomName?.trim() || '',
      factor,
      factorDecimal: factor.toDecimalString(),
      factorDisplay: formatQuantityForDisplay(factor.toDecimalString()),
      isDefaultPurchasing: Boolean(conv.isDefaultPurchasing),
      isDefaultSelling: Boolean(conv.isDefaultSelling),
      sellingPrice: conv.sellingPrice ?? null,
    };
  });

  const seenUoms = new Set<string>([baseUom]);
  const normalized: NormalizedProductConversion[] = [];

  for (const item of parsed) {
    const hasMultiplePackages = (rawCodeCounts.get(item.rawCode) ?? 0) > 1;
    let finalCode = item.rawCode;
    if (hasMultiplePackages) {
      const compactFactor = item.factorDisplay.replace(/[^A-Z0-9.]/gi, '').replace('.', '_');
      const candidate = `${item.rawCode}_${compactFactor}${baseUom}`.toUpperCase();
      finalCode = candidate.slice(0, 20);
    }

    if (seenUoms.has(finalCode)) {
      throw new AppError({
        statusCode: 400,
        errorCode: 'CAT_INVALID_UOM_CONVERSION',
        title: 'Invalid or Duplicate UoM Conversion',
        detail: `Additional UoM "${item.rawCode}" (${item.factorDisplay} ${baseUom}) duplicates another conversion on this product.`,
      });
    }
    seenUoms.add(finalCode);

    const finalName =
      item.rawName || `${item.rawCode} (${item.factorDisplay} ${baseUom})`;

    normalized.push({
      uomCode: finalCode,
      uomName: finalName,
      conversionFactorToBase: item.factorDecimal,
      isDefaultPurchasing: item.isDefaultPurchasing,
      isDefaultSelling: item.isDefaultSelling,
      sellingPrice: item.sellingPrice,
    });
  }

  return normalized;
}

export async function createProduct(
  trx: TenantTransactionContext,
  input: CreateProductRequest,
): Promise<ProductResponse> {
  const targetBranchId = input.branchId?.trim() || null;
  await assertAuthorized(trx, {
    permission: 'cat:product:manage',
    ...(targetBranchId ? { branchId: targetBranchId } : {}),
  });

  if (targetBranchId) {
    const branchExists = await trx.db
      .selectFrom('branches')
      .select(['id'])
      .where('tenant_id', '=', trx.tenantId)
      .where('id', '=', targetBranchId)
      .executeTakeFirst();
    if (!branchExists) {
      throw new AppError({
        statusCode: 404,
        errorCode: 'ERR_NOT_FOUND',
        title: 'Branch Not Found',
        detail: `Branch "${targetBranchId}" was not found in this organization.`,
      });
    }
  }

  const existingProductsCountRow = await trx.db
    .selectFrom('products')
    .select((eb) => eb.fn.count<string>('id').as('cnt'))
    .where('tenant_id', '=', trx.tenantId)
    .where('status', '!=', 'ARCHIVED')
    .executeTakeFirst();
  const activeProductsCount = Number.parseInt(
    String(existingProductsCountRow?.cnt ?? '0'),
    10,
  );

  await assertSubscriptionEntitlement(trx, {
    requireWriteAccess: true,
    quotaCheck: {
      resource: 'PRODUCT',
      currentActiveCount: activeProductsCount,
    },
  });

  const sku = input.sku.trim().toUpperCase();
  const name = input.name.trim();
  const baseUom = input.baseUom.trim().toUpperCase();

  if (!sku || !name || !baseUom) {
    throw new AppError({
      statusCode: 400,
      errorCode: 'ERR_VALIDATION_FAILED',
      title: 'Invalid Product Identifiers',
      detail: 'Product SKU, name, and baseUom cannot be blank.',
    });
  }

  const productType: ProductType = input.productType ?? 'STANDARD';
  const trackInventory =
    input.trackInventory ?? (productType === 'SERVICE' ? false : true);

  if (productType === 'SERVICE' && trackInventory) {
    throw new AppError({
      statusCode: 400,
      errorCode: 'ERR_VALIDATION_FAILED',
      title: 'Invalid Service Stock Configuration',
      detail: 'Products with productType="SERVICE" cannot have trackInventory=true.',
    });
  }

  const baseCurrency = await getTenantBaseCurrency(trx);
  const purchaseCost = validateAndNormalizeMoney(
    input.purchaseCost,
    baseCurrency,
    'purchaseCost',
  );
  const sellingPrice = validateAndNormalizeMoney(
    input.sellingPrice,
    baseCurrency,
    'sellingPrice',
  );
  const reorderPoint = input.reorderPoint
    ? validateAndNormalizeNonNegativeQuantity(
        input.reorderPoint,
        'reorderPoint',
      )
    : Quantity.zero().toDecimalString();
  const reorderQty = input.reorderQty
    ? validateAndNormalizeNonNegativeQuantity(input.reorderQty, 'reorderQty')
    : Quantity.zero().toDecimalString();

  // Check SKU uniqueness within branch scope (DI-001) or tenant unscoped catalog
  let existingSkuQuery = trx.db
    .selectFrom('products')
    .select(['id'])
    .where('tenant_id', '=', trx.tenantId)
    .where('sku', '=', sku);
  existingSkuQuery = targetBranchId
    ? existingSkuQuery.where('origin_branch_id', '=', targetBranchId)
    : existingSkuQuery.where('origin_branch_id', 'is', null);
  const existingSku = await existingSkuQuery.executeTakeFirst();

  if (existingSku) {
    throw new AppError({
      statusCode: 409,
      errorCode: 'CAT_DUPLICATE_SKU',
      title: 'Duplicate Product SKU',
      detail: `A product with SKU "${sku}" already exists in this branch.`,
    });
  }

  // Validate category reference in current tenant
  const categoryId = input.categoryId ?? null;
  if (categoryId) {
    const categoryRow = await trx.db
      .selectFrom('categories')
      .select(['id', 'status'])
      .where('id', '=', categoryId)
      .executeTakeFirst();

    if (!categoryRow) {
      throw new AppError({
        statusCode: 404,
        errorCode: 'ERR_NOT_FOUND',
        title: 'Category Not Found',
        detail: `Category "${categoryId}" was not found in tenant "${trx.tenantId}".`,
      });
    }
    if (categoryRow.status !== 'ACTIVE') {
      throw new AppError({
        statusCode: 400,
        errorCode: 'ERR_VALIDATION_FAILED',
        title: 'Archived Category Reference',
        detail: `Cannot assign product to archived category "${categoryId}".`,
      });
    }
  }

  // Validate taxGroupId reference in current tenant
  const taxGroupId = input.taxGroupId ?? null;
  if (taxGroupId) {
    const taxGroupRow = await trx.db
      .selectFrom('tax_groups')
      .select(['id', 'is_active'])
      .where('id', '=', taxGroupId)
      .executeTakeFirst();

    if (!taxGroupRow || !taxGroupRow.is_active) {
      throw new AppError({
        statusCode: 404,
        errorCode: 'ERR_NOT_FOUND',
        title: 'Tax Group Not Found',
        detail: `Active tax group "${taxGroupId}" was not found in tenant "${trx.tenantId}".`,
      });
    }
  }

  // Validate UoM conversions
  const normalizedConversions = normalizeProductUnitConversionsInput(
    baseUom,
    input.unitConversions,
  );
  const seenUoms = new Set<string>([
    baseUom,
    ...normalizedConversions.map((c) => c.uomCode),
  ]);

  // Validate Primary & Alternate Barcodes
  const primaryBarcode = input.primaryBarcode?.trim() || null;
  const barcodeEntries: Array<{
    barcode: string;
    barcodeType: BarcodeType;
    uomCode: string;
    isPrimary: boolean;
    isActive: boolean;
  }> = [];
  const seenBarcodes = new Set<string>();

  if (primaryBarcode) {
    seenBarcodes.add(primaryBarcode);
    barcodeEntries.push({
      barcode: primaryBarcode,
      barcodeType: 'CODE128',
      uomCode: baseUom,
      isPrimary: true,
      isActive: true,
    });
  }

  for (const alt of input.alternateBarcodes ?? []) {
    const code = alt.barcode.trim();
    if (!code) {
      throw new AppError({
        statusCode: 400,
        errorCode: 'ERR_VALIDATION_FAILED',
        title: 'Blank Barcode',
        detail: 'Barcode string cannot be empty.',
      });
    }
    if (seenBarcodes.has(code)) {
      throw new AppError({
        statusCode: 409,
        errorCode: 'CAT_DUPLICATE_BARCODE',
        title: 'Duplicate Barcode in Request',
        detail: `Barcode "${code}" is specified more than once.`,
      });
    }
    const targetUom = (alt.uomCode ?? baseUom).trim().toUpperCase();
    if (!seenUoms.has(targetUom)) {
      throw new AppError({
        statusCode: 400,
        errorCode: 'CAT_INVALID_UOM_CONVERSION',
        title: 'Unknown Barcode UoM',
        detail: `Barcode "${code}" references UoM "${targetUom}" which is neither the baseUom ("${baseUom}") nor a configured unit conversion.`,
      });
    }
    seenBarcodes.add(code);
    barcodeEntries.push({
      barcode: code,
      barcodeType: alt.barcodeType ?? 'CODE128',
      uomCode: targetUom,
      isPrimary: false,
      isActive: alt.isActive !== false,
    });
  }

  if (barcodeEntries.length > 0) {
    let existingBarcodeQuery = trx.db
      .selectFrom('product_barcodes')
      .select(['barcode'])
      .where('tenant_id', '=', trx.tenantId)
      .where(
        'barcode',
        'in',
        barcodeEntries.map((b) => b.barcode),
      );
    existingBarcodeQuery = targetBranchId
      ? existingBarcodeQuery.where('branch_id', '=', targetBranchId)
      : existingBarcodeQuery.where('branch_id', 'is', null);
    const existingBarcode = await existingBarcodeQuery.executeTakeFirst();

    if (existingBarcode) {
      throw new AppError({
        statusCode: 409,
        errorCode: 'CAT_DUPLICATE_BARCODE',
        title: 'Duplicate Barcode',
        detail: `Barcode "${existingBarcode.barcode}" is already assigned to a product in this branch.`,
      });
    }
  }

  const defaultPurchasingConv = normalizedConversions.find((c) => c.isDefaultPurchasing);
  const defaultSellingConvs = normalizedConversions
    .filter((c) => c.isDefaultSelling)
    .map((c) => c.uomCode);
  const mergedAllowedSellingUoms = input.allowedSellingUoms
    ? Array.from(new Set([...input.allowedSellingUoms, ...defaultSellingConvs]))
    : defaultSellingConvs.length > 0
      ? Array.from(new Set([baseUom, ...defaultSellingConvs]))
      : undefined;

  const uomConfig = resolveAndValidateProductUomConfig({
    baseUom,
    productQtyMode: input.productQtyMode,
    measurementCategory: input.measurementCategory,
    purchaseUom: input.purchaseUom ?? defaultPurchasingConv?.uomCode,
    priceUom: input.priceUom,
    allowedSellingUoms: mergedAllowedSellingUoms,
    qtyDecimalPrecision: input.qtyDecimalPrecision,
    featuredPos: input.featuredPos,
    densityGPerMl: input.densityGPerMl,
    customConversions: normalizedConversions,
  });

  const productId = generateUuidV7();
  const now = new Date();

  try {
    await trx.db
      .insertInto('products')
      .values({
        id: productId,
        tenant_id: trx.tenantId,
        origin_branch_id: targetBranchId,
        sku,
        name,
        description: input.description?.trim() ?? null,
        product_type: productType,
        status: 'ACTIVE',
        category_id: categoryId,
        base_uom: baseUom,
        product_qty_mode: uomConfig.productQtyMode,
        measurement_category: uomConfig.measurementCategory,
        purchase_uom: uomConfig.purchaseUom,
        price_uom: uomConfig.priceUom,
        allowed_selling_uoms: JSON.stringify(uomConfig.allowedSellingUoms),
        qty_decimal_precision: uomConfig.qtyDecimalPrecision,
        featured_pos: uomConfig.featuredPos,
        density_g_per_ml: uomConfig.densityGPerMl,
        purchase_cost: purchaseCost,
        selling_price: sellingPrice,
        tax_group_id: taxGroupId,
        track_inventory: trackInventory,
        tracking_mode: input.trackingMode ?? 'NONE',
        valuation_method: input.valuationMethod ?? 'MOVING_AVG',
        allocation_policy: input.allocationPolicy ?? 'FEFO',
        require_batch_selling_price: input.requireBatchSellingPrice ?? false,
        reorder_point: reorderPoint,
        reorder_qty: reorderQty,
        image_url: input.imageUrl?.trim() ?? null,
        image_alt: input.imageAlt?.trim() ?? null,
        primary_barcode: primaryBarcode,
        sync_version: 1,
        created_at: now,
        updated_at: now,
        archived_at: null,
      })
      .execute();
  } catch (err: unknown) {
    const error = err as {
      code?: string;
      constraint?: string;
      message?: string;
    };
    if (error?.code === '23505') {
      if (
        error.constraint?.toLowerCase().includes('sku') ||
        error.message?.toLowerCase().includes('sku')
      ) {
        throw new AppError({
          statusCode: 409,
          errorCode: 'CAT_DUPLICATE_SKU',
          title: 'Duplicate Product SKU',
          detail: `A product with SKU "${sku}" already exists in this organization.`,
        });
      }
      if (
        error.constraint?.toLowerCase().includes('barcode') ||
        error.message?.toLowerCase().includes('barcode')
      ) {
        throw new AppError({
          statusCode: 409,
          errorCode: 'CAT_DUPLICATE_BARCODE',
          title: 'Duplicate Barcode',
          detail: `A product with primary barcode "${primaryBarcode}" already exists in this organization.`,
        });
      }
      throw new AppError({
        statusCode: 409,
        errorCode: 'CAT_DUPLICATE_SKU',
        title: 'Duplicate Product Conflict',
        detail: `The product could not be created because a conflicting SKU or product already exists in this organization.`,
      });
    }
    throw err;
  }

  for (const conv of normalizedConversions) {
    await trx.db
      .insertInto('product_unit_conversions')
      .values({
        id: generateUuidV7(),
        tenant_id: trx.tenantId,
        product_id: productId,
        uom_code: conv.uomCode,
        uom_name: conv.uomName,
        conversion_factor_to_base: conv.conversionFactorToBase,
        is_default_purchasing: conv.isDefaultPurchasing || uomConfig.purchaseUom === conv.uomCode,
        is_default_selling: conv.isDefaultSelling,
        selling_price: conv.sellingPrice
          ? validateAndNormalizeMoney(conv.sellingPrice, baseCurrency, 'sellingPrice')
          : null,
        is_active: true,
        created_at: now,
        updated_at: now,
      })
      .execute();
  }

  for (const bc of barcodeEntries) {
    try {
      await trx.db
        .insertInto('product_barcodes')
        .values({
          id: generateUuidV7(),
          tenant_id: trx.tenantId,
          product_id: productId,
          barcode: bc.barcode,
          barcode_type: bc.barcodeType,
          uom_code: bc.uomCode,
          branch_id: targetBranchId,
          is_primary: bc.isPrimary,
          is_active: bc.isActive,
          created_at: now,
          updated_at: now,
        })
        .execute();
    } catch (err: unknown) {
      const error = err as {
        code?: string;
        constraint?: string;
        message?: string;
      };
      if (error?.code === '23505') {
        throw new AppError({
          statusCode: 409,
          errorCode: 'CAT_DUPLICATE_BARCODE',
          title: 'Duplicate Barcode',
          detail: `Barcode "${bc.barcode}" is already assigned to a product in this organization.`,
        });
      }
      throw err;
    }
  }

  if (targetBranchId) {
    await ensureProductAssignedToBranch(trx, {
      productId,
      branchId: targetBranchId,
      source: 'CREATED',
      categoryId,
    });
  }

  await appendAuditLog(trx, {
    action: 'CAT_PRODUCT_CREATED',
    resourceType: 'PRODUCT',
    resourceId: productId,
    metadata: {
      sku,
      name,
      productType,
      baseUom,
      purchaseCost,
      sellingPrice,
      trackInventory,
      originBranchId: targetBranchId,
    },
  });

  await enqueueOutboxEvent(trx, {
    aggregateType: 'PRODUCT',
    aggregateId: productId,
    eventType: 'PRODUCT_CREATED',
    payload: { productId, sku, name, originBranchId: targetBranchId },
  });

  realtimeEventHub.publish({
    tenantId: trx.tenantId,
    branchId: targetBranchId,
    eventType: 'PRODUCT_CHANGED',
    data: {
      productId,
      action: 'CREATED',
      sku,
      name,
      status: 'ACTIVE',
    },
  });

  const inserted = await trx.db
    .selectFrom('products')
    .selectAll()
    .where('id', '=', productId)
    .executeTakeFirstOrThrow();

  return hydrateProductDetails(trx, inserted, targetBranchId);
}

export async function getProductById(
  trx: TenantTransactionContext,
  productId: string,
  branchId?: string | null,
): Promise<ProductResponse> {
  const targetBranchId = branchId?.trim() || null;
  await assertAuthorized(trx, {
    permission: 'cat:product:read',
    ...(targetBranchId ? { branchId: targetBranchId } : {}),
  });

  await assertSubscriptionEntitlement(trx, {
    requireWriteAccess: false,
  });

  const row = await trx.db
    .selectFrom('products')
    .selectAll()
    .where('id', '=', productId)
    .executeTakeFirst();

  if (!row) {
    throw new AppError({
      statusCode: 404,
      errorCode: 'ERR_NOT_FOUND',
      title: 'Product Not Found',
      detail: `Product "${productId}" was not found.`,
    });
  }

  if (targetBranchId) {
    const visible = await isProductVisibleInBranch(trx, productId, targetBranchId, false);
    if (!visible) {
      throw new AppError({
        statusCode: 404,
        errorCode: 'ERR_NOT_FOUND',
        title: 'Product Not Found',
        detail: `Product "${productId}" is not available in the selected branch.`,
      });
    }
  }

  return hydrateProductDetails(trx, row, targetBranchId);
}

export async function updateProduct(
  trx: TenantTransactionContext,
  productId: string,
  input: UpdateProductRequest,
): Promise<ProductResponse> {
  const targetBranchId = input.branchId?.trim() || null;
  await assertAuthorized(trx, {
    permission: 'cat:product:manage',
    ...(targetBranchId ? { branchId: targetBranchId } : {}),
  });

  await assertSubscriptionEntitlement(trx, {
    requireWriteAccess: true,
  });

  const existing = await trx.db
    .selectFrom('products')
    .selectAll()
    .where('id', '=', productId)
    .executeTakeFirst();

  if (!existing) {
    throw new AppError({
      statusCode: 404,
      errorCode: 'ERR_NOT_FOUND',
      title: 'Product Not Found',
      detail: `Product "${productId}" was not found.`,
    });
  }

  if (targetBranchId) {
    const visible = await isProductVisibleInBranch(trx, productId, targetBranchId, false);
    if (!visible) {
      throw new AppError({
        statusCode: 404,
        errorCode: 'ERR_NOT_FOUND',
        title: 'Product Not Found',
        detail: `Product "${productId}" is not available in the selected branch.`,
      });
    }
  }

  const branchAssignments = await trx.db
    .selectFrom('product_branch_assignments')
    .select(['id', 'branch_id', 'status'])
    .where('tenant_id', '=', trx.tenantId)
    .where('product_id', '=', productId)
    .execute();
  const isBranchScopedEdit = Boolean(
    targetBranchId &&
      (branchAssignments.length > 1 ||
        (existing.origin_branch_id !== null &&
          existing.origin_branch_id !== targetBranchId)),
  );

  const baseCurrency = await getTenantBaseCurrency(trx);
  const nextSku =
    input.sku !== undefined ? input.sku.trim().toUpperCase() : existing.sku;
  const nextName =
    input.name !== undefined ? input.name.trim() : existing.name;

  if (!nextSku || !nextName) {
    throw new AppError({
      statusCode: 400,
      errorCode: 'ERR_VALIDATION_FAILED',
      title: 'Invalid Product Name or SKU',
      detail: 'Product SKU and name cannot be blank.',
    });
  }

  if (nextSku !== existing.sku) {
    let dupSkuQuery = trx.db
      .selectFrom('products')
      .select(['id'])
      .where('tenant_id', '=', trx.tenantId)
      .where('sku', '=', nextSku)
      .where('id', '<>', productId);
    dupSkuQuery = existing.origin_branch_id
      ? dupSkuQuery.where('origin_branch_id', '=', existing.origin_branch_id)
      : dupSkuQuery.where('origin_branch_id', 'is', null);
    const dupSku = await dupSkuQuery.executeTakeFirst();

    if (dupSku) {
      throw new AppError({
        statusCode: 409,
        errorCode: 'CAT_DUPLICATE_SKU',
        title: 'Duplicate Product SKU',
        detail: `A product with SKU "${nextSku}" already exists in this branch.`,
      });
    }
  }

  const nextCategoryId =
    input.categoryId !== undefined ? input.categoryId : existing.category_id;
  if (nextCategoryId) {
    const categoryRow = await trx.db
      .selectFrom('categories')
      .select(['id', 'status'])
      .where('id', '=', nextCategoryId)
      .executeTakeFirst();

    if (!categoryRow) {
      throw new AppError({
        statusCode: 404,
        errorCode: 'ERR_NOT_FOUND',
        title: 'Category Not Found',
        detail: `Category "${nextCategoryId}" was not found in tenant "${trx.tenantId}".`,
      });
    }
    if (
      categoryRow.status !== 'ACTIVE' &&
      input.categoryId !== undefined &&
      input.categoryId !== existing.category_id
    ) {
      throw new AppError({
        statusCode: 400,
        errorCode: 'ERR_VALIDATION_FAILED',
        title: 'Archived Category Reference',
        detail: `Cannot assign product to archived category "${nextCategoryId}".`,
      });
    }
  }

  const nextTaxGroupId =
    input.taxGroupId !== undefined ? input.taxGroupId : existing.tax_group_id;
  if (nextTaxGroupId) {
    const taxGroupRow = await trx.db
      .selectFrom('tax_groups')
      .select(['id', 'is_active'])
      .where('id', '=', nextTaxGroupId)
      .executeTakeFirst();

    if (!taxGroupRow || !taxGroupRow.is_active) {
      throw new AppError({
        statusCode: 404,
        errorCode: 'ERR_NOT_FOUND',
        title: 'Tax Group Not Found',
        detail: `Active tax group "${nextTaxGroupId}" was not found in tenant "${trx.tenantId}".`,
      });
    }
  }

  const nextPurchaseCost =
    input.purchaseCost !== undefined
      ? validateAndNormalizeMoney(
          input.purchaseCost,
          baseCurrency,
          'purchaseCost',
        )
      : String(existing.purchase_cost);
  const nextSellingPrice =
    input.sellingPrice !== undefined
      ? validateAndNormalizeMoney(
          input.sellingPrice,
          baseCurrency,
          'sellingPrice',
        )
      : String(existing.selling_price);
  const nextReorderPoint =
    input.reorderPoint !== undefined
      ? validateAndNormalizeNonNegativeQuantity(
          input.reorderPoint,
          'reorderPoint',
        )
      : String(existing.reorder_point);
  const nextReorderQty =
    input.reorderQty !== undefined
      ? validateAndNormalizeNonNegativeQuantity(input.reorderQty, 'reorderQty')
      : String(existing.reorder_qty);

  const now = new Date();

  let nextStatus = existing.status;
  let nextArchivedAt = existing.archived_at;
  if (input.status !== undefined) {
    nextStatus = input.status;
    nextArchivedAt =
      input.status === 'ARCHIVED' ? (existing.archived_at ?? now) : null;
  } else if (input.isActive !== undefined) {
    nextStatus = input.isActive ? 'ACTIVE' : 'ARCHIVED';
    nextArchivedAt =
      input.isActive ? null : (existing.archived_at ?? now);
  }

  const nextTrackInventory =
    input.trackInventory !== undefined
      ? input.trackInventory
      : existing.track_inventory;

  if (existing.product_type === 'SERVICE') {
    if (nextTrackInventory === true) {
      throw new AppError({
        statusCode: 400,
        errorCode: 'ERR_VALIDATION_FAILED',
        title: 'Invalid Service Stock Configuration',
        detail:
          'Products with productType="SERVICE" cannot have trackInventory=true.',
      });
    }
    if (input.trackingMode && input.trackingMode !== 'NONE') {
      throw new AppError({
        statusCode: 400,
        errorCode: 'ERR_VALIDATION_FAILED',
        title: 'Invalid Service Stock Configuration',
        detail:
          'Products with productType="SERVICE" cannot have trackingMode other than NONE.',
      });
    }
  }

  const nextTrackingMode =
    input.trackingMode !== undefined
      ? input.trackingMode
      : existing.tracking_mode;

  if (
    input.trackingMode !== undefined &&
    input.trackingMode !== existing.tracking_mode
  ) {
    // 1. Inspect on-hand quantity in inventory_balances
    const balances = await trx.db
      .selectFrom('inventory_balances')
      .select(['qty_on_hand'])
      .where('tenant_id', '=', trx.tenantId)
      .where('product_id', '=', productId)
      .execute();

    const hasStock = balances.some((b) => {
      try {
        return Quantity.fromDecimalString(String(b.qty_on_hand)).isPositive();
      } catch {
        return Number(b.qty_on_hand) > 0;
      }
    });

    if (hasStock) {
      throw new AppError({
        statusCode: 409,
        errorCode: 'CAT_INVALID_TRACKING_MODE_TRANSITION',
        title: 'Invalid Tracking Mode Transition',
        detail: `Cannot change tracking mode from ${existing.tracking_mode} to ${input.trackingMode} while on-hand stock exists for product "${existing.sku}". Stock must be zero before changing tracking mode.`,
      });
    }

    // 2. If moving away from BATCH / BATCH_EXPIRY, inspect active/quarantined batches
    const isOldBatch =
      existing.tracking_mode === 'BATCH' ||
      existing.tracking_mode === 'BATCH_EXPIRY';
    const isNewBatch =
      input.trackingMode === 'BATCH' ||
      input.trackingMode === 'BATCH_EXPIRY';

    if (isOldBatch && !isNewBatch) {
      const activeBatch = await trx.db
        .selectFrom('inventory_batches')
        .select(['id', 'batch_number'])
        .where('tenant_id', '=', trx.tenantId)
        .where('product_id', '=', productId)
        .where('status', 'in', ['ACTIVE', 'QUARANTINED'])
        .executeTakeFirst();

      if (activeBatch) {
        throw new AppError({
          statusCode: 409,
          errorCode: 'CAT_INVALID_TRACKING_MODE_TRANSITION',
          title: 'Invalid Tracking Mode Transition',
          detail: `Cannot change tracking mode from ${existing.tracking_mode} to ${input.trackingMode} while active or quarantined batches exist for product "${existing.sku}" (batch: ${activeBatch.batch_number}).`,
        });
      }
    }

    // 3. If moving away from SERIAL, inspect in-stock/reserved serials
    if (existing.tracking_mode === 'SERIAL' && input.trackingMode !== 'SERIAL') {
      const activeSerial = await trx.db
        .selectFrom('inventory_serials')
        .select(['id', 'serial_number'])
        .where('tenant_id', '=', trx.tenantId)
        .where('product_id', '=', productId)
        .where('status', 'in', ['IN_STOCK', 'RESERVED'])
        .executeTakeFirst();

      if (activeSerial) {
        throw new AppError({
          statusCode: 409,
          errorCode: 'CAT_INVALID_TRACKING_MODE_TRANSITION',
          title: 'Invalid Tracking Mode Transition',
          detail: `Cannot change tracking mode from SERIAL to ${input.trackingMode} while active serial numbers exist for product "${existing.sku}" (serial: ${activeSerial.serial_number}).`,
        });
      }
    }
  }

  const nextBaseUom =
    input.baseUom !== undefined
      ? input.baseUom.trim().toUpperCase()
      : existing.base_uom;
  if (!nextBaseUom) {
    throw new AppError({
      statusCode: 400,
      errorCode: 'ERR_VALIDATION_FAILED',
      title: 'Invalid Base UoM',
      detail: 'baseUom cannot be blank.',
    });
  }

  const baseUomChanged = nextBaseUom !== existing.base_uom;
  const measurementCategoryChanged =
    input.measurementCategory !== undefined &&
    input.measurementCategory !== (existing.measurement_category ?? null);

  if (baseUomChanged || measurementCategoryChanged) {
    const [hasLedger, hasBatches, hasSales, hasReceipts] = await Promise.all([
      trx.db
        .selectFrom('stock_ledger_entries')
        .select(['id'])
        .where('tenant_id', '=', trx.tenantId)
        .where('product_id', '=', productId)
        .limit(1)
        .executeTakeFirst(),
      trx.db
        .selectFrom('inventory_batches')
        .select(['id'])
        .where('tenant_id', '=', trx.tenantId)
        .where('product_id', '=', productId)
        .limit(1)
        .executeTakeFirst(),
      trx.db
        .selectFrom('sales_invoice_lines')
        .select(['id'])
        .where('tenant_id', '=', trx.tenantId)
        .where('product_id', '=', productId)
        .limit(1)
        .executeTakeFirst(),
      trx.db
        .selectFrom('goods_receipt_lines')
        .select(['id'])
        .where('tenant_id', '=', trx.tenantId)
        .where('product_id', '=', productId)
        .limit(1)
        .executeTakeFirst(),
    ]);

    if (hasLedger || hasBatches || hasSales || hasReceipts) {
      throw new AppError({
        statusCode: 409,
        errorCode: 'CAT_UOM_CHANGE_REQUIRES_WIZARD',
        title: 'UOM Change Requires Controlled Correction Wizard',
        detail: `Product "${existing.sku}" has existing stock, batches, sales, or receipts. Direct baseUom/measurementCategory edits are blocked; use the Legacy UOM Correction Wizard (/uom-correction) to rebase balances safely.`,
        extensions: {
          productId,
          currentBaseUom: existing.base_uom,
          attemptedBaseUom: nextBaseUom,
          hasLedger: Boolean(hasLedger),
          hasBatches: Boolean(hasBatches),
          hasSales: Boolean(hasSales),
          hasReceipts: Boolean(hasReceipts),
        },
      });
    }
  }

  let nextConversionsForValidation: Array<{
    uomCode: string;
    conversionFactorToBase: string;
  }> = [];

  let updateDefaultPurchasingUom: string | undefined;
  let updateDefaultSellingUoms: string[] = [];

  if (input.unitConversions !== undefined) {
    const normalizedConversions = normalizeProductUnitConversionsInput(
      nextBaseUom,
      input.unitConversions,
    );
    updateDefaultPurchasingUom = normalizedConversions.find(
      (c) => c.isDefaultPurchasing,
    )?.uomCode;
    updateDefaultSellingUoms = normalizedConversions
      .filter((c) => c.isDefaultSelling)
      .map((c) => c.uomCode);

    await trx.db
      .deleteFrom('product_unit_conversions')
      .where('tenant_id', '=', trx.tenantId)
      .where('product_id', '=', productId)
      .execute();

    for (const conv of normalizedConversions) {
      await trx.db
        .insertInto('product_unit_conversions')
        .values({
          id: generateUuidV7(),
          tenant_id: trx.tenantId,
          product_id: productId,
          uom_code: conv.uomCode,
          uom_name: conv.uomName,
          conversion_factor_to_base: conv.conversionFactorToBase,
          is_default_purchasing: conv.isDefaultPurchasing,
          is_default_selling: conv.isDefaultSelling,
          selling_price: conv.sellingPrice
            ? validateAndNormalizeMoney(conv.sellingPrice, baseCurrency, 'sellingPrice')
            : null,
          is_active: true,
          created_at: now,
          updated_at: now,
        })
        .execute();
    }
    nextConversionsForValidation = normalizedConversions.map((c) => ({
      uomCode: c.uomCode,
      conversionFactorToBase: c.conversionFactorToBase,
    }));
  } else {
    const existingConvRows = await trx.db
      .selectFrom('product_unit_conversions')
      .select(['uom_code', 'conversion_factor_to_base'])
      .where('tenant_id', '=', trx.tenantId)
      .where('product_id', '=', productId)
      .where('is_active', '=', true)
      .execute();
    nextConversionsForValidation = existingConvRows.map((c) => ({
      uomCode: c.uom_code,
      conversionFactorToBase: String(c.conversion_factor_to_base),
    }));
  }

  const baseAllowedSelling =
    input.allowedSellingUoms !== undefined
      ? input.allowedSellingUoms
      : parseAllowedSellingUomsJson(existing.allowed_selling_uoms, nextBaseUom);
  const mergedUpdateAllowedSelling =
    updateDefaultSellingUoms.length > 0
      ? Array.from(new Set([...baseAllowedSelling, ...updateDefaultSellingUoms]))
      : baseAllowedSelling;

  const resolvedUomConfig = resolveAndValidateProductUomConfig({
    baseUom: nextBaseUom,
    productQtyMode:
      input.productQtyMode !== undefined
        ? input.productQtyMode
        : ((existing.product_qty_mode ?? 'STANDARD') as ProductQtyMode),
    measurementCategory:
      input.measurementCategory !== undefined
        ? input.measurementCategory
        : ((existing.measurement_category ?? null) as MeasurementCategory | null),
    purchaseUom:
      input.purchaseUom !== undefined
        ? input.purchaseUom
        : (updateDefaultPurchasingUom ?? existing.purchase_uom ?? nextBaseUom),
    priceUom:
      input.priceUom !== undefined
        ? input.priceUom
        : (existing.price_uom ?? nextBaseUom),
    allowedSellingUoms: mergedUpdateAllowedSelling,
    qtyDecimalPrecision:
      input.qtyDecimalPrecision !== undefined
        ? input.qtyDecimalPrecision
        : (existing.qty_decimal_precision ?? 0),
    featuredPos:
      input.featuredPos !== undefined
        ? input.featuredPos
        : Boolean(existing.featured_pos ?? false),
    densityGPerMl:
      input.densityGPerMl !== undefined
        ? input.densityGPerMl
        : (existing.density_g_per_ml ?? null),
    customConversions: nextConversionsForValidation,
  });

  let nextPrimaryBarcode = existing.primary_barcode;
  if (
    input.primaryBarcode !== undefined ||
    input.alternateBarcodes !== undefined
  ) {
    nextPrimaryBarcode =
      input.primaryBarcode !== undefined
        ? (input.primaryBarcode?.trim() || null)
        : existing.primary_barcode;

    const currentConversions = await trx.db
      .selectFrom('product_unit_conversions')
      .select(['uom_code'])
      .where('tenant_id', '=', trx.tenantId)
      .where('product_id', '=', productId)
      .execute();

    const validUoms = new Set<string>([
      nextBaseUom,
      ...currentConversions.map((c) => c.uom_code),
    ]);

    const barcodeEntries: Array<{
      barcode: string;
      barcodeType: BarcodeType;
      uomCode: string;
      isPrimary: boolean;
      isActive: boolean;
    }> = [];
    const seenBarcodes = new Set<string>();

    if (nextPrimaryBarcode) {
      seenBarcodes.add(nextPrimaryBarcode);
      barcodeEntries.push({
        barcode: nextPrimaryBarcode,
        barcodeType: 'CODE128',
        uomCode: nextBaseUom,
        isPrimary: true,
        isActive: true,
      });
    }

    const altList = input.alternateBarcodes ?? [];
    for (const alt of altList) {
      const code = alt.barcode.trim();
      if (!code || seenBarcodes.has(code)) {
        throw new AppError({
          statusCode: 409,
          errorCode: 'CAT_DUPLICATE_BARCODE',
          title: 'Duplicate or Invalid Barcode',
          detail: `Barcode "${code}" is invalid or duplicated.`,
        });
      }
      const targetUom = (alt.uomCode ?? nextBaseUom)
        .trim()
        .toUpperCase();
      if (!validUoms.has(targetUom)) {
        throw new AppError({
          statusCode: 400,
          errorCode: 'CAT_INVALID_UOM_CONVERSION',
          title: 'Unknown Barcode UoM',
          detail: `Barcode "${code}" references UoM "${targetUom}" which is not configured on this product.`,
        });
      }
      seenBarcodes.add(code);
      barcodeEntries.push({
        barcode: code,
        barcodeType: alt.barcodeType ?? 'CODE128',
        uomCode: targetUom,
        isPrimary: false,
        isActive: alt.isActive !== false,
      });
    }

    const effectiveBarcodeBranchId = targetBranchId ?? existing.origin_branch_id ?? null;
    if (barcodeEntries.length > 0) {
      let conflictBarcodeQuery = trx.db
        .selectFrom('product_barcodes')
        .select(['barcode'])
        .where('tenant_id', '=', trx.tenantId)
        .where('product_id', '<>', productId)
        .where(
          'barcode',
          'in',
          barcodeEntries.map((b) => b.barcode),
        );
      conflictBarcodeQuery = effectiveBarcodeBranchId
        ? conflictBarcodeQuery.where('branch_id', '=', effectiveBarcodeBranchId)
        : conflictBarcodeQuery.where('branch_id', 'is', null);
      const conflictBarcode = await conflictBarcodeQuery.executeTakeFirst();

      if (conflictBarcode) {
        throw new AppError({
          statusCode: 409,
          errorCode: 'CAT_DUPLICATE_BARCODE',
          title: 'Duplicate Barcode',
          detail: `Barcode "${conflictBarcode.barcode}" is already assigned to another product in this branch.`,
        });
      }
    }

    if (input.alternateBarcodes === undefined) {
      // Only primaryBarcode was updated via Edit Product form: preserve all non-primary/intake/package barcodes!
      await trx.db
        .deleteFrom('product_barcodes')
        .where('tenant_id', '=', trx.tenantId)
        .where('product_id', '=', productId)
        .where('is_primary', '=', true)
        .execute();

      if (nextPrimaryBarcode) {
        const existingSameCode = await trx.db
          .selectFrom('product_barcodes')
          .select(['id'])
          .where('tenant_id', '=', trx.tenantId)
          .where('product_id', '=', productId)
          .where('barcode', '=', nextPrimaryBarcode)
          .executeTakeFirst();

        if (existingSameCode) {
          await trx.db
            .updateTable('product_barcodes')
            .set({ is_primary: true, is_active: true, updated_at: now })
            .where('tenant_id', '=', trx.tenantId)
            .where('id', '=', existingSameCode.id)
            .execute();
        } else {
          await trx.db
            .insertInto('product_barcodes')
            .values({
              id: generateUuidV7(),
              tenant_id: trx.tenantId,
              product_id: productId,
              barcode: nextPrimaryBarcode,
              barcode_type: 'CODE128',
              uom_code: nextBaseUom,
              branch_id: effectiveBarcodeBranchId,
              is_primary: true,
              is_active: true,
              created_at: now,
              updated_at: now,
            })
            .execute();
        }
      }
    } else {
      await trx.db
        .deleteFrom('product_barcodes')
        .where('tenant_id', '=', trx.tenantId)
        .where('product_id', '=', productId)
        .where('stock_intake_lot_id', 'is', null)
        .where('batch_id', 'is', null)
        .execute();

      for (const bc of barcodeEntries) {
        await trx.db
          .insertInto('product_barcodes')
          .values({
            id: generateUuidV7(),
            tenant_id: trx.tenantId,
            product_id: productId,
            barcode: bc.barcode,
            barcode_type: bc.barcodeType,
            uom_code: bc.uomCode,
            branch_id: effectiveBarcodeBranchId,
            is_primary: bc.isPrimary,
            is_active: bc.isActive,
            created_at: now,
            updated_at: now,
          })
          .execute();
      }
    }
  }

  const nextSyncVersion = Number(existing.sync_version) + 1;
  const globalSellingPriceToPersist =
    isBranchScopedEdit && input.sellingPrice !== undefined
      ? String(existing.selling_price)
      : nextSellingPrice;
  const globalStatusToPersist = isBranchScopedEdit ? existing.status : nextStatus;
  const globalArchivedAtToPersist = isBranchScopedEdit
    ? existing.archived_at
    : nextArchivedAt;

  if (isBranchScopedEdit && targetBranchId) {
    if (input.status !== undefined || input.isActive !== undefined) {
      const targetBranchStatus = nextStatus;
      const existingAssignment = branchAssignments.find(
        (a) => a.branch_id === targetBranchId,
      );
      if (existingAssignment) {
        await trx.db
          .updateTable('product_branch_assignments')
          .set({ status: targetBranchStatus, updated_at: now })
          .where('tenant_id', '=', trx.tenantId)
          .where('id', '=', existingAssignment.id)
          .execute();
      } else {
        await trx.db
          .insertInto('product_branch_assignments')
          .values({
            id: generateUuidV7(),
            tenant_id: trx.tenantId,
            product_id: productId,
            branch_id: targetBranchId,
            assignment_source: 'MANUAL_ASSIGN',
            status: targetBranchStatus,
            created_at: now,
            updated_at: now,
          })
          .execute();
      }
    }

    if (input.sellingPrice !== undefined) {
      const prevBranchRow = await trx.db
        .selectFrom('product_branch_prices')
        .select(['id', 'selling_price'])
        .where('tenant_id', '=', trx.tenantId)
        .where('branch_id', '=', targetBranchId)
        .where('product_id', '=', productId)
        .where('is_active', '=', true)
        .executeTakeFirst();

      const prevBranchMoney = Money.fromDecimalString(
        prevBranchRow ? String(prevBranchRow.selling_price) : String(existing.selling_price),
        'USD',
      );
      const nextBranchMoney = Money.fromDecimalString(nextSellingPrice, 'USD');

      if (prevBranchMoney.scaledUnits !== nextBranchMoney.scaledUnits) {
        if (prevBranchRow) {
          await trx.db
            .updateTable('product_branch_prices')
            .set({
              selling_price: nextSellingPrice,
              needs_review: false,
              review_reason: null,
              approved_by_user_id: trx.userId,
              approved_at: now,
              updated_at: now,
            })
            .where('tenant_id', '=', trx.tenantId)
            .where('id', '=', prevBranchRow.id)
            .execute();
        } else {
          await trx.db
            .insertInto('product_branch_prices')
            .values({
              id: generateUuidV7(),
              tenant_id: trx.tenantId,
              product_id: productId,
              branch_id: targetBranchId,
              selling_price: nextSellingPrice,
              pricing_method: 'COST_MARKUP',
              target_percentage: null,
              rounding_rule: 'NONE',
              min_selling_price: null,
              max_discount_pct: null,
              effective_date: now.toISOString().slice(0, 10),
              is_active: true,
              needs_review: false,
              review_reason: null,
              approved_by_user_id: trx.userId,
              approved_at: now,
              sync_version: 1,
              created_at: now,
              updated_at: now,
            })
            .execute();
        }

        await trx.db
          .insertInto('product_price_history')
          .values({
            id: generateUuidV7(),
            tenant_id: trx.tenantId,
            product_id: productId,
            scope: 'BRANCH',
            branch_id: targetBranchId,
            suggestion_id: null,
            previous_price: prevBranchMoney.toDecimalString(),
            new_price: nextBranchMoney.toDecimalString(),
            cost_snapshot: nextPurchaseCost,
            pricing_method: null,
            target_percentage: null,
            rounding_rule: null,
            reason: 'Direct branch product selling price edit',
            actor_user_id: trx.userId,
            approver_user_id: trx.userId,
            effective_date: now.toISOString().slice(0, 10),
            approved_at: now,
            created_at: now,
          })
          .execute();

        realtimeEventHub.publish({
          tenantId: trx.tenantId,
          branchId: targetBranchId,
          eventType: 'PRICE_CHANGED',
          data: {
            productId,
            sku: nextSku,
            scope: 'BRANCH',
            branchId: targetBranchId,
            previousPrice: prevBranchMoney.toDecimalString(),
            newPrice: nextBranchMoney.toDecimalString(),
          },
        });
      }
    }
  }

  await trx.db
    .updateTable('products')
    .set({
      sku: nextSku,
      name: nextName,
      description:
        input.description !== undefined
          ? (input.description?.trim() ?? null)
          : existing.description,
      status: globalStatusToPersist,
      category_id: nextCategoryId,
      base_uom: nextBaseUom,
      product_qty_mode: resolvedUomConfig.productQtyMode,
      measurement_category: resolvedUomConfig.measurementCategory,
      purchase_uom: resolvedUomConfig.purchaseUom,
      price_uom: resolvedUomConfig.priceUom,
      allowed_selling_uoms: JSON.stringify(resolvedUomConfig.allowedSellingUoms),
      qty_decimal_precision: resolvedUomConfig.qtyDecimalPrecision,
      featured_pos: resolvedUomConfig.featuredPos,
      density_g_per_ml: resolvedUomConfig.densityGPerMl,
      purchase_cost: nextPurchaseCost,
      selling_price: globalSellingPriceToPersist,
      tax_group_id: nextTaxGroupId,
      track_inventory: nextTrackInventory,
      reorder_point: nextReorderPoint,
      reorder_qty: nextReorderQty,
      tracking_mode: nextTrackingMode,
      valuation_method:
        input.valuationMethod !== undefined
          ? input.valuationMethod
          : existing.valuation_method,
      allocation_policy:
        input.allocationPolicy !== undefined
          ? input.allocationPolicy
          : (existing.allocation_policy ?? 'FEFO'),
      require_batch_selling_price:
        input.requireBatchSellingPrice !== undefined
          ? input.requireBatchSellingPrice
          : Boolean(existing.require_batch_selling_price ?? false),
      image_url:
        input.imageUrl !== undefined
          ? (input.imageUrl?.trim() ?? null)
          : existing.image_url,
      image_alt:
        input.imageAlt !== undefined
          ? (input.imageAlt?.trim() ?? null)
          : existing.image_alt,
      primary_barcode: nextPrimaryBarcode,
      sync_version: nextSyncVersion,
      updated_at: now,
      archived_at: globalArchivedAtToPersist,
    })
    .where('tenant_id', '=', trx.tenantId)
    .where('id', '=', productId)
    .execute();

  await appendAuditLog(trx, {
    action: 'CAT_PRODUCT_UPDATED',
    resourceType: 'PRODUCT',
    resourceId: productId,
    metadata: {
      previousSku: existing.sku,
      nextSku,
      previousSellingPrice: existing.selling_price,
      nextSellingPrice,
      previousStatus: existing.status,
      nextStatus,
      previousTrackingMode: existing.tracking_mode,
      nextTrackingMode,
      previousTrackInventory: existing.track_inventory,
      nextTrackInventory,
      branchId: targetBranchId,
      isBranchScopedEdit,
    },
  });

  const prevCostMoney = Money.fromDecimalString(String(existing.purchase_cost), 'USD');
  const nextCostMoney = Money.fromDecimalString(nextPurchaseCost, 'USD');
  if (prevCostMoney.scaledUnits !== nextCostMoney.scaledUnits) {
    await triggerCostChangeSuggestionIfApplicable(trx, {
      productId,
      oldCost: String(existing.purchase_cost),
      newCost: nextPurchaseCost,
      sourceEventType: 'COST_EDIT',
      sourceEventKey: `COST_EDIT:${productId}:${nextSyncVersion}`,
      reason: `Product purchase cost updated (${existing.purchase_cost} -> ${nextPurchaseCost})`,
    });
  }

  const prevPriceMoney = Money.fromDecimalString(String(existing.selling_price), 'USD');
  const nextPriceMoney = Money.fromDecimalString(nextSellingPrice, 'USD');
  if (!isBranchScopedEdit && prevPriceMoney.scaledUnits !== nextPriceMoney.scaledUnits) {
    await trx.db
      .insertInto('product_price_history')
      .values({
        id: generateUuidV7(),
        tenant_id: trx.tenantId,
        product_id: productId,
        scope: 'GLOBAL',
        branch_id: null,
        suggestion_id: null,
        previous_price: prevPriceMoney.toDecimalString(),
        new_price: nextPriceMoney.toDecimalString(),
        cost_snapshot: nextPurchaseCost,
        pricing_method: null,
        target_percentage: null,
        rounding_rule: null,
        reason: 'Direct catalog product selling price edit',
        actor_user_id: trx.userId,
        approver_user_id: trx.userId,
        effective_date: now.toISOString().slice(0, 10),
        approved_at: now,
        created_at: now,
      })
      .execute();

    await trx.db
      .updateTable('product_branch_prices')
      .set({
        needs_review: true,
        review_reason: `Global base price updated from ${prevPriceMoney.toDecimalString()} to ${nextPriceMoney.toDecimalString()}; review branch override.`,
        updated_at: now,
      })
      .where('tenant_id', '=', trx.tenantId)
      .where('product_id', '=', productId)
      .where('is_active', '=', true)
      .execute();

    realtimeEventHub.publish({
      tenantId: trx.tenantId,
      branchId: null,
      eventType: 'PRICE_CHANGED',
      data: {
        productId,
        sku: nextSku,
        scope: 'GLOBAL',
        branchId: null,
        previousPrice: prevPriceMoney.toDecimalString(),
        newPrice: nextPriceMoney.toDecimalString(),
      },
    });
  }

  const updated = await trx.db
    .selectFrom('products')
    .selectAll()
    .where('id', '=', productId)
    .executeTakeFirstOrThrow();

  realtimeEventHub.publish({
    tenantId: trx.tenantId,
    branchId: targetBranchId,
    eventType: 'PRODUCT_CHANGED',
    data: {
      productId,
      action: 'UPDATED',
      sku: updated.sku,
      name: updated.name,
      status: updated.status,
    },
  });

  return hydrateProductDetails(trx, updated, targetBranchId);
}

export async function archiveProduct(
  trx: TenantTransactionContext,
  productId: string,
  branchId?: string | null,
): Promise<ProductResponse> {
  const targetBranchId = branchId?.trim() || null;
  await assertAuthorized(trx, {
    permission: 'cat:product:manage',
    ...(targetBranchId ? { branchId: targetBranchId } : {}),
  });

  await assertSubscriptionEntitlement(trx, {
    requireWriteAccess: true,
  });

  const existing = await trx.db
    .selectFrom('products')
    .selectAll()
    .where('id', '=', productId)
    .executeTakeFirst();

  if (!existing) {
    throw new AppError({
      statusCode: 404,
      errorCode: 'ERR_NOT_FOUND',
      title: 'Product Not Found',
      detail: `Product "${productId}" was not found.`,
    });
  }

  if (targetBranchId) {
    const visible = await isProductVisibleInBranch(trx, productId, targetBranchId, false);
    if (!visible) {
      throw new AppError({
        statusCode: 404,
        errorCode: 'ERR_NOT_FOUND',
        title: 'Product Not Found',
        detail: `Product "${productId}" is not available in the selected branch.`,
      });
    }
  }

  const now = new Date();
  const nextSyncVersion = Number(existing.sync_version) + 1;

  const assignments = await trx.db
    .selectFrom('product_branch_assignments')
    .select(['id', 'branch_id', 'status'])
    .where('tenant_id', '=', trx.tenantId)
    .where('product_id', '=', productId)
    .execute();

  const shouldArchiveBranchOnly = Boolean(
    targetBranchId &&
      (assignments.length > 1 ||
        (existing.origin_branch_id !== null &&
          existing.origin_branch_id !== targetBranchId)),
  );

  if (shouldArchiveBranchOnly && targetBranchId) {
    const existingAssignment = assignments.find((a) => a.branch_id === targetBranchId);
    if (existingAssignment) {
      await trx.db
        .updateTable('product_branch_assignments')
        .set({ status: 'ARCHIVED', updated_at: now })
        .where('tenant_id', '=', trx.tenantId)
        .where('id', '=', existingAssignment.id)
        .execute();
    } else {
      await trx.db
        .insertInto('product_branch_assignments')
        .values({
          id: generateUuidV7(),
          tenant_id: trx.tenantId,
          product_id: productId,
          branch_id: targetBranchId,
          assignment_source: 'MANUAL_ASSIGN',
          status: 'ARCHIVED',
          created_at: now,
          updated_at: now,
        })
        .execute();
    }
  } else {
    await trx.db
      .updateTable('products')
      .set({
        status: 'ARCHIVED',
        archived_at: now,
        sync_version: nextSyncVersion,
        updated_at: now,
      })
      .where('tenant_id', '=', trx.tenantId)
      .where('id', '=', productId)
      .execute();

    if (targetBranchId) {
      await trx.db
        .updateTable('product_branch_assignments')
        .set({ status: 'ARCHIVED', updated_at: now })
        .where('tenant_id', '=', trx.tenantId)
        .where('product_id', '=', productId)
        .where('branch_id', '=', targetBranchId)
        .execute();
    }
  }

  await appendAuditLog(trx, {
    action: 'CAT_PRODUCT_ARCHIVED',
    resourceType: 'PRODUCT',
    resourceId: productId,
    metadata: {
      sku: existing.sku,
      name: existing.name,
      branchId: targetBranchId,
      branchScopedOnly: shouldArchiveBranchOnly,
    },
  });

  const updated = await trx.db
    .selectFrom('products')
    .selectAll()
    .where('id', '=', productId)
    .executeTakeFirstOrThrow();

  realtimeEventHub.publish({
    tenantId: trx.tenantId,
    branchId: targetBranchId,
    eventType: 'PRODUCT_CHANGED',
    data: {
      productId,
      action: 'ARCHIVED',
      sku: updated.sku,
      name: updated.name,
      status: shouldArchiveBranchOnly ? 'ARCHIVED' : updated.status,
      branchScopedOnly: shouldArchiveBranchOnly,
    },
  });

  return hydrateProductDetails(trx, updated, targetBranchId);
}

export async function restoreProduct(
  trx: TenantTransactionContext,
  productId: string,
  branchId?: string | null,
): Promise<ProductResponse> {
  const targetBranchId = branchId?.trim() || null;
  await assertAuthorized(trx, {
    permission: 'cat:product:manage',
    ...(targetBranchId ? { branchId: targetBranchId } : {}),
  });

  const existingProductsCountRow = await trx.db
    .selectFrom('products')
    .select((eb) => eb.fn.count<string>('id').as('cnt'))
    .where('tenant_id', '=', trx.tenantId)
    .where('status', '!=', 'ARCHIVED')
    .executeTakeFirst();
  const activeProductsCount = Number.parseInt(
    String(existingProductsCountRow?.cnt ?? '0'),
    10,
  );

  await assertSubscriptionEntitlement(trx, {
    requireWriteAccess: true,
    quotaCheck: {
      resource: 'PRODUCT',
      currentActiveCount: activeProductsCount,
    },
  });

  const existing = await trx.db
    .selectFrom('products')
    .selectAll()
    .where('tenant_id', '=', trx.tenantId)
    .where('id', '=', productId)
    .executeTakeFirst();

  if (!existing) {
    throw new AppError({
      statusCode: 404,
      errorCode: 'ERR_NOT_FOUND',
      title: 'Product Not Found',
      detail: `Product "${productId}" was not found.`,
    });
  }

  if (targetBranchId) {
    const visible = await isProductVisibleInBranch(trx, productId, targetBranchId, false);
    if (!visible) {
      throw new AppError({
        statusCode: 404,
        errorCode: 'ERR_NOT_FOUND',
        title: 'Product Not Found',
        detail: `Product "${productId}" is not available in the selected branch.`,
      });
    }
  }

  const now = new Date();
  const nextSyncVersion = Number(existing.sync_version) + 1;

  if (targetBranchId) {
    await ensureProductAssignedToBranch(trx, {
      productId,
      branchId: targetBranchId,
      source: 'MANUAL_ASSIGN',
      categoryId: existing.category_id,
    });
  }

  if (existing.status !== 'ACTIVE' || !targetBranchId) {
    await trx.db
      .updateTable('products')
      .set({
        status: 'ACTIVE',
        archived_at: null,
        sync_version: nextSyncVersion,
        updated_at: now,
      })
      .where('tenant_id', '=', trx.tenantId)
      .where('id', '=', productId)
      .execute();
  }

  await appendAuditLog(trx, {
    action: 'CAT_PRODUCT_RESTORED',
    resourceType: 'PRODUCT',
    resourceId: productId,
    metadata: {
      sku: existing.sku,
      name: existing.name,
      previousStatus: existing.status,
      branchId: targetBranchId,
    },
  });

  const updated = await trx.db
    .selectFrom('products')
    .selectAll()
    .where('tenant_id', '=', trx.tenantId)
    .where('id', '=', productId)
    .executeTakeFirstOrThrow();

  realtimeEventHub.publish({
    tenantId: trx.tenantId,
    branchId: targetBranchId,
    eventType: 'PRODUCT_CHANGED',
    data: {
      productId,
      action: 'RESTORED',
      sku: updated.sku,
      name: updated.name,
      status: updated.status,
    },
  });

  return hydrateProductDetails(trx, updated, targetBranchId);
}

export async function listProducts(
  trx: TenantTransactionContext,
  query: ListProductsQuery,
): Promise<CursorPaginatedResult<ProductResponse>> {
  const targetBranchId = query.branchId?.trim() || null;
  await assertAuthorized(trx, {
    permission: 'cat:product:read',
    ...(targetBranchId ? { branchId: targetBranchId } : {}),
  });

  await assertSubscriptionEntitlement(trx, {
    requireWriteAccess: false,
  });

  const limit = Math.min(Math.max(Number(query.limit ?? 50), 1), 100);

  let dbQuery = trx.db
    .selectFrom('products')
    .selectAll()
    .where('tenant_id', '=', trx.tenantId);

  if (query.categoryId) {
    dbQuery = dbQuery.where('category_id', '=', query.categoryId);
  }
  if (query.status && !targetBranchId) {
    dbQuery = dbQuery.where('status', '=', query.status);
  }
  if (query.productType) {
    dbQuery = dbQuery.where('product_type', '=', query.productType);
  }
  if (query.trackInventory !== undefined) {
    dbQuery = dbQuery.where(
      'track_inventory',
      '=',
      query.trackInventory === 'true',
    );
  }
  let branchRow: { id: string; created_at: Date } | undefined;
  if (targetBranchId) {
    branchRow = await trx.db
      .selectFrom('branches')
      .select(['id', 'created_at'])
      .where('tenant_id', '=', trx.tenantId)
      .where('id', '=', targetBranchId)
      .executeTakeFirst();

    if (!branchRow) {
      return {
        data: [],
        pageInfo: { hasNextPage: false, nextCursor: null },
      };
    }

    dbQuery = dbQuery.where((eb) =>
      eb.or([
        eb.exists(
          eb
            .selectFrom('product_branch_assignments as pba')
            .select('pba.id')
            .whereRef('pba.tenant_id', '=', 'products.tenant_id')
            .whereRef('pba.product_id', '=', 'products.id')
            .where('pba.branch_id', '=', targetBranchId)
            .$if(Boolean(query.status), (qb) => qb.where('pba.status', '=', query.status!)),
        ),
        eb.and([
          eb('products.origin_branch_id', 'is', null),
          eb('products.created_at', '>=', branchRow!.created_at),
          eb.not(
            eb.exists(
              eb
                .selectFrom('product_branch_assignments as pba_any')
                .select('pba_any.id')
                .whereRef('pba_any.tenant_id', '=', 'products.tenant_id')
                .whereRef('pba_any.product_id', '=', 'products.id'),
            ),
          ),
          ...(query.status ? [eb('products.status', '=', query.status)] : []),
        ]),
      ]),
    );
  }

  const sortDir = query.sortDir ?? 'asc';
  if (query.cursor) {
    dbQuery = dbQuery.where('id', sortDir === 'desc' ? '<' : '>', query.cursor);
  }
  const sortBy = query.sortBy ?? 'createdAt';
  if (sortBy === 'name') {
    dbQuery = dbQuery.orderBy('name', sortDir).orderBy('id', 'asc');
  } else if (sortBy === 'sku') {
    dbQuery = dbQuery.orderBy('sku', sortDir).orderBy('id', 'asc');
  } else if (sortBy === 'sellingPrice') {
    dbQuery = dbQuery.orderBy('selling_price', sortDir).orderBy('id', 'asc');
  } else {
    dbQuery = dbQuery.orderBy('id', sortDir);
  }

  const searchLower = query.search?.trim().toLowerCase();
  if (searchLower) {
    const pattern = `%${searchLower.replace(/[%_\\]/g, '\\$&')}%`;
    dbQuery = dbQuery.where((eb) =>
      eb.or([
        eb(sql`LOWER(products.name)`, 'like', pattern),
        eb(sql`LOWER(products.sku)`, 'like', pattern),
        eb(sql`LOWER(COALESCE(products.description, ''))`, 'like', pattern),
        eb.exists(
          eb
            .selectFrom('product_barcodes as pb')
            .select('pb.id')
            .whereRef('pb.tenant_id', '=', 'products.tenant_id')
            .whereRef('pb.product_id', '=', 'products.id')
            .$if(Boolean(targetBranchId), (qb) =>
              qb.where((subEb) =>
                subEb.or([
                  subEb('pb.branch_id', 'is', null),
                  subEb('pb.branch_id', '=', targetBranchId!),
                ]),
              ),
            )
            .where(sql`LOWER(pb.barcode)`, 'like', pattern),
        ),
      ]),
    );
  }

  const rows = await dbQuery.limit(limit + 1).execute();

  const pageRows = rows.slice(0, limit);
  const hasNextPage = rows.length > limit;
  const nextCursor =
    hasNextPage && pageRows.length > 0
      ? pageRows[pageRows.length - 1]!.id
      : null;

  const hydrated = await hydrateProductsBatch(trx, pageRows, targetBranchId);

  return {
    data: hydrated,
    pageInfo: {
      hasNextPage,
      nextCursor,
    },
  };
}

/**
 * Public facade method for INV / PUR modules to resolve product metadata and UoM conversions
 * within the active tenant transaction without crossing module repository boundaries.
 */
export async function resolveProductForInventory(
  trx: TenantTransactionContext,
  productId: string,
): Promise<{
  readonly id: string;
  readonly sku: string;
  readonly name: string;
  readonly status: RecordLifecycleStatus;
  readonly productType: ProductType;
  readonly trackInventory: boolean;
  readonly trackingMode: TrackingMode;
  readonly valuationMethod: ValuationMethod;
  readonly baseUom: string;
  readonly productQtyMode: ProductQtyMode;
  readonly measurementCategory: MeasurementCategory | null;
  readonly purchaseUom: string;
  readonly priceUom: string;
  readonly allowedSellingUoms: readonly string[];
  readonly qtyDecimalPrecision: number;
  readonly densityGPerMl: string | null;
  readonly purchaseCost: string;
  readonly reorderPoint: string;
  readonly reorderQty: string;
  readonly unitConversions: ReadonlyMap<string, string>;
}> {
  const row = await trx.db
    .selectFrom('products')
    .select([
      'id',
      'sku',
      'name',
      'status',
      'product_type',
      'track_inventory',
      'tracking_mode',
      'valuation_method',
      'base_uom',
      'product_qty_mode',
      'measurement_category',
      'purchase_uom',
      'price_uom',
      'allowed_selling_uoms',
      'qty_decimal_precision',
      'density_g_per_ml',
      'purchase_cost',
      'reorder_point',
      'reorder_qty',
    ])
    .where('id', '=', productId)
    .executeTakeFirst();

  if (!row) {
    throw new AppError({
      statusCode: 404,
      errorCode: 'ERR_NOT_FOUND',
      title: 'Product Not Found',
      detail: `Product "${productId}" was not found in tenant "${trx.tenantId}".`,
    });
  }

  const uomRows = await trx.db
    .selectFrom('product_unit_conversions')
    .select(['uom_code', 'conversion_factor_to_base'])
    .where('tenant_id', '=', trx.tenantId)
    .where('product_id', '=', productId)
    .where('is_active', '=', true)
    .execute();

  const unitConversions = new Map<string, string>();
  unitConversions.set(row.base_uom, Quantity.fromInteger(1).toDecimalString());
  for (const u of uomRows) {
    unitConversions.set(
      u.uom_code,
      Quantity.fromDecimalString(
        String(u.conversion_factor_to_base),
      ).toDecimalString(),
    );
  }

  return {
    id: row.id,
    sku: row.sku,
    name: row.name,
    status: row.status,
    productType: row.product_type,
    trackInventory: row.track_inventory,
    trackingMode: (row.tracking_mode ?? 'NONE') as TrackingMode,
    valuationMethod: (row.valuation_method ?? 'MOVING_AVG') as ValuationMethod,
    baseUom: row.base_uom,
    productQtyMode: (row.product_qty_mode ?? 'STANDARD') as ProductQtyMode,
    measurementCategory: (row.measurement_category ?? null) as MeasurementCategory | null,
    purchaseUom: row.purchase_uom ?? row.base_uom,
    priceUom: row.price_uom ?? row.base_uom,
    allowedSellingUoms: parseAllowedSellingUomsJson(
      row.allowed_selling_uoms,
      row.base_uom,
    ),
    qtyDecimalPrecision: row.qty_decimal_precision ?? 0,
    densityGPerMl: row.density_g_per_ml
      ? Quantity.fromDecimalString(String(row.density_g_per_ml)).toDecimalString()
      : null,
    purchaseCost: String(row.purchase_cost),
    reorderPoint: String(row.reorder_point),
    reorderQty: String(row.reorder_qty),
    unitConversions,
  };
}

function scaleQtyByFactor(qtyStr: string, factor: Quantity): Quantity {
  const q = Quantity.fromDecimalString(qtyStr);
  return Quantity.fromMicroUnits(
    divideAndRoundBigInt(
      q.microUnits * factor.microUnits,
      QUANTITY_SCALE_FACTOR,
      'HALF_EVEN',
    ),
  );
}

function divideMoneyByFactor(
  moneyStr: string,
  factor: Quantity,
  currencyCode: string,
): Money {
  const m = Money.fromDecimalString(moneyStr, currencyCode);
  return Money.fromScaledUnits(
    divideAndRoundBigInt(
      m.scaledUnits * QUANTITY_SCALE_FACTOR,
      factor.microUnits,
      'HALF_EVEN',
    ),
    currencyCode,
  );
}

export async function previewLegacyUomCorrection(
  trx: TenantTransactionContext,
  productId: string,
  input: UomCorrectionPreviewRequest,
): Promise<UomCorrectionPreviewResponse> {
  await assertAuthorized(trx, { permission: 'cat:product:manage' });

  const targetBaseUom = input.targetBaseUom.trim().toUpperCase();
  if (!targetBaseUom) {
    throw new AppError({
      statusCode: 400,
      errorCode: 'ERR_VALIDATION_FAILED',
      title: 'Invalid Target UoM',
      detail: 'targetBaseUom cannot be blank.',
    });
  }

  const factor = Quantity.fromDecimalString(input.conversionFactorFromOldToNew);
  if (!factor.isPositive()) {
    throw new AppError({
      statusCode: 422,
      errorCode: 'CAT_INVALID_UOM_CONVERSION',
      title: 'Invalid Conversion Factor',
      detail: 'conversionFactorFromOldToNew must be strictly greater than zero.',
    });
  }

  const [product, baseCurrency, balances, batches, costLayers, ledgerRows] =
    await Promise.all([
      trx.db
        .selectFrom('products')
        .selectAll()
        .where('tenant_id', '=', trx.tenantId)
        .where('id', '=', productId)
        .executeTakeFirst(),
      getTenantBaseCurrency(trx),
      trx.db
        .selectFrom('inventory_balances')
        .selectAll()
        .where('tenant_id', '=', trx.tenantId)
        .where('product_id', '=', productId)
        .execute(),
      trx.db
        .selectFrom('inventory_batches')
        .selectAll()
        .where('tenant_id', '=', trx.tenantId)
        .where('product_id', '=', productId)
        .execute(),
      trx.db
        .selectFrom('inventory_cost_layers')
        .selectAll()
        .where('tenant_id', '=', trx.tenantId)
        .where('product_id', '=', productId)
        .where('status', '=', 'OPEN')
        .execute(),
      trx.db
        .selectFrom('stock_ledger_entries')
        .select(['id'])
        .where('tenant_id', '=', trx.tenantId)
        .where('product_id', '=', productId)
        .execute(),
    ]);

  if (!product) {
    throw new AppError({
      statusCode: 404,
      errorCode: 'ERR_NOT_FOUND',
      title: 'Product Not Found',
      detail: `Product "${productId}" was not found.`,
    });
  }

  let totalOldQty = Quantity.zero();
  let totalValuation = Money.zero(baseCurrency);
  for (const b of balances) {
    totalOldQty = totalOldQty.add(Quantity.fromDecimalString(String(b.qty_on_hand)));
    totalValuation = totalValuation.add(
      Money.fromDecimalString(String(b.total_inventory_value), baseCurrency),
    );
  }

  const projectedNewQty = scaleQtyByFactor(totalOldQty.toDecimalString(), factor);
  const projectedUnitCost = divideMoneyByFactor(
    String(product.purchase_cost),
    factor,
    baseCurrency,
  );

  const warnings: string[] = [];
  if (ledgerRows.length > 0) {
    warnings.push(
      `${ledgerRows.length} historical stock ledger entries exist and will remain immutable in the original ${product.base_uom} audit record.`,
    );
  }
  if (batches.length > 0) {
    warnings.push(
      `${batches.length} batches will have their quantities multiplied by ${factor.toDecimalString()} and prices/costs divided by ${factor.toDecimalString()}.`,
    );
  }

  return {
    productId: product.id,
    currentBaseUom: product.base_uom,
    targetBaseUom,
    conversionFactorFromOldToNew: factor.toDecimalString(),
    currentTotalQtyInOldUom: totalOldQty.toDecimalString(),
    projectedTotalQtyInNewUom: projectedNewQty.toDecimalString(),
    currentTotalValuation: totalValuation.toDecimalString(),
    projectedUnitCostInNewUom: projectedUnitCost.toDecimalString(),
    affectedBalancesCount: balances.length,
    affectedBatchesCount: batches.length,
    affectedCostLayersCount: costLayers.length,
    historicalLedgerEntriesCount: ledgerRows.length,
    warnings,
  };
}

export async function executeLegacyUomCorrection(
  trx: TenantTransactionContext,
  productId: string,
  input: UomCorrectionExecuteRequest,
): Promise<UomCorrectionExecuteResponse> {
  await assertAuthorized(trx, { permission: 'cat:product:manage' });
  await assertSubscriptionEntitlement(trx, { requireWriteAccess: true });

  const targetBaseUom = input.targetBaseUom.trim().toUpperCase();
  if (!targetBaseUom) {
    throw new AppError({
      statusCode: 400,
      errorCode: 'ERR_VALIDATION_FAILED',
      title: 'Invalid Target UoM',
      detail: 'targetBaseUom cannot be blank.',
    });
  }

  const factor = Quantity.fromDecimalString(input.conversionFactorFromOldToNew);
  if (!factor.isPositive()) {
    throw new AppError({
      statusCode: 422,
      errorCode: 'CAT_INVALID_UOM_CONVERSION',
      title: 'Invalid Conversion Factor',
      detail: 'conversionFactorFromOldToNew must be strictly greater than zero.',
    });
  }

  const product = await trx.db
    .selectFrom('products')
    .selectAll()
    .where('tenant_id', '=', trx.tenantId)
    .where('id', '=', productId)
    .forUpdate()
    .executeTakeFirst();

  if (!product) {
    throw new AppError({
      statusCode: 404,
      errorCode: 'ERR_NOT_FOUND',
      title: 'Product Not Found',
      detail: `Product "${productId}" was not found.`,
    });
  }

  const oldBaseUom = product.base_uom;
  const baseCurrency = await getTenantBaseCurrency(trx);
  const now = new Date();

  const [balances, batches, costLayers, convRows] = await Promise.all([
    trx.db
      .selectFrom('inventory_balances')
      .selectAll()
      .where('tenant_id', '=', trx.tenantId)
      .where('product_id', '=', productId)
      .forUpdate()
      .execute(),
    trx.db
      .selectFrom('inventory_batches')
      .selectAll()
      .where('tenant_id', '=', trx.tenantId)
      .where('product_id', '=', productId)
      .forUpdate()
      .execute(),
    trx.db
      .selectFrom('inventory_cost_layers')
      .selectAll()
      .where('tenant_id', '=', trx.tenantId)
      .where('product_id', '=', productId)
      .where('status', '=', 'OPEN')
      .forUpdate()
      .execute(),
    trx.db
      .selectFrom('product_unit_conversions')
      .selectAll()
      .where('tenant_id', '=', trx.tenantId)
      .where('product_id', '=', productId)
      .execute(),
  ]);

  let previousTotalValuation = Money.zero(baseCurrency);
  let newTotalValuation = Money.zero(baseCurrency);

  for (const b of balances) {
    const oldOnHand = Quantity.fromDecimalString(String(b.qty_on_hand));
    const newOnHand = scaleQtyByFactor(String(b.qty_on_hand), factor);
    const newReserved = scaleQtyByFactor(String(b.qty_reserved), factor);
    const val = Money.fromDecimalString(String(b.total_inventory_value), baseCurrency);
    previousTotalValuation = previousTotalValuation.add(val);
    newTotalValuation = newTotalValuation.add(val);

    // Recompute MAC strictly preserving total_inventory_value
    const newMac = newOnHand.isPositive()
      ? Money.fromScaledUnits(
          divideAndRoundBigInt(
            val.scaledUnits * QUANTITY_SCALE_FACTOR,
            newOnHand.microUnits,
            'HALF_EVEN',
          ),
          baseCurrency,
        )
      : divideMoneyByFactor(String(b.moving_avg_cost), factor, baseCurrency);

    const qtyDeltaMicro = newOnHand.microUnits - oldOnHand.microUnits;
    let nextLedgerEntryId = b.last_ledger_entry_id;

    if (qtyDeltaMicro !== 0n) {
      const ledgerId = generateUuidV7();
      const qtyDeltaStr = Quantity.fromMicroUnits(qtyDeltaMicro).toDecimalString();
      await trx.db
        .insertInto('stock_ledger_entries')
        .values({
          id: ledgerId,
          tenant_id: trx.tenantId,
          branch_id: b.branch_id,
          warehouse_id: b.warehouse_id,
          product_id: productId,
          supplier_id: null,
          movement_type:
            qtyDeltaMicro > 0n ? 'ADJUSTMENT_POSITIVE' : 'ADJUSTMENT_NEGATIVE',
          uom_code: targetBaseUom,
          input_qty: qtyDeltaStr,
          conversion_factor_to_base: '1.000000',
          qty_delta: qtyDeltaStr,
          balance_before: oldOnHand.toDecimalString(),
          balance_after: newOnHand.toDecimalString(),
          unit_cost: newMac.toDecimalString(),
          reference_type: 'UOM_CORRECTION',
          reference_id: productId,
          reversed_entry_id: null,
          reason: `Legacy UOM rebase (${oldBaseUom} -> ${targetBaseUom}, factor ${factor.toDecimalString()}): ${input.reason}`,
          negative_stock_override_applied: false,
          actor_user_id: trx.userId,
          idempotency_key: generateUuidV7(),
          occurred_at: now,
          recorded_at: now,
          metadata_json: JSON.stringify({
            oldBaseUom,
            targetBaseUom,
            conversionFactorFromOldToNew: factor.toDecimalString(),
            oldOnHand: oldOnHand.toDecimalString(),
            newOnHand: newOnHand.toDecimalString(),
          }),
        })
        .execute();
      nextLedgerEntryId = ledgerId;
    }

    await trx.db
      .updateTable('inventory_balances')
      .set({
        uom_code: targetBaseUom,
        qty_on_hand: newOnHand.toDecimalString(),
        qty_reserved: newReserved.toDecimalString(),
        moving_avg_cost: newMac.toDecimalString(),
        total_inventory_value: val.toDecimalString(),
        last_ledger_entry_id: nextLedgerEntryId,
        last_movement_at: now,
        updated_at: now,
      })
      .where('tenant_id', '=', trx.tenantId)
      .where('id', '=', b.id)
      .execute();
  }

  for (const batch of batches) {
    const ccy = batch.currency_code || baseCurrency;
    const newInitial = scaleQtyByFactor(String(batch.initial_quantity), factor);
    const newCurrent = scaleQtyByFactor(String(batch.current_quantity), factor);
    const newReserved = scaleQtyByFactor(
      String(batch.reserved_quantity ?? '0'),
      factor,
    );
    const newUnitCost = divideMoneyByFactor(String(batch.unit_cost), factor, ccy);
    const newSellingPrice =
      batch.selling_price != null
        ? divideMoneyByFactor(String(batch.selling_price), factor, ccy).toDecimalString()
        : null;
    const newMinSellingPrice =
      batch.min_selling_price != null
        ? divideMoneyByFactor(
            String(batch.min_selling_price),
            factor,
            ccy,
          ).toDecimalString()
        : null;

    await trx.db
      .updateTable('inventory_batches')
      .set({
        initial_quantity: newInitial.toDecimalString(),
        current_quantity: newCurrent.toDecimalString(),
        reserved_quantity: newReserved.toDecimalString(),
        unit_cost: newUnitCost.toDecimalString(),
        selling_price: newSellingPrice,
        min_selling_price: newMinSellingPrice,
        updated_at: now,
      })
      .where('tenant_id', '=', trx.tenantId)
      .where('id', '=', batch.id)
      .execute();

    if (newSellingPrice != null) {
      await trx.db
        .insertInto('batch_price_history')
        .values({
          id: generateUuidV7(),
          tenant_id: trx.tenantId,
          branch_id: batch.branch_id ?? null,
          product_id: product.id,
          batch_id: batch.id,
          previous_price:
            batch.selling_price != null
              ? Money.fromDecimalString(
                  String(batch.selling_price),
                  ccy,
                ).toDecimalString()
              : null,
          new_price: newSellingPrice,
          cost_snapshot: newUnitCost.toDecimalString(),
          change_type: 'MANUAL_UPDATE',
          suggestion_id: null,
          reason: `Legacy UOM rebase (${oldBaseUom} -> ${targetBaseUom}, factor ${factor.toDecimalString()}): ${input.reason}`,
          actor_user_id: trx.userId,
          approver_user_id: trx.userId,
          created_at: now,
        })
        .execute();
    }
  }

  for (const layer of costLayers) {
    const ccy = layer.currency_code || baseCurrency;
    const newReceived = scaleQtyByFactor(String(layer.received_qty), factor);
    const newRemaining = scaleQtyByFactor(String(layer.remaining_qty), factor);
    const newLayerUnitCost = divideMoneyByFactor(
      String(layer.unit_cost),
      factor,
      ccy,
    );

    await trx.db
      .updateTable('inventory_cost_layers')
      .set({
        received_qty: newReceived.toDecimalString(),
        remaining_qty: newRemaining.toDecimalString(),
        unit_cost: newLayerUnitCost.toDecimalString(),
        updated_at: now,
      })
      .where('tenant_id', '=', trx.tenantId)
      .where('id', '=', layer.id)
      .execute();
  }

  // Rebase stock intake lots for this product
  const intakeLots = await trx.db
    .selectFrom('stock_intake_lots')
    .selectAll()
    .where('tenant_id', '=', trx.tenantId)
    .where('product_id', '=', product.id)
    .forUpdate()
    .execute();

  for (const lot of intakeLots) {
    const ccy = lot.currency_code || baseCurrency;
    const newBaseRec = scaleQtyByFactor(String(lot.base_qty_received), factor);
    const newBaseRem = scaleQtyByFactor(String(lot.base_qty_remaining), factor);
    const newBaseRes = scaleQtyByFactor(String(lot.base_qty_reserved ?? '0'), factor);
    const newConvFactor = scaleQtyByFactor(
      String(lot.conversion_factor_to_base ?? '1'),
      factor,
    );
    const newBaseCost = divideMoneyByFactor(
      String(lot.purchase_cost_per_base_uom),
      factor,
      ccy,
    );
    const isOldBaseSelling =
      String(lot.selling_uom).toUpperCase() === oldBaseUom.toUpperCase();
    const newLotSellingPrice =
      lot.selling_price != null && isOldBaseSelling
        ? divideMoneyByFactor(String(lot.selling_price), factor, ccy).toDecimalString()
        : lot.selling_price;

    await trx.db
      .updateTable('stock_intake_lots')
      .set({
        conversion_factor_to_base: newConvFactor.toDecimalString(),
        base_qty_received: newBaseRec.toDecimalString(),
        base_qty_remaining: newBaseRem.toDecimalString(),
        base_qty_reserved: newBaseRes.toDecimalString(),
        purchase_cost_per_base_uom: newBaseCost.toDecimalString(),
        ...(isOldBaseSelling ? { selling_uom: targetBaseUom } : {}),
        selling_price: newLotSellingPrice,
        updated_at: now,
      })
      .where('tenant_id', '=', trx.tenantId)
      .where('id', '=', lot.id)
      .execute();
  }

  // Rebase custom conversions
  for (const conv of convRows) {
    if (conv.uom_code.toUpperCase() === targetBaseUom) {
      await trx.db
        .deleteFrom('product_unit_conversions')
        .where('tenant_id', '=', trx.tenantId)
        .where('id', '=', conv.id)
        .execute();
    } else {
      const scaledFactor = scaleQtyByFactor(
        String(conv.conversion_factor_to_base),
        factor,
      );
      await trx.db
        .updateTable('product_unit_conversions')
        .set({
          conversion_factor_to_base: scaledFactor.toDecimalString(),
          updated_at: now,
        })
        .where('tenant_id', '=', trx.tenantId)
        .where('id', '=', conv.id)
        .execute();
    }
  }

  const nextPurchaseCost = divideMoneyByFactor(
    String(product.purchase_cost),
    factor,
    baseCurrency,
  ).toDecimalString();
  const nextSellingPrice = divideMoneyByFactor(
    String(product.selling_price),
    factor,
    baseCurrency,
  ).toDecimalString();
  const nextReorderPoint = scaleQtyByFactor(
    String(product.reorder_point),
    factor,
  ).toDecimalString();
  const nextReorderQty = scaleQtyByFactor(
    String(product.reorder_qty),
    factor,
  ).toDecimalString();

  const currentAllowed = parseAllowedSellingUomsJson(
    product.allowed_selling_uoms,
    oldBaseUom,
  );
  const nextAllowed = Array.from(
    new Set([
      targetBaseUom,
      ...currentAllowed.map((u) => (u === oldBaseUom ? targetBaseUom : u)),
    ]),
  );

  await trx.db
    .updateTable('products')
    .set({
      base_uom: targetBaseUom,
      measurement_category:
        input.targetMeasurementCategory !== undefined
          ? input.targetMeasurementCategory
          : product.measurement_category,
      purchase_uom:
        product.purchase_uom === oldBaseUom ? targetBaseUom : product.purchase_uom,
      price_uom:
        product.price_uom === oldBaseUom ? targetBaseUom : product.price_uom,
      allowed_selling_uoms: JSON.stringify(nextAllowed),
      purchase_cost: nextPurchaseCost,
      selling_price: nextSellingPrice,
      reorder_point: nextReorderPoint,
      reorder_qty: nextReorderQty,
      sync_version: Number(product.sync_version) + 1,
      updated_at: now,
    })
    .where('tenant_id', '=', trx.tenantId)
    .where('id', '=', productId)
    .execute();

  await appendAuditLog(trx, {
    action: 'CAT_PRODUCT_UOM_CORRECTED',
    resourceType: 'PRODUCT',
    resourceId: productId,
    metadata: {
      oldBaseUom,
      targetBaseUom,
      conversionFactorFromOldToNew: factor.toDecimalString(),
      rebasedBalancesCount: balances.length,
      rebasedBatchesCount: batches.length,
      rebasedCostLayersCount: costLayers.length,
      previousTotalValuation: previousTotalValuation.toDecimalString(),
      newTotalValuation: newTotalValuation.toDecimalString(),
      reason: input.reason,
    },
  });

  const updatedProduct = await getProductById(trx, productId);
  return {
    product: updatedProduct,
    rebasedBalancesCount: balances.length,
    rebasedBatchesCount: batches.length,
    rebasedCostLayersCount: costLayers.length,
    previousTotalValuation: previousTotalValuation.toDecimalString(),
    newTotalValuation: newTotalValuation.toDecimalString(),
    auditTrailEntryCount: 1,
  };
}
