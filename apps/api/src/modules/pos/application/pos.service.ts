import {
  type ClosePosShiftRequest,
  type CreatePosRegisterRequest,
  type CreatePosSaleRequest,
  type CreatePosShiftAdjustmentRequest,
  type LineEntrySource,
  type ListPosRegistersQuery,
  type ListPosShiftsQuery,
  type ListSalesQuery,
  type MeasurementCategory,
  type OpenPosShiftRequest,
  type PosProductItemResponse,
  type PosProductSearchQuery,
  type PosRegisterSummaryResponse,
  type PosShiftResponse,
  type ProductQtyMode,
  type ProductUnitConversionResponse,
  type ReceiptResponse,
  type SalesInvoiceResponse,
  type SalesSummaryQuery,
  type SalesSummaryResponse,
  type TrackingMode,
  type UpdatePosRegisterRequest,
  type ValuationMethod,
  type VoidSaleRequest,
} from '@nexstock/contracts';
import { sql } from 'kysely';
import {
  Money,
  Quantity,
  UomConversionError,
  calculateLinePricingAndTax,
  computeProportionateUnitPriceAndTotal,
  convertQuantityBetweenUoms,
  resolveEffectiveBatchPrice,
  validateDiscountAgainstPolicy,
} from '@nexstock/domain-core';
import {
  assertAuthorized,
  resolveMemberAuthorizationContext,
} from '../../iam/index.js';
import {
  type DeferredStockMovementBatch,
  type PreloadedSerialSnapshot,
  postStockMovement,
} from '../../inv/index.js';
import {
  AppError,
  type TenantTransactionContext,
  appendAuditLog,
  appendAuditLogBatch,
  enqueueOutboxEvent,
  enqueueOutboxEventBatch,
  generateUuidV7,
  realtimeEventHub,
} from '../../shared/index.js';
import {
  assertFeatureEntitlement,
  assertSubscriptionEntitlement,
} from '../../sub/index.js';
import { formatReceiptData } from '../domain/receipt-formatter.js';

interface BranchReceiptMeta {
  readonly shopDisplayName: string | null;
  readonly legalName: string;
  readonly branchCode: string;
  readonly branchName: string;
  readonly branchAddress: string | null;
  readonly branchPhone: string | null;
  readonly branchCity: string | null;
  readonly branchEmail: string | null;
}

async function loadBranchesReceiptContactMap(
  trx: TenantTransactionContext,
  branchIds: readonly string[],
): Promise<Map<string, BranchReceiptMeta>> {
  const uniqueIds = Array.from(new Set(branchIds.filter(Boolean)));
  const result = new Map<string, BranchReceiptMeta>();
  if (uniqueIds.length === 0) return result;

  const [tenantRow, branchRows, metaLogs] = await Promise.all([
    trx.db
      .selectFrom('tenants')
      .select(['legal_name', 'shop_display_name'])
      .where('id', '=', trx.tenantId)
      .executeTakeFirst(),
    trx.db
      .selectFrom('branches')
      .select(['id', 'code', 'name'])
      .where('tenant_id', '=', trx.tenantId)
      .where('id', 'in', uniqueIds)
      .execute(),
    trx.db
      .selectFrom('audit_logs')
      .select(['resource_id', 'metadata_json'])
      .where('tenant_id', '=', trx.tenantId)
      .where('resource_type', '=', 'BRANCH')
      .where('resource_id', 'in', uniqueIds)
      .orderBy('created_at', 'asc')
      .execute(),
  ]);

  const contactMap = new Map<
    string,
    { address: string | null; phone: string | null; city: string | null; email: string | null }
  >();
  for (const log of metaLogs) {
    const cur = contactMap.get(log.resource_id) ?? {
      address: null,
      phone: null,
      city: null,
      email: null,
    };
    const meta = (log.metadata_json ?? {}) as Record<string, unknown>;
    if ('address' in meta) {
      cur.address =
        typeof meta.address === 'string' && meta.address.trim()
          ? meta.address.trim()
          : null;
    }
    if ('phone' in meta) {
      cur.phone =
        typeof meta.phone === 'string' && meta.phone.trim()
          ? meta.phone.trim()
          : null;
    }
    if ('city' in meta) {
      cur.city =
        typeof meta.city === 'string' && meta.city.trim()
          ? meta.city.trim()
          : null;
    }
    if ('email' in meta) {
      cur.email =
        typeof meta.email === 'string' && meta.email.trim()
          ? meta.email.trim()
          : null;
    }
    contactMap.set(log.resource_id, cur);
  }

  for (const br of branchRows) {
    const contact = contactMap.get(br.id);
    result.set(br.id, {
      shopDisplayName: tenantRow?.shop_display_name ?? null,
      legalName: tenantRow?.legal_name ?? 'NexStock Organization',
      branchCode: br.code,
      branchName: br.name,
      branchAddress: contact?.address ?? null,
      branchPhone: contact?.phone ?? null,
      branchCity: contact?.city ?? null,
      branchEmail: contact?.email ?? null,
    });
  }

  return result;
}

// ============================================================================
// 1. POS REGISTERS
// ============================================================================

export async function listAuthorizedRegisters(
  trx: TenantTransactionContext,
  query: ListPosRegistersQuery,
): Promise<PosRegisterSummaryResponse[]> {
  const authCtx = await assertAuthorized(trx, {
    permission: 'pos:register:read',
    branchId: query.branchId,
  });

  if (!authCtx.allLocationsAccess && authCtx.allowedBranchIds.size === 0) {
    return [];
  }

  let dbQuery = trx.db
    .selectFrom('pos_registers')
    .leftJoin('branches', (join) =>
      join
        .onRef('branches.tenant_id', '=', 'pos_registers.tenant_id')
        .onRef('branches.id', '=', 'pos_registers.branch_id'),
    )
    .leftJoin('warehouses', (join) =>
      join
        .onRef('warehouses.tenant_id', '=', 'pos_registers.tenant_id')
        .onRef('warehouses.id', '=', 'pos_registers.warehouse_id'),
    )
    .select([
      'pos_registers.id as id',
      'pos_registers.branch_id as branch_id',
      'branches.code as branch_code',
      'branches.name as branch_name',
      'pos_registers.warehouse_id as warehouse_id',
      'warehouses.name as warehouse_name',
      'pos_registers.code as code',
      'pos_registers.name as name',
      'pos_registers.is_active as is_active',
    ])
    .where('pos_registers.tenant_id', '=', trx.tenantId);

  if (!authCtx.allLocationsAccess) {
    dbQuery = dbQuery.where(
      'pos_registers.branch_id',
      'in',
      [...authCtx.allowedBranchIds],
    );
  }

  if (query.branchId) {
    dbQuery = dbQuery.where('pos_registers.branch_id', '=', query.branchId);
  }

  const rows = await dbQuery.orderBy('pos_registers.code', 'asc').execute();

  return rows.map((r) => ({
    id: r.id,
    branchId: r.branch_id,
    branchCode: r.branch_code ?? null,
    branchName: r.branch_name ?? null,
    warehouseId: r.warehouse_id,
    warehouseName: r.warehouse_name ?? null,
    code: r.code,
    name: r.name,
    isActive: r.is_active,
  }));
}

export async function ensureDefaultPosRegisterForBranch(
  trx: TenantTransactionContext,
  branchId: string,
): Promise<PosRegisterSummaryResponse> {
  await assertAuthorized(trx, {
    permission: 'org:register:manage',
    branchId,
  });

  const existing = await trx.db
    .selectFrom('pos_registers')
    .leftJoin('branches', (join) =>
      join
        .onRef('branches.tenant_id', '=', 'pos_registers.tenant_id')
        .onRef('branches.id', '=', 'pos_registers.branch_id'),
    )
    .leftJoin('warehouses', (join) =>
      join
        .onRef('warehouses.tenant_id', '=', 'pos_registers.tenant_id')
        .onRef('warehouses.id', '=', 'pos_registers.warehouse_id'),
    )
    .select([
      'pos_registers.id as id',
      'pos_registers.branch_id as branch_id',
      'branches.code as branch_code',
      'branches.name as branch_name',
      'pos_registers.warehouse_id as warehouse_id',
      'warehouses.name as warehouse_name',
      'pos_registers.code as code',
      'pos_registers.name as name',
      'pos_registers.is_active as is_active',
    ])
    .where('pos_registers.tenant_id', '=', trx.tenantId)
    .where('pos_registers.branch_id', '=', branchId)
    .where('pos_registers.is_active', '=', true)
    .orderBy('pos_registers.created_at', 'asc')
    .executeTakeFirst();

  if (existing) {
    return {
      id: existing.id,
      branchId: existing.branch_id,
      branchCode: existing.branch_code ?? null,
      branchName: existing.branch_name ?? null,
      warehouseId: existing.warehouse_id,
      warehouseName: existing.warehouse_name ?? null,
      code: existing.code,
      name: existing.name,
      isActive: existing.is_active,
    };
  }

  const branch = await trx.db
    .selectFrom('branches')
    .select(['id', 'code', 'name', 'default_warehouse_id', 'is_active'])
    .where('tenant_id', '=', trx.tenantId)
    .where('id', '=', branchId)
    .executeTakeFirst();

  if (!branch) {
    throw new AppError({
      statusCode: 404,
      errorCode: 'ORG_BRANCH_NOT_FOUND',
      title: 'Branch Not Found',
      detail: `Branch "${branchId}" does not exist.`,
    });
  }

  if (!branch.is_active) {
    throw new AppError({
      statusCode: 409,
      errorCode: 'ERR_CONFLICT',
      title: 'Branch Archived',
      detail: `Archived branch "${branch.name}" cannot open or create POS registers.`,
    });
  }

  let baseCode = `REG-${branch.code.trim().toUpperCase().slice(0, 16)}-01`;
  const clash = await trx.db
    .selectFrom('pos_registers')
    .select(['id'])
    .where('tenant_id', '=', trx.tenantId)
    .where('code', '=', baseCode)
    .executeTakeFirst();
  if (clash) {
    baseCode = `REG-${generateUuidV7().slice(-6).toUpperCase()}`;
  }

  const created = await createPosRegister(trx, {
    branchId,
    ...(branch.default_warehouse_id
      ? { warehouseId: branch.default_warehouse_id }
      : {}),
    code: baseCode,
    name: `${branch.name} Counter 1`,
    isActive: true,
  });

  return {
    ...created,
    branchCode: branch.code,
    branchName: branch.name,
  };
}

export async function createPosRegister(
  trx: TenantTransactionContext,
  input: CreatePosRegisterRequest,
): Promise<PosRegisterSummaryResponse> {
  await assertAuthorized(trx, {
    permission: 'org:register:manage',
    branchId: input.branchId,
  });

  await assertSubscriptionEntitlement(trx, {
    requireWriteAccess: true,
    quotaCheck: { resource: 'REGISTER' },
  });

  const normalizedCode = input.code.trim().toUpperCase();
  const duplicate = await trx.db
    .selectFrom('pos_registers')
    .select(['id'])
    .where('tenant_id', '=', trx.tenantId)
    .where('code', '=', normalizedCode)
    .executeTakeFirst();

  if (duplicate) {
    throw new AppError({
      statusCode: 409,
      errorCode: 'POS_REGISTER_CODE_EXISTS',
      title: 'Register Code Already Exists',
      detail: `A POS register with code "${normalizedCode}" already exists in this organization.`,
    });
  }

  const branch = await trx.db
    .selectFrom('branches')
    .select(['id', 'default_warehouse_id'])
    .where('tenant_id', '=', trx.tenantId)
    .where('id', '=', input.branchId)
    .executeTakeFirst();

  if (!branch) {
    throw new AppError({
      statusCode: 404,
      errorCode: 'ORG_BRANCH_NOT_FOUND',
      title: 'Branch Not Found',
      detail: `Branch "${input.branchId}" does not exist.`,
    });
  }

  const warehouseId = input.warehouseId ?? branch.default_warehouse_id;
  if (!warehouseId) {
    throw new AppError({
      statusCode: 400,
      errorCode: 'ERR_VALIDATION_FAILED',
      title: 'Warehouse Required',
      detail: 'An assigned warehouse is required for POS register inventory deduction.',
    });
  }

  const newId = generateUuidV7();
  const inserted = await trx.db
    .insertInto('pos_registers')
    .values({
      id: newId,
      tenant_id: trx.tenantId,
      branch_id: input.branchId,
      warehouse_id: warehouseId,
      code: normalizedCode,
      name: input.name.trim(),
      is_active: input.isActive ?? true,
      created_at: new Date(),
    })
    .returningAll()
    .executeTakeFirstOrThrow();

  await appendAuditLog(trx, {
    action: 'pos:register:create',
    resourceType: 'pos_registers',
    resourceId: newId,
    metadata: {
      code: inserted.code,
      name: inserted.name,
      branchId: inserted.branch_id,
      warehouseId: inserted.warehouse_id,
    },
  });

  return {
    id: inserted.id,
    branchId: inserted.branch_id,
    warehouseId: inserted.warehouse_id,
    code: inserted.code,
    name: inserted.name,
    isActive: inserted.is_active,
  };
}

// ============================================================================
// 2. POS SHIFTS / CASHIER SESSIONS
// ============================================================================

export async function openPosShift(
  trx: TenantTransactionContext,
  input: OpenPosShiftRequest,
): Promise<PosShiftResponse> {
  const register = await trx.db
    .selectFrom('pos_registers')
    .select(['id', 'branch_id', 'warehouse_id', 'code', 'name', 'is_active'])
    .where('tenant_id', '=', trx.tenantId)
    .where('id', '=', input.registerId)
    .executeTakeFirst();

  if (!register) {
    throw new AppError({
      statusCode: 404,
      errorCode: 'POS_REGISTER_NOT_FOUND',
      title: 'POS Register Not Found',
      detail: `POS Register "${input.registerId}" was not found in tenant "${trx.tenantId}".`,
    });
  }

  if (!register.is_active) {
    throw new AppError({
      statusCode: 409,
      errorCode: 'POS_REGISTER_INACTIVE',
      title: 'POS Register Inactive',
      detail: `POS Register "${register.code}" is disabled.`,
    });
  }

  await assertAuthorized(trx, {
    permission: 'pos:shift:open',
    branchId: register.branch_id,
    warehouseId: register.warehouse_id,
  });

  await assertSubscriptionEntitlement(trx, { requireWriteAccess: true });

  // Check if an OPEN shift already exists for this register
  const existingShift = await trx.db
    .selectFrom('pos_shifts')
    .select(['id'])
    .where('tenant_id', '=', trx.tenantId)
    .where('register_id', '=', input.registerId)
    .where('status', '=', 'OPEN')
    .executeTakeFirst();

  if (existingShift) {
    throw new AppError({
      statusCode: 409,
      errorCode: 'POS_SHIFT_ALREADY_OPEN',
      title: 'Active Shift Already Open',
      detail: `An active cashier shift is already open for register "${register.code}". Close it before opening a new one.`,
    });
  }

  // Check if caller already has an active OPEN shift on ANY register in this tenant
  const userActiveShift = await trx.db
    .selectFrom('pos_shifts')
    .innerJoin('pos_registers', 'pos_registers.id', 'pos_shifts.register_id')
    .select(['pos_shifts.id', 'pos_registers.code as register_code'])
    .where('pos_shifts.tenant_id', '=', trx.tenantId)
    .where('pos_shifts.opened_by_user_id', '=', trx.userId)
    .where('pos_shifts.status', '=', 'OPEN')
    .executeTakeFirst();

  if (userActiveShift) {
    throw new AppError({
      statusCode: 409,
      errorCode: 'POS_CASHIER_SHIFT_ALREADY_OPEN',
      title: 'Active Shift Already Open',
      detail: `You already have an active shift open on register "${userActiveShift.register_code}". Close it before opening a new shift.`,
    });
  }

  const tenant = await trx.db
    .selectFrom('tenants')
    .select(['base_currency'])
    .where('id', '=', trx.tenantId)
    .executeTakeFirstOrThrow();

  const openingFloatMoney = Money.fromDecimalString(
    input.openingCashFloat,
    tenant.base_currency,
  );
  if (openingFloatMoney.isNegative()) {
    throw new AppError({
      statusCode: 400,
      errorCode: 'ERR_VALIDATION_FAILED',
      title: 'Negative Opening Float Forbidden',
      detail: 'Opening cash float cannot be negative.',
    });
  }

  const shiftId = generateUuidV7();
  const shiftRow = await trx.db
    .insertInto('pos_shifts')
    .values({
      id: shiftId,
      tenant_id: trx.tenantId,
      branch_id: register.branch_id,
      register_id: register.id,
      opened_by_user_id: trx.userId,
      closed_by_user_id: null,
      currency_code: tenant.base_currency,
      opening_cash_float: openingFloatMoney.toDecimalString(),
      expected_closing_cash: openingFloatMoney.toDecimalString(),
      counted_closing_cash: null,
      cash_variance: null,
      status: 'OPEN',
      notes: input.notes?.trim() || null,
      metadata_json: JSON.stringify({ traceId: trx.tenantContext.traceId }),
    })
    .returningAll()
    .executeTakeFirstOrThrow();

  await appendAuditLog(trx, {
    action: 'pos:shift:open',
    resourceType: 'pos_shifts',
    resourceId: shiftId,
    metadata: {
      registerId: register.id,
      openingCashFloat: openingFloatMoney.toDecimalString(),
    },
  });

  const openerUser = await trx.db
    .selectFrom('users')
    .select(['full_name', 'email'])
    .where('id', '=', shiftRow.opened_by_user_id)
    .executeTakeFirst();

  return {
    id: shiftRow.id,
    branchId: shiftRow.branch_id,
    registerId: shiftRow.register_id,
    openedByUserId: shiftRow.opened_by_user_id,
    openedByUserName: openerUser?.full_name ?? openerUser?.email ?? 'Unknown Cashier',
    closedByUserId: shiftRow.closed_by_user_id,
    closedByUserName: null,
    currencyCode: shiftRow.currency_code,
    openingCashFloat: Money.fromDecimalString(
      shiftRow.opening_cash_float,
      shiftRow.currency_code,
    ).toDecimalString(),
    cashSales: Money.zero(shiftRow.currency_code).toDecimalString(),
    cashIn: Money.zero(shiftRow.currency_code).toDecimalString(),
    cashOut: Money.zero(shiftRow.currency_code).toDecimalString(),
    cashRefunds: Money.zero(shiftRow.currency_code).toDecimalString(),
    expectedClosingCash: Money.fromDecimalString(
      shiftRow.expected_closing_cash,
      shiftRow.currency_code,
    ).toDecimalString(),
    countedClosingCash: shiftRow.counted_closing_cash
      ? Money.fromDecimalString(
          shiftRow.counted_closing_cash,
          shiftRow.currency_code,
        ).toDecimalString()
      : null,
    cashVariance: shiftRow.cash_variance
      ? Money.fromDecimalString(
          shiftRow.cash_variance,
          shiftRow.currency_code,
        ).toDecimalString()
      : null,
    status: shiftRow.status,
    openedAt: (shiftRow.opened_at instanceof Date ? shiftRow.opened_at : new Date(shiftRow.opened_at)).toISOString(),
    closedAt: shiftRow.closed_at
      ? (shiftRow.closed_at instanceof Date ? shiftRow.closed_at : new Date(shiftRow.closed_at)).toISOString()
      : null,
    notes: shiftRow.notes,
    isOwnShift: true,
    openedByOtherCashier: false,
    adminOverride: false,
    overrideReason: null,
  };
}

// Authoritative Shift Reconciliation (BUG-013)
export interface ShiftReconciliationResult {
  readonly openingCashFloat: string;
  readonly cashSales: string;
  readonly cashIn: string;
  readonly cashOut: string;
  readonly cashRefunds: string;
  readonly expectedClosingCash: string;
  readonly countedClosingCash: string | null;
  readonly cashVariance: string | null;
}

export async function calculateShiftReconciliation(
  trx: TenantTransactionContext,
  shift: {
    readonly id: string;
    readonly branch_id: string;
    readonly register_id: string;
    readonly currency_code: string;
    readonly opening_cash_float: string;
    readonly counted_closing_cash?: string | null;
    readonly status: string;
  },
): Promise<ShiftReconciliationResult> {
  const currency = shift.currency_code;
  const openingFloatMoney = Money.fromDecimalString(
    shift.opening_cash_float,
    currency,
  );

  // 1. Authoritative Cash Sales Query:
  // Must match tenant, branch, register, and shift.
  // Must strictly exclude VOIDED, DRAFT, CANCELLED sales (status === 'COMPLETED').
  // Must strictly exclude non-cash payments (payment_method === 'CASH') and non-completed payments.
  const cashPayments = await trx.db
    .selectFrom('sales_payments')
    .innerJoin('sales_invoices', (join) =>
      join
        .onRef('sales_payments.tenant_id', '=', 'sales_invoices.tenant_id')
        .onRef('sales_payments.invoice_id', '=', 'sales_invoices.id'),
    )
    .select([
      'sales_payments.id as payment_id',
      'sales_payments.amount',
      'sales_payments.change_amount',
    ])
    .where('sales_invoices.tenant_id', '=', trx.tenantId)
    .where('sales_invoices.branch_id', '=', shift.branch_id)
    .where('sales_invoices.register_id', '=', shift.register_id)
    .where('sales_invoices.shift_id', '=', shift.id)
    .where('sales_invoices.status', '=', 'COMPLETED')
    .where('sales_payments.payment_method', '=', 'CASH')
    .where('sales_payments.status', '=', 'COMPLETED')
    .execute();

  let cashSalesMoney = Money.zero(currency);
  for (const cp of cashPayments) {
    cashSalesMoney = cashSalesMoney.add(
      Money.fromDecimalString(cp.amount, currency),
    );
  }

  // 2. Authoritative Cash Adjustments Query (Cash In, Cash Out, Cash Refunds)
  let cashInMoney = Money.zero(currency);
  let cashOutMoney = Money.zero(currency);
  let cashRefundsMoney = Money.zero(currency);

  try {
    const adjustments = await trx.db
      .selectFrom('pos_cash_adjustments')
      .select(['adjustment_type', 'amount'])
      .where('tenant_id', '=', trx.tenantId)
      .where('branch_id', '=', shift.branch_id)
      .where('register_id', '=', shift.register_id)
      .where('shift_id', '=', shift.id)
      .execute();

    for (const adj of adjustments) {
      const amt = Money.fromDecimalString(adj.amount, currency);
      if (adj.adjustment_type === 'CASH_IN') {
        cashInMoney = cashInMoney.add(amt);
      } else if (adj.adjustment_type === 'CASH_OUT') {
        cashOutMoney = cashOutMoney.add(amt);
      } else if (adj.adjustment_type === 'CASH_REFUND') {
        cashRefundsMoney = cashRefundsMoney.add(amt);
      }
    }
  } catch {
    // Gracefully handle if pos_cash_adjustments table is not yet provisioned in target environment
  }

  // 3. Expected Drawer Cash Formula:
  // Expected Drawer Cash = Opening Float + Cash Sales + Cash In - Cash Out - Cash Refunds
  const expectedClosingCashMoney = openingFloatMoney
    .add(cashSalesMoney)
    .add(cashInMoney)
    .subtract(cashOutMoney)
    .subtract(cashRefundsMoney);

  // 4. Counted Cash & Variance
  let countedClosingCash: string | null = null;
  let cashVariance: string | null = null;

  if (shift.counted_closing_cash != null) {
    const countedMoney = Money.fromDecimalString(
      shift.counted_closing_cash,
      currency,
    );
    countedClosingCash = countedMoney.toDecimalString();
    cashVariance = countedMoney
      .subtract(expectedClosingCashMoney)
      .toDecimalString();
  }

  return {
    openingCashFloat: openingFloatMoney.toDecimalString(),
    cashSales: cashSalesMoney.toDecimalString(),
    cashIn: cashInMoney.toDecimalString(),
    cashOut: cashOutMoney.toDecimalString(),
    cashRefunds: cashRefundsMoney.toDecimalString(),
    expectedClosingCash: expectedClosingCashMoney.toDecimalString(),
    countedClosingCash,
    cashVariance,
  };
}

