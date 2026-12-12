import type {
  InventoryBalanceResponse,
  InventoryReconciliationDiscrepancy,
  InventoryReconciliationResponse,
  ListInventoryBalancesQuery,
  ListStockMovementsQuery,
  PostStockMovementRequest,
  ReverseStockMovementRequest,
  StockAlertState,
  StockMovementResponse,
  StockMovementType,
} from '@nexstock/contracts';
import {
  Money,
  Quantity,
  QUANTITY_SCALE_FACTOR,
  UomConversionError,
  applyMacOutboundIssue,
  applyMacReceipt,
  consumeFifoCostLayers,
  convertQuantityBetweenUoms,
  divideAndRoundBigInt,
  type FifoCostLayer,
} from '@nexstock/domain-core';
import { type Insertable, type Selectable, sql } from 'kysely';

export * from './batch.service.js';
export * from './serial.service.js';
export * from './costing.service.js';
export * from './stocktake.service.js';
export * from './stock-intake.service.js';
import {
  type ConsumedIntakeSlice,
  createInboundStockIntakeAndEvaluate,
  consumeStockIntakeLotsForOutbound,
  restoreStockIntakeLotQuantity,
} from './stock-intake.service.js';
import {
  type CursorPaginatedResult,
  ensureProductAssignedToBranch,
  resolveProductForInventory,
  triggerCostChangeSuggestionIfApplicable,
} from '../../cat/index.js';
import { assertAuthorized } from '../../iam/index.js';
import {
  AppError,
  type AppendAuditLogInput,
  type EnqueueOutboxEventInput,
  type InventoryBalancesTable,
  type InventoryBatchesTable,
  type InventorySerialsTable,
  type StockIntakeLotsTable,
  type StockLedgerEntriesTable,
  type TenantTransactionContext,
  appendAuditLog,
  enqueueOutboxEvent,
  generateUuidV7,
  realtimeEventHub,
} from '../../shared/index.js';

export type PreloadedSerialSnapshot = Pick<
  Selectable<InventorySerialsTable>,
  | 'id'
  | 'product_id'
  | 'warehouse_id'
  | 'branch_id'
  | 'status'
  | 'serial_number'
  | 'internal_barcode'
  | 'serial_group_id'
  | 'unit_cost'
  | 'selling_price'
  | 'currency_code'
  | 'sold_at'
>;

export interface DeferredStockMovementBatch {
  readonly ledgerRows: Array<Insertable<StockLedgerEntriesTable>>;
  readonly balanceInserts: Map<string, Insertable<InventoryBalancesTable>>;
  readonly balanceUpdates: Map<
    string,
    {
      readonly id: string;
      readonly qty_on_hand: string;
      readonly moving_avg_cost: string;
      readonly total_inventory_value: string;
      readonly last_ledger_entry_id: string;
      readonly last_movement_at: Date;
      readonly sync_version: number;
      readonly updated_at: Date;
    }
  >;
  readonly batchUpdates: Map<
    string,
    {
      readonly id: string;
      readonly current_quantity: string;
      readonly status: Selectable<InventoryBatchesTable>['status'];
      readonly updated_at: Date;
    }
  >;
  readonly auditEntries: Array<AppendAuditLogInput>;
  readonly outboxEvents: Array<EnqueueOutboxEventInput>;
}
import { assertSubscriptionEntitlement } from '../../sub/index.js';

const INBOUND_MOVEMENT_TYPES = new Set<StockMovementType>([
  'OPENING_STOCK',
  'STOCK_IN',
  'ADJUSTMENT_POSITIVE',
  'CUSTOMER_RETURN_RESTOCK',
  'TRANSFER_IN',
]);

const OUTBOUND_MOVEMENT_TYPES = new Set<StockMovementType>([
  'STOCK_OUT',
  'ADJUSTMENT_NEGATIVE',
  'WASTE_OUT',
  'SUPPLIER_RETURN',
  'TRANSFER_OUT',
]);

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

function mapStockMovementRow(
  row: {
    id: string;
    tenant_id: string;
    branch_id: string;
    warehouse_id: string;
    product_id: string;
    product_sku?: string | null;
    product_name?: string | null;
    batch_id?: string | null;
    serial_id?: string | null;
    stock_intake_lot_id?: string | null | undefined;
    intake_code?: string | null | undefined;
    config_alert_id?: string | null | undefined;
    price_suggestion_id?: string | null | undefined;
    supplier_id: string | null;
    movement_type: StockMovementType;
    uom_code: string;
    input_qty: string;
    conversion_factor_to_base: string;
    qty_delta: string;
    balance_before: string;
    balance_after: string;
    unit_cost: string;
    total_cost_delta?: string | null;
    reference_type: string | null;
    reference_id: string | null;
    reversed_entry_id: string | null;
    reason: string | null;
    negative_stock_override_applied: boolean;
    entry_source?: string | null;
    actor_user_id: string;
    idempotency_key: string;
    occurred_at: Date | string;
    recorded_at: Date | string;
  },
  baseCurrency: string,
): StockMovementResponse {
  return {
    id: row.id,
    tenantId: row.tenant_id,
    branchId: row.branch_id,
    warehouseId: row.warehouse_id,
    productId: row.product_id,
    productSku: row.product_sku ?? null,
    productName: row.product_name ?? null,
    batchId: row.batch_id ?? null,
    serialId: row.serial_id ?? null,
    ...(row.stock_intake_lot_id !== undefined
      ? { stockIntakeLotId: row.stock_intake_lot_id ?? null }
      : {}),
    ...(row.intake_code !== undefined ? { intakeCode: row.intake_code ?? null } : {}),
    ...(row.config_alert_id !== undefined
      ? { configAlertId: row.config_alert_id ?? null }
      : {}),
    ...(row.price_suggestion_id !== undefined
      ? { priceSuggestionId: row.price_suggestion_id ?? null }
      : {}),
    supplierId: row.supplier_id,
    movementType: row.movement_type,
    uomCode: row.uom_code,
    inputQty: Quantity.fromDecimalString(String(row.input_qty)).toDecimalString(),
    conversionFactorToBase: Quantity.fromDecimalString(
      String(row.conversion_factor_to_base),
    ).toDecimalString(),
    qtyDelta: Quantity.fromDecimalString(String(row.qty_delta)).toDecimalString(),
    quantity: Quantity.fromDecimalString(String(row.qty_delta)).toDecimalString(),
    balanceBefore: Quantity.fromDecimalString(
      String(row.balance_before),
    ).toDecimalString(),
    balanceAfter: Quantity.fromDecimalString(
      String(row.balance_after),
    ).toDecimalString(),
    unitCost: Money.fromDecimalString(
      String(row.unit_cost),
      baseCurrency,
    ).toDecimalString(),
    ...(row.total_cost_delta
      ? {
          totalCostDelta: Money.fromDecimalString(
            String(row.total_cost_delta),
            baseCurrency,
          ).toDecimalString(),
        }
      : {}),
    referenceType: row.reference_type,
    referenceId: row.reference_id,
    reversedEntryId: row.reversed_entry_id,
    reason: row.reason,
    notes: row.reason,
    negativeStockOverrideApplied: row.negative_stock_override_applied,
    entrySource: row.entry_source ?? 'MANUAL',
    actorUserId: row.actor_user_id,
    idempotencyKey: row.idempotency_key,
    occurredAt: new Date(row.occurred_at).toISOString(),
    recordedAt: new Date(row.recorded_at).toISOString(),
    createdAt: new Date(row.occurred_at).toISOString(),
  };
}

export async function verifyBranchAndWarehouseRelationship(
  trx: TenantTransactionContext,
  branchId: string,
  warehouseId: string,
): Promise<{
  readonly warehouseId: string;
  readonly branchId: string;
  readonly allowNegativeStock: boolean;
}> {
  const cacheKey = `branchWhMeta:${branchId}:${warehouseId}`;
  const cached = trx._trxCache?.get(cacheKey) as
    | { readonly warehouseId: string; readonly branchId: string; readonly allowNegativeStock: boolean }
    | undefined;
  if (cached) {
    return cached;
  }

  const [branch, warehouse] = await Promise.all([
    trx.db
      .selectFrom('branches')
      .select(['id', 'is_active'])
      .where('id', '=', branchId)
      .executeTakeFirst(),
    trx.db
      .selectFrom('warehouses')
      .select(['id', 'branch_id', 'allow_negative_stock', 'is_active'])
      .where('id', '=', warehouseId)
      .executeTakeFirst(),
  ]);

  if (!branch || !branch.is_active) {
    throw new AppError({
      statusCode: 404,
      errorCode: 'ERR_NOT_FOUND',
      title: 'Branch Not Found',
      detail: `Active branch "${branchId}" was not found in tenant "${trx.tenantId}".`,
    });
  }

  if (!warehouse || !warehouse.is_active) {
    throw new AppError({
      statusCode: 404,
      errorCode: 'ERR_NOT_FOUND',
      title: 'Warehouse Not Found',
      detail: `Active warehouse "${warehouseId}" was not found in tenant "${trx.tenantId}".`,
    });
  }

  let belongsToBranch = warehouse.branch_id === branchId;
  if (!belongsToBranch) {
    const link = await trx.db
      .selectFrom('branch_warehouse_links')
      .select(['id'])
      .where('tenant_id', '=', trx.tenantId)
      .where('branch_id', '=', branchId)
      .where('warehouse_id', '=', warehouseId)
      .executeTakeFirst();
    belongsToBranch = Boolean(link);
  }

  if (!belongsToBranch) {
    throw new AppError({
      statusCode: 400,
      errorCode: 'ERR_VALIDATION_FAILED',
      title: 'Warehouse Not Linked to Branch',
      detail: `Warehouse "${warehouseId}" does not belong to branch "${branchId}".`,
    });
  }

  const result = {
    warehouseId: warehouse.id,
    branchId: branch.id,
    allowNegativeStock: warehouse.allow_negative_stock,
  };
  trx._trxCache?.set(cacheKey, result);
  return result;
}

/**
 * Acquires a transaction-scoped PostgreSQL advisory lock on `(tenantId, warehouseId, productId)`
 * and locks any existing `inventory_balances` row (`FOR UPDATE`), guaranteeing strict
 * concurrency serialization even when the balance row does not yet exist.
 */
async function lockWarehouseProductBalance(
  trx: TenantTransactionContext,
  warehouseId: string,
  productId: string,
) {
  const lockKey = `${trx.tenantId}:${warehouseId}:${productId}`;
  await sql`SELECT pg_advisory_xact_lock(hashtext(${lockKey}))`.execute(trx.db);

  return trx.db
    .selectFrom('inventory_balances')
    .selectAll()
    .where('tenant_id', '=', trx.tenantId)
    .where('warehouse_id', '=', warehouseId)
    .where('product_id', '=', productId)
    .forUpdate()
    .executeTakeFirst();
}