export async function closePosShift(
  trx: TenantTransactionContext,
  shiftId: string,
  input: ClosePosShiftRequest,
): Promise<PosShiftResponse> {
  const shift = await trx.db
    .selectFrom('pos_shifts')
    .selectAll()
    .where('tenant_id', '=', trx.tenantId)
    .where('id', '=', shiftId)
    .forUpdate()
    .executeTakeFirst();

  if (!shift) {
    throw new AppError({
      statusCode: 404,
      errorCode: 'POS_SHIFT_NOT_FOUND',
      title: 'Shift Not Found',
      detail: `POS Shift "${shiftId}" was not found in tenant "${trx.tenantId}".`,
    });
  }

  if (shift.status === 'CLOSED') {
    throw new AppError({
      statusCode: 409,
      errorCode: 'POS_SHIFT_ALREADY_CLOSED',
      title: 'Shift Already Closed',
      detail: `POS Shift "${shiftId}" is already closed.`,
    });
  }

  await assertAuthorized(trx, {
    permission: 'pos:shift:close',
    branchId: shift.branch_id,
  });

  // Shift ownership enforcement:
  // Only the cashier who opened the shift or an authorized manager/admin may close it.
  // Shift ownership enforcement:
  // Only the cashier who opened the shift or an authorized manager/admin may close it.
  const isAdminOverride = shift.opened_by_user_id !== trx.userId;
  let overrideReason: string | undefined = undefined;

  if (isAdminOverride) {
    const authCtx = await resolveMemberAuthorizationContext(trx);
    const isManagerOrAdmin =
      authCtx.roleCodes.includes('TENANT_OWNER') ||
      authCtx.roleCodes.includes('ORG_ADMIN') ||
      authCtx.roleCodes.includes('BRANCH_MANAGER') ||
      authCtx.permissions.has('org:branch:manage') ||
      authCtx.permissions.has('iam:member:manage');

    if (!isManagerOrAdmin) {
      throw new AppError({
        statusCode: 403,
        errorCode: 'POS_SHIFT_CLOSE_UNAUTHORIZED',
        title: 'Unauthorized to Close Shift',
        detail:
          'Only the cashier who opened this shift or an authorized manager may close it.',
      });
    }

    const effectiveReason =
      input.overrideReason?.trim() ||
      (input.notes && input.notes.trim().length >= 3 ? input.notes.trim() : undefined);

    if (!effectiveReason || effectiveReason.length < 3) {
      throw new AppError({
        statusCode: 400,
        errorCode: 'ERR_VALIDATION_FAILED',
        title: 'Override Reason Required',
        detail:
          'A valid override reason (at least 3 characters) is mandatory when closing another cashier\'s shift.',
      });
    }
    overrideReason = effectiveReason;
  }

  await assertSubscriptionEntitlement(trx, { requireWriteAccess: true });

  const recon = await calculateShiftReconciliation(trx, {
    ...shift,
    counted_closing_cash: input.countedClosingCash,
  });

  const metadata = (shift.metadata_json && typeof shift.metadata_json === 'object')
    ? { ...(shift.metadata_json as Record<string, unknown>) }
    : {};

  if (isAdminOverride) {
    metadata.adminOverride = true;
    metadata.overrideReason = overrideReason;
    metadata.closedByUserId = trx.userId;
  }

  const finalNotes = isAdminOverride && overrideReason
    ? (input.notes?.trim() ? `${input.notes.trim()} (Override: ${overrideReason})` : `Admin Override: ${overrideReason}`)
    : (input.notes?.trim() ?? shift.notes);

  const updatedShift = await trx.db
    .updateTable('pos_shifts')
    .set({
      status: 'CLOSED',
      closed_by_user_id: trx.userId,
      closed_at: new Date(),
      expected_closing_cash: recon.expectedClosingCash,
      counted_closing_cash: recon.countedClosingCash,
      cash_variance: recon.cashVariance,
      notes: finalNotes,
      metadata_json: JSON.stringify(metadata),
    })
    .where('tenant_id', '=', trx.tenantId)
    .where('id', '=', shiftId)
    .returningAll()
    .executeTakeFirstOrThrow();

  await appendAuditLog(trx, {
    action: 'pos:shift:close',
    resourceType: 'pos_shifts',
    resourceId: shiftId,
    metadata: {
      expectedClosingCash: recon.expectedClosingCash,
      countedClosingCash: recon.countedClosingCash,
      variance: recon.cashVariance,
      adminOverride: isAdminOverride,
      overrideReason: overrideReason ?? null,
      closedByUserId: trx.userId,
      openedByUserId: shift.opened_by_user_id,
    },
  });

  await enqueueOutboxEvent(trx, {
    eventType: 'PosShiftClosedEvent',
    aggregateType: 'pos_shifts',
    aggregateId: shiftId,
    payload: {
      shiftId,
      registerId: shift.register_id,
      expectedClosingCash: recon.expectedClosingCash,
      countedClosingCash: recon.countedClosingCash,
      cashVariance: recon.cashVariance,
      adminOverride: isAdminOverride,
    },
  });

  const [openerUser, closerUser] = await Promise.all([
    trx.db
      .selectFrom('users')
      .select(['full_name', 'email'])
      .where('id', '=', updatedShift.opened_by_user_id)
      .executeTakeFirst(),
    trx.db
      .selectFrom('users')
      .select(['full_name', 'email'])
      .where('id', '=', trx.userId)
      .executeTakeFirst(),
  ]);

  return {
    id: updatedShift.id,
    branchId: updatedShift.branch_id,
    registerId: updatedShift.register_id,
    openedByUserId: updatedShift.opened_by_user_id,
    openedByUserName: openerUser?.full_name ?? openerUser?.email ?? 'Unknown Cashier',
    closedByUserId: updatedShift.closed_by_user_id,
    closedByUserName: closerUser?.full_name ?? closerUser?.email ?? 'Unknown',
    currencyCode: updatedShift.currency_code,
    openingCashFloat: recon.openingCashFloat,
    cashSales: recon.cashSales,
    cashIn: recon.cashIn,
    cashOut: recon.cashOut,
    cashRefunds: recon.cashRefunds,
    expectedClosingCash: recon.expectedClosingCash,
    countedClosingCash: recon.countedClosingCash,
    cashVariance: recon.cashVariance,
    status: updatedShift.status,
    openedAt: (updatedShift.opened_at instanceof Date ? updatedShift.opened_at : new Date(updatedShift.opened_at)).toISOString(),
    closedAt: updatedShift.closed_at
      ? (updatedShift.closed_at instanceof Date ? updatedShift.closed_at : new Date(updatedShift.closed_at)).toISOString()
      : null,
    notes: updatedShift.notes,
    isOwnShift: !isAdminOverride,
    openedByOtherCashier: isAdminOverride,
    adminOverride: isAdminOverride,
    overrideReason: overrideReason ?? null,
  };
}

export async function getActivePosShift(
  trx: TenantTransactionContext,
  registerId?: string,
  branchId?: string,
): Promise<PosShiftResponse | null> {
  let shiftRow;

  if (registerId) {
    const register = await trx.db
      .selectFrom('pos_registers')
      .select(['id', 'branch_id', 'warehouse_id', 'code'])
      .where('tenant_id', '=', trx.tenantId)
      .where('id', '=', registerId)
      .executeTakeFirst();

    if (!register) {
      throw new AppError({
        statusCode: 404,
        errorCode: 'POS_REGISTER_NOT_FOUND',
        title: 'POS Register Not Found',
        detail: `POS Register "${registerId}" was not found.`,
      });
    }

    await assertAuthorized(trx, {
      permission: 'pos:register:read',
      branchId: register.branch_id,
      warehouseId: register.warehouse_id,
    });

    shiftRow = await trx.db
      .selectFrom('pos_shifts')
      .selectAll()
      .where('tenant_id', '=', trx.tenantId)
      .where('register_id', '=', registerId)
      .where('status', '=', 'OPEN')
      .executeTakeFirst();
  } else {
    if (branchId) {
      await assertAuthorized(trx, {
        permission: 'pos:register:read',
        branchId,
      });
    }

    // Lookup the calling cashier's active shift (scoped to branchId if specified)
    let fallbackQuery = trx.db
      .selectFrom('pos_shifts')
      .selectAll()
      .where('tenant_id', '=', trx.tenantId)
      .where('opened_by_user_id', '=', trx.userId)
      .where('status', '=', 'OPEN');

    if (branchId) {
      fallbackQuery = fallbackQuery.where('branch_id', '=', branchId);
    }

    shiftRow = await fallbackQuery.executeTakeFirst();

    if (shiftRow) {
      const register = await trx.db
        .selectFrom('pos_registers')
        .select(['id', 'branch_id', 'warehouse_id', 'code'])
        .where('tenant_id', '=', trx.tenantId)
        .where('id', '=', shiftRow.register_id)
        .executeTakeFirst();

      if (register) {
        await assertAuthorized(trx, {
          permission: 'pos:register:read',
          branchId: register.branch_id,
          warehouseId: register.warehouse_id,
        });
      }
    }
  }

  if (!shiftRow) {
    return null;
  }

  const isShiftOwner = shiftRow.opened_by_user_id === trx.userId;
  let canViewFinancials = isShiftOwner;

  if (!isShiftOwner) {
    const authCtx = await resolveMemberAuthorizationContext(trx);
    const isManagerOrAdmin =
      authCtx.roleCodes.includes('TENANT_OWNER') ||
      authCtx.roleCodes.includes('ORG_ADMIN') ||
      authCtx.roleCodes.includes('BRANCH_MANAGER') ||
      authCtx.permissions.has('org:branch:manage') ||
      authCtx.permissions.has('iam:member:manage');
    canViewFinancials = isManagerOrAdmin;
  }

  const [openerUser, closerUser] = await Promise.all([
    trx.db
      .selectFrom('users')
      .select(['full_name', 'email'])
      .where('id', '=', shiftRow.opened_by_user_id)
      .executeTakeFirst(),
    shiftRow.closed_by_user_id
      ? trx.db
          .selectFrom('users')
          .select(['full_name', 'email'])
          .where('id', '=', shiftRow.closed_by_user_id)
          .executeTakeFirst()
      : null,
  ]);

  const recon = canViewFinancials
    ? await calculateShiftReconciliation(trx, shiftRow)
    : {
        openingCashFloat: '0.00',
        cashSales: '0.00',
        cashIn: '0.00',
        cashOut: '0.00',
        cashRefunds: '0.00',
        expectedClosingCash: '0.00',
        countedClosingCash: null,
        cashVariance: null,
      };

  const meta = (shiftRow.metadata_json && typeof shiftRow.metadata_json === 'object')
    ? (shiftRow.metadata_json as Record<string, unknown>)
    : {};

  return {
    id: shiftRow.id,
    branchId: shiftRow.branch_id,
    registerId: shiftRow.register_id,
    openedByUserId: shiftRow.opened_by_user_id,
    openedByUserName: openerUser?.full_name ?? openerUser?.email ?? 'Unknown Cashier',
    closedByUserId: shiftRow.closed_by_user_id,
    closedByUserName: closerUser?.full_name ?? closerUser?.email ?? null,
    currencyCode: shiftRow.currency_code,
    openingCashFloat: recon.openingCashFloat,
    cashSales: recon.cashSales,
    cashIn: recon.cashIn,
    cashOut: recon.cashOut,
    cashRefunds: recon.cashRefunds,
    expectedClosingCash: recon.expectedClosingCash,
    countedClosingCash: recon.countedClosingCash,
    cashVariance: recon.cashVariance,
    status: shiftRow.status,
    openedAt: (shiftRow.opened_at instanceof Date ? shiftRow.opened_at : new Date(shiftRow.opened_at)).toISOString(),
    closedAt: shiftRow.closed_at
      ? (shiftRow.closed_at instanceof Date ? shiftRow.closed_at : new Date(shiftRow.closed_at)).toISOString()
      : null,
    notes: shiftRow.notes,
    isOwnShift: isShiftOwner,
    openedByOtherCashier: !isShiftOwner,
    adminOverride: Boolean(meta.adminOverride),
    overrideReason: (meta.overrideReason as string) ?? null,
  };
}

export async function listPosShifts(
  trx: TenantTransactionContext,
  query: ListPosShiftsQuery,
): Promise<PosShiftResponse[]> {
  const authCtx = await assertAuthorized(trx, {
    permission: 'pos:register:read',
    ...(query.branchId ? { branchId: query.branchId } : {}),
  });

  if (!authCtx.allLocationsAccess && authCtx.allowedBranchIds.size === 0) {
    return [];
  }

  const isManagerOrAdmin =
    authCtx.roleCodes.includes('TENANT_OWNER') ||
    authCtx.roleCodes.includes('ORG_ADMIN') ||
    authCtx.roleCodes.includes('BRANCH_MANAGER') ||
    authCtx.permissions.has('org:branch:manage') ||
    authCtx.permissions.has('iam:member:manage');

  let baseQuery = trx.db
    .selectFrom('pos_shifts')
    .leftJoin('users as opener', 'opener.id', 'pos_shifts.opened_by_user_id')
    .leftJoin('users as closer', 'closer.id', 'pos_shifts.closed_by_user_id')
    .select([
      'pos_shifts.id',
      'pos_shifts.branch_id',
      'pos_shifts.register_id',
      'pos_shifts.opened_by_user_id',
      'pos_shifts.closed_by_user_id',
      'pos_shifts.currency_code',
      'pos_shifts.opening_cash_float',
      'pos_shifts.expected_closing_cash',
      'pos_shifts.counted_closing_cash',
      'pos_shifts.cash_variance',
      'pos_shifts.status',
      'pos_shifts.opened_at',
      'pos_shifts.closed_at',
      'pos_shifts.notes',
      'pos_shifts.metadata_json',
      'opener.full_name as opener_name',
      'opener.email as opener_email',
      'closer.full_name as closer_name',
      'closer.email as closer_email',
    ])
    .where('pos_shifts.tenant_id', '=', trx.tenantId);

  if (!authCtx.allLocationsAccess) {
    baseQuery = baseQuery.where(
      'pos_shifts.branch_id',
      'in',
      [...authCtx.allowedBranchIds],
    );
  }

  if (query.branchId) {
    baseQuery = baseQuery.where('pos_shifts.branch_id', '=', query.branchId);
  }

  if (!isManagerOrAdmin) {
    baseQuery = baseQuery.where('pos_shifts.opened_by_user_id', '=', trx.userId);
  }

  if (query.registerId) {
    baseQuery = baseQuery.where('pos_shifts.register_id', '=', query.registerId);
  }

  if (query.status && query.status !== 'ALL') {
    baseQuery = baseQuery.where('pos_shifts.status', '=', query.status);
  }

  const limit = Number(query.limit ?? 50);
  baseQuery = baseQuery.orderBy('pos_shifts.opened_at', 'desc').limit(limit);

  if (query.offset !== undefined && query.offset !== null) {
    baseQuery = baseQuery.offset(Number(query.offset));
  }

  const rows = await baseQuery.execute();

  const liveReconByShiftId = new Map<
    string,
    Awaited<ReturnType<typeof calculateShiftReconciliation>>
  >();
  const openRows = rows.filter((r) => r.status === 'OPEN');
  if (openRows.length > 0) {
    const reconResults = await Promise.all(
      openRows.map(async (r) => ({
        id: r.id,
        recon: await calculateShiftReconciliation(trx, r),
      })),
    );
    for (const item of reconResults) {
      liveReconByShiftId.set(item.id, item.recon);
    }
  }

  return rows.map((row) => {
    const isShiftOwner = row.opened_by_user_id === trx.userId;
    const meta = (row.metadata_json && typeof row.metadata_json === 'object')
      ? (row.metadata_json as Record<string, unknown>)
      : {};
    const liveRecon = liveReconByShiftId.get(row.id);

    return {
      id: row.id,
      branchId: row.branch_id,
      registerId: row.register_id,
      openedByUserId: row.opened_by_user_id,
      openedByUserName: row.opener_name ?? row.opener_email ?? 'Unknown Cashier',
      closedByUserId: row.closed_by_user_id,
      closedByUserName: row.closer_name ?? row.closer_email ?? (row.closed_by_user_id ? 'Unknown' : null),
      currencyCode: row.currency_code,
      openingCashFloat: Money.fromDecimalString(row.opening_cash_float, row.currency_code).toDecimalString(),
      expectedClosingCash: liveRecon
        ? liveRecon.expectedClosingCash
        : Money.fromDecimalString(row.expected_closing_cash, row.currency_code).toDecimalString(),
      countedClosingCash: row.counted_closing_cash
        ? Money.fromDecimalString(row.counted_closing_cash, row.currency_code).toDecimalString()
        : null,
      cashVariance: row.cash_variance
        ? Money.fromDecimalString(row.cash_variance, row.currency_code).toDecimalString()
        : null,
      status: row.status,
      openedAt: (row.opened_at instanceof Date ? row.opened_at : new Date(row.opened_at)).toISOString(),
      closedAt: row.closed_at
        ? (row.closed_at instanceof Date ? row.closed_at : new Date(row.closed_at)).toISOString()
        : null,
      notes: row.notes,
      isOwnShift: isShiftOwner,
      openedByOtherCashier: !isShiftOwner,
      adminOverride: Boolean(meta.adminOverride),
      overrideReason: (meta.overrideReason as string) ?? null,
    };
  });
}

export async function createPosShiftAdjustment(
  trx: TenantTransactionContext,
  shiftId: string,
  input: CreatePosShiftAdjustmentRequest,
): Promise<PosShiftResponse> {
  const shift = await trx.db
    .selectFrom('pos_shifts')
    .selectAll()
    .where('tenant_id', '=', trx.tenantId)
    .where('id', '=', shiftId)
    .forUpdate()
    .executeTakeFirst();

  if (!shift) {
    throw new AppError({
      statusCode: 404,
      errorCode: 'POS_SHIFT_NOT_FOUND',
      title: 'Shift Not Found',
      detail: `POS Shift "${shiftId}" was not found.`,
    });
  }

  if (shift.status !== 'OPEN') {
    throw new AppError({
      statusCode: 409,
      errorCode: 'POS_SHIFT_NOT_OPEN',
      title: 'Shift Not Open',
      detail: `Cannot add cash adjustment to closed shift "${shiftId}".`,
    });
  }

  await assertAuthorized(trx, {
    permission: 'pos:register:read',
    branchId: shift.branch_id,
  });

  // Shift ownership enforcement for cash adjustments:
  if (shift.opened_by_user_id !== trx.userId) {
    const authCtx = await resolveMemberAuthorizationContext(trx);
    const isManagerOrAdmin =
      authCtx.roleCodes.includes('TENANT_OWNER') ||
      authCtx.roleCodes.includes('ORG_ADMIN') ||
      authCtx.roleCodes.includes('BRANCH_MANAGER') ||
      authCtx.permissions.has('org:branch:manage') ||
      authCtx.permissions.has('iam:member:manage');

    if (!isManagerOrAdmin) {
      throw new AppError({
        statusCode: 403,
        errorCode: 'POS_SHIFT_CLOSE_UNAUTHORIZED',
        title: 'Unauthorized Shift Adjustment',
        detail:
          'Only the cashier who opened this shift or an authorized manager may record cash adjustments.',
      });
    }
  }

  await assertSubscriptionEntitlement(trx, { requireWriteAccess: true });

  const amountMoney = Money.fromDecimalString(
    input.amount,
    shift.currency_code,
  );
  if (!amountMoney.isPositive()) {
    throw new AppError({
      statusCode: 400,
      errorCode: 'ERR_VALIDATION_FAILED',
      title: 'Invalid Adjustment Amount',
      detail: 'Cash adjustment amount must be strictly positive.',
    });
  }

  const adjId = generateUuidV7();
  await trx.db
    .insertInto('pos_cash_adjustments')
    .values({
      id: adjId,
      tenant_id: trx.tenantId,
      branch_id: shift.branch_id,
      register_id: shift.register_id,
      shift_id: shift.id,
      adjustment_type: input.type,
      amount: amountMoney.toDecimalString(),
      currency_code: shift.currency_code,
      reason: input.reason.trim(),
      performed_by_user_id: trx.userId,
    })
    .execute();

  await appendAuditLog(trx, {
    action: 'pos:shift:adjustment',
    resourceType: 'pos_cash_adjustments',
    resourceId: adjId,
    metadata: {
      shiftId: shift.id,
      registerId: shift.register_id,
      type: input.type,
      amount: amountMoney.toDecimalString(),
      reason: input.reason.trim(),
    },
  });

  const recon = await calculateShiftReconciliation(trx, shift);

  return {
    id: shift.id,
    branchId: shift.branch_id,
    registerId: shift.register_id,
    openedByUserId: shift.opened_by_user_id,
    closedByUserId: shift.closed_by_user_id,
    currencyCode: shift.currency_code,
    openingCashFloat: recon.openingCashFloat,
    cashSales: recon.cashSales,
    cashIn: recon.cashIn,
    cashOut: recon.cashOut,
    cashRefunds: recon.cashRefunds,
    expectedClosingCash: recon.expectedClosingCash,
    countedClosingCash: recon.countedClosingCash,
    cashVariance: recon.cashVariance,
    status: shift.status,
    openedAt: (shift.opened_at instanceof Date ? shift.opened_at : new Date(shift.opened_at)).toISOString(),
    closedAt: shift.closed_at
      ? (shift.closed_at instanceof Date ? shift.closed_at : new Date(shift.closed_at)).toISOString()
      : null,
    notes: shift.notes,
  };
}

export async function updatePosRegister(
  trx: TenantTransactionContext,
  registerId: string,
  input: UpdatePosRegisterRequest,
): Promise<PosRegisterSummaryResponse> {
  const existing = await trx.db
    .selectFrom('pos_registers')
    .selectAll()
    .where('tenant_id', '=', trx.tenantId)
    .where('id', '=', registerId)
    .executeTakeFirst();

  if (!existing) {
    throw new AppError({
      statusCode: 404,
      errorCode: 'POS_REGISTER_NOT_FOUND',
      title: 'POS Register Not Found',
      detail: `POS Register "${registerId}" was not found.`,
    });
  }

  await assertAuthorized(trx, {
    permission: 'pos:register:read',
    branchId: existing.branch_id,
    warehouseId: existing.warehouse_id,
  });

  const reactivatingRegister = !existing.is_active && input.isActive === true;
  await assertSubscriptionEntitlement(trx, {
    requireWriteAccess: true,
    ...(reactivatingRegister ? { quotaCheck: { resource: 'REGISTER' } } : {}),
  });

  const nextName = input.name !== undefined ? input.name.trim() : existing.name;
  if (!nextName) {
    throw new AppError({
      statusCode: 400,
      errorCode: 'ERR_VALIDATION_FAILED',
      title: 'Invalid Register Name',
      detail: 'Register name cannot be empty.',
    });
  }

  const nextIsActive =
    input.isActive !== undefined ? input.isActive : existing.is_active;

  const updated = await trx.db
    .updateTable('pos_registers')
    .set({
      name: nextName,
      is_active: nextIsActive,
    })
    .where('tenant_id', '=', trx.tenantId)
    .where('id', '=', registerId)
    .returningAll()
    .executeTakeFirstOrThrow();

  await appendAuditLog(trx, {
    action: 'pos:register:update',
    resourceType: 'pos_registers',
    resourceId: registerId,
    metadata: {
      previousName: existing.name,
      nextName: updated.name,
      previousIsActive: existing.is_active,
      nextIsActive: updated.is_active,
    },
  });

  return {
    id: updated.id,
    branchId: updated.branch_id,
    warehouseId: updated.warehouse_id,
    code: updated.code,
    name: updated.name,
    isActive: updated.is_active,
  };
}

// ============================================================================
// 3. PRODUCT DISCOVERY FOR CHECKOUT
// ============================================================================

export async function searchPosProducts(
  trx: TenantTransactionContext,
  query: PosProductSearchQuery,
): Promise<PosProductItemResponse[]> {
  await assertAuthorized(trx, {
    permission: 'pos:sale:create',
    warehouseId: query.warehouseId,
  });

  const limit = Math.min(Math.max(Number(query.limit ?? 25), 1), 100);

  let targetBranchId = query.branchId ?? null;
  const [whRow, tenantRow] = await Promise.all([
    targetBranchId
      ? Promise.resolve(null)
      : trx.db
          .selectFrom('warehouses')
          .select(['branch_id'])
          .where('tenant_id', '=', trx.tenantId)
          .where('id', '=', query.warehouseId)
          .executeTakeFirst(),
    trx.db
      .selectFrom('tenants')
      .select(['base_currency'])
      .where('id', '=', trx.tenantId)
      .executeTakeFirst(),
  ]);
  if (!targetBranchId) {
    targetBranchId = whRow?.branch_id ?? null;
  }
  const baseCurrency = tenantRow?.base_currency || 'USD';

  let branchCreatedAt: Date | string | null = null;
  if (targetBranchId) {
    const branchRow = await trx.db
      .selectFrom('branches')
      .select(['id', 'created_at'])
      .where('tenant_id', '=', trx.tenantId)
      .where('id', '=', targetBranchId)
      .executeTakeFirst();
    if (!branchRow) {
      return [];
    }
    branchCreatedAt = branchRow.created_at;
  }

  let dbQuery = trx.db
    .selectFrom('products')
    .leftJoin('categories', (join) =>
      join
        .onRef('products.tenant_id', '=', 'categories.tenant_id')
        .onRef('products.category_id', '=', 'categories.id'),
    )
    .leftJoin('inventory_balances', (join) =>
      join
        .onRef('products.tenant_id', '=', 'inventory_balances.tenant_id')
        .onRef('products.id', '=', 'inventory_balances.product_id')
        .on('inventory_balances.warehouse_id', '=', query.warehouseId),
    )
    .select([
      'products.id as product_id',
      'products.origin_branch_id as origin_branch_id',
      'products.created_at as product_created_at',
      'products.sku as sku',
      'products.name as name',
      'products.product_type as product_type',
      'products.base_uom as base_uom',
      'products.product_qty_mode as product_qty_mode',
      'products.measurement_category as measurement_category',
      'products.price_uom as price_uom',
      'products.allowed_selling_uoms as allowed_selling_uoms',
      'products.qty_decimal_precision as qty_decimal_precision',
      'products.featured_pos as featured_pos',
      'products.density_g_per_ml as density_g_per_ml',
      'products.selling_price as selling_price',
      'products.track_inventory as track_inventory',
      'products.tracking_mode as tracking_mode',
      'products.valuation_method as valuation_method',
      'products.allocation_policy as allocation_policy',
      'products.require_batch_selling_price as require_batch_selling_price',
      'products.image_url as image_url',
      'products.category_id as category_id',
      'categories.name as category_name',
      'inventory_balances.qty_on_hand as qty_on_hand',
      'inventory_balances.qty_reserved as qty_reserved',
    ])
    .where('products.tenant_id', '=', trx.tenantId)
    .where('products.status', '=', 'ACTIVE');

  if (targetBranchId && branchCreatedAt !== null) {
    const resolvedBranchCreatedAt = branchCreatedAt;
    dbQuery = dbQuery.where((eb) =>
      eb.or([
        eb.exists(
          eb
            .selectFrom('product_branch_assignments as pba_target')
            .select(['pba_target.id'])
            .where('pba_target.tenant_id', '=', trx.tenantId)
            .whereRef('pba_target.product_id', '=', 'products.id')
            .where('pba_target.branch_id', '=', targetBranchId)
            .where('pba_target.status', '=', 'ACTIVE'),
        ),
        eb.and([
          eb('products.origin_branch_id', 'is', null),
          eb('products.created_at', '>=', resolvedBranchCreatedAt),
          eb.not(
            eb.exists(
              eb
                .selectFrom('product_branch_assignments as pba_any')
                .select(['pba_any.id'])
                .where('pba_any.tenant_id', '=', trx.tenantId)
                .whereRef('pba_any.product_id', '=', 'products.id'),
            ),
          ),
        ]),
      ]),
    );
  }

  if (query.categoryId) {
    dbQuery = dbQuery.where('products.category_id', '=', query.categoryId);
  }
  if (query.qtyMode) {
    dbQuery = dbQuery.where('products.product_qty_mode', '=', query.qtyMode);
  }
  if (query.featuredOnly === 'true') {
    dbQuery = dbQuery.where('products.featured_pos', '=', true);
  }

  // Exact barcode match search takes highest precedence
  if (query.barcode) {
    const trimmedBarcode = query.barcode.trim();
    const [barcodeMatches, serialMatches] = await Promise.all([
      trx.db
        .selectFrom('product_barcodes')
        .select(['product_id', 'branch_id'])
        .where('tenant_id', '=', trx.tenantId)
        .where('barcode', '=', trimmedBarcode)
        .where('is_active', '=', true)
        .execute(),
      trx.db
        .selectFrom('inventory_serials')
        .select(['product_id', 'branch_id', 'warehouse_id'])
        .where('tenant_id', '=', trx.tenantId)
        .where('warehouse_id', '=', query.warehouseId)
        .where((eb) =>
          eb.or([
            eb('serial_number', '=', trimmedBarcode.toUpperCase()),
            eb('internal_barcode', '=', trimmedBarcode.toUpperCase()),
          ]),
        )
        .where('status', '=', 'IN_STOCK')
        .execute(),
    ]);

    const scopedBarcodeMatches = targetBranchId
      ? barcodeMatches.filter(
          (b) => b.branch_id === null || b.branch_id === targetBranchId,
        )
      : barcodeMatches;
    const scopedSerialMatches = targetBranchId
      ? serialMatches.filter((s) => s.branch_id === targetBranchId)
      : serialMatches;

    if (scopedBarcodeMatches.length > 0) {
      const productIds = scopedBarcodeMatches.map((b) => b.product_id);
      dbQuery = dbQuery.where('products.id', 'in', productIds);
    } else if (scopedSerialMatches.length > 0) {
      dbQuery = dbQuery.where(
        'products.id',
        'in',
        scopedSerialMatches.map((s) => s.product_id),
      );
    } else {
      // Also check if scanned code matches products.sku exactly
      dbQuery = dbQuery.where('products.sku', '=', trimmedBarcode);
    }
  } else if (query.q) {
    const trimmedQ = query.q.trim();
    dbQuery = dbQuery.where((eb) =>
      eb.or([
        eb('products.sku', 'ilike', `%${trimmedQ}%`),
        eb('products.name', 'ilike', `%${trimmedQ}%`),
        eb.exists(
          eb
            .selectFrom('product_barcodes as pb_q')
            .select(['pb_q.id'])
            .where('pb_q.tenant_id', '=', trx.tenantId)
            .whereRef('pb_q.product_id', '=', 'products.id')
            .where('pb_q.barcode', 'ilike', `%${trimmedQ}%`)
            .where('pb_q.is_active', '=', true)
            .$if(Boolean(targetBranchId), (qb) =>
              qb.where((subEb) =>
                subEb.or([
                  subEb('pb_q.branch_id', 'is', null),
                  subEb('pb_q.branch_id', '=', targetBranchId!),
                ]),
              ),
            ),
        ),
      ]),
    );
  }

  const rows = await dbQuery
    .orderBy('products.name', 'asc')
    .limit(limit)
    .execute();

  if (rows.length === 0) {
    return [];
  }

  const productIds = rows.map((r) => r.product_id);

  const serialProductIds = rows
    .filter((r) => Boolean(r.track_inventory) && r.tracking_mode === 'SERIAL')
    .map((r) => r.product_id);

  const todayStr = new Date().toISOString().slice(0, 10);
  const [barcodes, unitConvRows, branchPriceRows, inStockSerialRows] = await Promise.all([
    trx.db
      .selectFrom('product_barcodes')
      .select([
        'product_id',
        'barcode',
        'branch_id',
        'batch_id',
        'stock_intake_lot_id',
        'uom_code',
        'selling_price_override',
      ])
      .where('tenant_id', '=', trx.tenantId)
      .where('product_id', 'in', productIds)
      .where('is_active', '=', true)
      .execute(),
    trx.db
      .selectFrom('product_unit_conversions')
      .selectAll()
      .where('tenant_id', '=', trx.tenantId)
      .where('product_id', 'in', productIds)
      .where('is_active', '=', true)
      .orderBy('uom_code', 'asc')
      .execute(),
    targetBranchId
      ? trx.db
          .selectFrom('product_branch_prices')
          .select(['product_id', 'selling_price', 'effective_date'])
          .where('tenant_id', '=', trx.tenantId)
          .where('branch_id', '=', targetBranchId)
          .where('product_id', 'in', productIds)
          .where('is_active', '=', true)
          .execute()
      : Promise.resolve([]),
    serialProductIds.length > 0
      ? trx.db
          .selectFrom('inventory_serials')
          .select([
            'product_id',
            sql<string>`COUNT(*)::text`.as('in_stock_count'),
          ])
          .where('tenant_id', '=', trx.tenantId)
          .where('warehouse_id', '=', query.warehouseId)
          .where('product_id', 'in', serialProductIds)
          .where('status', '=', 'IN_STOCK')
          .groupBy('product_id')
          .execute()
      : Promise.resolve([]),
  ]);

  const inStockSerialCountByProduct = new Map<string, string>(
    inStockSerialRows.map((sr) => [
      sr.product_id,
      Quantity.fromDecimalString(String(sr.in_stock_count ?? '0')).toDecimalString(),
    ]),
  );

  const branchPriceByProduct = new Map<string, string>();
  for (const bp of branchPriceRows) {
    const eff =
      bp.effective_date instanceof Date
        ? bp.effective_date.toISOString().slice(0, 10)
        : String(bp.effective_date).slice(0, 10);
    if (eff <= todayStr) {
      branchPriceByProduct.set(
        bp.product_id,
        Money.fromDecimalString(String(bp.selling_price), baseCurrency).toDecimalString(),
      );
    }
  }

  const baseUomByProduct = new Map<string, string>(
    rows.map((r) => [r.product_id, String(r.base_uom || 'PCS').toUpperCase()]),
  );
  const barcodesByProduct = new Map<string, string[]>();
  for (const b of barcodes) {
    // Keep fast-path barcodes strictly to generic base-UOM product barcodes so batch,
    // stock-intake, package-UoM, and override-priced barcodes resolve via /v1/barcodes/resolve.
    const rowBaseUom = baseUomByProduct.get(b.product_id) ?? 'PCS';
    const barcodeUom = b.uom_code ? String(b.uom_code).toUpperCase() : rowBaseUom;
    if (
      b.batch_id ||
      b.stock_intake_lot_id ||
      b.selling_price_override !== null ||
      barcodeUom !== rowBaseUom
    ) {
      continue;
    }
    const list = barcodesByProduct.get(b.product_id) ?? [];
    list.push(b.barcode);
    barcodesByProduct.set(b.product_id, list);
  }

  const uomsByProduct = new Map<string, ProductUnitConversionResponse[]>();
  for (const u of unitConvRows) {
    const list = uomsByProduct.get(u.product_id) ?? [];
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
    uomsByProduct.set(u.product_id, list);
  }

  return rows.map((r) => {
    let availableQtyStr = '0.000000';
    if (r.track_inventory && r.tracking_mode === 'SERIAL') {
      availableQtyStr = inStockSerialCountByProduct.get(r.product_id) ?? '0.000000';
    } else if (r.track_inventory && r.qty_on_hand) {
      const onHand = Quantity.fromDecimalString(r.qty_on_hand);
      const reserved = Quantity.fromDecimalString(r.qty_reserved ?? '0.000000');
      availableQtyStr = onHand.subtract(reserved).toDecimalString();
    }

    const globalPriceStr = Money.fromDecimalString(r.selling_price, baseCurrency).toDecimalString();
    const branchOverridePrice = branchPriceByProduct.get(r.product_id);
    const priceStr = branchOverridePrice ?? globalPriceStr;
    const rawAllowed = r.allowed_selling_uoms;
    let parsedAllowed: string[] = [];
    if (Array.isArray(rawAllowed)) {
      parsedAllowed = rawAllowed.map((u) => String(u).trim().toUpperCase()).filter(Boolean);
    } else if (typeof rawAllowed === 'string' && rawAllowed.trim().startsWith('[')) {
      try {
        const parsed = JSON.parse(rawAllowed) as unknown[];
        if (Array.isArray(parsed)) {
          parsedAllowed = parsed.map((u) => String(u).trim().toUpperCase()).filter(Boolean);
        }
      } catch {
        parsedAllowed = [];
      }
    }

    return {
      id: r.product_id,
      sku: r.sku,
      name: r.name,
      productType: r.product_type as 'STANDARD' | 'SERVICE',
      trackingMode: (r.tracking_mode ?? 'NONE') as TrackingMode,
      valuationMethod: (r.valuation_method ?? 'MOVING_AVG') as ValuationMethod,
      baseUom: r.base_uom,
      productQtyMode: (r.product_qty_mode ?? 'STANDARD') as ProductQtyMode,
      measurementCategory: (r.measurement_category ?? null) as MeasurementCategory | null,
      priceUom: r.price_uom ?? r.base_uom,
      allowedSellingUoms:
        parsedAllowed.length > 0 ? [...new Set(parsedAllowed)] : [r.base_uom],
      qtyDecimalPrecision: r.qty_decimal_precision ?? 0,
      featuredPos: Boolean(r.featured_pos ?? false),
      densityGPerMl: r.density_g_per_ml
        ? Quantity.fromDecimalString(String(r.density_g_per_ml)).toDecimalString()
        : null,
      unitConversions: uomsByProduct.get(r.product_id) ?? [],
      allocationPolicy: (
        r.allocation_policy === 'FIFO' || r.allocation_policy === 'MANUAL'
          ? r.allocation_policy
          : 'FEFO'
      ) as 'FEFO' | 'FIFO' | 'MANUAL',
      requireBatchSellingPrice: Boolean(r.require_batch_selling_price ?? false),
      retailPrice: priceStr,
      globalRetailPrice: globalPriceStr,
      priceSource: branchOverridePrice ? ('BRANCH_OVERRIDE' as const) : ('GLOBAL' as const),
      sellingPrice: priceStr,
      trackInventory: r.track_inventory,
      availableQuantity: availableQtyStr,
      barcodes: barcodesByProduct.get(r.product_id) ?? [],
      categoryId: r.category_id ?? null,
      categoryName: r.category_name ?? null,
      imageUrl: r.image_url ?? null,
    };
  });
}

// ============================================================================
// 4. CHECKOUT AND SALE CREATION (ATOMIC SERVER-SIDE TRANSACTION)
// ============================================================================