export async function postStockMovement(
  trx: TenantTransactionContext,
  idempotencyKey: string,
  input: PostStockMovementRequest,
  options?: {
    readonly skipPermissionCheck?: boolean;
    readonly skipRealtimePublish?: boolean;
    readonly preloadedContext?: {
      readonly subscriptionVerified?: boolean;
      readonly baseCurrency?: string;
      readonly skipBalanceLock?: boolean;
      readonly existingBalance?: Selectable<InventoryBalancesTable> | null;
      readonly preloadedBatchRow?: Selectable<InventoryBatchesTable> | null;
      readonly preloadedSerialRow?: PreloadedSerialSnapshot | null;
      readonly preloadedExplicitIntakeLot?: Selectable<StockIntakeLotsTable> | null;
      readonly preloadedActiveIntakeLots?: Array<Selectable<StockIntakeLotsTable>>;
      readonly deferredBatch?: DeferredStockMovementBatch;
      readonly onBalanceCreated?: (row: Selectable<InventoryBalancesTable>) => void;
      readonly warehouseMeta?: {
        readonly warehouseId: string;
        readonly branchId: string;
        readonly allowNegativeStock: boolean;
      };
      readonly product?: Awaited<ReturnType<typeof resolveProductForInventory>>;
    };
  },
): Promise<StockMovementResponse> {
  if (!options?.skipPermissionCheck) {
    await assertAuthorized(trx, {
      permission: 'inv:movement:post',
      branchId: input.branchId,
      warehouseId: input.warehouseId,
    });
  }

  if (!options?.preloadedContext?.subscriptionVerified) {
    await assertSubscriptionEntitlement(trx, {
      requireWriteAccess: true,
    });
  }

  const warehouseMeta =
    options?.preloadedContext?.warehouseMeta ??
    (await verifyBranchAndWarehouseRelationship(
      trx,
      input.branchId,
      input.warehouseId,
    ));

  const product =
    options?.preloadedContext?.product ??
    (await resolveProductForInventory(trx, input.productId));
  if (product.status !== 'ACTIVE') {
    throw new AppError({
      statusCode: 409,
      errorCode: 'INV_PRODUCT_ARCHIVED',
      title: 'Product Is Archived',
      detail: `Stock movements cannot be posted for archived product "${product.sku}".`,
    });
  }

  if (!product.trackInventory) {
    throw new AppError({
      statusCode: 422,
      errorCode: 'INV_PRODUCT_NOT_TRACKABLE',
      title: 'Product Does Not Track Stock',
      detail: `Product "${product.sku}" (${product.productType}) is configured with trackInventory=false.`,
    });
  }

  const supplierId = input.supplierId ?? null;
  if (supplierId) {
    const supplierRow = await trx.db
      .selectFrom('suppliers')
      .select(['id', 'status'])
      .where('id', '=', supplierId)
      .executeTakeFirst();

    if (!supplierRow) {
      throw new AppError({
        statusCode: 404,
        errorCode: 'ERR_NOT_FOUND',
        title: 'Supplier Not Found',
        detail: `Supplier "${supplierId}" was not found in tenant "${trx.tenantId}".`,
      });
    }
  }

  // Parse and validate fixed-point quantity
  let inputQty: Quantity;
  try {
    inputQty = Quantity.fromDecimalString(input.quantity);
  } catch {
    throw new AppError({
      statusCode: 422,
      errorCode: 'INV_INVALID_MOVEMENT_QUANTITY',
      title: 'Invalid Movement Quantity',
      detail: `Quantity "${input.quantity}" is not a valid fixed-point quantity.`,
    });
  }

  if (inputQty.isZero()) {
    throw new AppError({
      statusCode: 422,
      errorCode: 'INV_INVALID_MOVEMENT_QUANTITY',
      title: 'Zero Movement Quantity Forbidden',
      detail: 'Stock movement quantity cannot be zero.',
    });
  }

  if (INBOUND_MOVEMENT_TYPES.has(input.movementType) && !inputQty.isPositive()) {
    throw new AppError({
      statusCode: 422,
      errorCode: 'INV_INVALID_MOVEMENT_QUANTITY',
      title: 'Invalid Quantity Sign for Inbound Movement',
      detail: `Movement type "${input.movementType}" requires a strictly positive quantity (> 0), but received "${input.quantity}".`,
    });
  }

  if (OUTBOUND_MOVEMENT_TYPES.has(input.movementType) && !inputQty.isNegative()) {
    throw new AppError({
      statusCode: 422,
      errorCode: 'INV_INVALID_MOVEMENT_QUANTITY',
      title: 'Invalid Quantity Sign for Outbound Movement',
      detail: `Movement type "${input.movementType}" requires a strictly negative quantity (< 0), but received "${input.quantity}".`,
    });
  }

  const movementReason = (input.reason ?? input.notes)?.trim() || null;

  if (
    (input.movementType === 'ADJUSTMENT_POSITIVE' ||
      input.movementType === 'ADJUSTMENT_NEGATIVE') &&
    (!movementReason || movementReason.length < 3)
  ) {
    throw new AppError({
      statusCode: 400,
      errorCode: 'ERR_VALIDATION_FAILED',
      title: 'Adjustment Reason Required',
      detail: `Stock adjustment movements require an auditable reason of at least 3 characters.`,
    });
  }

  const uomCode = (input.uomCode ?? product.baseUom).trim().toUpperCase();
  const customConversions = [...product.unitConversions.entries()].map(
    ([code, factor]) => ({
      uomCode: code,
      conversionFactorToBase: factor,
    }),
  );

  let conversionFactorStr: string;
  let qtyDelta: Quantity;
  try {
    const absConv = convertQuantityBetweenUoms({
      quantity: inputQty.abs().toDecimalString(),
      fromUom: uomCode,
      toUom: product.baseUom,
      productBaseUom: product.baseUom,
      customConversions,
      densityGPerMl: product.densityGPerMl,
    });
    conversionFactorStr = absConv.factorDecimal6;
    qtyDelta = inputQty.isNegative()
      ? absConv.convertedQuantity.negate()
      : absConv.convertedQuantity;
  } catch (err) {
    if (err instanceof UomConversionError) {
      throw new AppError({
        statusCode: 400,
        errorCode: 'CAT_INVALID_UOM_CONVERSION',
        title: 'Incompatible or Unsupported Unit of Measure',
        detail: err.message,
      });
    }
    throw err;
  }

  if (qtyDelta.isZero()) {
    throw new AppError({
      statusCode: 422,
      errorCode: 'INV_INVALID_MOVEMENT_QUANTITY',
      title: 'Converted Quantity Rounds to Zero',
      detail: 'Converted base UoM quantity delta cannot be zero.',
    });
  }

  const resolvedEntrySource:
    | 'OPENING_BALANCE'
    | 'PURCHASE_RECEIPT'
    | 'POS_SALE'
    | 'POS_VOID'
    | 'CUSTOMER_RETURN'
    | 'SUPPLIER_RETURN'
    | 'STOCKTAKE'
    | 'UOM_CORRECTION'
    | 'WASTE'
    | 'MANUAL'
    | 'MANUAL_WEIGHT'
    | 'SCALE_WEIGHT'
    | 'SYSTEM_REVERSAL' =
    input.entrySource ??
    (input.movementType === 'OPENING_STOCK'
      ? 'OPENING_BALANCE'
      : input.movementType === 'CUSTOMER_RETURN_RESTOCK'
        ? 'CUSTOMER_RETURN'
        : input.movementType === 'SUPPLIER_RETURN'
          ? 'SUPPLIER_RETURN'
          : input.movementType === 'WASTE_OUT'
            ? 'WASTE'
            : 'MANUAL');

  const baseCurrency =
    options?.preloadedContext?.baseCurrency ??
    (await getTenantBaseCurrency(trx));
  const unitCostMoney = Money.fromDecimalString(
    input.unitCost ?? product.purchaseCost,
    baseCurrency,
  );
  if (unitCostMoney.isNegative()) {
    throw new AppError({
      statusCode: 400,
      errorCode: 'ERR_VALIDATION_FAILED',
      title: 'Negative Unit Cost Forbidden',
      detail: 'Movement unitCost cannot be negative.',
    });
  }

  // Serialize concurrent movements on (tenant, warehouse, product)
  const existingBalance =
    options?.preloadedContext?.skipBalanceLock &&
    options.preloadedContext.existingBalance !== undefined
      ? (options.preloadedContext.existingBalance ?? undefined)
      : await lockWarehouseProductBalance(
          trx,
          input.warehouseId,
          input.productId,
        );

  const balanceBefore = existingBalance
    ? Quantity.fromDecimalString(String(existingBalance.qty_on_hand))
    : Quantity.zero();
  const balanceAfter = balanceBefore.add(qtyDelta);

  let negativeStockOverrideApplied = false;

  // Validate and handle Batch Tracking if applicable
  const batchRow = input.batchId
    ? options?.preloadedContext?.preloadedBatchRow &&
      options.preloadedContext.preloadedBatchRow.id === input.batchId &&
      options.preloadedContext.preloadedBatchRow.warehouse_id === input.warehouseId &&
      options.preloadedContext.preloadedBatchRow.product_id === input.productId
      ? options.preloadedContext.preloadedBatchRow
      : await trx.db
          .selectFrom('inventory_batches')
          .selectAll()
          .where('tenant_id', '=', trx.tenantId)
          .where('id', '=', input.batchId)
          .where('warehouse_id', '=', input.warehouseId)
          .where('product_id', '=', input.productId)
          .forUpdate()
          .executeTakeFirst()
    : undefined;

  if (input.batchId) {
    if (!batchRow) {
      throw new AppError({
        statusCode: 404,
        errorCode: 'INV_BATCH_NOT_FOUND',
        title: 'Batch Not Found',
        detail: `Batch "${input.batchId}" not found for product "${product.sku}" in warehouse "${input.warehouseId}".`,
      });
    }

    const allowQuarantinedWaste =
      input.movementType === 'WASTE_OUT' && input.referenceType === 'WASTE_LOG';
    if (batchRow.status === 'QUARANTINED' && !allowQuarantinedWaste) {
      throw new AppError({
        statusCode: 409,
        errorCode: 'INV_BATCH_QUARANTINED',
        title: 'Batch Is Quarantined',
        detail: `Cannot post movements for quarantined batch "${batchRow.batch_number}". Reason: ${batchRow.quarantine_reason ?? 'Under inspection'}.`,
      });
    }

    if (qtyDelta.isNegative()) {
      const allowExpiredOrDamagedWriteOff =
        input.movementType === 'ADJUSTMENT_NEGATIVE' ||
        input.movementType === 'WASTE_OUT';
      if (
        (batchRow.status === 'INACTIVE' ||
          batchRow.status === 'DAMAGED' ||
          batchRow.status === 'EXPIRED') &&
        !allowExpiredOrDamagedWriteOff
      ) {
        throw new AppError({
          statusCode: 409,
          errorCode:
            batchRow.status === 'EXPIRED'
              ? 'POS_BATCH_EXPIRED'
              : 'POS_BATCH_NOT_AVAILABLE',
          title: 'Batch Not Available For Issue',
          detail: `Cannot issue stock from batch "${batchRow.batch_number}" because status is "${batchRow.status}".`,
        });
      }

      if (product.trackingMode === 'BATCH_EXPIRY' && batchRow.expiry_date) {
        const expDateStr = new Date(batchRow.expiry_date).toISOString().slice(0, 10);
        const todayStr = new Date().toISOString().slice(0, 10);
        if (expDateStr < todayStr && !negativeStockOverrideApplied && !allowExpiredOrDamagedWriteOff) {
          throw new AppError({
            statusCode: 409,
            errorCode: 'INV_BATCH_EXPIRED',
            title: 'Batch Has Expired',
            detail: `Cannot issue from expired batch "${batchRow.batch_number}" (expiry date: ${expDateStr}).`,
          });
        }
      }

      const currentBatchQty = Quantity.fromDecimalString(
        String(batchRow.current_quantity),
      );
      const reservedQty = Quantity.fromDecimalString(
        String(batchRow.reserved_quantity ?? '0.000000'),
      );
      const effectiveAvailable = currentBatchQty.subtract(reservedQty);
      const needed = qtyDelta.abs();
      if (effectiveAvailable.compare(needed) < 0 && !negativeStockOverrideApplied) {
        throw new AppError({
          statusCode: 409,
          errorCode: 'INV_INSUFFICIENT_BATCH_STOCK',
          title: 'Insufficient Batch Stock',
          detail: `Batch "${batchRow.batch_number}" has ${effectiveAvailable.toDecimalString()} available (${reservedQty.toDecimalString()} reserved), but ${needed.toDecimalString()} requested.`,
        });
      }
    }
  }

  // Validate and handle Serial Tracking if applicable
  const serialRow = input.serialId
    ? options?.preloadedContext?.preloadedSerialRow ??
      (await trx.db
        .selectFrom('inventory_serials')
        .selectAll()
        .where('tenant_id', '=', trx.tenantId)
        .where('id', '=', input.serialId)
        .where('product_id', '=', input.productId)
        .forUpdate()
        .executeTakeFirst())
    : undefined;

  if (input.serialId) {
    if (!serialRow) {
      throw new AppError({
        statusCode: 404,
        errorCode: 'INV_SERIAL_NOT_FOUND',
        title: 'Serial Number Not Found',
        detail: `Serial "${input.serialId}" not found for product "${product.sku}".`,
      });
    }

    if (qtyDelta.isNegative()) {
      if (serialRow.warehouse_id !== input.warehouseId && !negativeStockOverrideApplied) {
        throw new AppError({
          statusCode: 409,
          errorCode: 'INV_SERIAL_NOT_AVAILABLE',
          title: 'Serial Not In Source Warehouse',
          detail: `Serial "${serialRow.serial_number}" belongs to a different warehouse and cannot be issued from "${input.warehouseId}".`,
        });
      }
      const serialEligibleForWaste =
        input.movementType === 'WASTE_OUT' &&
        (serialRow.status === 'IN_STOCK' ||
          serialRow.status === 'QUARANTINED' ||
          serialRow.status === 'DAMAGED');
      if (
        serialRow.status !== 'IN_STOCK' &&
        !serialEligibleForWaste &&
        !negativeStockOverrideApplied
      ) {
        throw new AppError({
          statusCode: 409,
          errorCode: 'INV_SERIAL_NOT_AVAILABLE',
          title: 'Serial Number Not Available',
          detail: `Serial "${serialRow.serial_number}" is currently "${serialRow.status}" and cannot be issued.`,
        });
      }
    }
  }

  // Enforce server-side negative-stock policy
  if (qtyDelta.isNegative() && balanceAfter.isNegative()) {
    if (!warehouseMeta.allowNegativeStock) {
      if (!input.allowNegativeStockOverride) {
        throw new AppError({
          statusCode: 409,
          errorCode: 'INV_INSUFFICIENT_AVAILABLE_STOCK',
          title: 'Insufficient Available Stock',
          detail: `Warehouse "${input.warehouseId}" has ${balanceBefore.toDecimalString()} ${product.baseUom} on hand for product "${product.sku}", which is insufficient for outbound delta ${qtyDelta.toDecimalString()} ${product.baseUom}.`,
          extensions: {
            warehouseId: input.warehouseId,
            productId: input.productId,
            availableQty: balanceBefore.toDecimalString(),
            requestedDelta: qtyDelta.toDecimalString(),
          },
        });
      }

      // Privileged negative-stock override requires `inv:movement:reverse` and an explicit overrideReason
      await assertAuthorized(trx, {
        permission: 'inv:movement:reverse',
        branchId: input.branchId,
        warehouseId: input.warehouseId,
      });

      const overrideReason = input.overrideReason?.trim() ?? '';
      if (overrideReason.length < 5) {
        throw new AppError({
          statusCode: 400,
          errorCode: 'ERR_VALIDATION_FAILED',
          title: 'Negative Stock Override Reason Required',
          detail:
            'Enabling allowNegativeStockOverride requires an explicit overrideReason of at least 5 characters.',
        });
      }

      negativeStockOverrideApplied = true;
    }
  }

  const movementId = generateUuidV7();
  const now = new Date();
  const occurredAt = input.occurredAt ? new Date(input.occurredAt) : now;
  const reason =
    input.overrideReason?.trim() || movementReason;

  // Costing & Valuation computation (FIFO vs Moving Average Cost)
  let unitCostSnapshot = unitCostMoney;
  let totalCostDelta = unitCostMoney.multiplyByQuantity(qtyDelta);
  let nextMovingAvgCost = unitCostMoney;
  let nextTotalInventoryValue = unitCostMoney.multiplyByQuantity(
    balanceAfter.isNegative() ? Quantity.zero() : balanceAfter,
  );
  let updatedFifoLayers: readonly FifoCostLayer[] = [];
  let consumedFifoSlices: Array<{
    layerId: string;
    batchId: string;
    qtyConsumed: string;
    unitCost: string;
  }> = [];

  if (product.valuationMethod === 'FIFO') {
    if (qtyDelta.isPositive()) {
      totalCostDelta = unitCostMoney.multiplyByQuantity(qtyDelta);
      const existingTotalVal = existingBalance
        ? Money.fromDecimalString(
            String(existingBalance.total_inventory_value),
            baseCurrency,
          )
        : Money.zero(baseCurrency);
      nextTotalInventoryValue = existingTotalVal.add(totalCostDelta);
      nextMovingAvgCost = balanceAfter.isPositive()
        ? Money.fromScaledUnits(
            divideAndRoundBigInt(
              nextTotalInventoryValue.scaledUnits * QUANTITY_SCALE_FACTOR,
              balanceAfter.microUnits,
              'HALF_EVEN',
            ),
            baseCurrency,
          )
        : unitCostMoney;
    } else {
      let openLayersQuery = trx.db
        .selectFrom('inventory_cost_layers')
        .selectAll()
        .where('tenant_id', '=', trx.tenantId)
        .where('warehouse_id', '=', input.warehouseId)
        .where('product_id', '=', input.productId)
        .where('status', '=', 'OPEN');

      if (input.batchId) {
        openLayersQuery = openLayersQuery.where('batch_id', '=', input.batchId);
      }

      const openLayers = await openLayersQuery
        .orderBy('layer_date', 'asc')
        .orderBy('created_at', 'asc')
        .forUpdate()
        .execute();

      const fifoLayers: FifoCostLayer[] = openLayers.map((l) => ({
        layerId: l.id,
        batchId: l.batch_id ?? '',
        remainingQty: Quantity.fromDecimalString(String(l.remaining_qty)),
        unitCost: Money.fromDecimalString(String(l.unit_cost), baseCurrency),
      }));

      const fallbackBatchCost =
        batchRow && batchRow.unit_cost != null
          ? Money.fromDecimalString(String(batchRow.unit_cost), baseCurrency)
          : unitCostMoney;

      const consumption = consumeFifoCostLayers({
        layers: fifoLayers,
        qtyToConsume: qtyDelta.abs(),
        fallbackUnitCost: fallbackBatchCost,
        allowNegativeStock:
          warehouseMeta.allowNegativeStock || negativeStockOverrideApplied,
      });

      updatedFifoLayers = consumption.updatedLayers;
      consumedFifoSlices = consumption.consumedSlices.map((s) => ({
        layerId: s.layerId,
        batchId: s.batchId,
        qtyConsumed: s.qtyConsumed.toDecimalString(),
        unitCost: s.unitCost.toDecimalString(),
      }));
      totalCostDelta = consumption.totalCogs.negate();
      unitCostSnapshot = consumption.effectiveUnitCostSnapshot;

      const existingTotalVal = existingBalance
        ? Money.fromDecimalString(
            String(existingBalance.total_inventory_value),
            baseCurrency,
          )
        : Money.zero(baseCurrency);
      nextTotalInventoryValue = existingTotalVal.subtract(consumption.totalCogs);
      if (nextTotalInventoryValue.isNegative()) {
        nextTotalInventoryValue = Money.zero(baseCurrency);
      }
      nextMovingAvgCost = balanceAfter.isPositive()
        ? Money.fromScaledUnits(
            divideAndRoundBigInt(
              nextTotalInventoryValue.scaledUnits * QUANTITY_SCALE_FACTOR,
              balanceAfter.microUnits,
              'HALF_EVEN',
            ),
            baseCurrency,
          )
        : unitCostMoney;
    }
  } else {
    // MOVING_AVG
    const currentMac = existingBalance
      ? Money.fromDecimalString(
          String(existingBalance.moving_avg_cost),
          baseCurrency,
        )
      : unitCostMoney;
    const currentTotalVal = existingBalance
      ? Money.fromDecimalString(
          String(existingBalance.total_inventory_value),
          baseCurrency,
        )
      : Money.zero(baseCurrency);

    if (qtyDelta.isPositive()) {
      const macResult = applyMacReceipt({
        currentState: {
          qtyOnHand: balanceBefore,
          movingAvgCost: currentMac,
          totalInventoryValue: currentTotalVal,
        },
        qtyReceived: qtyDelta,
        receiptUnitCost: unitCostMoney,
      });
      nextMovingAvgCost = macResult.newState.movingAvgCost;
      nextTotalInventoryValue = macResult.newState.totalInventoryValue;
      totalCostDelta = macResult.inventoryAssetCostDelta;
    } else {
      const issueResult = applyMacOutboundIssue({
        currentState: {
          qtyOnHand: balanceBefore,
          movingAvgCost: currentMac,
          totalInventoryValue: currentTotalVal,
        },
        qtyIssued: qtyDelta.abs(),
        allowNegativeStock:
          warehouseMeta.allowNegativeStock || negativeStockOverrideApplied,
      });
      nextMovingAvgCost = issueResult.newState.movingAvgCost;
      nextTotalInventoryValue = issueResult.newState.totalInventoryValue;
      totalCostDelta = issueResult.inventoryAssetCostDelta;
      unitCostSnapshot = issueResult.unitCostSnapshot;
    }
  }

  // Smart Stock Intake Lots handling for non-batch / non-serial (`trackingMode === 'NONE'`) products
  const isNonBatchNonSerial = product.trackingMode === 'NONE' && !input.batchId && !input.serialId;
  let assignedIntakeLotId: string | null = input.stockIntakeLotId ?? null;
  let consumedIntakeSlices: readonly ConsumedIntakeSlice[] = [];
  const isGenuineInboundIntake =
    isNonBatchNonSerial &&
    qtyDelta.isPositive() &&
    input.movementType !== 'CUSTOMER_RETURN_RESTOCK';

  if (isGenuineInboundIntake) {
    assignedIntakeLotId = input.stockIntakeLotId ?? generateUuidV7();
  } else if (
    isNonBatchNonSerial &&
    qtyDelta.isPositive() &&
    input.movementType === 'CUSTOMER_RETURN_RESTOCK'
  ) {
    assignedIntakeLotId = await restoreStockIntakeLotQuantity(trx, {
      warehouseId: input.warehouseId,
      productId: input.productId,
      qtyToRestoreBase: qtyDelta,
      explicitIntakeLotId: input.stockIntakeLotId ?? null,
    });
  } else if (isNonBatchNonSerial && qtyDelta.isNegative()) {
    consumedIntakeSlices = await consumeStockIntakeLotsForOutbound(trx, {
      warehouseId: input.warehouseId,
      productId: input.productId,
      qtyToConsumeBase: qtyDelta.abs(),
      explicitIntakeLotId: input.stockIntakeLotId ?? null,
      enforceExplicitLotStock: Boolean(input.stockIntakeLotId),
      baseCurrency,
      ...(options?.preloadedContext?.preloadedExplicitIntakeLot !== undefined
        ? { preloadedExplicitLot: options.preloadedContext.preloadedExplicitIntakeLot }
        : {}),
      ...(options?.preloadedContext?.preloadedActiveIntakeLots !== undefined
        ? { preloadedActiveLots: options.preloadedContext.preloadedActiveIntakeLots }
        : {}),
    });
    if (!assignedIntakeLotId && consumedIntakeSlices.length > 0) {
      assignedIntakeLotId = consumedIntakeSlices[0]!.intakeLotId;
    }
  }

  // 1. Insert immutable ledger entry FIRST so `inventory_balances_ledger_integrity_trg` succeeds
  const deferredBatch = options?.preloadedContext?.deferredBatch;
  const ledgerEntryValues: Insertable<StockLedgerEntriesTable> = {
    id: movementId,
    tenant_id: trx.tenantId,
    branch_id: input.branchId,
    warehouse_id: input.warehouseId,
    product_id: input.productId,
    batch_id: input.batchId ?? null,
    serial_id: input.serialId ?? null,
    stock_intake_lot_id: assignedIntakeLotId,
    supplier_id: supplierId,
    movement_type: input.movementType,
    uom_code: uomCode,
    input_qty: inputQty.toDecimalString(),
    conversion_factor_to_base: conversionFactorStr,
    qty_delta: qtyDelta.toDecimalString(),
    balance_before: balanceBefore.toDecimalString(),
    balance_after: balanceAfter.toDecimalString(),
    unit_cost: unitCostSnapshot.toDecimalString(),
    total_cost_delta: totalCostDelta.toDecimalString(),
    reference_type: input.referenceType?.trim() || null,
    reference_id: input.referenceId?.trim() || null,
    reversed_entry_id: null,
    reason,
    negative_stock_override_applied: negativeStockOverrideApplied,
    entry_source: resolvedEntrySource,
    actor_user_id: trx.userId,
    idempotency_key: idempotencyKey,
    occurred_at: occurredAt,
    recorded_at: now,
    metadata_json: {
      sku: product.sku,
      baseUom: product.baseUom,
      ...(batchRow ? { priorBatchStatus: batchRow.status } : {}),
      ...(serialRow ? { priorSerialStatus: serialRow.status } : {}),
      ...(consumedFifoSlices.length > 0 ? { consumedCostLayers: consumedFifoSlices } : {}),
      ...(consumedIntakeSlices.length > 0 ? { consumedIntakeLots: consumedIntakeSlices } : {}),
    },
  };
  let inserted: {
    id: string;
    tenant_id: string;
    branch_id: string;
    warehouse_id: string;
    product_id: string;
    batch_id: string | null;
    serial_id: string | null;
    supplier_id: string | null;
    movement_type: StockMovementType;
    uom_code: string;
    input_qty: string;
    conversion_factor_to_base: string;
    qty_delta: string;
    balance_before: string;
    balance_after: string;
    unit_cost: string;
    total_cost_delta: string;
    reference_type: string | null;
    reference_id: string | null;
    reversed_entry_id: string | null;
    reason: string | null;
    negative_stock_override_applied: boolean;
    entry_source: string | null;
    actor_user_id: string;
    idempotency_key: string;
    occurred_at: Date | string;
    recorded_at: Date | string;
  };
  if (deferredBatch) {
    deferredBatch.ledgerRows.push(ledgerEntryValues);
    inserted = {
      id: movementId,
      tenant_id: trx.tenantId,
      branch_id: input.branchId,
      warehouse_id: input.warehouseId,
      product_id: input.productId,
      batch_id: input.batchId ?? null,
      serial_id: input.serialId ?? null,
      supplier_id: supplierId,
      movement_type: input.movementType,
      uom_code: uomCode,
      input_qty: inputQty.toDecimalString(),
      conversion_factor_to_base: conversionFactorStr,
      qty_delta: qtyDelta.toDecimalString(),
      balance_before: balanceBefore.toDecimalString(),
      balance_after: balanceAfter.toDecimalString(),
      unit_cost: unitCostSnapshot.toDecimalString(),
      total_cost_delta: totalCostDelta.toDecimalString(),
      reference_type: input.referenceType?.trim() || null,
      reference_id: input.referenceId?.trim() || null,
      reversed_entry_id: null,
      reason,
      negative_stock_override_applied: negativeStockOverrideApplied,
      entry_source: resolvedEntrySource,
      actor_user_id: trx.userId,
      idempotency_key: idempotencyKey,
      occurred_at: occurredAt,
      recorded_at: now,
    };
  } else {
    inserted = await trx.db
      .insertInto('stock_ledger_entries')
      .values(ledgerEntryValues)
      .returningAll()
      .executeTakeFirstOrThrow();
  }

  // 2-5 + Audit/Outbox: run independent post-ledger writes concurrently
  const postLedgerWrites: Promise<unknown>[] = [];

  if (existingBalance) {
    const nextSyncVersion = Number(existingBalance.sync_version) + 1;
    const nextQtyStr = balanceAfter.toDecimalString();
    const nextMacStr = nextMovingAvgCost.toDecimalString();
    const nextValStr = nextTotalInventoryValue.toDecimalString();
    if (deferredBatch) {
      deferredBatch.balanceUpdates.set(existingBalance.id, {
        id: existingBalance.id,
        qty_on_hand: nextQtyStr,
        moving_avg_cost: nextMacStr,
        total_inventory_value: nextValStr,
        last_ledger_entry_id: movementId,
        last_movement_at: occurredAt,
        sync_version: nextSyncVersion,
        updated_at: now,
      });
    } else {
      postLedgerWrites.push(
        trx.db
          .updateTable('inventory_balances')
          .set({
            qty_on_hand: nextQtyStr,
            moving_avg_cost: nextMacStr,
            total_inventory_value: nextValStr,
            last_ledger_entry_id: movementId,
            last_movement_at: occurredAt,
            sync_version: nextSyncVersion,
            updated_at: now,
          })
          .where('tenant_id', '=', trx.tenantId)
          .where('id', '=', existingBalance.id)
          .execute(),
      );
    }
    (existingBalance as { qty_on_hand: string; moving_avg_cost: string; total_inventory_value: string; sync_version: number }).qty_on_hand = nextQtyStr;
    (existingBalance as { moving_avg_cost: string }).moving_avg_cost = nextMacStr;
    (existingBalance as { total_inventory_value: string }).total_inventory_value = nextValStr;
    (existingBalance as { sync_version: number }).sync_version = nextSyncVersion;
  } else {
    const newBalanceId = generateUuidV7();
    const newQtyStr = balanceAfter.toDecimalString();
    const zeroQtyStr = Quantity.zero().toDecimalString();
    const newMacStr = nextMovingAvgCost.toDecimalString();
    const newValStr = nextTotalInventoryValue.toDecimalString();
    const newBalanceValues: Insertable<InventoryBalancesTable> = {
      id: newBalanceId,
      tenant_id: trx.tenantId,
      branch_id: input.branchId,
      warehouse_id: input.warehouseId,
      product_id: input.productId,
      uom_code: product.baseUom,
      qty_on_hand: newQtyStr,
      qty_reserved: zeroQtyStr,
      qty_in_transit: zeroQtyStr,
      qty_damaged: zeroQtyStr,
      moving_avg_cost: newMacStr,
      total_inventory_value: newValStr,
      last_ledger_entry_id: movementId,
      last_movement_at: occurredAt,
      sync_version: 1,
      updated_at: now,
    };
    if (deferredBatch) {
      deferredBatch.balanceInserts.set(newBalanceId, newBalanceValues);
      options?.preloadedContext?.onBalanceCreated?.({
        id: newBalanceId,
        tenant_id: trx.tenantId,
        branch_id: input.branchId,
        warehouse_id: input.warehouseId,
        product_id: input.productId,
        uom_code: product.baseUom,
        qty_on_hand: newQtyStr,
        qty_reserved: zeroQtyStr,
        qty_in_transit: zeroQtyStr,
        qty_damaged: zeroQtyStr,
        moving_avg_cost: newMacStr,
        total_inventory_value: newValStr,
        last_ledger_entry_id: movementId,
        last_movement_at: occurredAt,
        sync_version: 1,
        updated_at: now,
      });
    } else {
      postLedgerWrites.push(
        trx.db.insertInto('inventory_balances').values(newBalanceValues).execute(),
      );
    }
  }

  // 3. Update FIFO cost layers
  if (product.valuationMethod === 'FIFO') {
    if (qtyDelta.isPositive()) {
      postLedgerWrites.push(
        trx.db
          .insertInto('inventory_cost_layers')
          .values({
            id: generateUuidV7(),
            tenant_id: trx.tenantId,
            warehouse_id: input.warehouseId,
            product_id: input.productId,
            batch_id: input.batchId ?? null,
            ledger_entry_id: movementId,
            layer_date: occurredAt,
            received_qty: qtyDelta.toDecimalString(),
            remaining_qty: qtyDelta.toDecimalString(),
            unit_cost: unitCostMoney.toDecimalString(),
            currency_code: baseCurrency,
            status: 'OPEN',
            created_at: now,
            updated_at: now,
          })
          .execute(),
      );
    } else {
      for (const layer of updatedFifoLayers) {
        postLedgerWrites.push(
          trx.db
            .updateTable('inventory_cost_layers')
            .set({
              remaining_qty: layer.remainingQty.toDecimalString(),
              status: layer.remainingQty.isZero() ? 'DEPLETED' : 'OPEN',
              updated_at: now,
            })
            .where('tenant_id', '=', trx.tenantId)
            .where('id', '=', layer.layerId)
            .execute(),
        );
      }
    }
  }

  // 4. Update Batch current_quantity
  let batchQtyAfter: string | null = null;
  if (batchRow) {
    if (qtyDelta.isPositive()) {
      const currentBatchQty = Quantity.fromDecimalString(
        String(batchRow.current_quantity),
      );
      const newBatchQty = currentBatchQty.add(qtyDelta);
      batchQtyAfter = newBatchQty.toDecimalString();
      const expStr = batchRow.expiry_date
        ? new Date(batchRow.expiry_date).toISOString().slice(0, 10)
        : null;
      const isDateExpired = Boolean(expStr && expStr < new Date().toISOString().slice(0, 10));
      const preservedStatus =
        batchRow.status === 'EXPIRED' || isDateExpired
          ? 'EXPIRED'
          : batchRow.status === 'DAMAGED' || batchRow.status === 'INACTIVE'
            ? batchRow.status
            : 'ACTIVE';
      if (deferredBatch) {
        deferredBatch.batchUpdates.set(batchRow.id, {
          id: batchRow.id,
          current_quantity: batchQtyAfter,
          status: preservedStatus,
          updated_at: now,
        });
      } else {
        postLedgerWrites.push(
          trx.db
            .updateTable('inventory_batches')
            .set({
              current_quantity: batchQtyAfter,
              status: preservedStatus,
              updated_at: now,
            })
            .where('tenant_id', '=', trx.tenantId)
            .where('id', '=', batchRow.id)
            .execute(),
        );
      }
      (batchRow as { current_quantity: string; status: string }).current_quantity = batchQtyAfter;
      (batchRow as { status: string }).status = preservedStatus;
    } else {
      const currentBatchQty = Quantity.fromDecimalString(
        String(batchRow.current_quantity),
      );
      const newBatchQty = currentBatchQty.subtract(qtyDelta.abs());
      const finalQty = newBatchQty.isNegative() ? Quantity.zero() : newBatchQty;
      batchQtyAfter = finalQty.toDecimalString();
      const expStr = batchRow.expiry_date
        ? new Date(batchRow.expiry_date).toISOString().slice(0, 10)
        : null;
      const isDateExpired = Boolean(expStr && expStr < new Date().toISOString().slice(0, 10));
      const nextRemainingBatchStatus =
        finalQty.isZero()
          ? 'DEPLETED'
          : batchRow.status === 'EXPIRED' || isDateExpired
            ? 'EXPIRED'
            : batchRow.status === 'DAMAGED' ||
                batchRow.status === 'QUARANTINED' ||
                batchRow.status === 'INACTIVE'
              ? batchRow.status
              : 'ACTIVE';
      if (deferredBatch) {
        deferredBatch.batchUpdates.set(batchRow.id, {
          id: batchRow.id,
          current_quantity: batchQtyAfter,
          status: nextRemainingBatchStatus,
          updated_at: now,
        });
      } else {
        postLedgerWrites.push(
          trx.db
            .updateTable('inventory_batches')
            .set({
              current_quantity: batchQtyAfter,
              status: nextRemainingBatchStatus,
              updated_at: now,
            })
            .where('tenant_id', '=', trx.tenantId)
            .where('id', '=', batchRow.id)
            .execute(),
        );
      }
      (batchRow as { current_quantity: string; status: string }).current_quantity = batchQtyAfter;
      (batchRow as { status: string }).status = nextRemainingBatchStatus;
    }
  }

  // 5. Update Serial status and audit transition
  if (serialRow) {
    if (qtyDelta.isNegative()) {
      const nextStatus =
        input.movementType === 'STOCK_OUT'
          ? 'SOLD'
          : input.movementType === 'TRANSFER_OUT'
            ? 'RESERVED'
            : 'WRITTEN_OFF';
      postLedgerWrites.push(
        trx.db
          .updateTable('inventory_serials')
          .set({
            status: nextStatus,
            sold_at: nextStatus === 'SOLD' ? now : serialRow.sold_at,
            last_movement_id: movementId,
            updated_at: now,
          })
          .where('tenant_id', '=', trx.tenantId)
          .where('id', '=', serialRow.id)
          .execute(),
        trx.db
          .insertInto('inventory_serial_transitions')
          .values({
            id: generateUuidV7(),
            tenant_id: trx.tenantId,
            serial_id: serialRow.id,
            from_status: serialRow.status,
            to_status: nextStatus,
            reference_type: 'STOCK_MOVEMENT',
            reference_id: movementId,
            actor_user_id: trx.userId,
            notes: reason ?? `Movement ${input.movementType}`,
            occurred_at: now,
          })
          .execute(),
      );

      if (serialRow.serial_group_id && serialRow.status === 'IN_STOCK') {
        postLedgerWrites.push(
          trx.db
            .updateTable('serial_stock_groups')
            .set({
              remaining_quantity: sql`GREATEST(remaining_quantity - 1, 0)`,
              updated_at: now,
            })
            .where('tenant_id', '=', trx.tenantId)
            .where('id', '=', serialRow.serial_group_id)
            .execute(),
        );
      }
    } else {
      postLedgerWrites.push(
        trx.db
          .updateTable('inventory_serials')
          .set({
            status: 'IN_STOCK',
            branch_id: input.branchId,
            warehouse_id: input.warehouseId,
            ...(input.batchId !== undefined ? { batch_id: input.batchId } : {}),
            last_movement_id: movementId,
            updated_at: now,
          })
          .where('tenant_id', '=', trx.tenantId)
          .where('id', '=', serialRow.id)
          .execute(),
        trx.db
          .insertInto('inventory_serial_transitions')
          .values({
            id: generateUuidV7(),
            tenant_id: trx.tenantId,
            serial_id: serialRow.id,
            from_status: serialRow.status,
            to_status: 'IN_STOCK',
            reference_type: 'STOCK_MOVEMENT',
            reference_id: movementId,
            actor_user_id: trx.userId,
            notes: reason ?? `Movement ${input.movementType}`,
            occurred_at: now,
          })
          .execute(),
      );

      if (serialRow.serial_group_id && serialRow.status !== 'IN_STOCK') {
        postLedgerWrites.push(
          trx.db
            .updateTable('serial_stock_groups')
            .set({
              remaining_quantity: sql`LEAST(remaining_quantity + 1, initial_quantity)`,
              updated_at: now,
            })
            .where('tenant_id', '=', trx.tenantId)
            .where('id', '=', serialRow.serial_group_id)
            .execute(),
        );
      }
    }
  }

  const auditInput: AppendAuditLogInput = {
    action: negativeStockOverrideApplied
      ? 'INV_NEGATIVE_STOCK_OVERRIDE_APPLIED'
      : 'INV_STOCK_MOVEMENT_POSTED',
    resourceType: 'STOCK_LEDGER_ENTRY',
    resourceId: movementId,
    metadata: {
      branchId: input.branchId,
      warehouseId: input.warehouseId,
      productId: input.productId,
      supplierId,
      movementType: input.movementType,
      uomCode,
      inputQty: inputQty.toDecimalString(),
      qtyDelta: qtyDelta.toDecimalString(),
      balanceBefore: balanceBefore.toDecimalString(),
      balanceAfter: balanceAfter.toDecimalString(),
      reason,
      negativeStockOverrideApplied,
    },
  };
  const outboxInput: EnqueueOutboxEventInput = {
    aggregateType: 'INVENTORY_BALANCE',
    aggregateId: input.productId,
    eventType: 'STOCK_BALANCE_CHANGED',
    payload: {
      movementId,
      branchId: input.branchId,
      warehouseId: input.warehouseId,
      productId: input.productId,
      qtyDelta: qtyDelta.toDecimalString(),
      balanceAfter: balanceAfter.toDecimalString(),
    },
  };
  if (deferredBatch) {
    deferredBatch.auditEntries.push(auditInput);
    deferredBatch.outboxEvents.push(outboxInput);
  } else {
    postLedgerWrites.push(appendAuditLog(trx, auditInput), enqueueOutboxEvent(trx, outboxInput));
  }

  if (postLedgerWrites.length > 0) {
    await Promise.all(postLedgerWrites);
  }

  if (!options?.skipRealtimePublish) {
    realtimeEventHub.publish({
      tenantId: trx.tenantId,
      branchId: input.branchId,
      eventType: 'STOCK_CHANGED',
      data: {
        movementId,
        movementType: input.movementType,
        branchId: input.branchId,
        warehouseId: input.warehouseId,
        productId: input.productId,
        batchId: input.batchId ?? null,
        qtyDelta: qtyDelta.toDecimalString(),
        balanceAfter: balanceAfter.toDecimalString(),
        batchAvailableAfter: batchQtyAfter,
        lines: [
          {
            productId: input.productId,
            batchId: input.batchId ?? null,
            quantity: qtyDelta.abs().toDecimalString(),
            qtyDelta: qtyDelta.toDecimalString(),
            balanceAfter: balanceAfter.toDecimalString(),
            batchAvailableAfter: batchQtyAfter,
          },
        ],
      },
    });
  }

  if (qtyDelta.isPositive()) {
    const assignmentSource =
      input.movementType === 'TRANSFER_IN'
        ? 'TRANSFER_IN'
        : input.referenceType === 'GOODS_RECEIPT' || resolvedEntrySource === 'PURCHASE_RECEIPT'
          ? 'GRN'
          : 'STOCK_MOVEMENT';
    await ensureProductAssignedToBranch(trx, {
      productId: input.productId,
      branchId: input.branchId,
      source: assignmentSource,
    });
  }

  const isWeighedOrMeasured =
    product.productQtyMode === 'VARIABLE' ||
    ['WEIGHT', 'VOLUME', 'LENGTH'].includes(
      String(product.measurementCategory ?? '').toUpperCase(),
    );

  let createdMovementSuggestionId: string | null = null;
  if (
    qtyDelta.isPositive() &&
    input.referenceType !== 'GOODS_RECEIPT' &&
    input.movementType !== 'TRANSFER_IN' &&
    product.trackingMode !== 'BATCH' &&
    product.trackingMode !== 'BATCH_EXPIRY' &&
    resolvedEntrySource !== 'CUSTOMER_RETURN' &&
    resolvedEntrySource !== 'POS_VOID'
  ) {
    const prevProdCost = Money.fromDecimalString(product.purchaseCost, baseCurrency);
    const hasCostChange =
      (!unitCostMoney.isZero() || isWeighedOrMeasured) &&
      unitCostMoney.scaledUnits !== prevProdCost.scaledUnits;
    const hasProposedPrice =
      input.sellingPrice != null && input.sellingPrice.trim() !== '';

    if (hasCostChange || (isWeighedOrMeasured && hasProposedPrice)) {
      const createdSugg = await triggerCostChangeSuggestionIfApplicable(trx, {
        productId: input.productId,
        oldCost: prevProdCost.toDecimalString(),
        newCost: unitCostMoney.toDecimalString(),
        movingAvgCost: nextMovingAvgCost.toDecimalString(),
        explicitProposedPrice: hasProposedPrice ? input.sellingPrice! : null,
        explicitProposedSellingUom: input.sellingUom ?? null,
        forceOnCostOrPriceChange: isWeighedOrMeasured,
        sourceEventType: 'STOCK_MOVEMENT',
        sourceEventKey: `MOVE:${movementId}`,
        reason: `Stock movement (${input.movementType}) at ${unitCostMoney.toDecimalString()}/${product.baseUom}`,
        scopeBranchId: input.branchId,
      });
      createdMovementSuggestionId = createdSugg?.id ?? null;
    }
  }

  let createdIntakeCode: string | null = null;
  let createdConfigAlertId: string | null = null;
  if (isGenuineInboundIntake && assignedIntakeLotId) {
    const sourceMethod =
      input.referenceType === 'GOODS_RECEIPT' || resolvedEntrySource === 'PURCHASE_RECEIPT'
        ? 'GRN'
        : input.referenceType === 'STOCKTAKE' || resolvedEntrySource === 'STOCKTAKE'
          ? 'STOCKTAKE'
          : input.movementType === 'OPENING_STOCK'
            ? 'OPENING_STOCK'
            : input.movementType === 'TRANSFER_IN'
              ? 'TRANSFER_IN'
              : input.movementType === 'ADJUSTMENT_POSITIVE'
                ? 'ADJUSTMENT_POSITIVE'
                : 'STOCK_IN';

    const intakeRes = await createInboundStockIntakeAndEvaluate(trx, {
      intakeLotId: assignedIntakeLotId,
      branchId: input.branchId,
      warehouseId: input.warehouseId,
      productId: input.productId,
      batchId: input.batchId ?? null,
      ledgerEntryId: movementId,
      supplierId,
      sourceMethod,
      sourceReferenceType: input.referenceType?.trim() || null,
      sourceReferenceId: input.referenceId?.trim() || null,
      receivedUom: uomCode,
      receivedQty: inputQty,
      conversionFactorToBase: conversionFactorStr,
      baseQtyReceived: qtyDelta,
      purchaseCostPerBaseUom: unitCostMoney,
      proposedSellingPrice: input.sellingPrice ?? null,
      proposedSellingUom: input.sellingUom ?? null,
      previousProductPurchaseCost: product.purchaseCost,
      priceSuggestionId: createdMovementSuggestionId,
      notes: reason,
      occurredAt,
    });
    createdIntakeCode = intakeRes.intakeLot.intakeCode;
    createdConfigAlertId = intakeRes.configAlert?.id ?? null;
  }

  return mapStockMovementRow(
    {
      ...inserted,
      product_sku: product.sku,
      product_name: product.name,
      stock_intake_lot_id: assignedIntakeLotId,
      intake_code: createdIntakeCode,
      config_alert_id: createdConfigAlertId,
      price_suggestion_id: createdMovementSuggestionId,
    },
    baseCurrency,
  );
}

export async function reverseStockMovement(
  trx: TenantTransactionContext,
  movementIdToReverse: string,
  idempotencyKey: string,
  input: ReverseStockMovementRequest,
  options?: { readonly skipPermissionCheck?: boolean },
): Promise<StockMovementResponse> {
  const original = await trx.db
    .selectFrom('stock_ledger_entries')
    .selectAll()
    .where('id', '=', movementIdToReverse)
    .executeTakeFirst();

  if (!original) {
    throw new AppError({
      statusCode: 404,
      errorCode: 'ERR_NOT_FOUND',
      title: 'Stock Movement Not Found',
      detail: `Stock movement "${movementIdToReverse}" was not found in tenant "${trx.tenantId}".`,
    });
  }

  if (!options?.skipPermissionCheck) {
    await assertAuthorized(trx, {
      permission: 'inv:movement:reverse',
      branchId: original.branch_id,
      warehouseId: original.warehouse_id,
    });
  }

  await assertSubscriptionEntitlement(trx, {
    requireWriteAccess: true,
  });

  const reason = input.reason.trim();
  if (reason.length < 5) {
    throw new AppError({
      statusCode: 400,
      errorCode: 'ERR_VALIDATION_FAILED',
      title: 'Reversal Reason Required',
      detail: 'Reversing a stock movement requires a reason of at least 5 characters.',
    });
  }

  if (
    original.movement_type === 'CORRECTION_REVERSAL' ||
    original.reversed_entry_id !== null
  ) {
    throw new AppError({
      statusCode: 409,
      errorCode: 'INV_MOVEMENT_ALREADY_REVERSED',
      title: 'Cannot Reverse a Reversal Entry',
      detail: `Stock movement "${original.id}" is already a reversal entry and cannot be reversed.`,
    });
  }

  // Check if already reversed
  const alreadyReversed = await trx.db
    .selectFrom('stock_ledger_entries')
    .select(['id'])
    .where('tenant_id', '=', trx.tenantId)
    .where('reversed_entry_id', '=', original.id)
    .executeTakeFirst();

  if (alreadyReversed) {
    throw new AppError({
      statusCode: 409,
      errorCode: 'INV_MOVEMENT_ALREADY_REVERSED',
      title: 'Stock Movement Already Reversed',
      detail: `Stock movement "${original.id}" has already been reversed by entry "${alreadyReversed.id}".`,
    });
  }

  const warehouseMeta = await verifyBranchAndWarehouseRelationship(
    trx,
    original.branch_id,
    original.warehouse_id,
  );
  const product = await resolveProductForInventory(trx, original.product_id);
  const baseCurrency = await getTenantBaseCurrency(trx);

  const existingBalance = await lockWarehouseProductBalance(
    trx,
    original.warehouse_id,
    original.product_id,
  );

  const originalInputQty = Quantity.fromDecimalString(
    String(original.input_qty),
  );
  const originalQtyDelta = Quantity.fromDecimalString(
    String(original.qty_delta),
  );
  const reversalInputQty = originalInputQty.negate();
  const reversalQtyDelta = originalQtyDelta.negate();

  const balanceBefore = existingBalance
    ? Quantity.fromDecimalString(String(existingBalance.qty_on_hand))
    : Quantity.zero();
  const balanceAfter = balanceBefore.add(reversalQtyDelta);

  let negativeStockOverrideApplied = false;
  if (reversalQtyDelta.isNegative() && balanceAfter.isNegative()) {
    if (!warehouseMeta.allowNegativeStock) {
      if (!input.allowNegativeStockOverride) {
        throw new AppError({
          statusCode: 409,
          errorCode: 'INV_INSUFFICIENT_AVAILABLE_STOCK',
          title: 'Insufficient Available Stock for Reversal',
          detail: `Reversing movement "${original.id}" would reduce stock in warehouse "${original.warehouse_id}" to ${balanceAfter.toDecimalString()} ${product.baseUom}.`,
        });
      }
      negativeStockOverrideApplied = true;
    }
  }

  const reversalId = generateUuidV7();
  const now = new Date();
  const occurredAt = input.occurredAt ? new Date(input.occurredAt) : now;
  const unitCostMoney = Money.fromDecimalString(
    String(original.unit_cost),
    baseCurrency,
  );

  await trx.db
    .insertInto('stock_ledger_entries')
    .values({
      id: reversalId,
      tenant_id: trx.tenantId,
      branch_id: original.branch_id,
      warehouse_id: original.warehouse_id,
      product_id: original.product_id,
      batch_id: original.batch_id ?? null,
      serial_id: original.serial_id ?? null,
      supplier_id: original.supplier_id,
      movement_type: 'CORRECTION_REVERSAL',
      uom_code: original.uom_code,
      input_qty: reversalInputQty.toDecimalString(),
      conversion_factor_to_base: String(original.conversion_factor_to_base),
      qty_delta: reversalQtyDelta.toDecimalString(),
      balance_before: balanceBefore.toDecimalString(),
      balance_after: balanceAfter.toDecimalString(),
      unit_cost: unitCostMoney.toDecimalString(),
      total_cost_delta: original.total_cost_delta
        ? Money.fromDecimalString(
            String(original.total_cost_delta),
            baseCurrency,
          )
            .negate()
            .toDecimalString()
        : '0.0000',
      reference_type: 'REVERSAL',
      reference_id: original.id,
      reversed_entry_id: original.id,
      reason,
      negative_stock_override_applied: negativeStockOverrideApplied,
      entry_source: input.entrySource ?? 'SYSTEM_REVERSAL',
      actor_user_id: trx.userId,
      idempotency_key: idempotencyKey,
      occurred_at: occurredAt,
      recorded_at: now,
      metadata_json: {
        reversedMovementType: original.movement_type,
        reversedMovementId: original.id,
      },
    })
    .execute();

  const existingTotalVal = existingBalance
    ? Money.fromDecimalString(
        String(existingBalance.total_inventory_value),
        baseCurrency,
      )
    : Money.zero(baseCurrency);
  const originalTotalCostDelta = original.total_cost_delta
    ? Money.fromDecimalString(String(original.total_cost_delta), baseCurrency)
    : unitCostMoney.multiplyByQuantity(originalQtyDelta);
  const reversalTotalCostDelta = originalTotalCostDelta.negate();
  let totalValue = existingTotalVal.add(reversalTotalCostDelta);
  if (totalValue.isNegative() || !balanceAfter.isPositive()) {
    if (!balanceAfter.isPositive() || totalValue.isNegative()) {
      totalValue = balanceAfter.isPositive()
        ? Money.zero(baseCurrency)
        : Money.zero(baseCurrency);
    }
  }
  const nextMovingAvgCost = balanceAfter.isPositive()
    ? Money.fromScaledUnits(
        divideAndRoundBigInt(
          totalValue.scaledUnits * QUANTITY_SCALE_FACTOR,
          balanceAfter.microUnits,
          'HALF_EVEN',
        ),
        baseCurrency,
      )
    : unitCostMoney;

  if (existingBalance) {
    const nextSyncVersion = Number(existingBalance.sync_version) + 1;
    await trx.db
      .updateTable('inventory_balances')
      .set({
        qty_on_hand: balanceAfter.toDecimalString(),
        moving_avg_cost: nextMovingAvgCost.toDecimalString(),
        total_inventory_value: totalValue.toDecimalString(),
        last_ledger_entry_id: reversalId,
        last_movement_at: occurredAt,
        sync_version: nextSyncVersion,
        updated_at: now,
      })
      .where('tenant_id', '=', trx.tenantId)
      .where('id', '=', existingBalance.id)
      .execute();
  }

  // Restore FIFO cost layers accurately when reversing FIFO movements (BUG-097)
  if (product.valuationMethod === 'FIFO') {
    if (reversalQtyDelta.isPositive()) {
      const originalMeta = (original.metadata_json ?? {}) as {
        consumedCostLayers?: Array<{
          layerId: string;
          batchId?: string;
          qtyConsumed: string;
          unitCost?: string;
        }>;
      };
      const recordedSlices = Array.isArray(originalMeta.consumedCostLayers)
        ? originalMeta.consumedCostLayers
        : [];

      let remainingToRestore = reversalQtyDelta;

      if (recordedSlices.length > 0) {
        for (const slice of recordedSlices) {
          const layer = await trx.db
            .selectFrom('inventory_cost_layers')
            .select(['id', 'received_qty', 'remaining_qty'])
            .where('tenant_id', '=', trx.tenantId)
            .where('id', '=', slice.layerId)
            .forUpdate()
            .executeTakeFirst();
          if (!layer) continue;

          const sliceQty = Quantity.fromDecimalString(String(slice.qtyConsumed));
          const curRem = Quantity.fromDecimalString(String(layer.remaining_qty));
          const maxCap = Quantity.fromDecimalString(String(layer.received_qty));
          const candidateRem = curRem.add(sliceQty);
          const restoredRem =
            candidateRem.compare(maxCap) > 0 ? maxCap : candidateRem;

          await trx.db
            .updateTable('inventory_cost_layers')
            .set({
              remaining_qty: restoredRem.toDecimalString(),
              status: restoredRem.isPositive() ? 'OPEN' : 'DEPLETED',
              updated_at: now,
            })
            .where('tenant_id', '=', trx.tenantId)
            .where('id', '=', layer.id)
            .execute();

          remainingToRestore = remainingToRestore.subtract(
            restoredRem.subtract(curRem),
          );
        }
      } else {
        // Fallback for legacy outbound FIFO movements without consumedCostLayers metadata
        let candidateQuery = trx.db
          .selectFrom('inventory_cost_layers')
          .select(['id', 'received_qty', 'remaining_qty'])
          .where('tenant_id', '=', trx.tenantId)
          .where('warehouse_id', '=', original.warehouse_id)
          .where('product_id', '=', original.product_id);
        if (original.batch_id) {
          candidateQuery = candidateQuery.where('batch_id', '=', original.batch_id);
        }
        const candidates = await candidateQuery
          .orderBy('layer_date', 'desc')
          .orderBy('created_at', 'desc')
          .forUpdate()
          .execute();

        for (const layer of candidates) {
          if (!remainingToRestore.isPositive()) break;
          const recQty = Quantity.fromDecimalString(String(layer.received_qty));
          const curRem = Quantity.fromDecimalString(String(layer.remaining_qty));
          const deficit = recQty.subtract(curRem);
          if (!deficit.isPositive()) continue;
          const addBack =
            deficit.compare(remainingToRestore) <= 0 ? deficit : remainingToRestore;
          const restoredRem = curRem.add(addBack);
          await trx.db
            .updateTable('inventory_cost_layers')
            .set({
              remaining_qty: restoredRem.toDecimalString(),
              status: restoredRem.isPositive() ? 'OPEN' : 'DEPLETED',
              updated_at: now,
            })
            .where('tenant_id', '=', trx.tenantId)
            .where('id', '=', layer.id)
            .execute();
          remainingToRestore = remainingToRestore.subtract(addBack);
        }
      }

      // If outbound originally created an uncovered negative quantity without a layer, open a restoration layer
      if (remainingToRestore.isPositive()) {
        await trx.db
          .insertInto('inventory_cost_layers')
          .values({
            id: generateUuidV7(),
            tenant_id: trx.tenantId,
            warehouse_id: original.warehouse_id,
            product_id: original.product_id,
            batch_id: original.batch_id ?? null,
            ledger_entry_id: reversalId,
            layer_date: occurredAt,
            received_qty: remainingToRestore.toDecimalString(),
            remaining_qty: remainingToRestore.toDecimalString(),
            unit_cost: unitCostMoney.toDecimalString(),
            currency_code: baseCurrency,
            status: 'OPEN',
            created_at: now,
            updated_at: now,
          })
          .execute();
      }
    } else if (reversalQtyDelta.isNegative()) {
      // Reversing an inbound FIFO receipt -> deduct or deplete its created cost layer
      const createdLayer = await trx.db
        .selectFrom('inventory_cost_layers')
        .select(['id', 'remaining_qty'])
        .where('tenant_id', '=', trx.tenantId)
        .where('ledger_entry_id', '=', original.id)
        .forUpdate()
        .executeTakeFirst();

      if (createdLayer) {
        const curRem = Quantity.fromDecimalString(String(createdLayer.remaining_qty));
        const nextRem = curRem.subtract(reversalQtyDelta.abs());
        const clampedRem = nextRem.isNegative() ? Quantity.zero() : nextRem;
        await trx.db
          .updateTable('inventory_cost_layers')
          .set({
            remaining_qty: clampedRem.toDecimalString(),
            status: clampedRem.isPositive() ? 'OPEN' : 'DEPLETED',
            updated_at: now,
          })
          .where('tenant_id', '=', trx.tenantId)
          .where('id', '=', createdLayer.id)
          .execute();
      }
    }
  }

  // Restore or reverse Stock Intake Lots for non-batch / non-serial (`NONE`) items
  if (product.trackingMode === 'NONE' && !original.batch_id && !original.serial_id) {
    if (reversalQtyDelta.isPositive()) {
      const originalMeta = (original.metadata_json ?? {}) as {
        consumedIntakeLots?: Array<{
          intakeLotId: string;
          qtyConsumedBase: string;
        }>;
      };
      await restoreStockIntakeLotQuantity(trx, {
        warehouseId: original.warehouse_id,
        productId: original.product_id,
        qtyToRestoreBase: reversalQtyDelta,
        explicitIntakeLotId: original.stock_intake_lot_id ?? null,
        consumedSlices: Array.isArray(originalMeta.consumedIntakeLots)
          ? originalMeta.consumedIntakeLots
          : [],
      });
    } else if (reversalQtyDelta.isNegative()) {
      const createdLot = await trx.db
        .selectFrom('stock_intake_lots')
        .select(['id', 'base_qty_remaining'])
        .where('tenant_id', '=', trx.tenantId)
        .where('ledger_entry_id', '=', original.id)
        .forUpdate()
        .executeTakeFirst();

      if (createdLot) {
        const curRem = Quantity.fromDecimalString(String(createdLot.base_qty_remaining));
        const nextRem = curRem.subtract(reversalQtyDelta.abs());
        const clampedRem = nextRem.isNegative() ? Quantity.zero() : nextRem;
        await trx.db
          .updateTable('stock_intake_lots')
          .set({
            base_qty_remaining: clampedRem.toDecimalString(),
            status: clampedRem.isZero() ? 'REVERSED' : 'ACTIVE',
            updated_at: now,
          })
          .where('tenant_id', '=', trx.tenantId)
          .where('id', '=', createdLot.id)
          .execute();

        if (clampedRem.isZero()) {
          await trx.db
            .updateTable('stock_config_alerts')
            .set({
              status: 'DISMISSED',
              resolution_action: 'DISMISS',
              resolution_notes: 'Originating stock movement was reversed',
              resolved_by_user_id: trx.userId,
              resolved_at: now,
              updated_at: now,
            })
            .where('tenant_id', '=', trx.tenantId)
            .where('stock_intake_lot_id', '=', createdLot.id)
            .where('status', '=', 'PENDING')
            .execute();
        }
      }
    }
  }

  // Restore Batch quantity on reversal if batch_id was present
  let reversalBatchQtyAfter: string | null = null;
  if (original.batch_id) {
    const bRow = await trx.db
      .selectFrom('inventory_batches')
      .select(['id', 'current_quantity'])
      .where('tenant_id', '=', trx.tenantId)
      .where('id', '=', original.batch_id)
      .forUpdate()
      .executeTakeFirst();

    if (bRow) {
      const cur = Quantity.fromDecimalString(String(bRow.current_quantity));
      const nextBatchQty = cur.add(reversalQtyDelta);
      const finalQty = nextBatchQty.isNegative() ? Quantity.zero() : nextBatchQty;
      reversalBatchQtyAfter = finalQty.toDecimalString();
      const origMeta =
        original.metadata_json && typeof original.metadata_json === 'object'
          ? (original.metadata_json as {
              priorBatchStatus?: 'ACTIVE' | 'QUARANTINED' | 'EXPIRED' | 'INACTIVE' | 'DAMAGED' | 'DEPLETED';
              priorSerialStatus?: 'IN_STOCK' | 'RESERVED' | 'SOLD' | 'RETURNED' | 'QUARANTINED' | 'DAMAGED' | 'WRITTEN_OFF';
            })
          : {};
      const nextBatchReversalStatus =
        finalQty.isZero()
          ? 'DEPLETED'
          : origMeta.priorBatchStatus && origMeta.priorBatchStatus !== 'DEPLETED'
            ? origMeta.priorBatchStatus
            : 'ACTIVE';
      await trx.db
        .updateTable('inventory_batches')
        .set({
          current_quantity: reversalBatchQtyAfter,
          status: nextBatchReversalStatus,
          updated_at: now,
        })
        .where('tenant_id', '=', trx.tenantId)
        .where('id', '=', bRow.id)
        .execute();
    }
  }

  // Restore Serial status on reversal if serial_id was present
  if (original.serial_id) {
    const sRow = await trx.db
      .selectFrom('inventory_serials')
      .select(['id', 'status', 'serial_group_id'])
      .where('tenant_id', '=', trx.tenantId)
      .where('id', '=', original.serial_id)
      .forUpdate()
      .executeTakeFirst();

    if (sRow) {
      const origSerialMeta =
        original.metadata_json && typeof original.metadata_json === 'object'
          ? (original.metadata_json as {
              priorSerialStatus?: 'IN_STOCK' | 'RESERVED' | 'SOLD' | 'RETURNED' | 'QUARANTINED' | 'DAMAGED' | 'WRITTEN_OFF';
            })
          : {};
      const restoredStatus =
        origSerialMeta.priorSerialStatus ??
        (reversalQtyDelta.isPositive() ? 'IN_STOCK' : 'SOLD');
      await trx.db
        .updateTable('inventory_serials')
        .set({
          status: restoredStatus,
          last_movement_id: reversalId,
          sold_at: restoredStatus === 'IN_STOCK' ? null : now,
          updated_at: now,
        })
        .where('tenant_id', '=', trx.tenantId)
        .where('id', '=', sRow.id)
        .execute();

      await trx.db
        .insertInto('inventory_serial_transitions')
        .values({
          id: generateUuidV7(),
          tenant_id: trx.tenantId,
          serial_id: sRow.id,
          from_status: sRow.status,
          to_status: restoredStatus,
          reference_type: 'MOVEMENT_REVERSAL',
          reference_id: reversalId,
          actor_user_id: trx.userId,
          notes: `Reversal of movement ${original.id}`,
          occurred_at: now,
        })
        .execute();

      if (sRow.serial_group_id) {
        if (sRow.status !== 'IN_STOCK' && restoredStatus === 'IN_STOCK') {
          await trx.db
            .updateTable('serial_stock_groups')
            .set({
              remaining_quantity: sql`LEAST(remaining_quantity + 1, initial_quantity)`,
              updated_at: now,
            })
            .where('tenant_id', '=', trx.tenantId)
            .where('id', '=', sRow.serial_group_id)
            .execute();
        } else if (sRow.status === 'IN_STOCK' && restoredStatus !== 'IN_STOCK') {
          await trx.db
            .updateTable('serial_stock_groups')
            .set({
              remaining_quantity: sql`GREATEST(remaining_quantity - 1, 0)`,
              updated_at: now,
            })
            .where('tenant_id', '=', trx.tenantId)
            .where('id', '=', sRow.serial_group_id)
            .execute();
        }
      }
    }
  }

  await appendAuditLog(trx, {
    action: 'INV_STOCK_MOVEMENT_REVERSED',
    resourceType: 'STOCK_LEDGER_ENTRY',
    resourceId: reversalId,
    metadata: {
      reversedEntryId: original.id,
      branchId: original.branch_id,
      warehouseId: original.warehouse_id,
      productId: original.product_id,
      reversalQtyDelta: reversalQtyDelta.toDecimalString(),
      balanceBefore: balanceBefore.toDecimalString(),
      balanceAfter: balanceAfter.toDecimalString(),
      reason,
    },
  });

  realtimeEventHub.publish({
    tenantId: trx.tenantId,
    branchId: original.branch_id,
    eventType: 'STOCK_CHANGED',
    data: {
      movementId: reversalId,
      movementType: 'CORRECTION_REVERSAL',
      branchId: original.branch_id,
      warehouseId: original.warehouse_id,
      productId: original.product_id,
      batchId: original.batch_id ?? null,
      qtyDelta: reversalQtyDelta.toDecimalString(),
      balanceAfter: balanceAfter.toDecimalString(),
      batchAvailableAfter: reversalBatchQtyAfter,
      lines: [
        {
          productId: original.product_id,
          batchId: original.batch_id ?? null,
          quantity: reversalQtyDelta.abs().toDecimalString(),
          qtyDelta: reversalQtyDelta.toDecimalString(),
          balanceAfter: balanceAfter.toDecimalString(),
          batchAvailableAfter: reversalBatchQtyAfter,
        },
      ],
    },
  });

  const inserted = await trx.db
    .selectFrom('stock_ledger_entries')
    .selectAll()
    .where('id', '=', reversalId)
    .executeTakeFirstOrThrow();

  return mapStockMovementRow(
    {
      ...inserted,
      product_sku: product.sku,
      product_name: product.name,
    },
    baseCurrency,
  );
}