export async function checkoutSale(
  trx: TenantTransactionContext,
  idempotencyKey: string,
  input: CreatePosSaleRequest,
): Promise<SalesInvoiceResponse> {
  if (input.lines.length === 0) {
    throw new AppError({
      statusCode: 422,
      errorCode: 'POS_CART_EMPTY',
      title: 'Cart Is Empty',
      detail: 'Cannot complete checkout with an empty cart.',
    });
  }

  const [, register] = await Promise.all([
    assertSubscriptionEntitlement(trx, { requireWriteAccess: true }),
    trx.db
      .selectFrom('pos_registers')
      .selectAll()
      .where('tenant_id', '=', trx.tenantId)
      .where('id', '=', input.registerId)
      .forUpdate()
      .executeTakeFirst(),
  ]);

  if (!register) {
    throw new AppError({
      statusCode: 404,
      errorCode: 'POS_REGISTER_NOT_FOUND',
      title: 'POS Register Not Found',
      detail: `Register "${input.registerId}" was not found.`,
    });
  }

  if (!register.is_active) {
    throw new AppError({
      statusCode: 409,
      errorCode: 'POS_REGISTER_INACTIVE',
      title: 'POS Register Inactive',
      detail: `Register "${register.code}" is disabled.`,
    });
  }

  await assertAuthorized(trx, {
    permission: 'pos:sale:create',
    branchId: register.branch_id,
    warehouseId: register.warehouse_id,
  });

  // Validate active shift if provided
  if (input.shiftId) {
    const shift = await trx.db
      .selectFrom('pos_shifts')
      .select(['id', 'register_id', 'status', 'opened_by_user_id'])
      .where('tenant_id', '=', trx.tenantId)
      .where('id', '=', input.shiftId)
      .executeTakeFirst();

    if (!shift || shift.register_id !== register.id || shift.status !== 'OPEN') {
      throw new AppError({
        statusCode: 409,
        errorCode: 'POS_SHIFT_NOT_OPEN',
        title: 'POS Shift Not Open',
        detail: `The specified shift "${input.shiftId}" is not currently open for register "${register.code}".`,
      });
    }

    if (shift.opened_by_user_id !== trx.userId) {
      const authCtx = await resolveMemberAuthorizationContext(trx);
      const isManagerOrAdmin =
        authCtx.roleCodes.includes('TENANT_OWNER') ||
        authCtx.roleCodes.includes('ORG_ADMIN') ||
        authCtx.roleCodes.includes('BRANCH_MANAGER') ||
        authCtx.permissions.has('org:branch:manage') ||
        authCtx.permissions.has('iam:member:manage');

      if (!isManagerOrAdmin) {
        throw new AppError({
          statusCode: 403,
          errorCode: 'POS_SHIFT_CLOSE_UNAUTHORIZED',
          title: 'Unauthorized Sale Shift',
          detail: "You cannot record sales under another cashier's active shift.",
        });
      }
    }
  }

  // Tenant base currency, warehouse, pricing policy & prefetched locked context for all cart lines
  const cartProductIds = [...new Set(input.lines.map((l) => l.productId))].sort();
  const explicitBatchIds = [
    ...new Set(input.lines.map((l) => l.batchId).filter((x): x is string => Boolean(x))),
  ];
  const explicitIntakeLotIds = [
    ...new Set(
      input.lines
        .map((l) => l.stockIntakeLotId)
        .filter((x): x is string => Boolean(x)),
    ),
  ];

  // Acquire sorted transaction-scoped advisory locks in a single round-trip before row FOR UPDATE locks
  const lockKeys = cartProductIds.map((pid) => `${trx.tenantId}:${register.warehouse_id}:${pid}`);
  if (lockKeys.length > 0) {
    await sql`SELECT pg_advisory_xact_lock(hashtext(v.k)) FROM (VALUES ${sql.join(
      lockKeys.map((k) => sql`(${k})`),
      sql`, `,
    )}) AS v(k)`.execute(trx.db);
  }

  const [
    tenant,
    warehouseRow,
    pricingSettingsRow,
    cartProducts,
    cartUnitConvs,
    cartBarcodes,
    cartBranchPrices,
    cartPricingRules,
    tenantTaxRates,
    branchRow,
    cartProductAssignments,
    cartBalances,
    cartBatches,
    cartIntakeLots,
    prefetchedOpenShiftRow,
    prefetchedBranchContactMap,
  ] = await Promise.all([
    trx.db
      .selectFrom('tenants')
      .select(['base_currency', 'legal_name'])
      .where('id', '=', trx.tenantId)
      .executeTakeFirstOrThrow(),
    trx.db
      .selectFrom('warehouses')
      .select(['id', 'allow_negative_stock'])
      .where('id', '=', register.warehouse_id)
      .executeTakeFirst(),
    trx.db
      .selectFrom('pricing_settings')
      .select([
        'batch_pricing_fallback_policy',
        'default_batch_allocation_policy',
        'default_max_discount_pct',
      ])
      .where('tenant_id', '=', trx.tenantId)
      .executeTakeFirst(),
    trx.db
      .selectFrom('products')
      .selectAll()
      .where('tenant_id', '=', trx.tenantId)
      .where('id', 'in', cartProductIds)
      .execute(),
    trx.db
      .selectFrom('product_unit_conversions')
      .select(['product_id', 'uom_code', 'conversion_factor_to_base', 'selling_price'])
      .where('tenant_id', '=', trx.tenantId)
      .where('product_id', 'in', cartProductIds)
      .where('is_active', '=', true)
      .execute(),
    trx.db
      .selectFrom('product_barcodes')
      .select([
        'id',
        'product_id',
        'branch_id',
        'barcode',
        'uom_code',
        'is_active',
        'stock_intake_lot_id',
        'batch_id',
        'price_source_mode',
        'selling_price_override',
      ])
      .where('tenant_id', '=', trx.tenantId)
      .where('product_id', 'in', cartProductIds)
      .execute(),
    trx.db
      .selectFrom('product_branch_prices')
      .select([
        'product_id',
        'selling_price',
        'min_selling_price',
        'max_discount_pct',
        'effective_date',
      ])
      .where('tenant_id', '=', trx.tenantId)
      .where('branch_id', '=', register.branch_id)
      .where('product_id', 'in', cartProductIds)
      .where('is_active', '=', true)
      .execute(),
    trx.db
      .selectFrom('product_pricing_rules')
      .select(['product_id', 'min_selling_price', 'max_discount_pct'])
      .where('tenant_id', '=', trx.tenantId)
      .where('product_id', 'in', cartProductIds)
      .execute(),
    trx.db
      .selectFrom('tax_rates')
      .select(['id', 'tax_group_id', 'name', 'rate_percentage', 'is_compound', 'priority'])
      .where('tenant_id', '=', trx.tenantId)
      .where('is_active', '=', true)
      .orderBy('priority', 'asc')
      .execute(),
    trx.db
      .selectFrom('branches')
      .select(['id', 'created_at'])
      .where('tenant_id', '=', trx.tenantId)
      .where('id', '=', register.branch_id)
      .executeTakeFirst(),
    trx.db
      .selectFrom('product_branch_assignments')
      .select(['product_id', 'branch_id', 'status'])
      .where('tenant_id', '=', trx.tenantId)
      .where('product_id', 'in', cartProductIds)
      .execute(),
    trx.db
      .selectFrom('inventory_balances')
      .selectAll()
      .where('tenant_id', '=', trx.tenantId)
      .where('warehouse_id', '=', register.warehouse_id)
      .where('product_id', 'in', cartProductIds)
      .forUpdate()
      .execute(),
    trx.db
      .selectFrom('inventory_batches')
      .selectAll()
      .where('tenant_id', '=', trx.tenantId)
      .where((eb) =>
        explicitBatchIds.length > 0
          ? eb.or([
              eb.and([
                eb('warehouse_id', '=', register.warehouse_id),
                eb('product_id', 'in', cartProductIds),
              ]),
              eb('id', 'in', explicitBatchIds),
            ])
          : eb.and([
              eb('warehouse_id', '=', register.warehouse_id),
              eb('product_id', 'in', cartProductIds),
            ]),
      )
      .forUpdate()
      .execute(),
    trx.db
      .selectFrom('stock_intake_lots')
      .selectAll()
      .where('tenant_id', '=', trx.tenantId)
      .where((eb) =>
        explicitIntakeLotIds.length > 0
          ? eb.or([
              eb.and([
                eb('warehouse_id', '=', register.warehouse_id),
                eb('product_id', 'in', cartProductIds),
                eb('status', '=', 'ACTIVE'),
              ]),
              eb('id', 'in', explicitIntakeLotIds),
            ])
          : eb.and([
              eb('warehouse_id', '=', register.warehouse_id),
              eb('product_id', 'in', cartProductIds),
              eb('status', '=', 'ACTIVE'),
            ]),
      )
      .forUpdate()
      .execute(),
    input.shiftId
      ? Promise.resolve(undefined)
      : trx.db
          .selectFrom('pos_shifts')
          .select(['id'])
          .where('tenant_id', '=', trx.tenantId)
          .where('register_id', '=', register.id)
          .where('status', '=', 'OPEN')
          .executeTakeFirst(),
    loadBranchesReceiptContactMap(trx, [register.branch_id]),
  ]);

  const currencyCode = tenant.base_currency;
  trx._trxCache?.set(`baseCurrency:${trx.tenantId}`, currencyCode);
  const preloadedBalanceByProdId = new Map(cartBalances.map((b) => [b.product_id, b]));
  const preloadedBatchById = new Map(cartBatches.map((b) => [b.id, b]));
  const preloadedSerialById = new Map<string, PreloadedSerialSnapshot>();
  const preloadedBatchesByProdWh = new Map<string, typeof cartBatches>();
  const remainingBatchAvailOverlay = new Map<string, Quantity>();
  for (const b of cartBatches) {
    if (b.warehouse_id === register.warehouse_id) {
      const list = preloadedBatchesByProdWh.get(b.product_id) ?? [];
      list.push(b);
      preloadedBatchesByProdWh.set(b.product_id, list);
      const curQ = Quantity.fromDecimalString(String(b.current_quantity));
      const resQ = Quantity.fromDecimalString(String(b.reserved_quantity ?? '0.000000'));
      const avQ = curQ.subtract(resQ);
      remainingBatchAvailOverlay.set(b.id, avQ.isNegative() ? Quantity.zero() : avQ);
    }
  }
  const preloadedIntakeLotById = new Map(cartIntakeLots.map((l) => [l.id, l]));
  const preloadedActiveIntakeLotsByProdId = new Map<string, typeof cartIntakeLots>();
  const remainingIntakeAvailOverlay = new Map<string, Quantity>();
  for (const l of cartIntakeLots) {
    const remQ = Quantity.fromDecimalString(String(l.base_qty_remaining));
    const resQ = Quantity.fromDecimalString(String(l.base_qty_reserved ?? '0.000000'));
    const avQ = remQ.subtract(resQ);
    remainingIntakeAvailOverlay.set(l.id, avQ.isNegative() ? Quantity.zero() : avQ);
    if (l.warehouse_id === register.warehouse_id && l.status === 'ACTIVE') {
      const list = preloadedActiveIntakeLotsByProdId.get(l.product_id) ?? [];
      list.push(l);
      preloadedActiveIntakeLotsByProdId.set(l.product_id, list);
    }
  }
  const productById = new Map(cartProducts.map((p) => [p.id, p]));
  const unitConvsByProductId = new Map<
    string,
    Array<{ uom_code: string; conversion_factor_to_base: string; selling_price: string | null }>
  >();
  for (const c of cartUnitConvs) {
    const list = unitConvsByProductId.get(c.product_id) ?? [];
    list.push({
      uom_code: c.uom_code,
      conversion_factor_to_base: String(c.conversion_factor_to_base),
      selling_price: c.selling_price != null ? String(c.selling_price) : null,
    });
    unitConvsByProductId.set(c.product_id, list);
  }
  const barcodesByProductId = new Map<string, typeof cartBarcodes>();
  for (const bc of cartBarcodes) {
    if (bc.branch_id !== null && bc.branch_id !== register.branch_id) continue;
    const list = barcodesByProductId.get(bc.product_id) ?? [];
    list.push(bc);
    barcodesByProductId.set(bc.product_id, list);
  }
  const branchPriceByProductId = new Map(cartBranchPrices.map((bp) => [bp.product_id, bp]));
  const pricingRuleByProductId = new Map(cartPricingRules.map((pr) => [pr.product_id, pr]));
  const taxRatesByGroupId = new Map<
    string,
    Array<{ taxRateId: string; name: string; ratePercentage: string; isCompound: boolean }>
  >();
  for (const tr of tenantTaxRates) {
    const list = taxRatesByGroupId.get(tr.tax_group_id) ?? [];
    list.push({
      taxRateId: tr.id,
      name: tr.name,
      ratePercentage: String(tr.rate_percentage),
      isCompound: Boolean(tr.is_compound),
    });
    taxRatesByGroupId.set(tr.tax_group_id, list);
  }
  const assignmentsByProductId = new Map<string, typeof cartProductAssignments>();
  for (const a of cartProductAssignments) {
    const list = assignmentsByProductId.get(a.product_id) ?? [];
    list.push(a);
    assignmentsByProductId.set(a.product_id, list);
  }
  const branchCreatedAtMs = branchRow ? new Date(branchRow.created_at).getTime() : 0;

  // Enforce strict DI-001 branch visibility across every cart item
  for (const p of cartProducts) {
    const assigns = assignmentsByProductId.get(p.id) ?? [];
    const currentAssign = assigns.find((a) => a.branch_id === register.branch_id);
    const visibleInBranch = currentAssign
      ? currentAssign.status === 'ACTIVE'
      : p.origin_branch_id === null &&
        assigns.length === 0 &&
        new Date(p.created_at).getTime() >= branchCreatedAtMs;
    if (!visibleInBranch) {
      throw new AppError({
        statusCode: 404,
        errorCode: 'ERR_NOT_FOUND',
        title: 'Product Not Available In Branch',
        detail: `Product "${p.sku}" is not assigned or active in the selected branch.`,
      });
    }
  }
  const allowNegative = Boolean(
    warehouseRow?.allow_negative_stock || input.allowNegativeStockOverride,
  );
  const batchFallbackPolicy =
    (pricingSettingsRow?.batch_pricing_fallback_policy as
      | 'BLOCK_MISSING'
      | 'ALLOW_PRODUCT_FALLBACK'
      | undefined) ?? 'ALLOW_PRODUCT_FALLBACK';
  const todayStr = new Date().toISOString().slice(0, 10);

  let cachedIsSupervisor: boolean | null = null;
  async function checkIsSupervisor(): Promise<boolean> {
    if (cachedIsSupervisor !== null) return cachedIsSupervisor;
    const authCtx = await resolveMemberAuthorizationContext(trx);
    cachedIsSupervisor = authCtx.roleCodes.some(
      (code) =>
        code === 'TENANT_OWNER' ||
        code === 'ORG_ADMIN' ||
        code === 'BRANCH_MANAGER',
    );
    return cachedIsSupervisor;
  }

  // Increment sequential invoice number concurrency-safely
  const nextSeq = BigInt(register.last_invoice_seq) + 1n;
  await trx.db
    .updateTable('pos_registers')
    .set({ last_invoice_seq: Number(nextSeq) })
    .where('tenant_id', '=', trx.tenantId)
    .where('id', '=', register.id)
    .execute();

  const invoiceNumber = `${register.code}-${nextSeq.toString().padStart(6, '0')}`;
  const saleId = generateUuidV7();

  // Resolve Products & Calculate Line Totals
  const processedLines: Array<{
    readonly lineNumber: number;
    readonly productId: string;
    readonly sku: string;
    readonly productName: string;
    readonly uomCode: string;
    readonly quantity: Quantity;
    readonly conversionFactorToBase: string;
    readonly normalizedBaseQty: Quantity;
    readonly priceUom: string;
    readonly pricePerPriceUom: Money;
    readonly entrySource: LineEntrySource;
    readonly unitPrice: Money;
    readonly discountAmount: Money;
    readonly taxAmount: Money;
    readonly lineTotal: Money;
    readonly trackInventory: boolean;
    readonly trackingMode: string;
    readonly valuationMethod: string;
    readonly unitCostSnapshot: string;
    readonly batchId: string | null;
    readonly batchNumber: string | null;
    readonly internalBarcode: string | null;
    readonly expiryDate: string | null;
    stockIntakeLotId: string | null;
    intakeCode: string | null;
    readonly scannedBarcode: string | null;
    readonly priceSource:
      | 'BATCH_EXPLICIT'
      | 'SERIAL_GROUP'
      | 'POS_MANUAL_OVERRIDE'
      | 'PRODUCT_FALLBACK'
      | 'BRANCH_OVERRIDE'
      | 'GLOBAL_PRODUCT'
      | 'INTAKE_SPECIFIC'
      | 'PACKAGE_EXPLICIT'
      | null;
    readonly serialId: string | null;
    readonly serialGroupId: string | null;
    readonly serialNumber: string | null;
    readonly serialInternalBarcode: string | null;
  }> = [];

  let subtotalAccumulator = Money.zero(currencyCode);
  let totalLineDiscounts = Money.zero(currencyCode);
  let totalTaxes = Money.zero(currencyCode);
  const usedSerialIds = new Set<string>();

  for (let idx = 0; idx < input.lines.length; idx++) {
    const lineItem = input.lines[idx]!;

    let lineQty: Quantity;
    try {
      lineQty = Quantity.fromDecimalString(lineItem.quantity);
    } catch {
      throw new AppError({
        statusCode: 422,
        errorCode: 'INV_INVALID_MOVEMENT_QUANTITY',
        title: 'Invalid Line Quantity',
        detail: `Quantity "${lineItem.quantity}" is invalid.`,
      });
    }

    if (!lineQty.isPositive()) {
      throw new AppError({
        statusCode: 422,
        errorCode: 'INV_INVALID_MOVEMENT_QUANTITY',
        title: 'Invalid Line Quantity',
        detail: `Line item quantity must be strictly positive (> 0).`,
      });
    }

    const product = productById.get(lineItem.productId);

    if (!product) {
      throw new AppError({
        statusCode: 404,
        errorCode: 'ERR_NOT_FOUND',
        title: 'Product Not Found',
        detail: `Product "${lineItem.productId}" was not found.`,
      });
    }

    if (product.status !== 'ACTIVE') {
      throw new AppError({
        statusCode: 409,
        errorCode: 'INV_PRODUCT_ARCHIVED',
        title: 'Product Archived',
        detail: `Product "${product.sku}" is archived and cannot be sold.`,
      });
    }

    let matchedProductBarcodeRow:
      | {
          id: string;
          barcode: string;
          uom_code: string;
          is_active: boolean;
          stock_intake_lot_id?: string | null | undefined;
          batch_id?: string | null | undefined;
          price_source_mode?: string | undefined;
          selling_price_override?: string | null | undefined;
        }
      | undefined;

    if (lineItem.scannedBarcode && product.tracking_mode === 'NONE') {
      const cleanScanned = lineItem.scannedBarcode.trim();
      const prodBarcodes = barcodesByProductId.get(product.id) ?? [];
      matchedProductBarcodeRow = prodBarcodes.find((b) => b.barcode === cleanScanned);

      if (matchedProductBarcodeRow && matchedProductBarcodeRow.is_active === false) {
        throw new AppError({
          statusCode: 409,
          errorCode: 'CAT_BARCODE_INACTIVE',
          title: 'Barcode Inactive',
          detail: `Scanned barcode "${cleanScanned}" is currently inactive and cannot be used for sales.`,
        });
      }
    }

    const uomCode = (
      lineItem.uomCode ??
      matchedProductBarcodeRow?.uom_code ??
      product.base_uom
    )
      .trim()
      .toUpperCase();
    const convRows = unitConvsByProductId.get(product.id) ?? [];

    const customConversions = convRows.map((c) => ({
      uomCode: c.uom_code,
      conversionFactorToBase: String(c.conversion_factor_to_base),
      sellingPrice: c.selling_price != null ? String(c.selling_price) : null,
    }));

    let convToBase: { convertedQuantity: Quantity; factorDecimal6: string };
    try {
      convToBase = convertQuantityBetweenUoms({
        quantity: lineQty.toDecimalString(),
        fromUom: uomCode,
        toUom: product.base_uom,
        productBaseUom: product.base_uom,
        customConversions,
        densityGPerMl: product.density_g_per_ml,
      });
    } catch (err) {
      if (err instanceof UomConversionError) {
        throw new AppError({
          statusCode: 400,
          errorCode: 'CAT_INVALID_UOM_CONVERSION',
          title: 'Unsupported UoM',
          detail: err.message,
        });
      }
      throw err;
    }

    const normalizedBaseQty = convToBase.convertedQuantity;
    const conversionFactorToBaseStr = convToBase.factorDecimal6;

    // Verify supervisor authorization if manual selling price override is supplied
    let isPriceOverrideAuthorized = false;
    if (lineItem.overrideSellingPrice !== undefined && lineItem.overrideSellingPrice !== null) {
      isPriceOverrideAuthorized = await checkIsSupervisor();
      if (!isPriceOverrideAuthorized) {
        throw new AppError({
          statusCode: 403,
          errorCode: 'POS_UNAUTHORIZED_DISCOUNT',
          title: 'Unauthorized Price Override',
          detail:
            'Cashiers are not permitted to override selling prices without supervisor authorization.',
        });
      }
    }

    // Resolve branch pricing config & tax rules from prefetched cart maps
    const effectivePriceUom = (product.price_uom ?? product.base_uom)
      .trim()
      .toUpperCase();
    const prefetchedBranchRow = branchPriceByProductId.get(product.id);
    const prefetchedRuleRow = pricingRuleByProductId.get(product.id);
    const branchEffDateStr = prefetchedBranchRow
      ? prefetchedBranchRow.effective_date instanceof Date
        ? prefetchedBranchRow.effective_date.toISOString().slice(0, 10)
        : String(prefetchedBranchRow.effective_date).slice(0, 10)
      : null;
    const isBranchOverrideActive =
      prefetchedBranchRow && branchEffDateStr && branchEffDateStr <= todayStr;
    const formatPctStr = (val: unknown): string | null => {
      if (val === null || val === undefined) return null;
      const num = Number(val);
      return Number.isFinite(num) ? num.toFixed(2) : null;
    };
    const branchPriceCfg = isBranchOverrideActive
      ? {
          effectivePrice: Money.fromDecimalString(
            String(prefetchedBranchRow.selling_price),
            currencyCode,
          ).toDecimalString(),
          priceSource: 'BRANCH_OVERRIDE' as const,
          minSellingPrice: prefetchedBranchRow.min_selling_price
            ? Money.fromDecimalString(
                String(prefetchedBranchRow.min_selling_price),
                currencyCode,
              ).toDecimalString()
            : prefetchedRuleRow?.min_selling_price
              ? Money.fromDecimalString(
                  String(prefetchedRuleRow.min_selling_price),
                  currencyCode,
                ).toDecimalString()
              : null,
          maxDiscountPct:
            prefetchedBranchRow.max_discount_pct !== null &&
            prefetchedBranchRow.max_discount_pct !== undefined
              ? formatPctStr(prefetchedBranchRow.max_discount_pct)
              : prefetchedRuleRow?.max_discount_pct !== null &&
                  prefetchedRuleRow?.max_discount_pct !== undefined
                ? formatPctStr(prefetchedRuleRow.max_discount_pct)
                : formatPctStr(pricingSettingsRow?.default_max_discount_pct),
        }
      : {
          effectivePrice: Money.fromDecimalString(
            String(product.selling_price),
            currencyCode,
          ).toDecimalString(),
          priceSource: 'GLOBAL' as const,
          minSellingPrice: prefetchedRuleRow?.min_selling_price
            ? Money.fromDecimalString(
                String(prefetchedRuleRow.min_selling_price),
                currencyCode,
              ).toDecimalString()
            : null,
          maxDiscountPct:
            prefetchedRuleRow?.max_discount_pct !== null &&
            prefetchedRuleRow?.max_discount_pct !== undefined
              ? formatPctStr(prefetchedRuleRow.max_discount_pct)
              : formatPctStr(pricingSettingsRow?.default_max_discount_pct),
        };

    const lineTaxRules = product.tax_group_id
      ? (taxRatesByGroupId.get(product.tax_group_id) ?? [])
      : [];

    let serialId: string | null = lineItem.serialId ?? null;
    let resolvedSerialGroupId: string | null = lineItem.serialGroupId ?? null;
    let resolvedSerialNumber: string | null = null;
    let resolvedSerialInternalBarcode: string | null = null;
    let resolvedSerialSellingPrice: string | null = null;
    let resolvedSerialUnitCost: string | null = null;

    if (product.track_inventory && product.tracking_mode === 'SERIAL') {
      if (normalizedBaseQty.compare(Quantity.fromInteger(1)) !== 0) {
        throw new AppError({
          statusCode: 422,
          errorCode: 'INV_SERIAL_QUANTITY_MUST_BE_ONE',
          title: 'Serial Quantity Must Be 1',
          detail: `Serial-tracked product "${product.sku}" must be sold 1 unit per line (requested ${normalizedBaseQty.toDecimalString()}).`,
        });
      }
      let sRow: PreloadedSerialSnapshot | undefined;

      if (serialId) {
        sRow = await trx.db
          .selectFrom('inventory_serials')
          .select([
            'id',
            'product_id',
            'warehouse_id',
            'branch_id',
            'status',
            'serial_number',
            'internal_barcode',
            'serial_group_id',
            'unit_cost',
            'selling_price',
            'currency_code',
            'sold_at',
          ])
          .where('tenant_id', '=', trx.tenantId)
          .where('id', '=', serialId)
          .forUpdate()
          .executeTakeFirst();
      } else if (lineItem.scannedBarcode) {
        const scannedTrimmed = lineItem.scannedBarcode.trim();
        const scannedUpper = scannedTrimmed.toUpperCase();
        sRow = await trx.db
          .selectFrom('inventory_serials')
          .select([
            'id',
            'product_id',
            'warehouse_id',
            'branch_id',
            'status',
            'serial_number',
            'internal_barcode',
            'serial_group_id',
            'unit_cost',
            'selling_price',
            'currency_code',
            'sold_at',
          ])
          .where('tenant_id', '=', trx.tenantId)
          .where((eb) =>
            eb.or([
              eb('internal_barcode', '=', scannedTrimmed),
              eb('internal_barcode', '=', scannedUpper),
              eb('serial_number', '=', scannedUpper),
            ]),
          )
          .forUpdate()
          .executeTakeFirst();
      } else if (lineItem.serialNumber) {
        sRow = await trx.db
          .selectFrom('inventory_serials')
          .select([
            'id',
            'product_id',
            'warehouse_id',
            'branch_id',
            'status',
            'serial_number',
            'internal_barcode',
            'serial_group_id',
            'unit_cost',
            'selling_price',
            'currency_code',
            'sold_at',
          ])
          .where('tenant_id', '=', trx.tenantId)
          .where('product_id', '=', product.id)
          .where('serial_number', '=', lineItem.serialNumber.trim().toUpperCase())
          .forUpdate()
          .executeTakeFirst();
      } else {
        throw new AppError({
          statusCode: 422,
          errorCode: 'POS_SERIAL_SELECTION_REQUIRED',
          title: 'Serial Selection Required',
          detail: `Product "${product.sku}" is SERIAL-tracked; scan its serial barcode or select a serial unit.`,
        });
      }

      if (!sRow) {
        throw new AppError({
          statusCode: 404,
          errorCode: 'INV_SERIAL_NOT_FOUND',
          title: 'Serial Number Not Found',
          detail: `Serial "${lineItem.scannedBarcode ?? lineItem.serialNumber ?? serialId}" not found for product "${product.sku}".`,
        });
      }
      preloadedSerialById.set(sRow.id, sRow);

      if (sRow.product_id !== product.id) {
        throw new AppError({
          statusCode: 409,
          errorCode: 'POS_SERIAL_PRODUCT_MISMATCH',
          title: 'Serial Product Mismatch',
          detail: `Serial "${sRow.serial_number}" does not belong to product "${product.sku}".`,
        });
      }

      if (sRow.warehouse_id !== register.warehouse_id) {
        throw new AppError({
          statusCode: 409,
          errorCode: 'INV_SERIAL_WRONG_WAREHOUSE',
          title: 'Serial In Different Warehouse',
          detail: `Serial "${sRow.serial_number}" belongs to another warehouse and cannot be sold at this register.`,
        });
      }

      if (sRow.status !== 'IN_STOCK' && !allowNegative) {
        throw new AppError({
          statusCode: 409,
          errorCode: 'INV_SERIAL_NOT_AVAILABLE',
          title: 'Serial Unit Unavailable',
          detail: `Serial "${sRow.serial_number}" has status "${sRow.status}" and is not available for sale.`,
        });
      }

      if (usedSerialIds.has(sRow.id)) {
        throw new AppError({
          statusCode: 409,
          errorCode: 'POS_DUPLICATE_SERIAL_IN_CART',
          title: 'Duplicate Serial In Cart',
          detail: `Serial "${sRow.serial_number}" cannot appear more than once on the same invoice.`,
        });
      }
      usedSerialIds.add(sRow.id);

      serialId = sRow.id;
      resolvedSerialGroupId = sRow.serial_group_id ?? null;
      resolvedSerialNumber = sRow.serial_number;
      resolvedSerialInternalBarcode = sRow.internal_barcode ?? null;
      resolvedSerialUnitCost = Money.fromDecimalString(
        String(sRow.unit_cost),
        currencyCode,
      ).toDecimalString();

      if (sRow.selling_price != null) {
        resolvedSerialSellingPrice = Money.fromDecimalString(
          String(sRow.selling_price),
          currencyCode,
        ).toDecimalString();
      } else if (sRow.serial_group_id) {
        const grp = await trx.db
          .selectFrom('serial_stock_groups')
          .select(['selling_price'])
          .where('tenant_id', '=', trx.tenantId)
          .where('id', '=', sRow.serial_group_id)
          .executeTakeFirst();
        if (grp) {
          resolvedSerialSellingPrice = Money.fromDecimalString(
            String(grp.selling_price),
            currencyCode,
          ).toDecimalString();
        }
      }
    }

    type CheckoutSlice = {
      readonly sliceQty: Quantity;
      readonly sliceBaseQty: Quantity;
      readonly sliceConvFactorToBase: string;
      readonly slicePriceUom?: string;
      readonly batchId: string | null;
      readonly batchNumber: string | null;
      readonly internalBarcode: string | null;
      readonly expiryDate: string | null;
      readonly stockIntakeLotId?: string | null;
      readonly intakeCode?: string | null;
      readonly effectiveUnitPriceStr: string;
      readonly minSellingPriceFloor: string | null;
      readonly maxDiscountPctPolicy: string | null;
      readonly unitCostSnapshot: string;
      readonly priceSource:
        | 'BATCH_EXPLICIT'
        | 'SERIAL_GROUP'
        | 'INTAKE_SPECIFIC'
        | 'PACKAGE_EXPLICIT'
        | 'POS_MANUAL_OVERRIDE'
        | 'PRODUCT_FALLBACK'
        | 'BRANCH_OVERRIDE'
        | 'GLOBAL_PRODUCT';
    };

    const slices: CheckoutSlice[] = [];

    if (
      product.track_inventory &&
      (product.tracking_mode === 'BATCH' ||
        product.tracking_mode === 'BATCH_EXPIRY')
    ) {
      const resolveSlicePrice = (params: {
        batchNumber: string;
        batchSellingPrice: string | null;
        batchMinSellingPrice: string | null;
        batchMaxDiscountPct: string | null;
        batchPricingMode: 'EXPLICIT' | 'INHERIT_PRODUCT';
      }) => {
        const priceRes = resolveEffectiveBatchPrice({
          batchNumber: params.batchNumber,
          batchSellingPrice: params.batchSellingPrice,
          batchMinSellingPrice: params.batchMinSellingPrice,
          batchMaxDiscountPct: params.batchMaxDiscountPct,
          batchPricingMode: params.batchPricingMode,
          productSellingPrice: product.selling_price,
          productMinSellingPrice: null,
          productMaxDiscountPct: null,
          branchSellingPrice:
            branchPriceCfg.priceSource === 'BRANCH_OVERRIDE'
              ? branchPriceCfg.effectivePrice
              : null,
          branchMinSellingPrice: branchPriceCfg.minSellingPrice,
          branchMaxDiscountPct: branchPriceCfg.maxDiscountPct,
          fallbackPolicy: batchFallbackPolicy,
          requireBatchSellingPrice: Boolean(product.require_batch_selling_price),
          overrideSellingPrice: lineItem.overrideSellingPrice ?? null,
          overrideAuthorized: isPriceOverrideAuthorized,
          currencyCode,
        });

        if (!priceRes.ok) {
          throw new AppError({
            statusCode: 422,
            errorCode:
              priceRes.errorCode === 'BATCH_MIN_PRICE_VIOLATION'
                ? 'POS_BATCH_MIN_PRICE_VIOLATION'
                : 'POS_BATCH_PRICE_REQUIRED',
            title:
              priceRes.errorCode === 'BATCH_MIN_PRICE_VIOLATION'
                ? 'Batch Minimum Selling Price Violation'
                : 'Batch Selling Price Required',
            detail: priceRes.reason,
          });
        }

        const priceSourceMap: Record<
          Extract<typeof priceRes, { ok: true }>['source'],
          CheckoutSlice['priceSource']
        > = {
          EXPLICIT_BATCH_PRICE: 'BATCH_EXPLICIT',
          POS_BATCH_OVERRIDE: 'POS_MANUAL_OVERRIDE',
          BRANCH_DEFAULT_FALLBACK: 'BRANCH_OVERRIDE',
          PRODUCT_DEFAULT_FALLBACK: 'PRODUCT_FALLBACK',
        };

        return {
          effectiveUnitPriceStr: priceRes.resolvedPrice,
          minSellingPriceFloor: priceRes.minSellingPrice,
          maxDiscountPctPolicy: priceRes.maxDiscountPct,
          priceSource: priceSourceMap[priceRes.source],
        };
      };

      if (lineItem.batchId) {
        // Explicit internal batch barcode lock: never replace with another batch via FEFO/FIFO
        const explicitBatch = preloadedBatchById.get(lineItem.batchId);

        if (!explicitBatch) {
          throw new AppError({
            statusCode: 404,
            errorCode: 'INV_BATCH_NOT_FOUND',
            title: 'Batch Not Found',
            detail: `Batch "${lineItem.batchId}" was not found.`,
          });
        }

        if (
          explicitBatch.product_id !== product.id ||
          explicitBatch.warehouse_id !== register.warehouse_id
        ) {
          throw new AppError({
            statusCode: 409,
            errorCode: 'POS_BATCH_NOT_AVAILABLE',
            title: 'Batch Not Available At Register',
            detail: `Batch "${explicitBatch.batch_number}" does not belong to product "${product.sku}" in this warehouse.`,
          });
        }

        const expRaw: unknown = explicitBatch.expiry_date;
        const expiryStr = expRaw
          ? typeof expRaw === 'string'
            ? expRaw.slice(0, 10)
            : (expRaw as Date).toISOString().slice(0, 10)
          : null;

        if (
          explicitBatch.status === 'EXPIRED' ||
          (expiryStr && expiryStr < todayStr)
        ) {
          throw new AppError({
            statusCode: 409,
            errorCode: 'POS_BATCH_EXPIRED',
            title: 'Expired Batch Blocked',
            detail: `Batch "${explicitBatch.batch_number}" expired on ${expiryStr ?? 'record'} and cannot be sold.`,
          });
        }

        if (explicitBatch.status !== 'ACTIVE') {
          throw new AppError({
            statusCode: 409,
            errorCode: 'POS_BATCH_NOT_AVAILABLE',
            title: 'Batch Unavailable For Sale',
            detail: `Batch "${explicitBatch.batch_number}" has status "${explicitBatch.status}" and cannot be sold.`,
          });
        }

        const availableQty =
          remainingBatchAvailOverlay.get(explicitBatch.id) ?? Quantity.zero();
        if (!allowNegative && availableQty.compare(normalizedBaseQty) < 0) {
          throw new AppError({
            statusCode: 409,
            errorCode: 'INV_INSUFFICIENT_BATCH_STOCK',
            title: 'Insufficient Batch Stock',
            detail: `Batch "${explicitBatch.batch_number}" has only ${availableQty.toDecimalString()} available, but ${normalizedBaseQty.toDecimalString()} was requested.`,
          });
        }
        const remAfterExplicit = availableQty.subtract(normalizedBaseQty);
        remainingBatchAvailOverlay.set(
          explicitBatch.id,
          remAfterExplicit.isNegative() ? Quantity.zero() : remAfterExplicit,
        );

        const resolvedPrice = resolveSlicePrice({
          batchNumber: explicitBatch.batch_number,
          batchSellingPrice:
            explicitBatch.selling_price != null
              ? Money.fromDecimalString(
                  String(explicitBatch.selling_price),
                  currencyCode,
                ).toDecimalString()
              : null,
          batchMinSellingPrice:
            explicitBatch.min_selling_price != null
              ? Money.fromDecimalString(
                  String(explicitBatch.min_selling_price),
                  currencyCode,
                ).toDecimalString()
              : null,
          batchMaxDiscountPct:
            explicitBatch.max_discount_pct != null
              ? String(explicitBatch.max_discount_pct)
              : null,
          batchPricingMode: (explicitBatch.batch_pricing_mode ?? 'EXPLICIT') as
            | 'EXPLICIT'
            | 'INHERIT_PRODUCT',
        });

        slices.push({
          sliceQty: lineQty,
          sliceBaseQty: normalizedBaseQty,
          sliceConvFactorToBase: conversionFactorToBaseStr,
          batchId: explicitBatch.id,
          batchNumber: explicitBatch.batch_number,
          internalBarcode: explicitBatch.internal_barcode ?? null,
          expiryDate: expiryStr,
          effectiveUnitPriceStr: resolvedPrice.effectiveUnitPriceStr,
          minSellingPriceFloor: resolvedPrice.minSellingPriceFloor,
          maxDiscountPctPolicy: resolvedPrice.maxDiscountPctPolicy,
          unitCostSnapshot: Money.fromDecimalString(
            String(explicitBatch.unit_cost),
            currencyCode,
          ).toDecimalString(),
          priceSource: resolvedPrice.priceSource,
        });
      } else {
        const warehouseProdBatches = preloadedBatchesByProdWh.get(product.id) ?? [];
        if (product.allocation_policy === 'MANUAL') {
          if (warehouseProdBatches.length > 0) {
            throw new AppError({
              statusCode: 422,
              errorCode: 'POS_BATCH_SELECTION_REQUIRED',
              title: 'Manual Batch Selection Required',
              detail: `Product "${product.sku}" uses MANUAL batch allocation; select a specific batch before checkout.`,
            });
          }
        }

        // Automatic FEFO/FIFO allocation using prefetched & locked warehouse batches
        const allocPolicy =
          (product.allocation_policy as string | undefined) ??
          (pricingSettingsRow?.default_batch_allocation_policy as string | undefined) ??
          'FEFO';
        const sortedBatches = [...warehouseProdBatches]
          .filter((b) => b.status === 'ACTIVE')
          .sort((a, b) => {
            if (allocPolicy === 'FIFO') {
              const ra = String(a.received_date ?? '');
              const rb = String(b.received_date ?? '');
              if (ra !== rb) return ra.localeCompare(rb);
              const ca = new Date(a.created_at).getTime();
              const cb = new Date(b.created_at).getTime();
              if (ca !== cb) return ca - cb;
              return a.id.localeCompare(b.id);
            }
            const eaRaw: unknown = a.expiry_date;
            const ebRaw: unknown = b.expiry_date;
            const ea = eaRaw ? (typeof eaRaw === 'string' ? eaRaw.slice(0, 10) : (eaRaw as Date).toISOString().slice(0, 10)) : '9999-12-31';
            const eb = ebRaw ? (typeof ebRaw === 'string' ? ebRaw.slice(0, 10) : (ebRaw as Date).toISOString().slice(0, 10)) : '9999-12-31';
            if (ea !== eb) return ea.localeCompare(eb);
            const ra = String(a.received_date ?? '');
            const rb = String(b.received_date ?? '');
            if (ra !== rb) return ra.localeCompare(rb);
            const ca = new Date(a.created_at).getTime();
            const cb = new Date(b.created_at).getTime();
            if (ca !== cb) return ca - cb;
            return a.id.localeCompare(b.id);
          });

        let remainingNeeded = normalizedBaseQty;
        let totalFulfilled = Quantity.zero();
        const allocations: Array<{
          batchRow: (typeof warehouseProdBatches)[number];
          allocatedQty: Quantity;
          expiryStr: string | null;
        }> = [];

        for (const b of sortedBatches) {
          if (!remainingNeeded.isPositive()) break;
          const expRaw: unknown = b.expiry_date;
          const expiryStr = expRaw
            ? typeof expRaw === 'string'
              ? expRaw.slice(0, 10)
              : (expRaw as Date).toISOString().slice(0, 10)
            : null;
          if (expiryStr && expiryStr < todayStr) continue;

          const available = remainingBatchAvailOverlay.get(b.id) ?? Quantity.zero();
          if (!available.isPositive()) continue;

          const take =
            available.compare(remainingNeeded) >= 0 ? remainingNeeded : available;
          remainingBatchAvailOverlay.set(b.id, available.subtract(take));
          allocations.push({ batchRow: b, allocatedQty: take, expiryStr });
          remainingNeeded = remainingNeeded.subtract(take);
          totalFulfilled = totalFulfilled.add(take);
        }

        const unfulfilledQty = remainingNeeded;
        if (
          !allowNegative &&
          (allocations.length === 0 || unfulfilledQty.isPositive())
        ) {
          let allowUnbatchedBalanceFallback = false;
          if (allocations.length === 0 && warehouseProdBatches.length === 0) {
            const balRow = preloadedBalanceByProdId.get(product.id);
            const onHand = balRow
              ? Quantity.fromDecimalString(String(balRow.qty_on_hand))
              : Quantity.zero();
            const reserved = balRow
              ? Quantity.fromDecimalString(
                  String(balRow.qty_reserved ?? '0.000000'),
                )
              : Quantity.zero();
            if (onHand.subtract(reserved).compare(normalizedBaseQty) >= 0) {
              allowUnbatchedBalanceFallback = true;
            }
          }

          if (!allowUnbatchedBalanceFallback) {
            throw new AppError({
              statusCode: 409,
              errorCode: 'INV_INSUFFICIENT_BATCH_STOCK',
              title: 'Insufficient Batch Stock',
              detail: `Insufficient active non-expired batch stock for product "${product.sku}": requested ${normalizedBaseQty.toDecimalString()}, available ${totalFulfilled.toDecimalString()}.`,
            });
          }
        }

        if (allocations.length === 0) {
          const resolvedFallback = resolveSlicePrice({
            batchNumber: product.sku,
            batchSellingPrice: null,
            batchMinSellingPrice: null,
            batchMaxDiscountPct: null,
            batchPricingMode: 'INHERIT_PRODUCT',
          });
          slices.push({
            sliceQty: lineQty,
            sliceBaseQty: normalizedBaseQty,
            sliceConvFactorToBase: conversionFactorToBaseStr,
            batchId: null,
            batchNumber: null,
            internalBarcode: null,
            expiryDate: null,
            effectiveUnitPriceStr: resolvedFallback.effectiveUnitPriceStr,
            minSellingPriceFloor: resolvedFallback.minSellingPriceFloor,
            maxDiscountPctPolicy: resolvedFallback.maxDiscountPctPolicy,
            unitCostSnapshot: product.purchase_cost,
            priceSource: resolvedFallback.priceSource,
          });
        } else {
          for (let aIdx = 0; aIdx < allocations.length; aIdx++) {
            const alloc = allocations[aIdx]!;
            const bMeta = alloc.batchRow;
            const sliceBaseQty = alloc.allocatedQty;

            let sliceQty: Quantity;
            if (allocations.length === 1 && !unfulfilledQty.isPositive()) {
              sliceQty = lineQty;
            } else if (uomCode === product.base_uom) {
              sliceQty = sliceBaseQty;
            } else {
              sliceQty = convertQuantityBetweenUoms({
                quantity: sliceBaseQty.toDecimalString(),
                fromUom: product.base_uom,
                toUom: uomCode,
                productBaseUom: product.base_uom,
                customConversions,
                densityGPerMl: product.density_g_per_ml,
              }).convertedQuantity;
            }

            const resolvedPrice = resolveSlicePrice({
              batchNumber: bMeta.batch_number,
              batchSellingPrice:
                bMeta.selling_price != null
                  ? Money.fromDecimalString(
                      String(bMeta.selling_price),
                      currencyCode,
                    ).toDecimalString()
                  : null,
              batchMinSellingPrice:
                bMeta.min_selling_price != null
                  ? Money.fromDecimalString(
                      String(bMeta.min_selling_price),
                      currencyCode,
                    ).toDecimalString()
                  : null,
              batchMaxDiscountPct:
                bMeta.max_discount_pct != null
                  ? String(bMeta.max_discount_pct)
                  : null,
              batchPricingMode: (bMeta.batch_pricing_mode ?? 'EXPLICIT') as
                | 'EXPLICIT'
                | 'INHERIT_PRODUCT',
            });

            slices.push({
              sliceQty,
              sliceBaseQty,
              sliceConvFactorToBase: conversionFactorToBaseStr,
              batchId: bMeta.id,
              batchNumber: bMeta.batch_number,
              internalBarcode: bMeta.internal_barcode ?? null,
              expiryDate: alloc.expiryStr,
              effectiveUnitPriceStr: resolvedPrice.effectiveUnitPriceStr,
              minSellingPriceFloor: resolvedPrice.minSellingPriceFloor,
              maxDiscountPctPolicy: resolvedPrice.maxDiscountPctPolicy,
              unitCostSnapshot: Money.fromDecimalString(
                String(bMeta.unit_cost),
                currencyCode,
              ).toDecimalString(),
              priceSource: resolvedPrice.priceSource,
            });
          }

          if (unfulfilledQty.isPositive()) {
            const extraQty =
              uomCode === product.base_uom
                ? unfulfilledQty
                : convertQuantityBetweenUoms({
                    quantity: unfulfilledQty.toDecimalString(),
                    fromUom: product.base_uom,
                    toUom: uomCode,
                    productBaseUom: product.base_uom,
                    customConversions,
                    densityGPerMl: product.density_g_per_ml,
                  }).convertedQuantity;
            const resolvedFallback = resolveSlicePrice({
              batchNumber: product.sku,
              batchSellingPrice: null,
              batchMinSellingPrice: null,
              batchMaxDiscountPct: null,
              batchPricingMode: 'INHERIT_PRODUCT',
            });
            slices.push({
              sliceQty: extraQty,
              sliceBaseQty: unfulfilledQty,
              sliceConvFactorToBase: conversionFactorToBaseStr,
              batchId: null,
              batchNumber: null,
              internalBarcode: null,
              expiryDate: null,
              effectiveUnitPriceStr: resolvedFallback.effectiveUnitPriceStr,
              minSellingPriceFloor: resolvedFallback.minSellingPriceFloor,
              maxDiscountPctPolicy: resolvedFallback.maxDiscountPctPolicy,
              unitCostSnapshot: product.purchase_cost,
              priceSource: resolvedFallback.priceSource,
            });
          }
        }
      }
    } else {
      const targetIntakeLotId =
        lineItem.stockIntakeLotId ??
        matchedProductBarcodeRow?.stock_intake_lot_id ??
        null;
      let resolvedIntakeLotId: string | null = null;
      let resolvedIntakeCode: string | null = null;
      let resolvedIntakeSellingPrice: string | null = null;
      let resolvedIntakePriceUom: string | null = null;
      let resolvedIntakeUnitCost: string | null = null;

      if (targetIntakeLotId && product.track_inventory) {
        const lotRow = preloadedIntakeLotById.get(targetIntakeLotId);

        if (
          !lotRow ||
          lotRow.product_id !== product.id ||
          lotRow.warehouse_id !== register.warehouse_id
        ) {
          throw new AppError({
            statusCode: 404,
            errorCode: 'POS_INTAKE_LOT_NOT_FOUND',
            title: 'Stock Intake Reference Not Found',
            detail: `Stock intake reference "${targetIntakeLotId}" was not found for product "${product.sku}" in this warehouse.`,
          });
        }

        if (lotRow.status !== 'ACTIVE') {
          throw new AppError({
            statusCode: 409,
            errorCode: 'POS_INTAKE_LOT_INACTIVE',
            title: 'Referenced Stock Intake Unavailable',
            detail: `Stock intake reference "${lotRow.intake_code}" has status "${lotRow.status}" and cannot be sold.`,
          });
        }

        const availBase =
          remainingIntakeAvailOverlay.get(lotRow.id) ?? Quantity.zero();
        if (!allowNegative && availBase.compare(normalizedBaseQty) < 0) {
          throw new AppError({
            statusCode: 409,
            errorCode: 'POS_INTAKE_LOT_EXHAUSTED',
            title: 'Referenced Stock Intake Exhausted',
            detail: `Stock intake reference "${lotRow.intake_code}" has only ${availBase.toDecimalString()} ${product.base_uom} available, which is insufficient for requested ${normalizedBaseQty.toDecimalString()} ${product.base_uom}.`,
          });
        }
        const remAfterLot = availBase.subtract(normalizedBaseQty);
        remainingIntakeAvailOverlay.set(
          lotRow.id,
          remAfterLot.isNegative() ? Quantity.zero() : remAfterLot,
        );

        resolvedIntakeLotId = lotRow.id;
        resolvedIntakeCode = lotRow.intake_code;
        resolvedIntakeUnitCost = Money.fromDecimalString(
          String(lotRow.purchase_cost_per_base_uom),
          currencyCode,
        ).toDecimalString();
        if (
          lotRow.pricing_mode === 'INTAKE_SPECIFIC' &&
          lotRow.selling_price != null
        ) {
          resolvedIntakeSellingPrice = Money.fromDecimalString(
            String(lotRow.selling_price),
            currencyCode,
          ).toDecimalString();
          resolvedIntakePriceUom = String(
            lotRow.selling_uom || effectivePriceUom,
          ).toUpperCase();
        }
      }

      const matchedPackageConv = customConversions.find(
        (c) =>
          c.uomCode.toUpperCase() === uomCode &&
          c.sellingPrice !== null &&
          c.sellingPrice !== undefined &&
          c.sellingPrice.trim() !== '',
      );
      const barcodePriceOverride =
        matchedProductBarcodeRow?.selling_price_override != null
          ? Money.fromDecimalString(
              String(matchedProductBarcodeRow.selling_price_override),
              currencyCode,
            ).toDecimalString()
          : null;
      const packageExplicitPrice =
        matchedPackageConv?.sellingPrice != null
          ? Money.fromDecimalString(
              matchedPackageConv.sellingPrice,
              currencyCode,
            ).toDecimalString()
          : null;

      let effectiveUnitPriceStr =
        resolvedSerialSellingPrice ??
        barcodePriceOverride ??
        resolvedIntakeSellingPrice ??
        packageExplicitPrice ??
        branchPriceCfg.effectivePrice;

      let slicePriceUom =
        barcodePriceOverride != null
          ? uomCode
          : resolvedIntakeSellingPrice != null && resolvedIntakePriceUom
            ? resolvedIntakePriceUom
            : packageExplicitPrice != null
              ? uomCode
              : effectivePriceUom;

      let resolvedPriceSource: CheckoutSlice['priceSource'] =
        resolvedSerialSellingPrice
          ? 'SERIAL_GROUP'
          : barcodePriceOverride != null
            ? matchedProductBarcodeRow?.price_source_mode === 'INTAKE_SPECIFIC'
              ? 'INTAKE_SPECIFIC'
              : 'PACKAGE_EXPLICIT'
            : resolvedIntakeSellingPrice != null
              ? 'INTAKE_SPECIFIC'
              : packageExplicitPrice != null
                ? 'PACKAGE_EXPLICIT'
                : branchPriceCfg.priceSource === 'BRANCH_OVERRIDE'
                  ? 'BRANCH_OVERRIDE'
                  : 'GLOBAL_PRODUCT';

      if (
        isPriceOverrideAuthorized &&
        lineItem.overrideSellingPrice !== undefined &&
        lineItem.overrideSellingPrice !== null
      ) {
        const overrideMoney = Money.fromDecimalString(
          lineItem.overrideSellingPrice,
          currencyCode,
        );
        if (branchPriceCfg.minSellingPrice) {
          const floorMoney = Money.fromDecimalString(
            branchPriceCfg.minSellingPrice,
            currencyCode,
          );
          if (overrideMoney.compare(floorMoney) < 0) {
            throw new AppError({
              statusCode: 422,
              errorCode: 'POS_BATCH_MIN_PRICE_VIOLATION',
              title: 'Minimum Selling Price Floor Violation',
              detail: `Override price (${overrideMoney.toDecimalString()}) is below minimum selling price floor (${floorMoney.toDecimalString()}).`,
            });
          }
        }
        effectiveUnitPriceStr = overrideMoney.toDecimalString();
        slicePriceUom = uomCode;
        resolvedPriceSource = 'POS_MANUAL_OVERRIDE';
      }

      slices.push({
        sliceQty: lineQty,
        sliceBaseQty: normalizedBaseQty,
        sliceConvFactorToBase: conversionFactorToBaseStr,
        slicePriceUom,
        batchId: null,
        batchNumber: null,
        internalBarcode: resolvedSerialInternalBarcode,
        expiryDate: null,
        stockIntakeLotId: resolvedIntakeLotId,
        intakeCode: resolvedIntakeCode,
        effectiveUnitPriceStr,
        minSellingPriceFloor: branchPriceCfg.minSellingPrice,
        maxDiscountPctPolicy: branchPriceCfg.maxDiscountPct,
        unitCostSnapshot:
          resolvedSerialUnitCost ??
          resolvedIntakeUnitCost ??
          product.purchase_cost,
        priceSource: resolvedPriceSource,
      });
    }

    let totalRequestedDiscount = Money.zero(currencyCode);
    if (lineItem.discountAmount) {
      totalRequestedDiscount = Money.fromDecimalString(
        lineItem.discountAmount,
        currencyCode,
      );
      if (totalRequestedDiscount.isNegative()) {
        throw new AppError({
          statusCode: 400,
          errorCode: 'ERR_VALIDATION_FAILED',
          title: 'Invalid Line Discount',
          detail: 'Line discount cannot be negative.',
        });
      }
    }
    let remainingDiscountToAllocate = totalRequestedDiscount;

    for (let sIdx = 0; sIdx < slices.length; sIdx++) {
      const slice = slices[sIdx]!;
      const pricePerPriceUomMoney = Money.fromDecimalString(
        slice.effectiveUnitPriceStr,
        currencyCode,
      );

      const sliceEffectivePriceUom = slice.slicePriceUom ?? effectivePriceUom;
      let propPricing: ReturnType<typeof computeProportionateUnitPriceAndTotal>;
      try {
        propPricing = computeProportionateUnitPriceAndTotal({
          sellingPricePerPriceUom: pricePerPriceUomMoney.toDecimalString(),
          priceUom: sliceEffectivePriceUom,
          enteredQty: slice.sliceQty.toDecimalString(),
          sellingUom: uomCode,
          currencyCode,
          productBaseUom: product.base_uom,
          customConversions,
          densityGPerMl: product.density_g_per_ml,
        });
      } catch (err) {
        if (err instanceof UomConversionError) {
          throw new AppError({
            statusCode: 400,
            errorCode: 'CAT_INVALID_UOM_CONVERSION',
            title: 'Incompatible Pricing UoM',
            detail: err.message,
          });
        }
        throw err;
      }

      const unitPriceMoney = propPricing.unitPriceInSellingUom;
      const resolvedEntrySource: LineEntrySource =
        lineItem.entrySource ??
        ((product.product_qty_mode ?? 'STANDARD') === 'VARIABLE'
          ? 'MANUAL_WEIGHT'
          : 'MANUAL');

      let lineDiscountMoney = Money.zero(currencyCode);
      if (totalRequestedDiscount.isPositive()) {
        if (sIdx === slices.length - 1 || slices.length === 1) {
          lineDiscountMoney = remainingDiscountToAllocate;
        } else if (normalizedBaseQty.microUnits > 0n) {
          const sliceScaledDiscount =
            (totalRequestedDiscount.scaledUnits * slice.sliceBaseQty.microUnits) /
            normalizedBaseQty.microUnits;
          lineDiscountMoney = Money.fromScaledUnits(
            sliceScaledDiscount,
            currencyCode,
          );
          remainingDiscountToAllocate =
            remainingDiscountToAllocate.subtract(lineDiscountMoney);
        }

        if (lineDiscountMoney.isPositive()) {
          const qtyInPriceUomStr =
            sliceEffectivePriceUom === product.base_uom
              ? slice.sliceBaseQty.toDecimalString()
              : sliceEffectivePriceUom === uomCode
                ? slice.sliceQty.toDecimalString()
                : convertQuantityBetweenUoms({
                    quantity: slice.sliceQty.toDecimalString(),
                    fromUom: uomCode,
                    toUom: sliceEffectivePriceUom,
                    productBaseUom: product.base_uom,
                    customConversions,
                    densityGPerMl: product.density_g_per_ml,
                  }).convertedQuantity.toDecimalString();

          const policyCheck = validateDiscountAgainstPolicy({
            grossLineTotal: propPricing.effectiveLineSubtotal.toDecimalString(),
            discountAmount: lineDiscountMoney.toDecimalString(),
            baseQty: qtyInPriceUomStr,
            maxDiscountPct: slice.maxDiscountPctPolicy,
            minSellingPrice: slice.minSellingPriceFloor,
            currencyCode,
          });
          if (!policyCheck.allowed) {
            const isFloorViolation = policyCheck.reason?.includes('minimum selling price');
            throw new AppError({
              statusCode: 422,
              errorCode: isFloorViolation
                ? 'PRICING_MIN_PRICE_VIOLATION'
                : 'PRICING_MAX_DISCOUNT_EXCEEDED',
              title: isFloorViolation
                ? 'Minimum Selling Price Floor Violation'
                : 'Discount Exceeds Policy Limit',
              detail:
                policyCheck.reason ??
                `Discount exceeds pricing policy limit for "${product.sku}".`,
            });
          }
        }
      }

      let lineCalc;
      try {
        lineCalc = calculateLinePricingAndTax({
          unitPrice:
            uomCode === sliceEffectivePriceUom
              ? unitPriceMoney
              : propPricing.effectiveLineSubtotal,
          quantity:
            uomCode === sliceEffectivePriceUom ? slice.sliceQty : Quantity.fromInteger(1),
          lineDiscount: lineDiscountMoney,
          isTaxInclusive: false,
          taxRules: lineTaxRules,
        });
      } catch (err: unknown) {
        throw new AppError({
          statusCode: 400,
          errorCode: 'ERR_VALIDATION_FAILED',
          title: 'Line Price Calculation Error',
          detail: (err as Error).message,
        });
      }

      subtotalAccumulator = subtotalAccumulator.add(lineCalc.grossLineAmount);
      totalLineDiscounts = totalLineDiscounts.add(lineCalc.discountAmount);
      totalTaxes = totalTaxes.add(lineCalc.totalTaxAmount);

      processedLines.push({
        lineNumber: processedLines.length + 1,
        productId: product.id,
        sku: product.sku,
        productName: product.name,
        uomCode,
        quantity: slice.sliceQty,
        conversionFactorToBase: slice.sliceConvFactorToBase,
        normalizedBaseQty: slice.sliceBaseQty,
        priceUom: sliceEffectivePriceUom,
        pricePerPriceUom: pricePerPriceUomMoney,
        entrySource: resolvedEntrySource,
        unitPrice: unitPriceMoney,
        discountAmount: lineCalc.discountAmount,
        taxAmount: lineCalc.totalTaxAmount,
        lineTotal: lineCalc.lineTotalWithTax,
        trackInventory: product.track_inventory,
        trackingMode: product.tracking_mode ?? 'NONE',
        valuationMethod: product.valuation_method ?? 'MOVING_AVG',
        unitCostSnapshot: slice.unitCostSnapshot,
        batchId: slice.batchId,
        batchNumber: slice.batchNumber,
        internalBarcode: slice.internalBarcode,
        expiryDate: slice.expiryDate,
        stockIntakeLotId: slice.stockIntakeLotId ?? null,
        intakeCode: slice.intakeCode ?? null,
        scannedBarcode: lineItem.scannedBarcode?.trim() ?? null,
        priceSource: slice.priceSource,
        serialId:
          product.tracking_mode === 'SERIAL' && sIdx === 0 ? serialId : null,
        serialGroupId:
          product.tracking_mode === 'SERIAL' && sIdx === 0
            ? resolvedSerialGroupId
            : null,
        serialNumber:
          product.tracking_mode === 'SERIAL' && sIdx === 0
            ? resolvedSerialNumber
            : null,
        serialInternalBarcode:
          product.tracking_mode === 'SERIAL' && sIdx === 0
            ? resolvedSerialInternalBarcode
            : null,
      });
    }
  }

  // Order level discount
  let orderDiscountMoney = Money.zero(currencyCode);
  if (input.orderDiscountAmount) {
    orderDiscountMoney = Money.fromDecimalString(
      input.orderDiscountAmount,
      currencyCode,
    );
    if (orderDiscountMoney.isNegative()) {
      throw new AppError({
        statusCode: 400,
        errorCode: 'ERR_VALIDATION_FAILED',
        title: 'Negative Order Discount Forbidden',
        detail: 'Order discount cannot be negative.',
      });
    }

    // Require TENANT_OWNER, ORG_ADMIN, or BRANCH_MANAGER for arbitrary order-level discounts (BUG-096)
    const discountAuthCtx = await resolveMemberAuthorizationContext(trx);
    const isPrivileged = discountAuthCtx.roleCodes.some(
      (code) =>
        code === 'TENANT_OWNER' ||
        code === 'ORG_ADMIN' ||
        code === 'BRANCH_MANAGER',
    );
    if (!isPrivileged) {
      throw new AppError({
        statusCode: 403,
        errorCode: 'POS_UNAUTHORIZED_DISCOUNT',
        title: 'Unauthorized Order Discount',
        detail: 'Cashiers are not permitted to apply arbitrary order discounts without supervisor authorization.',
      });
    }
  }

  const totalDiscountMoney = totalLineDiscounts.add(orderDiscountMoney);
  const netSubtotalMoney = subtotalAccumulator.subtract(totalDiscountMoney);
  const grandTotalMoney = netSubtotalMoney.add(totalTaxes);

  // 4b. Pre-validate available stock for all trackable items in the cart in a single query (BUG-020 / BUG-POS-PERF-001)
  if (!allowNegative) {
    const requiredQuantitiesByProduct = new Map<
      string,
      { qty: Quantity; sku: string; name: string }
    >();
    for (const line of processedLines) {
      if (line.trackInventory) {
        const existing = requiredQuantitiesByProduct.get(line.productId);
        if (existing) {
          existing.qty = existing.qty.add(line.normalizedBaseQty);
        } else {
          requiredQuantitiesByProduct.set(line.productId, {
            qty: line.normalizedBaseQty,
            sku: line.sku,
            name: line.productName,
          });
        }
      }
    }

    // Step 4b uses the prefetched & FOR UPDATE locked balanceByProdId (zero extra DB round-trip)
    for (const [productId, req] of requiredQuantitiesByProduct.entries()) {
      const balanceRow = preloadedBalanceByProdId.get(productId);
      const onHand = balanceRow
        ? Quantity.fromDecimalString(String(balanceRow.qty_on_hand))
        : Quantity.zero();
      const reserved = balanceRow
        ? Quantity.fromDecimalString(String(balanceRow.qty_reserved))
        : Quantity.zero();
      const available = onHand.subtract(reserved);

      if (available.compare(req.qty) < 0) {
        throw new AppError({
          statusCode: 409,
          errorCode: 'INV_INSUFFICIENT_AVAILABLE_STOCK',
          title: 'Insufficient Available Stock',
          detail: `Product "${req.name}" (${req.sku}) has only ${available.toDecimalString()} available in warehouse, but ${req.qty.toDecimalString()} was requested in cart.`,
          extensions: {
            productId,
            available: available.toDecimalString(),
            requested: req.qty.toDecimalString(),
          },
        });
      }
    }
  }

  // Validate Payments
  if (input.payments.length === 0) {
    throw new AppError({
      statusCode: 422,
      errorCode: 'POS_INSUFFICIENT_PAYMENT',
      title: 'Payment Required',
      detail: 'At least one payment method is required to complete the sale.',
    });
  }

  if (input.payments.length > 1) {
    await assertFeatureEntitlement(
      trx,
      'posPaymentSplit',
      'Split POS payments require the Pro plan or higher.',
    );
  }
  if (input.payments.some((p) => p.paymentMethod === 'CARD')) {
    await assertFeatureEntitlement(
      trx,
      'posPaymentCard',
      'Card POS payments require the Pro plan or higher.',
    );
  }
  if (input.payments.some((p) => p.paymentMethod === 'BANK_TRANSFER')) {
    await assertFeatureEntitlement(
      trx,
      'posPaymentBankTransfer',
      'Bank transfer POS payments require the Pro plan or higher.',
    );
  }

  // Pre-validate Customer Credit if paying by CREDIT
  const creditPayment = input.payments.find((p) => p.paymentMethod === 'CREDIT');
  let customerCreditAccount: {
    id: string;
    customer_id: string;
    credit_limit: string | number;
    current_balance: string | number;
    available_credit: string | number;
    status: string;
    hold_reason: string | null;
    credit_terms: string;
    custom_term_days: number | null;
  } | null = null;

  if (creditPayment) {
    if (!input.customerId) {
      throw new AppError({
        statusCode: 400,
        errorCode: 'CREDIT_CUSTOMER_REQUIRED_FOR_CREDIT_SALE',
        title: 'Customer Required for Credit Sale',
        detail: 'Credit payment method requires selecting a customer with an active credit account.',
      });
    }

    const creditAcc = await trx.db
      .selectFrom('customer_credit_accounts')
      .select([
        'id',
        'customer_id',
        'credit_limit',
        'current_balance',
        'available_credit',
        'status',
        'hold_reason',
        'credit_terms',
        'custom_term_days',
      ])
      .where('tenant_id', '=', trx.tenantId)
      .where('customer_id', '=', input.customerId)
      .forUpdate()
      .executeTakeFirst();

    if (!creditAcc) {
      throw new AppError({
        statusCode: 404,
        errorCode: 'CREDIT_ACCOUNT_NOT_FOUND',
        title: 'Credit Account Not Found',
        detail: `No customer credit account found for customer "${input.customerId}".`,
      });
    }

    if (creditAcc.status !== 'ACTIVE') {
      throw new AppError({
        statusCode: 409,
        errorCode: 'CREDIT_ACCOUNT_NOT_ACTIVE',
        title: 'Customer Credit Account Not Active',
        detail: `Credit account is currently ${creditAcc.status}${creditAcc.hold_reason ? `: ${creditAcc.hold_reason}` : ''}.`,
      });
    }

    const creditPayAmount = Money.fromDecimalString(creditPayment.amount, currencyCode);
    const availableCreditMoney = Money.fromDecimalString(String(creditAcc.available_credit), currencyCode);

    if (creditPayAmount.compare(availableCreditMoney) > 0) {
      const creditAuthCtx = await resolveMemberAuthorizationContext(trx);
      const canOverride = creditAuthCtx.roleCodes.some(
        (code) =>
          code === 'TENANT_OWNER' ||
          code === 'ORG_ADMIN' ||
          code === 'BRANCH_MANAGER',
      );

      if (!canOverride) {
        throw new AppError({
          statusCode: 409,
          errorCode: 'CREDIT_LIMIT_EXCEEDED',
          title: 'Credit Limit Exceeded',
          detail: `Credit sale of LKR ${creditPayAmount.toDecimalString()} exceeds available credit of LKR ${availableCreditMoney.toDecimalString()}. Supervisor approval is required.`,
        });
      }
    }

    customerCreditAccount = creditAcc;
  }

  let totalPaidMoney = Money.zero(currencyCode);
  let totalTenderedMoney = Money.zero(currencyCode);
  let totalChangeGivenMoney = Money.zero(currencyCode);

  for (const pay of input.payments) {
    const payAmount = Money.fromDecimalString(pay.amount, currencyCode);
    const payTendered = Money.fromDecimalString(pay.tenderedAmount, currencyCode);

    if (!payAmount.isPositive()) {
      throw new AppError({
        statusCode: 400,
        errorCode: 'ERR_VALIDATION_FAILED',
        title: 'Invalid Payment Amount',
        detail: 'Payment amount must be strictly positive.',
      });
    }

    if (pay.paymentMethod === 'CASH') {
      if (payTendered.compare(payAmount) < 0) {
        throw new AppError({
          statusCode: 422,
          errorCode: 'POS_INSUFFICIENT_PAYMENT',
          title: 'Insufficient Cash Tendered',
          detail: `Tendered amount "${payTendered.toDecimalString()}" is less than payment amount "${payAmount.toDecimalString()}".`,
        });
      }
      const changeDue = payTendered.subtract(payAmount);
      totalChangeGivenMoney = totalChangeGivenMoney.add(changeDue);
    } else {
      // CARD or OTHER: tendered must equal amount
      if (!payTendered.equals(payAmount)) {
        throw new AppError({
          statusCode: 400,
          errorCode: 'ERR_VALIDATION_FAILED',
          title: 'Non-Cash Tender Mismatch',
          detail: 'For non-cash payments, tendered amount must equal the payment amount.',
        });
      }
    }

    totalPaidMoney = totalPaidMoney.add(payAmount);
    totalTenderedMoney = totalTenderedMoney.add(payTendered);
  }

  if (totalPaidMoney.compare(grandTotalMoney) < 0) {
    throw new AppError({
      statusCode: 422,
      errorCode: 'POS_INSUFFICIENT_PAYMENT',
      title: 'Insufficient Total Payment',
      detail: `Total paid "${totalPaidMoney.toDecimalString()}" is less than grand total "${grandTotalMoney.toDecimalString()}".`,
    });
  }

  // 5. ATOMIC INVENTORY DEDUCTIONS (with preloaded & locked rows + batched ledger/balance writes to minimize DB round-trips)
  const balanceAfterByProduct = new Map<string, string>();
  const batchAvailableAfterByBatch = new Map<string, string>();
  const missingIntakeLotIds = new Set<string>();
  const batchIdsToRefresh = new Set<string>();
  const soldSerialIds: string[] = [];
  const deferredStockBatch: DeferredStockMovementBatch = {
    ledgerRows: [],
    balanceInserts: new Map(),
    balanceUpdates: new Map(),
    batchUpdates: new Map(),
    auditEntries: [],
    outboxEvents: [],
  };

  for (const line of processedLines) {
    if (line.trackInventory) {
      const deductionQtyStr = `-${line.quantity.toDecimalString()}`;
      const lineMoveIdempotencyKey = generateUuidV7();
      const pRow = productById.get(line.productId)!;
      const convMap = new Map<string, string>();
      convMap.set(pRow.base_uom, Quantity.fromInteger(1).toDecimalString());
      for (const c of unitConvsByProductId.get(pRow.id) ?? []) {
        convMap.set(
          c.uom_code,
          Quantity.fromDecimalString(c.conversion_factor_to_base).toDecimalString(),
        );
      }
      const rawAllowed = pRow.allowed_selling_uoms;
      const allowedSellingUoms = Array.isArray(rawAllowed)
        ? rawAllowed.map((u) => String(u).trim().toUpperCase()).filter(Boolean)
        : [pRow.base_uom];
      const preloadedBal = preloadedBalanceByProdId.get(line.productId);
      const preloadedBatch = line.batchId ? preloadedBatchById.get(line.batchId) ?? null : null;
      const preloadedSerial = line.serialId ? preloadedSerialById.get(line.serialId) ?? null : null;
      const preloadedExplicitLot = line.stockIntakeLotId
        ? preloadedIntakeLotById.get(line.stockIntakeLotId) ?? null
        : null;
      const preloadedActiveLots = preloadedActiveIntakeLotsByProdId.get(line.productId) ?? [];

      const moveResult = await postStockMovement(
        trx,
        lineMoveIdempotencyKey,
        {
          branchId: register.branch_id,
          warehouseId: register.warehouse_id,
          productId: line.productId,
          batchId: line.batchId ?? null,
          serialId: line.serialId ?? null,
          stockIntakeLotId: line.stockIntakeLotId ?? null,
          movementType: 'STOCK_OUT',
          quantity: deductionQtyStr,
          uomCode: line.uomCode,
          unitCost: line.unitCostSnapshot,
          referenceType: 'POS_SALE',
          referenceId: saleId,
          entrySource:
            line.entrySource === 'MANUAL_WEIGHT' ||
            line.entrySource === 'SCALE_WEIGHT'
              ? line.entrySource
              : 'POS_SALE',
          allowNegativeStockOverride: input.allowNegativeStockOverride ?? false,
          overrideReason: input.overrideReason ?? null,
        },
        {
          skipPermissionCheck: true,
          skipRealtimePublish: true,
          preloadedContext: {
            subscriptionVerified: true,
            baseCurrency: currencyCode,
            skipBalanceLock: Boolean(preloadedBal),
            existingBalance: preloadedBal ?? null,
            preloadedBatchRow: preloadedBatch,
            preloadedSerialRow: preloadedSerial,
            preloadedExplicitIntakeLot: preloadedExplicitLot,
            preloadedActiveIntakeLots: preloadedActiveLots,
            deferredBatch: deferredStockBatch,
            onBalanceCreated: (newBalRow) => {
              preloadedBalanceByProdId.set(line.productId, newBalRow);
            },
            warehouseMeta: {
              warehouseId: register.warehouse_id,
              branchId: register.branch_id,
              allowNegativeStock: Boolean(warehouseRow?.allow_negative_stock ?? false),
            },
            product: {
              id: pRow.id,
              sku: pRow.sku,
              name: pRow.name,
              status: pRow.status,
              productType: pRow.product_type,
              trackInventory: pRow.track_inventory,
              trackingMode: (pRow.tracking_mode ?? 'NONE') as TrackingMode,
              valuationMethod: (pRow.valuation_method ?? 'MOVING_AVG') as ValuationMethod,
              baseUom: pRow.base_uom,
              productQtyMode: (pRow.product_qty_mode ?? 'STANDARD') as ProductQtyMode,
              measurementCategory: (pRow.measurement_category ?? null) as MeasurementCategory | null,
              purchaseUom: pRow.purchase_uom ?? pRow.base_uom,
              priceUom: pRow.price_uom ?? pRow.base_uom,
              allowedSellingUoms,
              qtyDecimalPrecision: pRow.qty_decimal_precision ?? 0,
              densityGPerMl: pRow.density_g_per_ml ? String(pRow.density_g_per_ml) : null,
              purchaseCost: String(pRow.purchase_cost),
              reorderPoint: String(pRow.reorder_point),
              reorderQty: String(pRow.reorder_qty),
              unitConversions: convMap,
            },
          },
        },
      );

      if (moveResult.unitCost) {
        (line as { unitCostSnapshot: string }).unitCostSnapshot = moveResult.unitCost;
      }

      if (!line.stockIntakeLotId && moveResult.stockIntakeLotId) {
        line.stockIntakeLotId = moveResult.stockIntakeLotId;
        const knownLot = preloadedIntakeLotById.get(moveResult.stockIntakeLotId);
        if (moveResult.intakeCode) {
          line.intakeCode = moveResult.intakeCode;
        } else if (knownLot) {
          line.intakeCode = knownLot.intake_code;
        } else {
          missingIntakeLotIds.add(moveResult.stockIntakeLotId);
        }
      }

      balanceAfterByProduct.set(line.productId, moveResult.balanceAfter);
      if (line.batchId) {
        if (preloadedBatch) {
          batchAvailableAfterByBatch.set(
            line.batchId,
            Quantity.fromDecimalString(String(preloadedBatch.current_quantity)).toDecimalString(),
          );
        } else {
          batchIdsToRefresh.add(line.batchId);
        }
      }
      if (line.serialId) {
        soldSerialIds.push(line.serialId);
      }
    }
  }

  // Flush batched immutable ledger entries FIRST so `inventory_balances_ledger_integrity_trg` succeeds
  if (deferredStockBatch.ledgerRows.length > 0) {
    await trx.db
      .insertInto('stock_ledger_entries')
      .values(deferredStockBatch.ledgerRows)
      .execute();
  }
  if (deferredStockBatch.balanceInserts.size > 0) {
    await trx.db
      .insertInto('inventory_balances')
      .values([...deferredStockBatch.balanceInserts.values()])
      .execute();
  }

  const flushInventoryUpdates: Promise<unknown>[] = [];
  if (deferredStockBatch.balanceUpdates.size === 1) {
    const bu = [...deferredStockBatch.balanceUpdates.values()][0]!;
    flushInventoryUpdates.push(
      trx.db
        .updateTable('inventory_balances')
        .set({
          qty_on_hand: bu.qty_on_hand,
          moving_avg_cost: bu.moving_avg_cost,
          total_inventory_value: bu.total_inventory_value,
          last_ledger_entry_id: bu.last_ledger_entry_id,
          last_movement_at: bu.last_movement_at,
          sync_version: bu.sync_version,
          updated_at: bu.updated_at,
        })
        .where('tenant_id', '=', trx.tenantId)
        .where('id', '=', bu.id)
        .execute(),
    );
  } else if (deferredStockBatch.balanceUpdates.size > 1) {
    const valuesSql = sql.join(
      [...deferredStockBatch.balanceUpdates.values()].map(
        (bu) =>
          sql`(${bu.id}::uuid, ${bu.qty_on_hand}::numeric(18, 6), ${bu.moving_avg_cost}::numeric(19, 4), ${bu.total_inventory_value}::numeric(19, 4), ${bu.last_ledger_entry_id}::uuid, ${bu.last_movement_at.toISOString()}::timestamptz, ${bu.sync_version}::bigint, ${bu.updated_at.toISOString()}::timestamptz)`,
      ),
    );
    flushInventoryUpdates.push(
      sql`UPDATE inventory_balances AS b SET qty_on_hand = v.qty_on_hand, moving_avg_cost = v.moving_avg_cost, total_inventory_value = v.total_inventory_value, last_ledger_entry_id = v.last_ledger_entry_id, last_movement_at = v.last_movement_at, sync_version = v.sync_version, updated_at = v.updated_at FROM (VALUES ${valuesSql}) AS v(id, qty_on_hand, moving_avg_cost, total_inventory_value, last_ledger_entry_id, last_movement_at, sync_version, updated_at) WHERE b.tenant_id = ${trx.tenantId}::uuid AND b.id = v.id`.execute(
        trx.db,
      ),
    );
  }

  if (deferredStockBatch.batchUpdates.size === 1) {
    const btu = [...deferredStockBatch.batchUpdates.values()][0]!;
    flushInventoryUpdates.push(
      trx.db
        .updateTable('inventory_batches')
        .set({
          current_quantity: btu.current_quantity,
          status: btu.status,
          updated_at: btu.updated_at,
        })
        .where('tenant_id', '=', trx.tenantId)
        .where('id', '=', btu.id)
        .execute(),
    );
  } else if (deferredStockBatch.batchUpdates.size > 1) {
    const batchValuesSql = sql.join(
      [...deferredStockBatch.batchUpdates.values()].map(
        (btu) =>
          sql`(${btu.id}::uuid, ${btu.current_quantity}::numeric(18, 6), ${btu.status}::text, ${btu.updated_at.toISOString()}::timestamptz)`,
      ),
    );
    flushInventoryUpdates.push(
      sql`UPDATE inventory_batches AS b SET current_quantity = v.current_quantity, status = v.status, updated_at = v.updated_at FROM (VALUES ${batchValuesSql}) AS v(id, current_quantity, status, updated_at) WHERE b.tenant_id = ${trx.tenantId}::uuid AND b.id = v.id`.execute(
        trx.db,
      ),
    );
  }

  if (flushInventoryUpdates.length > 0) {
    await Promise.all(flushInventoryUpdates);
  }

  if (missingIntakeLotIds.size > 0 || batchIdsToRefresh.size > 0 || soldSerialIds.length > 0) {
    const [lotSnaps, batchSnaps] = await Promise.all([
      missingIntakeLotIds.size > 0
        ? trx.db
            .selectFrom('stock_intake_lots')
            .select(['id', 'intake_code'])
            .where('tenant_id', '=', trx.tenantId)
            .where('id', 'in', [...missingIntakeLotIds])
            .execute()
        : Promise.resolve([]),
      batchIdsToRefresh.size > 0
        ? trx.db
            .selectFrom('inventory_batches')
            .select(['id', 'current_quantity'])
            .where('tenant_id', '=', trx.tenantId)
            .where('id', 'in', [...batchIdsToRefresh])
            .execute()
        : Promise.resolve([]),
      soldSerialIds.length > 0
        ? trx.db
            .updateTable('inventory_serials')
            .set({ last_sale_invoice_id: saleId })
            .where('tenant_id', '=', trx.tenantId)
            .where('id', 'in', soldSerialIds)
            .execute()
        : Promise.resolve(undefined),
    ]);
    const lotCodeById = new Map(lotSnaps.map((l) => [l.id, l.intake_code]));
    for (const line of processedLines) {
      if (line.stockIntakeLotId && !line.intakeCode) {
        line.intakeCode = lotCodeById.get(line.stockIntakeLotId) ?? null;
      }
    }
    for (const bSnap of batchSnaps) {
      batchAvailableAfterByBatch.set(
        bSnap.id,
        Quantity.fromDecimalString(String(bSnap.current_quantity)).toDecimalString(),
      );
    }
  }

  // 6. INSERT SALE HEADER
  const assignedShiftId: string | null = input.shiftId ?? prefetchedOpenShiftRow?.id ?? null;

  const invoiceRow = await trx.db
    .insertInto('sales_invoices')
    .values({
      id: saleId,
      tenant_id: trx.tenantId,
      branch_id: register.branch_id,
      warehouse_id: register.warehouse_id,
      register_id: register.id,
      shift_id: assignedShiftId,
      customer_id: input.customerId ?? null,
      cashier_user_id: trx.userId,
      invoice_number: invoiceNumber,
      status: 'COMPLETED',
      currency_code: currencyCode,
      exchange_rate_to_base: '1.00000000',
      subtotal_amount: subtotalAccumulator.toDecimalString(),
      discount_amount: totalDiscountMoney.toDecimalString(),
      tax_amount: totalTaxes.toDecimalString(),
      rounding_adjustment: '0.0000',
      grand_total: grandTotalMoney.toDecimalString(),
      total_paid: totalPaidMoney.toDecimalString(),
      change_given: totalChangeGivenMoney.toDecimalString(),
      customer_name: input.customerName?.trim() || null,
      notes: input.notes?.trim() || null,
      voided_at: null,
      void_reason: null,
      voided_by_user_id: null,
      idempotency_key: idempotencyKey,
      metadata_json: JSON.stringify({ traceId: trx.tenantContext.traceId }),
    })
    .returningAll()
    .executeTakeFirstOrThrow();

  // 7. INSERT IMMUTABLE LINE SNAPSHOTS
  const lineResponses: Array<{
    id: string;
    lineNumber: number;
    productId: string;
    sku: string;
    productName: string;
    uomCode: string;
    quantity: string;
    unitPrice: string;
    discountAmount: string;
    taxAmount: string;
    lineTotal: string;
    unitCostSnapshot?: string;
    batchId?: string | null;
    batchNumber?: string | null;
    internalBarcode?: string | null;
    expiryDate?: string | null;
    priceSource?:
      | 'BATCH_EXPLICIT'
      | 'SERIAL_GROUP'
      | 'INTAKE_SPECIFIC'
      | 'PACKAGE_EXPLICIT'
      | 'POS_MANUAL_OVERRIDE'
      | 'PRODUCT_FALLBACK'
      | 'BRANCH_OVERRIDE'
      | 'GLOBAL_PRODUCT'
      | null;
    stockIntakeLotId?: string | null;
    intakeCode?: string | null;
    scannedBarcode?: string | null;
    serialId?: string | null;
    serialGroupId?: string | null;
    serialNumber?: string | null;
    serialInternalBarcode?: string | null;
    originalEnteredQty?: string | null;
    originalUomCode?: string | null;
    conversionFactorToBase?: string | null;
    normalizedBaseQty?: string | null;
    priceUom?: string | null;
    pricePerPriceUom?: string | null;
    entrySource?: string;
  }> = [];

  const lineInsertRows = processedLines.map((line) => {
    const lineId = generateUuidV7();
    lineResponses.push({
      id: lineId,
      lineNumber: line.lineNumber,
      productId: line.productId,
      sku: line.sku,
      productName: line.productName,
      uomCode: line.uomCode,
      quantity: line.quantity.toDecimalString(),
      unitPrice: line.unitPrice.toDecimalString(),
      discountAmount: line.discountAmount.toDecimalString(),
      taxAmount: line.taxAmount.toDecimalString(),
      lineTotal: line.lineTotal.toDecimalString(),
      unitCostSnapshot: line.unitCostSnapshot,
      batchId: line.batchId ?? null,
      batchNumber: line.batchNumber ?? null,
      internalBarcode: line.internalBarcode ?? null,
      expiryDate: line.expiryDate ?? null,
      priceSource: line.priceSource ?? null,
      stockIntakeLotId: line.stockIntakeLotId ?? null,
      intakeCode: line.intakeCode ?? null,
      scannedBarcode: line.scannedBarcode ?? null,
      serialId: line.serialId ?? null,
      serialGroupId: line.serialGroupId ?? null,
      serialNumber: line.serialNumber ?? null,
      serialInternalBarcode: line.serialInternalBarcode ?? null,
      originalEnteredQty: line.quantity.toDecimalString(),
      originalUomCode: line.uomCode,
      conversionFactorToBase: line.conversionFactorToBase,
      normalizedBaseQty: line.normalizedBaseQty.toDecimalString(),
      priceUom: line.priceUom,
      pricePerPriceUom: line.pricePerPriceUom.toDecimalString(),
      entrySource: line.entrySource,
    });
    return {
      id: lineId,
      tenant_id: trx.tenantId,
      invoice_id: saleId,
      line_number: line.lineNumber,
      product_id: line.productId,
      sku: line.sku,
      product_name: line.productName,
      uom_code: line.uomCode,
      quantity: line.quantity.toDecimalString(),
      unit_price: line.unitPrice.toDecimalString(),
      discount_amount: line.discountAmount.toDecimalString(),
      tax_amount: line.taxAmount.toDecimalString(),
      line_total: line.lineTotal.toDecimalString(),
      tax_rate_snapshot: JSON.stringify({}),
      unit_cost_snapshot: line.unitCostSnapshot,
      batch_id: line.batchId ?? null,
      serial_id: line.serialId ?? null,
      serial_group_id: line.serialGroupId ?? null,
      serial_number: line.serialNumber ?? null,
      serial_internal_barcode: line.serialInternalBarcode ?? null,
      original_entered_qty: line.quantity.toDecimalString(),
      original_uom_code: line.uomCode,
      conversion_factor_to_base: line.conversionFactorToBase,
      normalized_base_qty: line.normalizedBaseQty.toDecimalString(),
      price_uom: line.priceUom,
      price_per_price_uom: line.pricePerPriceUom.toDecimalString(),
      entry_source: line.entrySource,
      stock_intake_lot_id: line.stockIntakeLotId ?? null,
      intake_code_snapshot: line.intakeCode ?? null,
      scanned_barcode: line.scannedBarcode ?? null,
    };
  });

  if (lineInsertRows.length > 0) {
    await trx.db.insertInto('sales_invoice_lines').values(lineInsertRows).execute();
  }

  // 8. INSERT PAYMENT RECORDS
  const paymentResponses: Array<{
    id: string;
    paymentMethod: 'CASH' | 'CARD' | 'OTHER' | 'CREDIT' | 'BANK_TRANSFER' | 'CHEQUE';
    amount: string;
    currencyCode: string;
    status: 'COMPLETED' | 'VOIDED';
    tenderedAmount: string;
    changeAmount: string;
    cardReference: string | null;
    cardLastFour: string | null;
    createdAt: string;
  }> = [];

  const paymentInsertRows = input.payments.map((pay) => {
    const paymentId = generateUuidV7();
    const payAmountMoney = Money.fromDecimalString(pay.amount, currencyCode);
    const payTenderedMoney = Money.fromDecimalString(pay.tenderedAmount, currencyCode);
    const changeDueMoney =
      pay.paymentMethod === 'CASH'
        ? payTenderedMoney.subtract(payAmountMoney)
        : Money.zero(currencyCode);
    return {
      pay,
      payAmountMoney,
      values: {
        id: paymentId,
        tenant_id: trx.tenantId,
        invoice_id: saleId,
        payment_method: pay.paymentMethod,
        amount: payAmountMoney.toDecimalString(),
        currency_code: currencyCode,
        status: 'COMPLETED' as const,
        tendered_amount: payTenderedMoney.toDecimalString(),
        change_amount: changeDueMoney.toDecimalString(),
        card_reference: pay.cardReference?.trim() || null,
        card_last_four: pay.cardLastFour?.trim() || null,
        notes: pay.notes?.trim() || null,
        recorded_by_user_id: trx.userId,
      },
    };
  });

  const insertedPayRows =
    paymentInsertRows.length > 0
      ? await trx.db
          .insertInto('sales_payments')
          .values(paymentInsertRows.map((p) => p.values))
          .returningAll()
          .execute()
      : [];

  for (let i = 0; i < paymentInsertRows.length; i++) {
    const { pay, payAmountMoney } = paymentInsertRows[i]!;
    const payRow = insertedPayRows[i]!;

    if (customerCreditAccount && pay.paymentMethod === 'CREDIT') {
      let daysToAdd = 30;
      if (customerCreditAccount.credit_terms === 'IMMEDIATE') daysToAdd = 0;
      else if (customerCreditAccount.credit_terms === 'NET_7') daysToAdd = 7;
      else if (customerCreditAccount.credit_terms === 'NET_14') daysToAdd = 14;
      else if (customerCreditAccount.credit_terms === 'NET_30') daysToAdd = 30;
      else if (customerCreditAccount.credit_terms === 'NET_60') daysToAdd = 60;
      else if (customerCreditAccount.credit_terms === 'NET_90') daysToAdd = 90;
      else if (customerCreditAccount.credit_terms === 'CUSTOM') daysToAdd = customerCreditAccount.custom_term_days ?? 30;

      const dueDateObj = new Date();
      dueDateObj.setDate(dueDateObj.getDate() + daysToAdd);
      const dueDateStr = dueDateObj.toISOString().slice(0, 10);

      const txRef = `CTX-${new Date().toISOString().slice(0, 7).replace('-', '')}-${generateUuidV7().slice(-5).toUpperCase()}`;
      const prevBalMoney = Money.fromDecimalString(String(customerCreditAccount.current_balance), currencyCode);
      const newBalMoney = prevBalMoney.add(payAmountMoney);
      const creditLimitMoney = Money.fromDecimalString(String(customerCreditAccount.credit_limit), currencyCode);
      const newAvailMoney = creditLimitMoney.compare(newBalMoney) > 0 ? creditLimitMoney.subtract(newBalMoney) : Money.zero(currencyCode);

      await trx.db.insertInto('customer_credit_transactions').values({
        id: generateUuidV7(),
        tenant_id: trx.tenantId,
        account_id: customerCreditAccount.id,
        customer_id: customerCreditAccount.customer_id,
        branch_id: register.branch_id,
        transaction_reference: txRef,
        transaction_type: 'CREDIT_SALE',
        entry_direction: 'DEBIT',
        amount: payAmountMoney.toDecimalString(),
        currency_code: currencyCode,
        balance_after: newBalMoney.toDecimalString(),
        unpaid_amount: payAmountMoney.toDecimalString(),
        transaction_date: sql<string>`CURRENT_DATE`,
        due_date: dueDateStr,
        source_reference_type: 'POS_SALE',
        source_reference_id: saleId,
        source_reference_number: invoiceNumber,
        description: `POS Credit Sale - Invoice #${invoiceNumber}`,
        created_by_user_id: trx.userId,
      }).execute();

      await trx.db.updateTable('customer_credit_accounts')
        .set({
          current_balance: newBalMoney.toDecimalString(),
          available_credit: newAvailMoney.toDecimalString(),
          total_credit_sales: sql`total_credit_sales + ${payAmountMoney.toDecimalString()}::numeric`,
          updated_at: sql<Date>`clock_timestamp()`,
        })
        .where('tenant_id', '=', trx.tenantId)
        .where('id', '=', customerCreditAccount.id)
        .execute();
    }

    paymentResponses.push({
      id: payRow.id,
      paymentMethod: payRow.payment_method,
      amount: Money.fromDecimalString(payRow.amount, currencyCode).toDecimalString(),
      currencyCode: payRow.currency_code,
      status: payRow.status,
      tenderedAmount: Money.fromDecimalString(
        payRow.tendered_amount,
        currencyCode,
      ).toDecimalString(),
      changeAmount: Money.fromDecimalString(
        payRow.change_amount,
        currencyCode,
      ).toDecimalString(),
      cardReference: payRow.card_reference,
      cardLastFour: payRow.card_last_four,
      createdAt: payRow.created_at.toISOString(),
    });
  }

  // 9. AUDIT LOG & OUTBOX EVENT (batched concurrently)
  deferredStockBatch.auditEntries.push({
    action: 'pos:sale:create',
    resourceType: 'sales_invoices',
    resourceId: saleId,
    metadata: {
      invoiceNumber,
      grandTotal: grandTotalMoney.toDecimalString(),
      lineCount: processedLines.length,
    },
  });
  deferredStockBatch.outboxEvents.push({
    eventType: 'PosSaleCompletedEvent',
    aggregateType: 'sales_invoices',
    aggregateId: saleId,
    payload: {
      invoiceId: saleId,
      invoiceNumber,
      grandTotal: grandTotalMoney.toDecimalString(),
      cashierUserId: trx.userId,
    },
  });
  await Promise.all([
    appendAuditLogBatch(trx, deferredStockBatch.auditEntries),
    enqueueOutboxEventBatch(trx, deferredStockBatch.outboxEvents),
  ]);
  const branchContactMap = prefetchedBranchContactMap;

  realtimeEventHub.publish({
    tenantId: trx.tenantId,
    branchId: register.branch_id,
    eventType: 'STOCK_CHANGED',
    data: {
      saleId,
      invoiceNumber,
      registerId: register.id,
      warehouseId: register.warehouse_id,
      movementType: 'POS_SALE',
      lines: processedLines.map((l) => ({
        productId: l.productId,
        batchId: l.batchId ?? null,
        quantity: l.quantity.toDecimalString(),
        uomCode: l.uomCode,
        qtyDelta: l.normalizedBaseQty.negate().toDecimalString(),
        balanceAfter: balanceAfterByProduct.get(l.productId) ?? null,
        batchAvailableAfter: l.batchId
          ? (batchAvailableAfterByBatch.get(l.batchId) ?? null)
          : null,
      })),
    },
  });

  if (creditPayment && customerCreditAccount) {
    realtimeEventHub.publish({
      tenantId: trx.tenantId,
      branchId: register.branch_id,
      eventType: 'CREDIT_ACCOUNT_CHANGED',
      data: {
        accountId: customerCreditAccount.id,
        customerId: customerCreditAccount.customer_id,
      },
    });
  }

  const branchContactMeta = branchContactMap.get(invoiceRow.branch_id);

  return {
    id: invoiceRow.id,
    invoiceNumber: invoiceRow.invoice_number,
    status: invoiceRow.status,
    branchId: invoiceRow.branch_id,
    shopDisplayName: branchContactMeta?.shopDisplayName ?? null,
    branchCode: branchContactMeta?.branchCode ?? null,
    branchName: branchContactMeta?.branchName ?? null,
    branchAddress: branchContactMeta?.branchAddress ?? null,
    branchPhone: branchContactMeta?.branchPhone ?? null,
    branchCity: branchContactMeta?.branchCity ?? null,
    branchEmail: branchContactMeta?.branchEmail ?? null,
    warehouseId: invoiceRow.warehouse_id,
    registerId: invoiceRow.register_id,
    shiftId: invoiceRow.shift_id,
    cashierUserId: invoiceRow.cashier_user_id,
    ...(invoiceRow.customer_id ? { customerId: invoiceRow.customer_id } : {}),
    customerName: invoiceRow.customer_name,
    currencyCode: invoiceRow.currency_code,
    subtotalAmount: Money.fromDecimalString(
      invoiceRow.subtotal_amount,
      currencyCode,
    ).toDecimalString(),
    discountAmount: Money.fromDecimalString(
      invoiceRow.discount_amount,
      currencyCode,
    ).toDecimalString(),
    taxAmount: Money.fromDecimalString(
      invoiceRow.tax_amount,
      currencyCode,
    ).toDecimalString(),
    roundingAdjustment: Money.fromDecimalString(
      invoiceRow.rounding_adjustment,
      currencyCode,
    ).toDecimalString(),
    grandTotal: Money.fromDecimalString(
      invoiceRow.grand_total,
      currencyCode,
    ).toDecimalString(),
    totalPaid: Money.fromDecimalString(
      invoiceRow.total_paid,
      currencyCode,
    ).toDecimalString(),
    changeGiven: Money.fromDecimalString(
      invoiceRow.change_given,
      currencyCode,
    ).toDecimalString(),
    createdAt: invoiceRow.created_at.toISOString(),
    voidedAt: invoiceRow.voided_at
      ? (invoiceRow.voided_at as Date).toISOString()
      : null,
    voidReason: invoiceRow.void_reason,
    lines: lineResponses,
    payments: paymentResponses,
    balanceAfterByProduct: Object.fromEntries(balanceAfterByProduct),
    batchAvailableAfterByBatch: Object.fromEntries(batchAvailableAfterByBatch),
  };
}

// ============================================================================
// 5. SALE VOID & COMPENSATING RESTOCK
// ============================================================================

export async function voidSale(
  trx: TenantTransactionContext,
  saleId: string,
  input: VoidSaleRequest,
): Promise<SalesInvoiceResponse> {
  await assertSubscriptionEntitlement(trx, { requireWriteAccess: true });

  const sale = await trx.db
    .selectFrom('sales_invoices')
    .selectAll()
    .where('tenant_id', '=', trx.tenantId)
    .where('id', '=', saleId)
    .forUpdate()
    .executeTakeFirst();

  if (!sale) {
    throw new AppError({
      statusCode: 404,
      errorCode: 'POS_SALE_NOT_FOUND',
      title: 'Sale Not Found',
      detail: `Sales invoice "${saleId}" was not found.`,
    });
  }

  if (sale.status === 'VOIDED') {
    throw new AppError({
      statusCode: 409,
      errorCode: 'POS_SALE_ALREADY_VOIDED',
      title: 'Sale Already Voided',
      detail: `Sales invoice "${sale.invoice_number}" is already voided.`,
    });
  }

  await assertAuthorized(trx, {
    permission: 'pos:sale:void',
    branchId: sale.branch_id,
    warehouseId: sale.warehouse_id,
  });

  const existingReturn = await trx.db
    .selectFrom('pos_returns')
    .select(['id', 'return_number'])
    .where('tenant_id', '=', trx.tenantId)
    .where('invoice_id', '=', saleId)
    .executeTakeFirst();
  if (existingReturn) {
    throw new AppError({
      statusCode: 409,
      errorCode: 'POS_SALE_HAS_RETURNS',
      title: 'Cannot Void Sale With Processed Returns',
      detail: `Sales invoice "${sale.invoice_number}" already has return "${existingReturn.return_number}" and cannot be voided without double-restocking inventory.`,
    });
  }

  const lines = await trx.db
    .selectFrom('sales_invoice_lines')
    .innerJoin('products', (join) =>
      join
        .onRef('sales_invoice_lines.tenant_id', '=', 'products.tenant_id')
        .onRef('sales_invoice_lines.product_id', '=', 'products.id'),
    )
    .select([
      'sales_invoice_lines.id',
      'sales_invoice_lines.line_number',
      'sales_invoice_lines.product_id',
      'sales_invoice_lines.sku',
      'sales_invoice_lines.product_name',
      'sales_invoice_lines.uom_code',
      'sales_invoice_lines.quantity',
      'sales_invoice_lines.unit_price',
      'sales_invoice_lines.discount_amount',
      'sales_invoice_lines.tax_amount',
      'sales_invoice_lines.line_total',
      'sales_invoice_lines.unit_cost_snapshot',
      'sales_invoice_lines.batch_id',
      'sales_invoice_lines.serial_id',
      'sales_invoice_lines.stock_intake_lot_id',
      'products.track_inventory',
    ])
    .where('sales_invoice_lines.tenant_id', '=', trx.tenantId)
    .where('sales_invoice_lines.invoice_id', '=', saleId)
    .orderBy('sales_invoice_lines.line_number', 'asc')
    .execute();

  // Restock each trackable line item via CUSTOMER_RETURN_RESTOCK
  for (const line of lines) {
    if (line.track_inventory) {
      const restockIdempotencyKey = generateUuidV7();
      await postStockMovement(
        trx,
        restockIdempotencyKey,
        {
          branchId: sale.branch_id,
          warehouseId: sale.warehouse_id,
          productId: line.product_id,
          batchId: line.batch_id ?? null,
          serialId: line.serial_id ?? null,
          stockIntakeLotId: line.stock_intake_lot_id ?? null,
          movementType: 'CUSTOMER_RETURN_RESTOCK',
          quantity: line.quantity,
          uomCode: line.uom_code,
          unitCost: line.unit_cost_snapshot,
          referenceType: 'POS_SALE_VOID',
          referenceId: saleId,
          reason: `Void invoice ${sale.invoice_number}: ${input.reason}`,
        },
        { skipPermissionCheck: true },
      );
    }
  }

  const voidDate = new Date();
  const updatedSale = await trx.db
    .updateTable('sales_invoices')
    .set({
      status: 'VOIDED',
      voided_at: voidDate,
      void_reason: input.reason.trim(),
      voided_by_user_id: trx.userId,
    })
    .where('tenant_id', '=', trx.tenantId)
    .where('id', '=', saleId)
    .returningAll()
    .executeTakeFirstOrThrow();

  await trx.db
    .updateTable('sales_payments')
    .set({ status: 'VOIDED' })
    .where('tenant_id', '=', trx.tenantId)
    .where('invoice_id', '=', saleId)
    .execute();

  const payments = await trx.db
    .selectFrom('sales_payments')
    .selectAll()
    .where('tenant_id', '=', trx.tenantId)
    .where('invoice_id', '=', saleId)
    .execute();

  await appendAuditLog(trx, {
    action: 'pos:sale:void',
    resourceType: 'sales_invoices',
    resourceId: saleId,
    metadata: {
      invoiceNumber: sale.invoice_number,
      reason: input.reason,
    },
  });

  return {
    id: updatedSale.id,
    invoiceNumber: updatedSale.invoice_number,
    status: updatedSale.status,
    branchId: updatedSale.branch_id,
    warehouseId: updatedSale.warehouse_id,
    registerId: updatedSale.register_id,
    shiftId: updatedSale.shift_id,
    cashierUserId: updatedSale.cashier_user_id,
    customerName: updatedSale.customer_name,
    currencyCode: updatedSale.currency_code,
    subtotalAmount: Money.fromDecimalString(
      updatedSale.subtotal_amount,
      updatedSale.currency_code,
    ).toDecimalString(),
    discountAmount: Money.fromDecimalString(
      updatedSale.discount_amount,
      updatedSale.currency_code,
    ).toDecimalString(),
    taxAmount: Money.fromDecimalString(
      updatedSale.tax_amount,
      updatedSale.currency_code,
    ).toDecimalString(),
    roundingAdjustment: Money.fromDecimalString(
      updatedSale.rounding_adjustment,
      updatedSale.currency_code,
    ).toDecimalString(),
    grandTotal: Money.fromDecimalString(
      updatedSale.grand_total,
      updatedSale.currency_code,
    ).toDecimalString(),
    totalPaid: Money.fromDecimalString(
      updatedSale.total_paid,
      updatedSale.currency_code,
    ).toDecimalString(),
    changeGiven: Money.fromDecimalString(
      updatedSale.change_given,
      updatedSale.currency_code,
    ).toDecimalString(),
    createdAt: updatedSale.created_at.toISOString(),
    voidedAt: updatedSale.voided_at
      ? (updatedSale.voided_at as Date).toISOString()
      : null,
    voidReason: updatedSale.void_reason,
    lines: lines.map((l) => ({
      id: l.id,
      lineNumber: l.line_number,
      productId: l.product_id,
      sku: l.sku,
      productName: l.product_name,
      uomCode: l.uom_code,
      quantity: l.quantity,
      unitPrice: Money.fromDecimalString(
        l.unit_price,
        updatedSale.currency_code,
      ).toDecimalString(),
      discountAmount: Money.fromDecimalString(
        l.discount_amount,
        updatedSale.currency_code,
      ).toDecimalString(),
      taxAmount: Money.fromDecimalString(
        l.tax_amount,
        updatedSale.currency_code,
      ).toDecimalString(),
      lineTotal: Money.fromDecimalString(
        l.line_total,
        updatedSale.currency_code,
      ).toDecimalString(),
    })),
    payments: payments.map((p) => ({
      id: p.id,
      paymentMethod: p.payment_method,
      amount: Money.fromDecimalString(
        p.amount,
        updatedSale.currency_code,
      ).toDecimalString(),
      currencyCode: p.currency_code,
      status: p.status,
      tenderedAmount: Money.fromDecimalString(
        p.tendered_amount,
        updatedSale.currency_code,
      ).toDecimalString(),
      changeAmount: Money.fromDecimalString(
        p.change_amount,
        updatedSale.currency_code,
      ).toDecimalString(),
      cardReference: p.card_reference,
      cardLastFour: p.card_last_four,
      createdAt: p.created_at.toISOString(),
    })),
  };
}