export async function getStockMovementById(
  trx: TenantTransactionContext,
  movementId: string,
): Promise<StockMovementResponse> {
  const row = await trx.db
    .selectFrom('stock_ledger_entries')
    .leftJoin('products', (join) =>
      join
        .onRef('stock_ledger_entries.tenant_id', '=', 'products.tenant_id')
        .onRef('stock_ledger_entries.product_id', '=', 'products.id'),
    )
    .select([
      'stock_ledger_entries.id as id',
      'stock_ledger_entries.tenant_id as tenant_id',
      'stock_ledger_entries.branch_id as branch_id',
      'stock_ledger_entries.warehouse_id as warehouse_id',
      'stock_ledger_entries.product_id as product_id',
      'products.sku as product_sku',
      'products.name as product_name',
      'stock_ledger_entries.batch_id as batch_id',
      'stock_ledger_entries.serial_id as serial_id',
      'stock_ledger_entries.supplier_id as supplier_id',
      'stock_ledger_entries.movement_type as movement_type',
      'stock_ledger_entries.uom_code as uom_code',
      'stock_ledger_entries.input_qty as input_qty',
      'stock_ledger_entries.conversion_factor_to_base as conversion_factor_to_base',
      'stock_ledger_entries.qty_delta as qty_delta',
      'stock_ledger_entries.balance_before as balance_before',
      'stock_ledger_entries.balance_after as balance_after',
      'stock_ledger_entries.unit_cost as unit_cost',
      'stock_ledger_entries.total_cost_delta as total_cost_delta',
      'stock_ledger_entries.reference_type as reference_type',
      'stock_ledger_entries.reference_id as reference_id',
      'stock_ledger_entries.reversed_entry_id as reversed_entry_id',
      'stock_ledger_entries.reason as reason',
      'stock_ledger_entries.negative_stock_override_applied as negative_stock_override_applied',
      'stock_ledger_entries.entry_source as entry_source',
      'stock_ledger_entries.actor_user_id as actor_user_id',
      'stock_ledger_entries.idempotency_key as idempotency_key',
      'stock_ledger_entries.occurred_at as occurred_at',
      'stock_ledger_entries.recorded_at as recorded_at',
    ])
    .where('stock_ledger_entries.id', '=', movementId)
    .executeTakeFirst();

  if (!row) {
    throw new AppError({
      statusCode: 404,
      errorCode: 'ERR_NOT_FOUND',
      title: 'Stock Movement Not Found',
      detail: `Stock movement "${movementId}" was not found.`,
    });
  }

  await assertAuthorized(trx, {
    permission: 'inv:movement:read',
    branchId: row.branch_id,
    warehouseId: row.warehouse_id,
  });

  await assertSubscriptionEntitlement(trx, {
    requireWriteAccess: false,
  });

  const baseCurrency = await getTenantBaseCurrency(trx);
  return mapStockMovementRow(row, baseCurrency);
}