// ============================================================================
// 6. SALE DETAIL & SALES HISTORY
// ============================================================================

interface InvoiceReturnAggregation {
  returnStatus: 'NOT_RETURNED' | 'PARTIALLY_RETURNED' | 'FULLY_RETURNED';
  returnsCount: number;
  totalReturnedAmount: string;
  netGrandTotal: string;
  hasPendingInspection: boolean;
  latestReturnAt: string | null;
  lineMap: Map<
    string,
    {
      returnedBaseQty: Quantity;
      refundedAmount: Money;
    }
  >;
}

async function computeInvoiceReturnAggregations(
  trx: TenantTransactionContext,
  sales: ReadonlyArray<{ id: string; grand_total: string; currency_code: string }>,
  linesByInvoice: ReadonlyMap<
    string,
    ReadonlyArray<{ id: string; quantity: string; normalized_base_qty?: string | null }>
  >,
): Promise<Map<string, InvoiceReturnAggregation>> {
  const result = new Map<string, InvoiceReturnAggregation>();
  if (sales.length === 0) return result;

  const saleIds = sales.map((s) => s.id);
  const returnRows = await trx.db
    .selectFrom('pos_returns')
    .select(['id', 'invoice_id', 'total_refund_amount', 'created_at'])
    .where('tenant_id', '=', trx.tenantId)
    .where('invoice_id', 'in', saleIds)
    .execute();

  const returnIds = returnRows.map((r) => r.id);
  const returnLineRows =
    returnIds.length > 0
      ? await trx.db
          .selectFrom('pos_return_lines')
          .select([
            'pos_return_id',
            'invoice_line_id',
            'normalized_base_qty',
            'refund_amount',
            'disposition_status',
            'pending_base_qty',
          ])
          .where('tenant_id', '=', trx.tenantId)
          .where('pos_return_id', 'in', returnIds)
          .execute()
      : [];

  const returnToInvoiceMap = new Map(returnRows.map((r) => [r.id, r.invoice_id]));
  const returnsBySale = new Map<string, typeof returnRows>();
  for (const r of returnRows) {
    const arr = returnsBySale.get(r.invoice_id) ?? [];
    arr.push(r);
    returnsBySale.set(r.invoice_id, arr);
  }

  const returnLinesBySale = new Map<string, typeof returnLineRows>();
  for (const rl of returnLineRows) {
    const invId = returnToInvoiceMap.get(rl.pos_return_id);
    if (!invId) continue;
    const arr = returnLinesBySale.get(invId) ?? [];
    arr.push(rl);
    returnLinesBySale.set(invId, arr);
  }

  for (const sale of sales) {
    const sReturns = returnsBySale.get(sale.id) ?? [];
    const sRetLines = returnLinesBySale.get(sale.id) ?? [];
    const invLines = linesByInvoice.get(sale.id) ?? [];
    const ccy = sale.currency_code;

    const lineMap = new Map<string, { returnedBaseQty: Quantity; refundedAmount: Money }>();
    let hasPendingInspection = false;
    for (const rl of sRetLines) {
      const prev = lineMap.get(rl.invoice_line_id) ?? {
        returnedBaseQty: Quantity.zero(),
        refundedAmount: Money.zero(ccy),
      };
      lineMap.set(rl.invoice_line_id, {
        returnedBaseQty: prev.returnedBaseQty.add(
          Quantity.fromDecimalString(String(rl.normalized_base_qty ?? '0')),
        ),
        refundedAmount: prev.refundedAmount.add(
          Money.fromDecimalString(String(rl.refund_amount ?? '0'), ccy),
        ),
      });
      if (
        rl.disposition_status === 'PENDING_INSPECTION' ||
        rl.disposition_status === 'PARTIAL' ||
        Quantity.fromDecimalString(String(rl.pending_base_qty ?? '0')).isPositive()
      ) {
        hasPendingInspection = true;
      }
    }

    let totalReturnedMoney = Money.zero(ccy);
    let latestReturnTs: Date | null = null;
    for (const r of sReturns) {
      totalReturnedMoney = totalReturnedMoney.add(
        Money.fromDecimalString(String(r.total_refund_amount ?? '0'), ccy),
      );
      const dt = r.created_at instanceof Date ? r.created_at : new Date(r.created_at);
      if (!latestReturnTs || dt.getTime() > latestReturnTs.getTime()) {
        latestReturnTs = dt;
      }
    }

    const grandMoney = Money.fromDecimalString(sale.grand_total, ccy);
    const netScaled = grandMoney.scaledUnits - totalReturnedMoney.scaledUnits;
    const netGrandMoney =
      netScaled > 0n ? Money.fromScaledUnits(netScaled, ccy) : Money.zero(ccy);

    let returnStatus: 'NOT_RETURNED' | 'PARTIALLY_RETURNED' | 'FULLY_RETURNED' = 'NOT_RETURNED';
    if (sReturns.length > 0) {
      const allLinesFullyReturned =
        invLines.length > 0 &&
        invLines.every((il) => {
          const soldBase = Quantity.fromDecimalString(String(il.normalized_base_qty ?? il.quantity));
          const retBase = lineMap.get(il.id)?.returnedBaseQty ?? Quantity.zero();
          return !soldBase.subtract(retBase).isPositive();
        });
      returnStatus = allLinesFullyReturned ? 'FULLY_RETURNED' : 'PARTIALLY_RETURNED';
    }

    result.set(sale.id, {
      returnStatus,
      returnsCount: sReturns.length,
      totalReturnedAmount: totalReturnedMoney.toDecimalString(),
      netGrandTotal: netGrandMoney.toDecimalString(),
      hasPendingInspection,
      latestReturnAt: latestReturnTs ? latestReturnTs.toISOString() : null,
      lineMap,
    });
  }

  return result;
}

export async function getSaleById(
  trx: TenantTransactionContext,
  saleId: string,
): Promise<SalesInvoiceResponse> {
  const sale = await trx.db
    .selectFrom('sales_invoices')
    .selectAll()
    .where('tenant_id', '=', trx.tenantId)
    .where('id', '=', saleId)
    .executeTakeFirst();

  if (!sale) {
    throw new AppError({
      statusCode: 404,
      errorCode: 'POS_SALE_NOT_FOUND',
      title: 'Sale Not Found',
      detail: `Sales invoice "${saleId}" was not found.`,
    });
  }

  await assertAuthorized(trx, {
    permission: 'pos:sale:read',
    branchId: sale.branch_id,
    warehouseId: sale.warehouse_id,
  });

  const lines = await trx.db
    .selectFrom('sales_invoice_lines')
    .selectAll()
    .where('tenant_id', '=', trx.tenantId)
    .where('invoice_id', '=', saleId)
    .orderBy('line_number', 'asc')
    .execute();

  const payments = await trx.db
    .selectFrom('sales_payments')
    .selectAll()
    .where('tenant_id', '=', trx.tenantId)
    .where('invoice_id', '=', saleId)
    .execute();

  const returnAggMap = await computeInvoiceReturnAggregations(
    trx,
    [sale],
    new Map([[sale.id, lines]]),
  );
  const retAgg = returnAggMap.get(sale.id)!;
  const branchContactMeta = (
    await loadBranchesReceiptContactMap(trx, [sale.branch_id])
  ).get(sale.branch_id);

  return {
    id: sale.id,
    invoiceNumber: sale.invoice_number,
    status: sale.status,
    branchId: sale.branch_id,
    shopDisplayName: branchContactMeta?.shopDisplayName ?? null,
    branchCode: branchContactMeta?.branchCode ?? null,
    branchName: branchContactMeta?.branchName ?? null,
    branchAddress: branchContactMeta?.branchAddress ?? null,
    branchPhone: branchContactMeta?.branchPhone ?? null,
    branchCity: branchContactMeta?.branchCity ?? null,
    branchEmail: branchContactMeta?.branchEmail ?? null,
    warehouseId: sale.warehouse_id,
    registerId: sale.register_id,
    shiftId: sale.shift_id,
    cashierUserId: sale.cashier_user_id,
    customerName: sale.customer_name,
    currencyCode: sale.currency_code,
    subtotalAmount: Money.fromDecimalString(
      sale.subtotal_amount,
      sale.currency_code,
    ).toDecimalString(),
    discountAmount: Money.fromDecimalString(
      sale.discount_amount,
      sale.currency_code,
    ).toDecimalString(),
    taxAmount: Money.fromDecimalString(
      sale.tax_amount,
      sale.currency_code,
    ).toDecimalString(),
    roundingAdjustment: Money.fromDecimalString(
      sale.rounding_adjustment,
      sale.currency_code,
    ).toDecimalString(),
    grandTotal: Money.fromDecimalString(
      sale.grand_total,
      sale.currency_code,
    ).toDecimalString(),
    totalPaid: Money.fromDecimalString(
      sale.total_paid,
      sale.currency_code,
    ).toDecimalString(),
    changeGiven: Money.fromDecimalString(
      sale.change_given,
      sale.currency_code,
    ).toDecimalString(),
    createdAt: sale.created_at.toISOString(),
    voidedAt: sale.voided_at ? (sale.voided_at as Date).toISOString() : null,
    voidReason: sale.void_reason,
    returnStatus: retAgg.returnStatus,
    returnsCount: retAgg.returnsCount,
    totalReturnedAmount: retAgg.totalReturnedAmount,
    netGrandTotal: retAgg.netGrandTotal,
    hasPendingInspection: retAgg.hasPendingInspection,
    latestReturnAt: retAgg.latestReturnAt,
    lines: lines.map((l) => {
      const lineRet = retAgg.lineMap.get(l.id);
      const soldBase = Quantity.fromDecimalString(String(l.normalized_base_qty ?? l.quantity));
      const returnedBase = lineRet?.returnedBaseQty ?? Quantity.zero();
      const diffBase = soldBase.subtract(returnedBase);
      const remBase = diffBase.isPositive() ? diffBase : Quantity.zero();
      return {
        id: l.id,
        lineNumber: l.line_number,
        productId: l.product_id,
        sku: l.sku,
        productName: l.product_name,
        uomCode: l.uom_code,
        quantity: l.quantity,
        unitPrice: Money.fromDecimalString(
          l.unit_price,
          sale.currency_code,
        ).toDecimalString(),
        discountAmount: Money.fromDecimalString(
          l.discount_amount,
          sale.currency_code,
        ).toDecimalString(),
        taxAmount: Money.fromDecimalString(
          l.tax_amount,
          sale.currency_code,
        ).toDecimalString(),
        lineTotal: Money.fromDecimalString(
          l.line_total,
          sale.currency_code,
        ).toDecimalString(),
        unitCostSnapshot: l.unit_cost_snapshot,
        batchId: l.batch_id ?? null,
        stockIntakeLotId: l.stock_intake_lot_id ?? null,
        intakeCode: l.intake_code_snapshot ?? null,
        scannedBarcode: l.scanned_barcode ?? null,
        serialId: l.serial_id ?? null,
        serialGroupId: l.serial_group_id ?? null,
        serialNumber: l.serial_number ?? null,
        serialInternalBarcode: l.serial_internal_barcode ?? null,
        originalEnteredQty: l.original_entered_qty
          ? Quantity.fromDecimalString(String(l.original_entered_qty)).toDecimalString()
          : null,
        originalUomCode: l.original_uom_code ?? null,
        conversionFactorToBase: l.conversion_factor_to_base
          ? Quantity.fromDecimalString(String(l.conversion_factor_to_base)).toDecimalString()
          : null,
        normalizedBaseQty: l.normalized_base_qty
          ? Quantity.fromDecimalString(String(l.normalized_base_qty)).toDecimalString()
          : null,
        priceUom: l.price_uom ?? null,
        pricePerPriceUom: l.price_per_price_uom
          ? Money.fromDecimalString(String(l.price_per_price_uom), sale.currency_code).toDecimalString()
          : null,
        entrySource: l.entry_source ?? 'MANUAL',
        returnedBaseQty: returnedBase.toDecimalString(),
        remainingReturnableBaseQty: remBase.toDecimalString(),
        refundedAmount: (lineRet?.refundedAmount ?? Money.zero(sale.currency_code)).toDecimalString(),
      };
    }),
    payments: payments.map((p) => ({
      id: p.id,
      paymentMethod: p.payment_method,
      amount: Money.fromDecimalString(
        p.amount,
        sale.currency_code,
      ).toDecimalString(),
      currencyCode: p.currency_code,
      status: p.status,
      tenderedAmount: Money.fromDecimalString(
        p.tendered_amount,
        sale.currency_code,
      ).toDecimalString(),
      changeAmount: Money.fromDecimalString(
        p.change_amount,
        sale.currency_code,
      ).toDecimalString(),
      cardReference: p.card_reference,
      cardLastFour: p.card_last_four,
      createdAt: p.created_at.toISOString(),
    })),
  };
}