export async function listStockMovements(
  trx: TenantTransactionContext,
  query: ListStockMovementsQuery,
): Promise<CursorPaginatedResult<StockMovementResponse>> {
  const authCtx = await assertAuthorized(trx, {
    permission: 'inv:movement:read',
    ...(query.branchId ? { branchId: query.branchId } : {}),
    ...(query.warehouseId ? { warehouseId: query.warehouseId } : {}),
  });

  await assertSubscriptionEntitlement(trx, {
    requireWriteAccess: false,
  });

  const limit = Math.min(Math.max(Number(query.limit ?? 50), 1), 100);
  const baseCurrency = await getTenantBaseCurrency(trx);

  let dbQuery = trx.db
    .selectFrom('stock_ledger_entries')
    .leftJoin('products', (join) =>
      join
        .onRef('stock_ledger_entries.tenant_id', '=', 'products.tenant_id')
        .onRef('stock_ledger_entries.product_id', '=', 'products.id'),
    )
    .select([
      'stock_ledger_entries.id as id',
      'stock_ledger_entries.tenant_id as tenant_id',
      'stock_ledger_entries.branch_id as branch_id',
      'stock_ledger_entries.warehouse_id as warehouse_id',
      'stock_ledger_entries.product_id as product_id',
      'products.sku as product_sku',
      'products.name as product_name',
      'stock_ledger_entries.batch_id as batch_id',
      'stock_ledger_entries.serial_id as serial_id',
      'stock_ledger_entries.supplier_id as supplier_id',
      'stock_ledger_entries.movement_type as movement_type',
      'stock_ledger_entries.uom_code as uom_code',
      'stock_ledger_entries.input_qty as input_qty',
      'stock_ledger_entries.conversion_factor_to_base as conversion_factor_to_base',
      'stock_ledger_entries.qty_delta as qty_delta',
      'stock_ledger_entries.balance_before as balance_before',
      'stock_ledger_entries.balance_after as balance_after',
      'stock_ledger_entries.unit_cost as unit_cost',
      'stock_ledger_entries.total_cost_delta as total_cost_delta',
      'stock_ledger_entries.reference_type as reference_type',
      'stock_ledger_entries.reference_id as reference_id',
      'stock_ledger_entries.reversed_entry_id as reversed_entry_id',
      'stock_ledger_entries.reason as reason',
      'stock_ledger_entries.negative_stock_override_applied as negative_stock_override_applied',
      'stock_ledger_entries.entry_source as entry_source',
      'stock_ledger_entries.actor_user_id as actor_user_id',
      'stock_ledger_entries.idempotency_key as idempotency_key',
      'stock_ledger_entries.occurred_at as occurred_at',
      'stock_ledger_entries.recorded_at as recorded_at',
    ])
    .orderBy('stock_ledger_entries.id', 'desc');

  if (query.branchId) {
    dbQuery = dbQuery.where('stock_ledger_entries.branch_id', '=', query.branchId);
  }
  if (query.warehouseId) {
    dbQuery = dbQuery.where('stock_ledger_entries.warehouse_id', '=', query.warehouseId);
  }
  if (query.productId) {
    dbQuery = dbQuery.where('stock_ledger_entries.product_id', '=', query.productId);
  }
  if (query.supplierId) {
    dbQuery = dbQuery.where('stock_ledger_entries.supplier_id', '=', query.supplierId);
  }
  if (query.movementType) {
    dbQuery = dbQuery.where('stock_ledger_entries.movement_type', '=', query.movementType);
  }
  if (query.cursor) {
    dbQuery = dbQuery.where('stock_ledger_entries.id', '<', query.cursor);
  }

  if (!authCtx.allLocationsAccess) {
    const allowedWh = [...authCtx.allowedWarehouseIds];
    if (allowedWh.length === 0) {
      return {
        data: [],
        pageInfo: { hasNextPage: false, nextCursor: null },
      };
    }
    dbQuery = dbQuery.where('stock_ledger_entries.warehouse_id', 'in', allowedWh);
  }

  const rows = await dbQuery.limit(limit + 1).execute();
  const pageRows = rows.slice(0, limit);
  const hasNextPage = rows.length > limit;
  const nextCursor =
    hasNextPage && pageRows.length > 0
      ? pageRows[pageRows.length - 1]!.id
      : null;

  return {
    data: pageRows.map((r) => mapStockMovementRow(r, baseCurrency)),
    pageInfo: {
      hasNextPage,
      nextCursor,
    },
  };
}

// ============================================================================
// Inventory Balances & Ledger Reconciliation (Section 4E)
// ============================================================================

export function computeStockAlertState(params: {
  readonly qtyOnHand: Quantity;
  readonly reorderPoint: Quantity;
}): {
  readonly isZeroStock: boolean;
  readonly isLowStock: boolean;
  readonly stockState: StockAlertState;
} {
  if (params.qtyOnHand.isNegative()) {
    return {
      isZeroStock: false,
      isLowStock: true,
      stockState: 'NEGATIVE_STOCK',
    };
  }
  if (params.qtyOnHand.isZero()) {
    return {
      isZeroStock: true,
      isLowStock: params.reorderPoint.isPositive(),
      stockState: 'ZERO_STOCK',
    };
  }
  if (
    params.reorderPoint.isPositive() &&
    params.qtyOnHand.compare(params.reorderPoint) <= 0
  ) {
    return {
      isZeroStock: false,
      isLowStock: true,
      stockState: 'LOW_STOCK',
    };
  }
  return {
    isZeroStock: false,
    isLowStock: false,
    stockState: 'OK',
  };
}

export async function listInventoryBalances(
  trx: TenantTransactionContext,
  query: ListInventoryBalancesQuery,
): Promise<CursorPaginatedResult<InventoryBalanceResponse>> {
  const authCtx = await assertAuthorized(trx, {
    permission: 'inv:balance:read',
    ...(query.branchId ? { branchId: query.branchId } : {}),
    ...(query.warehouseId ? { warehouseId: query.warehouseId } : {}),
  });

  await assertSubscriptionEntitlement(trx, {
    requireWriteAccess: false,
  });

  const limit = Math.min(Math.max(Number(query.limit ?? 50), 1), 100);
  const baseCurrency = await getTenantBaseCurrency(trx);
  const includeZeroStock = query.includeZeroStock !== 'false';

  let dbQuery = trx.db
    .selectFrom('inventory_balances')
    .innerJoin('products', (join) =>
      join
        .onRef('products.tenant_id', '=', 'inventory_balances.tenant_id')
        .onRef('products.id', '=', 'inventory_balances.product_id'),
    )
    .leftJoin('warehouses', (join) =>
      join
        .onRef('warehouses.tenant_id', '=', 'inventory_balances.tenant_id')
        .onRef('warehouses.id', '=', 'inventory_balances.warehouse_id'),
    )
    .leftJoin('branches', (join) =>
      join
        .onRef('branches.tenant_id', '=', 'inventory_balances.tenant_id')
        .onRef('branches.id', '=', 'inventory_balances.branch_id'),
    )
    .select([
      'inventory_balances.id as id',
      'inventory_balances.tenant_id as tenant_id',
      'inventory_balances.branch_id as branch_id',
      'inventory_balances.warehouse_id as warehouse_id',
      'inventory_balances.product_id as product_id',
      'inventory_balances.uom_code as uom_code',
      'inventory_balances.qty_on_hand as qty_on_hand',
      'inventory_balances.qty_reserved as qty_reserved',
      'inventory_balances.qty_in_transit as qty_in_transit',
      'inventory_balances.qty_damaged as qty_damaged',
      'inventory_balances.moving_avg_cost as moving_avg_cost',
      'inventory_balances.total_inventory_value as total_inventory_value',
      'inventory_balances.last_ledger_entry_id as last_ledger_entry_id',
      'inventory_balances.last_movement_at as last_movement_at',
      'inventory_balances.sync_version as sync_version',
      'products.sku as sku',
      'products.name as product_name',
      'products.base_uom as base_uom',
      'products.primary_barcode as primary_barcode',
      'products.image_url as image_url',
      'warehouses.name as warehouse_name',
      'branches.name as branch_name',
      'products.reorder_point as reorder_point',
      'products.reorder_qty as reorder_qty',
    ])
    .orderBy('inventory_balances.id', 'asc');

  if (query.branchId) {
    dbQuery = dbQuery.where(
      'inventory_balances.branch_id',
      '=',
      query.branchId,
    );
  }
  if (query.warehouseId) {
    dbQuery = dbQuery.where(
      'inventory_balances.warehouse_id',
      '=',
      query.warehouseId,
    );
  }
  if (query.productId) {
    dbQuery = dbQuery.where(
      'inventory_balances.product_id',
      '=',
      query.productId,
    );
  }
  if (query.cursor) {
    dbQuery = dbQuery.where('inventory_balances.id', '>', query.cursor);
  }

  if (!authCtx.allLocationsAccess) {
    const allowedWh = [...authCtx.allowedWarehouseIds];
    if (allowedWh.length === 0) {
      return {
        data: [],
        pageInfo: { hasNextPage: false, nextCursor: null },
      };
    }
    dbQuery = dbQuery.where(
      'inventory_balances.warehouse_id',
      'in',
      allowedWh,
    );
  }

  if (!includeZeroStock) {
    dbQuery = dbQuery.where(
      sql<boolean>`(${sql.ref('inventory_balances.qty_on_hand')})::numeric <> 0`,
    );
  }

  if (query.stockState && query.stockState !== 'ALL') {
    const qtyCol = sql.ref('inventory_balances.qty_on_hand');
    const roCol = sql.ref('products.reorder_point');
    if (query.stockState === 'NEGATIVE_STOCK') {
      dbQuery = dbQuery.where(sql<boolean>`(${qtyCol})::numeric < 0`);
    } else if (query.stockState === 'ZERO_STOCK') {
      dbQuery = dbQuery.where(sql<boolean>`(${qtyCol})::numeric = 0`);
    } else if (query.stockState === 'LOW_STOCK') {
      dbQuery = dbQuery.where(
        sql<boolean>`((${qtyCol})::numeric < 0 OR ((${qtyCol})::numeric = 0 AND (${roCol})::numeric > 0) OR ((${qtyCol})::numeric > 0 AND (${roCol})::numeric > 0 AND (${qtyCol})::numeric <= (${roCol})::numeric))`,
      );
    } else if (query.stockState === 'OK') {
      dbQuery = dbQuery.where(
        sql<boolean>`((${qtyCol})::numeric > 0 AND ((${roCol})::numeric <= 0 OR (${qtyCol})::numeric > (${roCol})::numeric))`,
      );
    }
  }

  const searchLower = query.search?.trim().toLowerCase();
  if (searchLower) {
    const pattern = `%${searchLower.replace(/[%_\\]/g, '\\$&')}%`;
    dbQuery = dbQuery.where((eb) =>
      eb.or([
        eb(sql`LOWER(products.sku)`, 'like', pattern),
        eb(sql`LOWER(products.name)`, 'like', pattern),
        eb(sql`LOWER(COALESCE(products.primary_barcode, ''))`, 'like', pattern),
        eb.exists(
          eb
            .selectFrom('product_barcodes as pb')
            .select('pb.id')
            .whereRef('pb.tenant_id', '=', 'inventory_balances.tenant_id')
            .whereRef('pb.product_id', '=', 'inventory_balances.product_id')
            .where(sql`LOWER(pb.barcode)`, 'like', pattern),
        ),
        eb.exists(
          eb
            .selectFrom('inventory_batches as ib')
            .select('ib.id')
            .whereRef('ib.tenant_id', '=', 'inventory_balances.tenant_id')
            .whereRef('ib.product_id', '=', 'inventory_balances.product_id')
            .where((sub) =>
              sub.or([
                sub(sql`LOWER(COALESCE(ib.internal_barcode, ''))`, 'like', pattern),
                sub(sql`LOWER(ib.batch_number)`, 'like', pattern),
              ]),
            ),
        ),
        eb.exists(
          eb
            .selectFrom('inventory_serials as iser')
            .select('iser.id')
            .whereRef('iser.tenant_id', '=', 'inventory_balances.tenant_id')
            .whereRef('iser.product_id', '=', 'inventory_balances.product_id')
            .where((sub) =>
              sub.or([
                sub(sql`LOWER(COALESCE(iser.internal_barcode, ''))`, 'like', pattern),
                sub(sql`LOWER(iser.serial_number)`, 'like', pattern),
              ]),
            ),
        ),
      ]),
    );
  }

  const rows = await dbQuery.limit(limit + 1).execute();

  const barcodeListByProduct = new Map<string, string[]>();
  const matchedRows = rows;

  if (matchedRows.length > 0) {
    const prodIdsForBc = [...new Set(matchedRows.map((r) => r.product_id))];
    const bcRows = await trx.db
      .selectFrom('product_barcodes')
      .select(['product_id', 'barcode', 'branch_id'])
      .where('tenant_id', '=', trx.tenantId)
      .where('product_id', 'in', prodIdsForBc)
      .where('is_active', '=', true)
      .execute();
    for (const bc of bcRows) {
      if (query.branchId && bc.branch_id !== null && bc.branch_id !== query.branchId) {
        continue;
      }
      const list = barcodeListByProduct.get(bc.product_id) ?? [];
      if (!list.includes(bc.barcode)) {
        list.push(bc.barcode);
      }
      barcodeListByProduct.set(bc.product_id, list);
    }
  }

  const mapped: InventoryBalanceResponse[] = [];
  for (const r of matchedRows) {
    const qtyOnHand = Quantity.fromDecimalString(String(r.qty_on_hand));
    const qtyReserved = Quantity.fromDecimalString(String(r.qty_reserved));
    const qtyInTransit = Quantity.fromDecimalString(String(r.qty_in_transit));
    const qtyDamaged = Quantity.fromDecimalString(String(r.qty_damaged));
    const availableQty = qtyOnHand.subtract(qtyReserved);
    const reorderPoint = Quantity.fromDecimalString(String(r.reorder_point));
    const reorderQty = Quantity.fromDecimalString(String(r.reorder_qty));

    const alert = computeStockAlertState({ qtyOnHand, reorderPoint });

    if (!includeZeroStock && alert.isZeroStock) {
      continue;
    }
    if (
      query.stockState &&
      query.stockState !== 'ALL' &&
      alert.stockState !== query.stockState
    ) {
      continue;
    }

    const rowBarcodes = barcodeListByProduct.get(r.product_id) ?? [];
    if (r.primary_barcode && !rowBarcodes.includes(r.primary_barcode)) {
      rowBarcodes.unshift(r.primary_barcode);
    }

    mapped.push({
      id: r.id,
      tenantId: r.tenant_id,
      branchId: r.branch_id,
      warehouseId: r.warehouse_id,
      productId: r.product_id,
      sku: r.sku,
      productName: r.product_name,
      primaryBarcode: r.primary_barcode ?? rowBarcodes[0] ?? null,
      barcodes: rowBarcodes,
      uomCode: r.uom_code,
      baseUom: r.base_uom ?? r.uom_code,
      imageUrl: r.image_url ?? null,
      ...(r.warehouse_name ? { warehouseName: r.warehouse_name } : {}),
      ...(r.branch_name ? { branchName: r.branch_name } : {}),
      qtyOnHand: qtyOnHand.toDecimalString(),
      qtyReserved: qtyReserved.toDecimalString(),
      qtyInTransit: qtyInTransit.toDecimalString(),
      qtyDamaged: qtyDamaged.toDecimalString(),
      availableQty: availableQty.toDecimalString(),
      reorderPoint: reorderPoint.toDecimalString(),
      reorderQty: reorderQty.toDecimalString(),
      isZeroStock: alert.isZeroStock,
      isLowStock: alert.isLowStock,
      stockState: alert.stockState,
      movingAvgCost: Money.fromDecimalString(
        String(r.moving_avg_cost),
        baseCurrency,
      ).toDecimalString(),
      totalInventoryValue: Money.fromDecimalString(
        String(r.total_inventory_value),
        baseCurrency,
      ).toDecimalString(),
      lastLedgerEntryId: r.last_ledger_entry_id,
      lastMovementAt: new Date(r.last_movement_at).toISOString(),
      syncVersion: Number(r.sync_version),
    });
  }

  const pageRows = mapped.slice(0, limit);
  const hasNextPage = mapped.length > limit;
  const nextCursor =
    hasNextPage && pageRows.length > 0
      ? pageRows[pageRows.length - 1]!.id
      : null;

  return {
    data: pageRows,
    pageInfo: {
      hasNextPage,
      nextCursor,
    },
  };
}