export async function listSales(
  trx: TenantTransactionContext,
  query: ListSalesQuery,
): Promise<SalesInvoiceResponse[]> {
  const authCtx = await assertAuthorized(trx, {
    permission: 'pos:sale:read',
    ...(query.branchId ? { branchId: query.branchId } : {}),
  });

  if (!authCtx.allLocationsAccess && authCtx.allowedBranchIds.size === 0) {
    return [];
  }

  const limit = Math.min(Math.max(Number(query.limit ?? 25), 1), 100);

  let dbQuery = trx.db
    .selectFrom('sales_invoices')
    .selectAll()
    .where('tenant_id', '=', trx.tenantId);

  if (!authCtx.allLocationsAccess) {
    dbQuery = dbQuery.where('branch_id', 'in', [...authCtx.allowedBranchIds]);
  }

  if (query.branchId) {
    dbQuery = dbQuery.where('branch_id', '=', query.branchId);
  }

  if (query.registerId) {
    dbQuery = dbQuery.where('register_id', '=', query.registerId);
  }

  if (query.status) {
    dbQuery = dbQuery.where('status', '=', query.status);
  }

  if (query.startDate) {
    dbQuery = dbQuery.where('created_at', '>=', new Date(query.startDate));
  }

  if (query.endDate) {
    dbQuery = dbQuery.where('created_at', '<=', new Date(query.endDate));
  }

  const sales = await dbQuery
    .orderBy('created_at', 'desc')
    .limit(limit)
    .execute();

  if (sales.length === 0) {
    return [];
  }

  const saleIds = sales.map((s) => s.id);
  const saleBranchIds = [...new Set(sales.map((s) => s.branch_id))];
  const saleRegisterIds = [...new Set(sales.map((s) => s.register_id))];

  const [allLines, allPayments, branchInfoMap, registerRows] = await Promise.all([
    trx.db
      .selectFrom('sales_invoice_lines')
      .selectAll()
      .where('tenant_id', '=', trx.tenantId)
      .where('invoice_id', 'in', saleIds)
      .orderBy('line_number', 'asc')
      .execute(),
    trx.db
      .selectFrom('sales_payments')
      .selectAll()
      .where('tenant_id', '=', trx.tenantId)
      .where('invoice_id', 'in', saleIds)
      .execute(),
    loadBranchesReceiptContactMap(trx, saleBranchIds),
    saleRegisterIds.length > 0
      ? trx.db
          .selectFrom('pos_registers')
          .select(['id', 'code'])
          .where('tenant_id', '=', trx.tenantId)
          .where('id', 'in', saleRegisterIds)
          .execute()
      : [],
  ]);

  const registerCodeMap = new Map(registerRows.map((r) => [r.id, r.code]));

  const linesByInvoice = new Map<string, typeof allLines>();
  for (const l of allLines) {
    const list = linesByInvoice.get(l.invoice_id) ?? [];
    list.push(l);
    linesByInvoice.set(l.invoice_id, list);
  }

  const paymentsByInvoice = new Map<string, typeof allPayments>();
  for (const p of allPayments) {
    const list = paymentsByInvoice.get(p.invoice_id) ?? [];
    list.push(p);
    paymentsByInvoice.set(p.invoice_id, list);
  }

  const returnAggBySale = await computeInvoiceReturnAggregations(
    trx,
    sales,
    linesByInvoice,
  );

  return sales.map((sale) => {
    const lines = linesByInvoice.get(sale.id) ?? [];
    const payments = paymentsByInvoice.get(sale.id) ?? [];
    const brInfo = branchInfoMap.get(sale.branch_id);
    const retAgg = returnAggBySale.get(sale.id)!;

    return {
      id: sale.id,
      invoiceNumber: sale.invoice_number,
      status: sale.status,
      branchId: sale.branch_id,
      shopDisplayName: brInfo?.shopDisplayName ?? null,
      branchCode: brInfo?.branchCode ?? null,
      branchName: brInfo?.branchName ?? null,
      branchAddress: brInfo?.branchAddress ?? null,
      branchPhone: brInfo?.branchPhone ?? null,
      branchCity: brInfo?.branchCity ?? null,
      branchEmail: brInfo?.branchEmail ?? null,
      warehouseId: sale.warehouse_id,
      registerId: sale.register_id,
      registerCode: registerCodeMap.get(sale.register_id) ?? null,
      shiftId: sale.shift_id,
      cashierUserId: sale.cashier_user_id,
      customerName: sale.customer_name,
      currencyCode: sale.currency_code,
      subtotalAmount: Money.fromDecimalString(
        sale.subtotal_amount,
        sale.currency_code,
      ).toDecimalString(),
      discountAmount: Money.fromDecimalString(
        sale.discount_amount,
        sale.currency_code,
      ).toDecimalString(),
      taxAmount: Money.fromDecimalString(
        sale.tax_amount,
        sale.currency_code,
      ).toDecimalString(),
      roundingAdjustment: Money.fromDecimalString(
        sale.rounding_adjustment,
        sale.currency_code,
      ).toDecimalString(),
      grandTotal: Money.fromDecimalString(
        sale.grand_total,
        sale.currency_code,
      ).toDecimalString(),
      totalPaid: Money.fromDecimalString(
        sale.total_paid,
        sale.currency_code,
      ).toDecimalString(),
      changeGiven: Money.fromDecimalString(
        sale.change_given,
        sale.currency_code,
      ).toDecimalString(),
      createdAt: sale.created_at.toISOString(),
      voidedAt: sale.voided_at ? (sale.voided_at as Date).toISOString() : null,
      voidReason: sale.void_reason,
      returnStatus: retAgg.returnStatus,
      returnsCount: retAgg.returnsCount,
      totalReturnedAmount: retAgg.totalReturnedAmount,
      netGrandTotal: retAgg.netGrandTotal,
      hasPendingInspection: retAgg.hasPendingInspection,
      latestReturnAt: retAgg.latestReturnAt,
      lines: lines.map((l) => {
        const lineRet = retAgg.lineMap.get(l.id);
        const soldBase = Quantity.fromDecimalString(String(l.normalized_base_qty ?? l.quantity));
        const returnedBase = lineRet?.returnedBaseQty ?? Quantity.zero();
        const diffBase = soldBase.subtract(returnedBase);
        const remBase = diffBase.isPositive() ? diffBase : Quantity.zero();
        return {
          id: l.id,
          lineNumber: l.line_number,
          productId: l.product_id,
          sku: l.sku,
          productName: l.product_name,
          uomCode: l.uom_code,
          quantity: l.quantity,
          unitPrice: Money.fromDecimalString(
            l.unit_price,
            sale.currency_code,
          ).toDecimalString(),
          discountAmount: Money.fromDecimalString(
            l.discount_amount,
            sale.currency_code,
          ).toDecimalString(),
          taxAmount: Money.fromDecimalString(
            l.tax_amount,
            sale.currency_code,
          ).toDecimalString(),
          lineTotal: Money.fromDecimalString(
            l.line_total,
            sale.currency_code,
          ).toDecimalString(),
          originalEnteredQty: l.original_entered_qty
            ? Quantity.fromDecimalString(String(l.original_entered_qty)).toDecimalString()
            : null,
          originalUomCode: l.original_uom_code ?? null,
          conversionFactorToBase: l.conversion_factor_to_base
            ? Quantity.fromDecimalString(String(l.conversion_factor_to_base)).toDecimalString()
            : null,
          normalizedBaseQty: l.normalized_base_qty
            ? Quantity.fromDecimalString(String(l.normalized_base_qty)).toDecimalString()
            : null,
          priceUom: l.price_uom ?? null,
          pricePerPriceUom: l.price_per_price_uom
            ? Money.fromDecimalString(String(l.price_per_price_uom), sale.currency_code).toDecimalString()
            : null,
          entrySource: l.entry_source ?? 'MANUAL',
          returnedBaseQty: returnedBase.toDecimalString(),
          remainingReturnableBaseQty: remBase.toDecimalString(),
          refundedAmount: (lineRet?.refundedAmount ?? Money.zero(sale.currency_code)).toDecimalString(),
        };
      }),
      payments: payments.map((p) => ({
        id: p.id,
        paymentMethod: p.payment_method,
        amount: Money.fromDecimalString(
          p.amount,
          sale.currency_code,
        ).toDecimalString(),
        currencyCode: p.currency_code,
        status: p.status,
        tenderedAmount: Money.fromDecimalString(
          p.tendered_amount,
          sale.currency_code,
        ).toDecimalString(),
        changeAmount: Money.fromDecimalString(
          p.change_amount,
          sale.currency_code,
        ).toDecimalString(),
        cardReference: p.card_reference,
        cardLastFour: p.card_last_four,
        createdAt: p.created_at.toISOString(),
      })),
    };
  });
}

export async function getSalesSummary(
  trx: TenantTransactionContext,
  query: SalesSummaryQuery,
): Promise<SalesSummaryResponse> {
  const authCtx = await assertAuthorized(trx, {
    permission: 'pos:sale:read',
    ...(query.branchId ? { branchId: query.branchId } : {}),
  });

  if (!authCtx.allLocationsAccess && authCtx.allowedBranchIds.size === 0) {
    return {
      completedAmount: '0.0000',
      completedCount: 0,
      voidedAmount: '0.0000',
      voidedCount: 0,
      totalSalesCount: 0,
    };
  }

  let dbQuery = trx.db
    .selectFrom('sales_invoices')
    .select([
      'status',
      trx.db.fn.count<number | string>('id').as('count'),
      trx.db.fn.coalesce(trx.db.fn.sum<string>('grand_total'), sql`0`).as('total_amount'),
    ])
    .where('tenant_id', '=', trx.tenantId)
    .groupBy('status');

  if (!authCtx.allLocationsAccess) {
    dbQuery = dbQuery.where('branch_id', 'in', [...authCtx.allowedBranchIds]);
  }

  if (query.branchId) {
    dbQuery = dbQuery.where('branch_id', '=', query.branchId);
  }

  if (query.registerId) {
    dbQuery = dbQuery.where('register_id', '=', query.registerId);
  }

  if (query.startDate) {
    dbQuery = dbQuery.where('created_at', '>=', new Date(query.startDate));
  }

  if (query.endDate) {
    dbQuery = dbQuery.where('created_at', '<=', new Date(query.endDate));
  }

  const rows = await dbQuery.execute();
  let completedAmount = '0.0000';
  let completedCount = 0;
  let voidedAmount = '0.0000';
  let voidedCount = 0;

  for (const row of rows) {
    if (row.status === 'COMPLETED') {
      completedCount = Number(row.count);
      completedAmount = Number(row.total_amount).toFixed(4);
    } else if (row.status === 'VOIDED') {
      voidedCount = Number(row.count);
      voidedAmount = Number(row.total_amount).toFixed(4);
    }
  }

  return {
    completedAmount,
    completedCount,
    voidedAmount,
    voidedCount,
    totalSalesCount: completedCount + voidedCount,
  };
}

// ============================================================================
// 7. PRINTABLE RECEIPT DATA GENERATION
// ============================================================================

export async function getReceiptData(
  trx: TenantTransactionContext,
  saleId: string,
): Promise<ReceiptResponse> {
  const sale = await trx.db
    .selectFrom('sales_invoices')
    .selectAll()
    .where('tenant_id', '=', trx.tenantId)
    .where('id', '=', saleId)
    .executeTakeFirst();

  if (!sale) {
    throw new AppError({
      statusCode: 404,
      errorCode: 'POS_SALE_NOT_FOUND',
      title: 'Sale Not Found',
      detail: `Sales invoice "${saleId}" was not found.`,
    });
  }

  await assertAuthorized(trx, {
    permission: 'pos:sale:read',
    branchId: sale.branch_id,
    warehouseId: sale.warehouse_id,
  });

  const tenant = await trx.db
    .selectFrom('tenants')
    .select(['legal_name', 'shop_display_name'])
    .where('id', '=', trx.tenantId)
    .executeTakeFirstOrThrow();

  const branch = await trx.db
    .selectFrom('branches')
    .select(['code', 'name'])
    .where('tenant_id', '=', trx.tenantId)
    .where('id', '=', sale.branch_id)
    .executeTakeFirstOrThrow();

  const branchMetaLogs = await trx.db
    .selectFrom('audit_logs')
    .select(['metadata_json'])
    .where('tenant_id', '=', trx.tenantId)
    .where('resource_type', '=', 'BRANCH')
    .where('resource_id', '=', sale.branch_id)
    .orderBy('created_at', 'asc')
    .execute();

  let branchAddress: string | null = null;
  let branchPhone: string | null = null;
  let branchCity: string | null = null;
  let branchEmail: string | null = null;
  for (const log of branchMetaLogs) {
    const meta = (log.metadata_json ?? {}) as Record<string, unknown>;
    if ('address' in meta) {
      branchAddress = typeof meta.address === 'string' && meta.address.trim() ? meta.address.trim() : null;
    }
    if ('phone' in meta) {
      branchPhone = typeof meta.phone === 'string' && meta.phone.trim() ? meta.phone.trim() : null;
    }
    if ('city' in meta) {
      branchCity = typeof meta.city === 'string' && meta.city.trim() ? meta.city.trim() : null;
    }
    if ('email' in meta) {
      branchEmail = typeof meta.email === 'string' && meta.email.trim() ? meta.email.trim() : null;
    }
  }

  const register = await trx.db
    .selectFrom('pos_registers')
    .select(['code'])
    .where('tenant_id', '=', trx.tenantId)
    .where('id', '=', sale.register_id)
    .executeTakeFirstOrThrow();

  const cashier = await trx.db
    .selectFrom('users')
    .select(['full_name'])
    .where('id', '=', sale.cashier_user_id)
    .executeTakeFirstOrThrow();

  const localization = await trx.db
    .selectFrom('tenant_localization_settings')
    .select(['timezone', 'locale'])
    .where('tenant_id', '=', trx.tenantId)
    .executeTakeFirst();

  const lines = await trx.db
    .selectFrom('sales_invoice_lines')
    .selectAll()
    .where('tenant_id', '=', trx.tenantId)
    .where('invoice_id', '=', saleId)
    .orderBy('line_number', 'asc')
    .execute();

  const payments = await trx.db
    .selectFrom('sales_payments')
    .selectAll()
    .where('tenant_id', '=', trx.tenantId)
    .where('invoice_id', '=', saleId)
    .execute();

  return formatReceiptData({
    businessName: tenant.legal_name,
    shopDisplayName: tenant.shop_display_name ?? null,
    branchName: branch.name,
    branchCode: branch.code,
    branchAddress,
    branchPhone,
    branchCity,
    branchEmail,
    registerCode: register.code,
    invoiceNumber: sale.invoice_number,
    cashierName: cashier.full_name,
    createdAt: sale.created_at,
    timezone: localization?.timezone,
    locale: localization?.locale,
    currencyCode: sale.currency_code,
    lines: lines.map((l) => ({
      sku: l.sku,
      name: l.product_name,
      quantity: l.quantity,
      uomCode: l.uom_code,
      unitPrice: Money.fromDecimalString(
        l.unit_price,
        sale.currency_code,
      ).toDecimalString(),
      discountAmount: Money.fromDecimalString(
        l.discount_amount,
        sale.currency_code,
      ).toDecimalString(),
      taxAmount: Money.fromDecimalString(
        l.tax_amount,
        sale.currency_code,
      ).toDecimalString(),
      lineTotal: Money.fromDecimalString(
        l.line_total,
        sale.currency_code,
      ).toDecimalString(),
      unitCostSnapshot: l.unit_cost_snapshot,
      batchId: l.batch_id ?? null,
      stockIntakeLotId: l.stock_intake_lot_id ?? null,
      intakeCode: l.intake_code_snapshot ?? null,
      scannedBarcode: l.scanned_barcode ?? null,
      serialId: l.serial_id ?? null,
      serialGroupId: l.serial_group_id ?? null,
      serialNumber: l.serial_number ?? null,
      serialInternalBarcode: l.serial_internal_barcode ?? null,
      originalEnteredQty: l.original_entered_qty
        ? Quantity.fromDecimalString(String(l.original_entered_qty)).toDecimalString()
        : null,
      originalUomCode: l.original_uom_code ?? null,
      conversionFactorToBase: l.conversion_factor_to_base
        ? Quantity.fromDecimalString(String(l.conversion_factor_to_base)).toDecimalString()
        : null,
      normalizedBaseQty: l.normalized_base_qty
        ? Quantity.fromDecimalString(String(l.normalized_base_qty)).toDecimalString()
        : null,
      priceUom: l.price_uom ?? null,
      pricePerPriceUom: l.price_per_price_uom
        ? Money.fromDecimalString(String(l.price_per_price_uom), sale.currency_code).toDecimalString()
        : null,
      entrySource: l.entry_source ?? 'MANUAL',
    })),
    subtotalAmount: Money.fromDecimalString(
      sale.subtotal_amount,
      sale.currency_code,
    ).toDecimalString(),
    discountAmount: Money.fromDecimalString(
      sale.discount_amount,
      sale.currency_code,
    ).toDecimalString(),
    taxAmount: Money.fromDecimalString(
      sale.tax_amount,
      sale.currency_code,
    ).toDecimalString(),
    grandTotal: Money.fromDecimalString(
      sale.grand_total,
      sale.currency_code,
    ).toDecimalString(),
    payments: payments.map((p) => ({
      method: p.payment_method,
      amount: Money.fromDecimalString(
        p.amount,
        sale.currency_code,
      ).toDecimalString(),
      tenderedAmount: Money.fromDecimalString(
        p.tendered_amount,
        sale.currency_code,
      ).toDecimalString(),
      changeAmount: Money.fromDecimalString(
        p.change_amount,
        sale.currency_code,
      ).toDecimalString(),
    })),
    changeGiven: Money.fromDecimalString(
      sale.change_given,
      sale.currency_code,
    ).toDecimalString(),
    notes: sale.notes,
  });
}