/**
 * Reconciles materialized `inventory_balances` against the authoritative
 * `stock_ledger_entries` history using fixed-point `Quantity` arithmetic.
 */
export async function reconcileInventoryBalances(
  trx: TenantTransactionContext,
  options?: {
    readonly branchId?: string | undefined;
    readonly warehouseId?: string | undefined;
    readonly productId?: string | undefined;
  },
): Promise<InventoryReconciliationResponse> {
  const authCtx = await assertAuthorized(trx, {
    permission: 'inv:balance:read',
    ...(options?.branchId ? { branchId: options.branchId } : {}),
    ...(options?.warehouseId ? { warehouseId: options.warehouseId } : {}),
  });

  await assertSubscriptionEntitlement(trx, {
    requireWriteAccess: false,
  });

  let balanceQuery = trx.db.selectFrom('inventory_balances').selectAll();
  let ledgerQuery = trx.db
    .selectFrom('stock_ledger_entries')
    .select(['id', 'warehouse_id', 'product_id', 'qty_delta'])
    .orderBy('id', 'asc');

  if (options?.branchId) {
    balanceQuery = balanceQuery.where('branch_id', '=', options.branchId);
    ledgerQuery = ledgerQuery.where('branch_id', '=', options.branchId);
  }
  if (options?.warehouseId) {
    balanceQuery = balanceQuery.where('warehouse_id', '=', options.warehouseId);
    ledgerQuery = ledgerQuery.where('warehouse_id', '=', options.warehouseId);
  }
  if (options?.productId) {
    balanceQuery = balanceQuery.where('product_id', '=', options.productId);
    ledgerQuery = ledgerQuery.where('product_id', '=', options.productId);
  }

  if (!authCtx.allLocationsAccess) {
    const allowedWh = [...authCtx.allowedWarehouseIds];
    if (allowedWh.length === 0) {
      return {
        isConsistent: true,
        checkedBalancesCount: 0,
        checkedLedgerGroupsCount: 0,
        discrepancies: [],
      };
    }
    balanceQuery = balanceQuery.where('warehouse_id', 'in', allowedWh);
    ledgerQuery = ledgerQuery.where('warehouse_id', 'in', allowedWh);
  }

  const balanceRows = await balanceQuery.execute();
  const ledgerRows = await ledgerQuery.execute();

  const ledgerAgg = new Map<
    string,
    {
      warehouseId: string;
      productId: string;
      sumQty: Quantity;
      latestEntryId: string;
    }
  >();

  for (const l of ledgerRows) {
    const key = `${l.warehouse_id}:${l.product_id}`;
    const delta = Quantity.fromDecimalString(String(l.qty_delta));
    const current = ledgerAgg.get(key);
    if (!current) {
      ledgerAgg.set(key, {
        warehouseId: l.warehouse_id,
        productId: l.product_id,
        sumQty: delta,
        latestEntryId: l.id,
      });
    } else {
      ledgerAgg.set(key, {
        warehouseId: l.warehouse_id,
        productId: l.product_id,
        sumQty: current.sumQty.add(delta),
        latestEntryId: l.id,
      });
    }
  }

  const balanceMap = new Map<
    string,
    {
      warehouseId: string;
      productId: string;
      qtyOnHand: Quantity;
      lastEntryId: string;
    }
  >();

  for (const b of balanceRows) {
    const key = `${b.warehouse_id}:${b.product_id}`;
    balanceMap.set(key, {
      warehouseId: b.warehouse_id,
      productId: b.product_id,
      qtyOnHand: Quantity.fromDecimalString(String(b.qty_on_hand)),
      lastEntryId: b.last_ledger_entry_id,
    });
  }

  const allKeys = new Set<string>([...ledgerAgg.keys(), ...balanceMap.keys()]);
  const discrepancies: InventoryReconciliationDiscrepancy[] = [];

  for (const key of allKeys) {
    const ledger = ledgerAgg.get(key);
    const balance = balanceMap.get(key);
    const warehouseId = ledger?.warehouseId ?? balance!.warehouseId;
    const productId = ledger?.productId ?? balance!.productId;
    const ledgerSum = ledger?.sumQty ?? Quantity.zero();
    const balanceQty = balance?.qtyOnHand ?? Quantity.zero();
    const diff = balanceQty.subtract(ledgerSum);

    if (
      !diff.isZero() ||
      (balance?.lastEntryId ?? null) !== (ledger?.latestEntryId ?? null)
    ) {
      discrepancies.push({
        warehouseId,
        productId,
        balanceQtyOnHand: balanceQty.toDecimalString(),
        ledgerSumQtyDelta: ledgerSum.toDecimalString(),
        differenceQty: diff.toDecimalString(),
        balanceLastEntryId: balance?.lastEntryId ?? null,
        ledgerLatestEntryId: ledger?.latestEntryId ?? null,
      });
    }
  }

  return {
    isConsistent: discrepancies.length === 0,
    checkedBalancesCount: balanceRows.length,
    checkedLedgerGroupsCount: ledgerAgg.size,
    discrepancies,
  };
}
