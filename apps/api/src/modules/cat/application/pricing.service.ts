import type {
  ApprovePriceSuggestionRequest,
  BatchAllocationPolicy,
  BatchPricingFallbackPolicy,
  BatchPricingMode,
  BatchStatus,
  BranchPriceOverrideResponse,
  CreatePriceSuggestionRequest,
  CurrencyCode,
  MarketPriceLookupQuery,
  MarketPriceLookupResponse,
  PriceSuggestionResponse,
  PriceSuggestionSourceEventType,
  PriceSuggestionStatus,
  PricingAnalyticsDashboardResponse,
  PricingCostBasisType,
  PricingMethodType,
  PricingProductHealthRow,
  PricingRoundingRuleType,
  PricingScope,
  PricingSettingsResponse,
  ProductPriceHistoryResponse,
  ProductPricingRuleResponse,
  ProductQtyMode,
  RejectOrDeferPriceSuggestionRequest,
  SyncCatalogPricingResponse,
  TrackingMode,
  UpdatePricingSettingsRequest,
  UpsertProductPricingRuleRequest,
  ValuationMethod,
  MeasurementCategory,
} from '@nexstock/contracts';
import {
  calculateSuggestedSellingPrice,
  computeActualMarginPct,
  convertQuantityBetweenUoms,
  divideAndRoundBigInt,
  evaluateMarginHealth,
  Money,
  PricingCalculationError,
  Quantity,
  QUANTITY_SCALE_FACTOR,
} from '@nexstock/domain-core';
import { assertAuthorized } from '../../iam/index.js';
import {
  AppError,
  appendAuditLog,
  enqueueOutboxEvent,
  generateUuidV7,
  realtimeEventHub,
  type TenantTransactionContext,
} from '../../shared/index.js';
import {
  assertFeatureEntitlement,
  assertSubscriptionEntitlement,
} from '../../sub/index.js';

function formatDateOnly(val: string | Date | null | undefined): string {
  if (!val) {
    return new Date().toISOString().slice(0, 10);
  }
  if (val instanceof Date) {
    return val.toISOString().slice(0, 10);
  }
  return String(val).slice(0, 10);
}

function formatPct2(val: string | number | null | undefined, fallback = '0.00'): string {
  if (val === null || val === undefined || val === '') return fallback;
  const raw = String(val).trim();
  const match = raw.match(/^(-?\d+)(?:\.(\d+))?$/);
  if (!match) return fallback;
  const intPart = match[1]!;
  const fracPart = (match[2] ?? '').padEnd(2, '0').slice(0, 2);
  return `${intPart}.${fracPart}`;
}

async function getTenantBaseCurrency(
  trx: TenantTransactionContext,
): Promise<CurrencyCode> {
  const tenant = await trx.db
    .selectFrom('tenants')
    .select(['base_currency'])
    .where('id', '=', trx.tenantId)
    .executeTakeFirst();
  return (tenant?.base_currency?.trim() || 'USD') as CurrencyCode;
}

export async function ensureTenantPricingSettings(
  trx: TenantTransactionContext,
) {
  let row = await trx.db
    .selectFrom('pricing_settings')
    .selectAll()
    .where('tenant_id', '=', trx.tenantId)
    .executeTakeFirst();

  if (!row) {
    const now = new Date();
    await trx.db
      .insertInto('pricing_settings')
      .values({
        tenant_id: trx.tenantId,
        created_at: now,
        updated_at: now,
      })
      .onConflict((oc) => oc.column('tenant_id').doNothing())
      .execute();

    row = await trx.db
      .selectFrom('pricing_settings')
      .selectAll()
      .where('tenant_id', '=', trx.tenantId)
      .executeTakeFirstOrThrow();
  }

  return row;
}

function mapPricingSettingsRow(
  row: Awaited<ReturnType<typeof ensureTenantPricingSettings>>,
): PricingSettingsResponse {
  return {
    tenantId: row.tenant_id,
    defaultPricingMethod: row.default_pricing_method as PricingMethodType,
    defaultTargetPercentage: formatPct2(row.default_target_percentage, '25.00'),
    defaultCostBasis: row.default_cost_basis as PricingCostBasisType,
    defaultRoundingRule: row.default_rounding_rule as PricingRoundingRuleType,
    defaultMinMarginPct: formatPct2(row.default_min_margin_pct, '10.00'),
    defaultMaxDiscountPct: formatPct2(row.default_max_discount_pct, '20.00'),
    branchApprovalPolicy: row.branch_approval_policy,
    allowSelfApproval: Boolean(row.allow_self_approval),
    autoCreateSuggestionsOnCostChange: Boolean(
      row.auto_create_suggestions_on_cost_change,
    ),
    autoCreateSuggestionsOnCostDecrease: Boolean(
      row.auto_create_suggestions_on_cost_decrease,
    ),
    batchPricingFallbackPolicy:
      (row.batch_pricing_fallback_policy as
        | 'BLOCK_MISSING'
        | 'ALLOW_PRODUCT_FALLBACK'
        | undefined) ?? 'ALLOW_PRODUCT_FALLBACK',
    defaultBatchAllocationPolicy:
      (row.default_batch_allocation_policy as 'FEFO' | 'FIFO' | undefined) ??
      'FEFO',
    updatedAt: new Date(row.updated_at).toISOString(),
  };
}

export async function getPricingSettings(
  trx: TenantTransactionContext,
): Promise<PricingSettingsResponse> {
  await assertAuthorized(trx, { permission: 'cat:pricing:read' });
  await assertSubscriptionEntitlement(trx, { requireWriteAccess: false });
  const row = await ensureTenantPricingSettings(trx);
  return mapPricingSettingsRow(row);
}

export async function updatePricingSettings(
  trx: TenantTransactionContext,
  input: UpdatePricingSettingsRequest,
): Promise<PricingSettingsResponse> {
  await assertAuthorized(trx, { permission: 'cat:pricing:policy_manage' });
  await assertFeatureEntitlement(
    trx,
    'smartPricing',
    'Smart pricing automation & margin rules require the Growth plan or higher.',
    { requireWriteAccess: true },
  );

  const existing = await ensureTenantPricingSettings(trx);
  const nextMethod = (input.defaultPricingMethod ??
    existing.default_pricing_method) as PricingMethodType;
  const nextPct = formatPct2(
    input.defaultTargetPercentage ?? existing.default_target_percentage,
    '25.00',
  );

  // Validate formula invariants via domain-core
  try {
    calculateSuggestedSellingPrice({
      cost: '100.0000',
      currencyCode: await getTenantBaseCurrency(trx),
      pricingMethod: nextMethod,
      targetPercentage: nextPct,
      roundingRule: (input.defaultRoundingRule ??
        existing.default_rounding_rule) as PricingRoundingRuleType,
    });
  } catch (err) {
    if (err instanceof PricingCalculationError) {
      throw new AppError({
        statusCode: 422,
        errorCode:
          nextMethod === 'PROFIT_MARGIN'
            ? 'PRICING_INVALID_MARGIN_RATE'
            : 'PRICING_INVALID_MARKUP_RATE',
        title: 'Invalid Pricing Rate',
        detail: err.message,
      });
    }
    throw err;
  }

  const now = new Date();
  await trx.db
    .updateTable('pricing_settings')
    .set({
      default_pricing_method: nextMethod,
      default_target_percentage: nextPct,
      default_cost_basis: (input.defaultCostBasis ??
        existing.default_cost_basis) as PricingCostBasisType,
      default_rounding_rule: (input.defaultRoundingRule ??
        existing.default_rounding_rule) as PricingRoundingRuleType,
      default_min_margin_pct: formatPct2(
        input.defaultMinMarginPct ?? existing.default_min_margin_pct,
        '10.00',
      ),
      default_max_discount_pct: formatPct2(
        input.defaultMaxDiscountPct ?? existing.default_max_discount_pct,
        '20.00',
      ),
      branch_approval_policy:
        input.branchApprovalPolicy ?? existing.branch_approval_policy,
      allow_self_approval:
        input.allowSelfApproval ?? Boolean(existing.allow_self_approval),
      auto_create_suggestions_on_cost_change:
        input.autoCreateSuggestionsOnCostChange ??
        Boolean(existing.auto_create_suggestions_on_cost_change),
      auto_create_suggestions_on_cost_decrease:
        input.autoCreateSuggestionsOnCostDecrease ??
        Boolean(existing.auto_create_suggestions_on_cost_decrease),
      batch_pricing_fallback_policy:
        input.batchPricingFallbackPolicy ??
        existing.batch_pricing_fallback_policy ??
        'ALLOW_PRODUCT_FALLBACK',
      default_batch_allocation_policy:
        input.defaultBatchAllocationPolicy ??
        existing.default_batch_allocation_policy ??
        'FEFO',
      updated_by_user_id: trx.userId,
      updated_at: now,
    })
    .where('tenant_id', '=', trx.tenantId)
    .execute();

  const updated = await ensureTenantPricingSettings(trx);
  const mapped = mapPricingSettingsRow(updated);

  await appendAuditLog(trx, {
    action: 'CAT_PRICING_SETTINGS_UPDATED',
    resourceType: 'PRICING_SETTINGS',
    resourceId: trx.tenantId,
    metadata: {
      branchApprovalPolicy: mapped.branchApprovalPolicy,
      allowSelfApproval: mapped.allowSelfApproval,
      defaultPricingMethod: mapped.defaultPricingMethod,
      defaultTargetPercentage: mapped.defaultTargetPercentage,
    },
  });

  return mapped;
}

async function resolveEffectiveRuleForProduct(
  trx: TenantTransactionContext,
  productId: string,
  settings?: Awaited<ReturnType<typeof ensureTenantPricingSettings>>,
): Promise<ProductPricingRuleResponse> {
  const s = settings ?? (await ensureTenantPricingSettings(trx));
  const row = await trx.db
    .selectFrom('product_pricing_rules')
    .selectAll()
    .where('tenant_id', '=', trx.tenantId)
    .where('product_id', '=', productId)
    .executeTakeFirst();

  if (!row) {
    return {
      tenantId: trx.tenantId,
      productId,
      pricingMethod: s.default_pricing_method as PricingMethodType,
      targetPercentage: formatPct2(s.default_target_percentage, '25.00'),
      costBasis: s.default_cost_basis as PricingCostBasisType,
      roundingRule: s.default_rounding_rule as PricingRoundingRuleType,
      minSellingPrice: null,
      minMarginPct: formatPct2(s.default_min_margin_pct, '10.00'),
      maxDiscountPct: formatPct2(s.default_max_discount_pct, '20.00'),
      suggestionsEnabled: true,
      effectiveDate: formatDateOnly(new Date()),
      updatedAt: new Date(s.updated_at).toISOString(),
    };
  }

  return {
    tenantId: row.tenant_id,
    productId: row.product_id,
    pricingMethod: row.pricing_method as PricingMethodType,
    targetPercentage: formatPct2(row.target_percentage, '25.00'),
    costBasis: row.cost_basis as PricingCostBasisType,
    roundingRule: row.rounding_rule as PricingRoundingRuleType,
    minSellingPrice: row.min_selling_price
      ? Money.fromDecimalString(String(row.min_selling_price), 'USD').toDecimalString()
      : null,
    minMarginPct:
      row.min_margin_pct !== null && row.min_margin_pct !== undefined
        ? formatPct2(row.min_margin_pct)
        : formatPct2(s.default_min_margin_pct, '10.00'),
    maxDiscountPct:
      row.max_discount_pct !== null && row.max_discount_pct !== undefined
        ? formatPct2(row.max_discount_pct)
        : formatPct2(s.default_max_discount_pct, '20.00'),
    suggestionsEnabled: Boolean(row.suggestions_enabled),
    effectiveDate: formatDateOnly(row.effective_date),
    updatedAt: new Date(row.updated_at).toISOString(),
  };
}

export async function getProductPricingRule(
  trx: TenantTransactionContext,
  productId: string,
): Promise<ProductPricingRuleResponse> {
  await assertAuthorized(trx, { permission: 'cat:pricing:read' });
  await assertSubscriptionEntitlement(trx, { requireWriteAccess: false });

  const prod = await trx.db
    .selectFrom('products')
    .select(['id'])
    .where('tenant_id', '=', trx.tenantId)
    .where('id', '=', productId)
    .executeTakeFirst();

  if (!prod) {
    throw new AppError({
      statusCode: 404,
      errorCode: 'ERR_NOT_FOUND',
      title: 'Product Not Found',
      detail: `Product "${productId}" was not found.`,
    });
  }

  return resolveEffectiveRuleForProduct(trx, productId);
}

/**
 * Resolves effective product cost based on the configured cost basis
 * (`LAST_PURCHASE_COST`, `MOVING_AVERAGE_COST`, or `HIGHEST_RECENT_COST`) using exact BigInt arithmetic.
 */
async function resolveCostByBasis(params: {
  readonly trx: TenantTransactionContext;
  readonly productId: string;
  readonly productPurchaseCost: string;
  readonly currencyCode: CurrencyCode;
  readonly costBasis: PricingCostBasisType;
}): Promise<Money> {
  const { trx, productId, productPurchaseCost, currencyCode, costBasis } = params;
  const fallbackCost = Money.fromDecimalString(productPurchaseCost, currencyCode);

  if (costBasis === 'LAST_PURCHASE_COST') {
    return fallbackCost;
  }

  if (costBasis === 'MOVING_AVERAGE_COST') {
    const balances = await trx.db
      .selectFrom('inventory_balances')
      .select(['qty_on_hand', 'moving_avg_cost'])
      .where('tenant_id', '=', trx.tenantId)
      .where('product_id', '=', productId)
      .execute();

    let totalValueScaled = 0n;
    let totalQtyScaled = 0n;
    let highestNonZeroCost: Money | null = null;

    for (const bal of balances) {
      const qty = Quantity.fromDecimalString(String(bal.qty_on_hand));
      const mac = Money.fromDecimalString(String(bal.moving_avg_cost), currencyCode);
      if (mac.scaledUnits > 0n && (!highestNonZeroCost || mac.scaledUnits > highestNonZeroCost.scaledUnits)) {
        highestNonZeroCost = mac;
      }
      if (qty.microUnits > 0n && mac.scaledUnits > 0n) {
        totalValueScaled += (qty.microUnits * mac.scaledUnits) / 1_000_000n;
        totalQtyScaled += qty.microUnits;
      }
    }

    if (totalQtyScaled > 0n && totalValueScaled > 0n) {
      const weightedScaled = (totalValueScaled * 1_000_000n) / totalQtyScaled;
      return Money.fromScaledUnits(weightedScaled, currencyCode);
    }
    return highestNonZeroCost ?? fallbackCost;
  }

  // HIGHEST_RECENT_COST: check recent GRN lines & cost layers vs purchase_cost
  const [layers, grnLines] = await Promise.all([
    trx.db
      .selectFrom('inventory_cost_layers')
      .select(['unit_cost'])
      .where('tenant_id', '=', trx.tenantId)
      .where('product_id', '=', productId)
      .orderBy('created_at', 'desc')
      .limit(10)
      .execute(),
    trx.db
      .selectFrom('goods_receipt_lines')
      .select(['unit_cost_per_base_uom'])
      .where('tenant_id', '=', trx.tenantId)
      .where('product_id', '=', productId)
      .orderBy('created_at', 'desc')
      .limit(10)
      .execute(),
  ]);

  let maxCost = fallbackCost;
  for (const l of layers) {
    const m = Money.fromDecimalString(String(l.unit_cost), currencyCode);
    if (m.scaledUnits > maxCost.scaledUnits) maxCost = m;
  }
  for (const g of grnLines) {
    const m = Money.fromDecimalString(String(g.unit_cost_per_base_uom), currencyCode);
    if (m.scaledUnits > maxCost.scaledUnits) maxCost = m;
  }
  return maxCost;
}

export async function upsertProductPricingRule(
  trx: TenantTransactionContext,
  productId: string,
  input: UpsertProductPricingRuleRequest,
): Promise<{
  rule: ProductPricingRuleResponse;
  createdSuggestion: PriceSuggestionResponse | null;
}> {
  await assertAuthorized(trx, { permission: 'cat:pricing:approve_global' });
  await assertFeatureEntitlement(
    trx,
    'smartPricing',
    'Product pricing rules & margin targets require the Growth plan or higher.',
    { requireWriteAccess: true },
  );

  const prod = await trx.db
    .selectFrom('products')
    .select(['id', 'sku', 'name', 'purchase_cost', 'selling_price', 'price_uom', 'base_uom'])
    .where('tenant_id', '=', trx.tenantId)
    .where('id', '=', productId)
    .executeTakeFirst();

  if (!prod) {
    throw new AppError({
      statusCode: 404,
      errorCode: 'ERR_NOT_FOUND',
      title: 'Product Not Found',
      detail: `Product "${productId}" was not found.`,
    });
  }

  const currencyCode = await getTenantBaseCurrency(trx);
  const targetPctStr = formatPct2(input.targetPercentage);
  const minPriceNormalized = input.minSellingPrice
    ? Money.fromDecimalString(input.minSellingPrice, currencyCode).toDecimalString()
    : null;

  try {
    calculateSuggestedSellingPrice({
      cost: String(prod.purchase_cost),
      currencyCode,
      pricingMethod: input.pricingMethod,
      targetPercentage: targetPctStr,
      roundingRule: input.roundingRule,
      minSellingPrice: minPriceNormalized,
    });
  } catch (err) {
    if (err instanceof PricingCalculationError) {
      throw new AppError({
        statusCode: 422,
        errorCode:
          input.pricingMethod === 'PROFIT_MARGIN'
            ? 'PRICING_INVALID_MARGIN_RATE'
            : 'PRICING_INVALID_MARKUP_RATE',
        title: 'Invalid Product Pricing Rule',
        detail: err.message,
      });
    }
    throw err;
  }

  const now = new Date();
  const effectiveDate = input.effectiveDate ?? formatDateOnly(now);

  await trx.db
    .insertInto('product_pricing_rules')
    .values({
      tenant_id: trx.tenantId,
      product_id: productId,
      pricing_method: input.pricingMethod,
      target_percentage: targetPctStr,
      cost_basis: input.costBasis,
      rounding_rule: input.roundingRule,
      min_selling_price: minPriceNormalized,
      min_margin_pct:
        input.minMarginPct !== undefined && input.minMarginPct !== null
          ? formatPct2(input.minMarginPct)
          : null,
      max_discount_pct:
        input.maxDiscountPct !== undefined && input.maxDiscountPct !== null
          ? formatPct2(input.maxDiscountPct)
          : null,
      suggestions_enabled: input.suggestionsEnabled ?? true,
      effective_date: effectiveDate,
      updated_by_user_id: trx.userId,
      created_at: now,
      updated_at: now,
    })
    .onConflict((oc) =>
      oc.columns(['tenant_id', 'product_id']).doUpdateSet({
        pricing_method: input.pricingMethod,
        target_percentage: targetPctStr,
        cost_basis: input.costBasis,
        rounding_rule: input.roundingRule,
        min_selling_price: minPriceNormalized,
        min_margin_pct:
          input.minMarginPct !== undefined && input.minMarginPct !== null
            ? formatPct2(input.minMarginPct)
            : null,
        max_discount_pct:
          input.maxDiscountPct !== undefined && input.maxDiscountPct !== null
            ? formatPct2(input.maxDiscountPct)
            : null,
        suggestions_enabled: input.suggestionsEnabled ?? true,
        effective_date: effectiveDate,
        updated_by_user_id: trx.userId,
        updated_at: now,
      }),
    )
    .execute();

  const rule = await resolveEffectiveRuleForProduct(trx, productId);

  await appendAuditLog(trx, {
    action: 'CAT_PRODUCT_PRICING_RULE_UPDATED',
    resourceType: 'PRODUCT_PRICING_RULE',
    resourceId: productId,
    metadata: {
      pricingMethod: rule.pricingMethod,
      targetPercentage: rule.targetPercentage,
      costBasis: rule.costBasis,
      roundingRule: rule.roundingRule,
      minSellingPrice: rule.minSellingPrice,
      maxDiscountPct: rule.maxDiscountPct,
    },
  });

  let createdSuggestion: PriceSuggestionResponse | null = null;
  if (input.recalculateGlobalSuggestion) {
    const effCost = await resolveCostByBasis({
      trx,
      productId,
      productPurchaseCost: String(prod.purchase_cost),
      currencyCode,
      costBasis: rule.costBasis,
    });
    createdSuggestion = await createSuggestionInternal(trx, {
      productId,
      scope: 'GLOBAL',
      branchId: null,
      sourceEventType: 'GLOBAL_RULE_CHANGE',
      sourceEventKey: null,
      oldCost: effCost.toDecimalString(),
      newCost: effCost.toDecimalString(),
      costBasis: rule.costBasis,
      pricingMethod: rule.pricingMethod,
      targetPercentage: rule.targetPercentage,
      roundingRule: rule.roundingRule,
      minSellingPrice: rule.minSellingPrice,
      effectiveDate,
      reason: `Pricing rule updated (${rule.pricingMethod} ${rule.targetPercentage}%)`,
    });
  }

  return { rule, createdSuggestion };
}

async function hydrateSuggestionRow(
  trx: TenantTransactionContext,
  row: {
    id: string;
    tenant_id: string;
    product_id: string;
    scope: PricingScope;
    branch_id: string | null;
    batch_id?: string | null;
    source_event_type: PriceSuggestionSourceEventType;
    source_event_key: string | null;
    cost_change_direction: 'INCREASE' | 'DECREASE' | 'UNCHANGED';
    old_cost: string;
    new_cost: string;
    cost_basis: PricingCostBasisType;
    current_selling_price: string;
    suggested_selling_price: string;
    final_approved_price: string | null;
    pricing_method: PricingMethodType;
    target_percentage: string;
    rounding_rule: PricingRoundingRuleType;
    reason: string;
    effective_date: string | Date;
    market_price?: string | null;
    market_price_source?: string | null;
    incoming_purchase_cost?: string | null;
    moving_avg_cost?: string | null;
    status: PriceSuggestionStatus;
    created_by_user_id: string;
    reviewed_by_user_id: string | null;
    review_notes: string | null;
    deferred_until: string | Date | null;
    created_at: Date;
    reviewed_at: Date | null;
    product_name: string;
    sku: string;
    price_uom: string | null;
    base_uom: string;
    branch_name: string | null;
  },
  currencyCode: CurrencyCode,
): Promise<PriceSuggestionResponse> {
  const newCostStr = Money.fromDecimalString(
    String(row.new_cost),
    currencyCode,
  ).toDecimalString();
  const currentPriceStr = Money.fromDecimalString(
    String(row.current_selling_price),
    currencyCode,
  ).toDecimalString();
  const suggestedPriceStr = Money.fromDecimalString(
    String(row.suggested_selling_price),
    currencyCode,
  ).toDecimalString();

  const expectedProfit = Money.fromDecimalString(suggestedPriceStr, currencyCode).subtract(
    Money.fromDecimalString(newCostStr, currencyCode),
  );

  return {
    id: row.id,
    tenantId: row.tenant_id,
    productId: row.product_id,
    productName: row.product_name,
    sku: row.sku,
    priceUom: (row.price_uom ?? row.base_uom).toUpperCase(),
    scope: row.scope,
    branchId: row.branch_id,
    branchName: row.branch_name,
    sourceEventType: row.source_event_type,
    sourceEventKey: row.source_event_key,
    costChangeDirection: row.cost_change_direction,
    oldCost: Money.fromDecimalString(String(row.old_cost), currencyCode).toDecimalString(),
    newCost: newCostStr,
    costBasis: row.cost_basis,
    currentSellingPrice: currentPriceStr,
    suggestedSellingPrice: suggestedPriceStr,
    finalApprovedPrice: row.final_approved_price
      ? Money.fromDecimalString(
          String(row.final_approved_price),
          currencyCode,
        ).toDecimalString()
      : null,
    pricingMethod: row.pricing_method,
    targetPercentage: formatPct2(row.target_percentage),
    roundingRule: row.rounding_rule,
    reason: row.reason,
    effectiveDate: formatDateOnly(row.effective_date),
    marketPrice:
      row.market_price != null
        ? Money.fromDecimalString(String(row.market_price), currencyCode).toDecimalString()
        : null,
    marketPriceSource: row.market_price_source ?? null,
    incomingPurchaseCost:
      row.incoming_purchase_cost != null
        ? Money.fromDecimalString(
            String(row.incoming_purchase_cost),
            currencyCode,
          ).toDecimalString()
        : null,
    movingAvgCost:
      row.moving_avg_cost != null
        ? Money.fromDecimalString(String(row.moving_avg_cost), currencyCode).toDecimalString()
        : null,
    status: row.status,
    currentMarginPct: computeActualMarginPct({
      cost: newCostStr,
      sellingPrice: currentPriceStr,
      currencyCode,
    }),
    suggestedMarginPct: computeActualMarginPct({
      cost: newCostStr,
      sellingPrice: suggestedPriceStr,
      currencyCode,
    }),
    expectedProfitPerUnit: expectedProfit.toDecimalString(),
    createdByUserId: row.created_by_user_id,
    reviewedByUserId: row.reviewed_by_user_id,
    reviewNotes: row.review_notes,
    deferredUntil: row.deferred_until ? formatDateOnly(row.deferred_until) : null,
    createdAt: new Date(row.created_at).toISOString(),
    reviewedAt: row.reviewed_at ? new Date(row.reviewed_at).toISOString() : null,
  };
}

async function getHydratedSuggestionById(
  trx: TenantTransactionContext,
  suggestionId: string,
): Promise<PriceSuggestionResponse | null> {
  const currencyCode = await getTenantBaseCurrency(trx);
  const row = await trx.db
    .selectFrom('price_suggestions')
    .innerJoin('products', (j) =>
      j
        .onRef('price_suggestions.tenant_id', '=', 'products.tenant_id')
        .onRef('price_suggestions.product_id', '=', 'products.id'),
    )
    .leftJoin('branches', (j) =>
      j
        .onRef('price_suggestions.tenant_id', '=', 'branches.tenant_id')
        .onRef('price_suggestions.branch_id', '=', 'branches.id'),
    )
    .select([
      'price_suggestions.id',
      'price_suggestions.tenant_id',
      'price_suggestions.product_id',
      'price_suggestions.scope',
      'price_suggestions.branch_id',
      'price_suggestions.source_event_type',
      'price_suggestions.source_event_key',
      'price_suggestions.cost_change_direction',
      'price_suggestions.old_cost',
      'price_suggestions.new_cost',
      'price_suggestions.cost_basis',
      'price_suggestions.current_selling_price',
      'price_suggestions.suggested_selling_price',
      'price_suggestions.final_approved_price',
      'price_suggestions.pricing_method',
      'price_suggestions.target_percentage',
      'price_suggestions.rounding_rule',
      'price_suggestions.reason',
      'price_suggestions.effective_date',
      'price_suggestions.market_price',
      'price_suggestions.market_price_source',
      'price_suggestions.incoming_purchase_cost',
      'price_suggestions.moving_avg_cost',
      'price_suggestions.status',
      'price_suggestions.created_by_user_id',
      'price_suggestions.reviewed_by_user_id',
      'price_suggestions.review_notes',
      'price_suggestions.deferred_until',
      'price_suggestions.created_at',
      'price_suggestions.reviewed_at',
      'products.name as product_name',
      'products.sku as sku',
      'products.price_uom as price_uom',
      'products.base_uom as base_uom',
      'branches.name as branch_name',
    ])
    .where('price_suggestions.tenant_id', '=', trx.tenantId)
    .where('price_suggestions.id', '=', suggestionId)
    .executeTakeFirst();

  if (!row) return null;
  return hydrateSuggestionRow(trx, row, currencyCode);
}

async function createSuggestionInternal(
  trx: TenantTransactionContext,
  params: {
    readonly productId: string;
    readonly scope: PricingScope;
    readonly branchId: string | null;
    readonly batchId?: string | null;
    readonly batchCurrentSellingPrice?: string | null;
    readonly sourceEventType: PriceSuggestionSourceEventType;
    readonly sourceEventKey: string | null;
    readonly oldCost: string;
    readonly newCost: string;
    readonly costBasis: PricingCostBasisType;
    readonly pricingMethod: PricingMethodType;
    readonly targetPercentage: string;
    readonly roundingRule: PricingRoundingRuleType;
    readonly minSellingPrice: string | null;
    readonly effectiveDate: string;
    readonly reason: string;
    readonly explicitProposedPrice?: string | undefined;
    readonly marketPrice?: string | null | undefined;
    readonly marketPriceSource?: string | null | undefined;
    readonly incomingPurchaseCost?: string | null | undefined;
    readonly movingAvgCost?: string | null | undefined;
  },
): Promise<PriceSuggestionResponse | null> {
  const currencyCode = await getTenantBaseCurrency(trx);
  const product = await trx.db
    .selectFrom('products')
    .select(['id', 'selling_price'])
    .where('tenant_id', '=', trx.tenantId)
    .where('id', '=', params.productId)
    .executeTakeFirstOrThrow();

  // Deduplicate if the exact source_event_key already has a PENDING suggestion
  if (params.sourceEventKey) {
    const existingPending = await trx.db
      .selectFrom('price_suggestions')
      .select(['id'])
      .where('tenant_id', '=', trx.tenantId)
      .where('source_event_key', '=', params.sourceEventKey)
      .where('status', '=', 'PENDING')
      .executeTakeFirst();

    if (existingPending) {
      return getHydratedSuggestionById(trx, existingPending.id);
    }
  }

  let currentPriceStr = Money.fromDecimalString(
    String(product.selling_price),
    currencyCode,
  ).toDecimalString();

  if (params.scope === 'BATCH') {
    if (params.batchCurrentSellingPrice) {
      currentPriceStr = Money.fromDecimalString(
        params.batchCurrentSellingPrice,
        currencyCode,
      ).toDecimalString();
    } else if (params.batchId) {
      const batchRow = await trx.db
        .selectFrom('inventory_batches')
        .select(['selling_price'])
        .where('tenant_id', '=', trx.tenantId)
        .where('id', '=', params.batchId)
        .executeTakeFirst();
      if (batchRow?.selling_price != null) {
        currentPriceStr = Money.fromDecimalString(
          String(batchRow.selling_price),
          currencyCode,
        ).toDecimalString();
      }
    }
  } else if (params.scope === 'BRANCH' && params.branchId) {
    const branchRow = await trx.db
      .selectFrom('product_branch_prices')
      .select(['selling_price'])
      .where('tenant_id', '=', trx.tenantId)
      .where('product_id', '=', params.productId)
      .where('branch_id', '=', params.branchId)
      .where('is_active', '=', true)
      .executeTakeFirst();

    if (branchRow) {
      currentPriceStr = Money.fromDecimalString(
        String(branchRow.selling_price),
        currencyCode,
      ).toDecimalString();
    }
  }

  const oldCostMoney = Money.fromDecimalString(params.oldCost, currencyCode);
  const newCostMoney = Money.fromDecimalString(params.newCost, currencyCode);
  const direction: 'INCREASE' | 'DECREASE' | 'UNCHANGED' =
    newCostMoney.scaledUnits > oldCostMoney.scaledUnits
      ? 'INCREASE'
      : newCostMoney.scaledUnits < oldCostMoney.scaledUnits
        ? 'DECREASE'
        : 'UNCHANGED';

  let suggestedPriceStr: string;
  if (params.explicitProposedPrice) {
    suggestedPriceStr = Money.fromDecimalString(
      params.explicitProposedPrice,
      currencyCode,
    ).toDecimalString();
  } else {
    const calc = calculateSuggestedSellingPrice({
      cost: newCostMoney.toDecimalString(),
      currencyCode,
      pricingMethod: params.pricingMethod,
      targetPercentage: params.targetPercentage,
      roundingRule: params.roundingRule,
      minSellingPrice: params.minSellingPrice,
    });
    suggestedPriceStr = calc.suggestedPrice;
  }

  const now = new Date();
  const suggestionId = generateUuidV7();

  await trx.db
    .insertInto('price_suggestions')
    .values({
      id: suggestionId,
      tenant_id: trx.tenantId,
      product_id: params.productId,
      scope: params.scope,
      branch_id:
        params.scope === 'BRANCH' || params.scope === 'BATCH'
          ? params.branchId
          : null,
      batch_id: params.scope === 'BATCH' ? (params.batchId ?? null) : null,
      source_event_type: params.sourceEventType,
      source_event_key: params.sourceEventKey,
      cost_change_direction: direction,
      old_cost: oldCostMoney.toDecimalString(),
      new_cost: newCostMoney.toDecimalString(),
      cost_basis: params.costBasis,
      current_selling_price: currentPriceStr,
      suggested_selling_price: suggestedPriceStr,
      final_approved_price: null,
      pricing_method: params.pricingMethod,
      target_percentage: formatPct2(params.targetPercentage),
      rounding_rule: params.roundingRule,
      reason: params.reason.trim(),
      effective_date: params.effectiveDate,
      market_price:
        params.marketPrice != null
          ? Money.fromDecimalString(params.marketPrice, currencyCode).toDecimalString()
          : null,
      market_price_source: params.marketPriceSource ?? null,
      incoming_purchase_cost:
        params.incomingPurchaseCost != null
          ? Money.fromDecimalString(
              params.incomingPurchaseCost,
              currencyCode,
            ).toDecimalString()
          : null,
      moving_avg_cost:
        params.movingAvgCost != null
          ? Money.fromDecimalString(params.movingAvgCost, currencyCode).toDecimalString()
          : null,
      status: 'PENDING',
      created_by_user_id: trx.userId,
      reviewed_by_user_id: null,
      review_notes: null,
      deferred_until: null,
      created_at: now,
      reviewed_at: null,
    })
    .execute();

  return getHydratedSuggestionById(trx, suggestionId);
}

/**
 * Automatic hook invoked by Purchasing (GRN), Catalog (Cost Edit), and Inventory (Stock Movement Cost).
 * Detects cost change, reads product/tenant pricing configuration, generates a deduplicated PENDING suggestion,
 * and NEVER silently overwrites the active selling price.
 */
export async function triggerCostChangeSuggestionIfApplicable(
  trx: TenantTransactionContext,
  params: {
    readonly productId: string;
    readonly oldCost: string;
    readonly newCost: string;
    readonly movingAvgCost?: string;
    readonly explicitProposedPrice?: string | null;
    readonly explicitProposedSellingUom?: string | null;
    readonly forceOnCostOrPriceChange?: boolean;
    readonly marketPrice?: string | null;
    readonly marketPriceSource?: string | null;
    readonly sourceEventType: 'GRN_POSTED' | 'COST_EDIT' | 'STOCK_MOVEMENT';
    readonly sourceEventKey: string;
    readonly reason: string;
    readonly scopeBranchId?: string | null;
    readonly scopeBatchId?: string | null;
    readonly batchCurrentSellingPrice?: string | null;
  },
): Promise<PriceSuggestionResponse | null> {
  const settings = await ensureTenantPricingSettings(trx);
  if (!settings.auto_create_suggestions_on_cost_change && !params.forceOnCostOrPriceChange) {
    return null;
  }

  const currencyCode = await getTenantBaseCurrency(trx);
  const rawOldCostMoney = Money.fromDecimalString(params.oldCost, currencyCode);
  const rawNewCostMoney = Money.fromDecimalString(params.newCost, currencyCode);

  const [productRow, convRows] = await Promise.all([
    trx.db
      .selectFrom('products')
      .select([
        'id',
        'base_uom',
        'price_uom',
        'selling_price',
        'density_g_per_ml',
      ])
      .where('tenant_id', '=', trx.tenantId)
      .where('id', '=', params.productId)
      .executeTakeFirst(),
    trx.db
      .selectFrom('product_unit_conversions')
      .select(['uom_code', 'conversion_factor_to_base'])
      .where('tenant_id', '=', trx.tenantId)
      .where('product_id', '=', params.productId)
      .where('is_active', '=', true)
      .execute(),
  ]);

  const baseUom = (productRow?.base_uom ?? 'PCS').trim().toUpperCase();
  const priceUom = (productRow?.price_uom ?? baseUom).trim().toUpperCase();
  const customConversions = convRows.map((c) => ({
    uomCode: c.uom_code.trim().toUpperCase(),
    conversionFactorToBase: String(c.conversion_factor_to_base),
  }));
  const densityGPerMl = productRow?.density_g_per_ml
    ? String(productRow.density_g_per_ml)
    : null;

  let priceUomFactorMicros = QUANTITY_SCALE_FACTOR;
  if (priceUom !== baseUom) {
    try {
      const conv = convertQuantityBetweenUoms({
        quantity: '1',
        fromUom: priceUom,
        toUom: baseUom,
        productBaseUom: baseUom,
        customConversions,
        densityGPerMl,
      });
      if (conv.convertedQuantity.microUnits > 0n) {
        priceUomFactorMicros = conv.convertedQuantity.microUnits;
      }
    } catch {
      // Fallback to 1:1 if UoMs belong to incompatible families
    }
  }

  const scaleToPriceUom = (m: Money): Money =>
    priceUomFactorMicros === QUANTITY_SCALE_FACTOR
      ? m
      : Money.fromScaledUnits(
          divideAndRoundBigInt(
            m.scaledUnits * priceUomFactorMicros,
            QUANTITY_SCALE_FACTOR,
            'HALF_EVEN',
          ),
          currencyCode,
        );

  const oldCostMoney = scaleToPriceUom(rawOldCostMoney);
  const newCostMoney = scaleToPriceUom(rawNewCostMoney);

  let normalizedExplicitProposedPrice: string | undefined;
  if (params.explicitProposedPrice != null && params.explicitProposedPrice.trim() !== '') {
    let explicitMoney = Money.fromDecimalString(
      params.explicitProposedPrice.trim(),
      currencyCode,
    );
    const proposedUom = params.explicitProposedSellingUom?.trim().toUpperCase();
    if (proposedUom && proposedUom !== priceUom) {
      try {
        const uomScale = convertQuantityBetweenUoms({
          quantity: '1',
          fromUom: priceUom,
          toUom: proposedUom,
          productBaseUom: baseUom,
          customConversions,
          densityGPerMl,
        });
        if (uomScale.convertedQuantity.microUnits > 0n) {
          explicitMoney = Money.fromScaledUnits(
            divideAndRoundBigInt(
              explicitMoney.scaledUnits * uomScale.convertedQuantity.microUnits,
              QUANTITY_SCALE_FACTOR,
              'HALF_EVEN',
            ),
            currencyCode,
          );
        }
      } catch {
        // Keep explicit price as entered
      }
    }
    normalizedExplicitProposedPrice = explicitMoney.toDecimalString();
  }

  const currentProdPriceStr = productRow
    ? Money.fromDecimalString(String(productRow.selling_price), currencyCode).toDecimalString()
    : '0.0000';
  const hasExplicitPriceDiff =
    normalizedExplicitProposedPrice !== undefined &&
    normalizedExplicitProposedPrice !== currentProdPriceStr;

  const costChanged = rawOldCostMoney.scaledUnits !== rawNewCostMoney.scaledUnits;
  if (!costChanged && !hasExplicitPriceDiff) {
    return null;
  }

  const isDecrease = rawNewCostMoney.scaledUnits < rawOldCostMoney.scaledUnits;
  if (
    isDecrease &&
    !settings.auto_create_suggestions_on_cost_decrease &&
    !params.forceOnCostOrPriceChange &&
    !hasExplicitPriceDiff
  ) {
    return null;
  }

  const rule = await resolveEffectiveRuleForProduct(trx, params.productId, settings);
  if (!rule.suggestionsEnabled && !params.forceOnCostOrPriceChange) {
    return null;
  }

  let basisCostStr = newCostMoney.toDecimalString();
  if (rule.costBasis === 'MOVING_AVERAGE_COST') {
    if (params.movingAvgCost) {
      basisCostStr = scaleToPriceUom(
        Money.fromDecimalString(params.movingAvgCost, currencyCode),
      ).toDecimalString();
    } else {
      const macPerBase = await resolveCostByBasis({
        trx,
        productId: params.productId,
        productPurchaseCost: rawNewCostMoney.toDecimalString(),
        currencyCode,
        costBasis: 'MOVING_AVERAGE_COST',
      });
      basisCostStr = scaleToPriceUom(macPerBase).toDecimalString();
    }
  } else if (rule.costBasis === 'HIGHEST_RECENT_COST') {
    const highestPerBase = await resolveCostByBasis({
      trx,
      productId: params.productId,
      productPurchaseCost: rawNewCostMoney.toDecimalString(),
      currencyCode,
      costBasis: 'HIGHEST_RECENT_COST',
    });
    const scaledHighest = scaleToPriceUom(highestPerBase);
    basisCostStr =
      newCostMoney.scaledUnits > scaledHighest.scaledUnits
        ? newCostMoney.toDecimalString()
        : scaledHighest.toDecimalString();
  }

  // Deduplicate exact same event key first
  const existingExact = await trx.db
    .selectFrom('price_suggestions')
    .select(['id'])
    .where('tenant_id', '=', trx.tenantId)
    .where('source_event_key', '=', params.sourceEventKey)
    .where('status', '=', 'PENDING')
    .executeTakeFirst();
  if (existingExact) {
    return getHydratedSuggestionById(trx, existingExact.id);
  }

  const targetScope: PricingScope = params.scopeBatchId ? 'BATCH' : 'GLOBAL';

  // Supersede older stale auto-cost PENDING suggestions in matching scope
  let supersedeQuery = trx.db
    .updateTable('price_suggestions')
    .set({
      status: 'SUPERSEDED',
      reviewed_at: new Date(),
      review_notes: `Superseded by newer cost event (${params.sourceEventType}).`,
    })
    .where('tenant_id', '=', trx.tenantId)
    .where('product_id', '=', params.productId)
    .where('scope', '=', targetScope)
    .where('status', '=', 'PENDING')
    .where('source_event_type', 'in', ['GRN_POSTED', 'COST_EDIT', 'STOCK_MOVEMENT']);

  if (params.scopeBatchId) {
    supersedeQuery = supersedeQuery.where('batch_id', '=', params.scopeBatchId);
  }
  await supersedeQuery.execute();

  const scaledMovingAvgStr = params.movingAvgCost
    ? scaleToPriceUom(
        Money.fromDecimalString(params.movingAvgCost, currencyCode),
      ).toDecimalString()
    : basisCostStr;

  return createSuggestionInternal(trx, {
    productId: params.productId,
    scope: targetScope,
    branchId: params.scopeBatchId ? (params.scopeBranchId ?? null) : null,
    batchId: params.scopeBatchId ?? null,
    batchCurrentSellingPrice: params.batchCurrentSellingPrice ?? null,
    sourceEventType: params.sourceEventType,
    sourceEventKey: params.sourceEventKey,
    oldCost: oldCostMoney.toDecimalString(),
    newCost: basisCostStr,
    costBasis: rule.costBasis,
    pricingMethod: rule.pricingMethod,
    targetPercentage: rule.targetPercentage,
    roundingRule: rule.roundingRule,
    minSellingPrice: rule.minSellingPrice,
    effectiveDate: formatDateOnly(new Date()),
    reason: params.reason,
    explicitProposedPrice: normalizedExplicitProposedPrice,
    marketPrice: params.marketPrice ?? null,
    marketPriceSource: params.marketPriceSource ?? null,
    incomingPurchaseCost: newCostMoney.toDecimalString(),
    movingAvgCost: scaledMovingAvgStr,
  });
}

export async function createPriceSuggestion(
  trx: TenantTransactionContext,
  input: CreatePriceSuggestionRequest,
): Promise<PriceSuggestionResponse> {
  await assertFeatureEntitlement(
    trx,
    'smartPricing',
    'Smart pricing suggestions & approval workflows require the Growth plan or higher.',
    { requireWriteAccess: true },
  );
  if (input.scope === 'BRANCH') {
    if (!input.branchId) {
      throw new AppError({
        statusCode: 400,
        errorCode: 'ORG_BRANCH_NOT_FOUND',
        title: 'Branch Required',
        detail: 'branchId is required when creating a BRANCH pricing suggestion.',
      });
    }
    await assertAuthorized(trx, {
      permission: 'cat:pricing:suggest',
      branchId: input.branchId,
    });
    const branch = await trx.db
      .selectFrom('branches')
      .select(['id'])
      .where('tenant_id', '=', trx.tenantId)
      .where('id', '=', input.branchId)
      .executeTakeFirst();
    if (!branch) {
      throw new AppError({
        statusCode: 404,
        errorCode: 'ORG_BRANCH_NOT_FOUND',
        title: 'Branch Not Found',
        detail: `Branch "${input.branchId}" was not found.`,
      });
    }
  } else {
    await assertAuthorized(trx, {
      permission: 'cat:pricing:suggest',
      requireAllLocationsAccess: true,
    });
  }

  await assertSubscriptionEntitlement(trx, { requireWriteAccess: true });

  const prod = await trx.db
    .selectFrom('products')
    .select(['id', 'purchase_cost', 'selling_price'])
    .where('tenant_id', '=', trx.tenantId)
    .where('id', '=', input.productId)
    .executeTakeFirst();

  if (!prod) {
    throw new AppError({
      statusCode: 404,
      errorCode: 'ERR_NOT_FOUND',
      title: 'Product Not Found',
      detail: `Product "${input.productId}" was not found.`,
    });
  }

  const currencyCode = await getTenantBaseCurrency(trx);
  const rule = await resolveEffectiveRuleForProduct(trx, input.productId);
  const method = input.pricingMethod ?? rule.pricingMethod;
  const targetPct = formatPct2(input.targetPercentage ?? rule.targetPercentage);
  const roundingRule = input.roundingRule ?? rule.roundingRule;
  const costBasis = input.costBasis ?? rule.costBasis;

  const costMoney = input.costOverride
    ? Money.fromDecimalString(input.costOverride, currencyCode)
    : await resolveCostByBasis({
        trx,
        productId: input.productId,
        productPurchaseCost: String(prod.purchase_cost),
        currencyCode,
        costBasis,
      });

  // Validate formula first
  try {
    if (!input.proposedPrice) {
      calculateSuggestedSellingPrice({
        cost: costMoney.toDecimalString(),
        currencyCode,
        pricingMethod: method,
        targetPercentage: targetPct,
        roundingRule,
        minSellingPrice: rule.minSellingPrice,
      });
    }
  } catch (err) {
    if (err instanceof PricingCalculationError) {
      throw new AppError({
        statusCode: 422,
        errorCode:
          method === 'PROFIT_MARGIN'
            ? 'PRICING_INVALID_MARGIN_RATE'
            : 'PRICING_INVALID_MARKUP_RATE',
        title: 'Invalid Pricing Parameters',
        detail: err.message,
      });
    }
    throw err;
  }

  const created = await createSuggestionInternal(trx, {
    productId: input.productId,
    scope: input.scope,
    branchId: input.scope === 'BRANCH' ? (input.branchId ?? null) : null,
    sourceEventType: input.scope === 'BRANCH' ? 'BRANCH_PROPOSAL' : 'MANUAL_RECALC',
    sourceEventKey: null,
    oldCost: String(prod.purchase_cost),
    newCost: costMoney.toDecimalString(),
    costBasis,
    pricingMethod: method,
    targetPercentage: targetPct,
    roundingRule,
    minSellingPrice: rule.minSellingPrice,
    effectiveDate: input.effectiveDate ?? formatDateOnly(new Date()),
    reason: input.reason,
    explicitProposedPrice: input.proposedPrice,
    marketPrice: input.marketPrice ?? null,
    marketPriceSource: input.marketPriceSource ?? null,
    incomingPurchaseCost: costMoney.toDecimalString(),
    movingAvgCost: costMoney.toDecimalString(),
  });

  if (!created) {
    throw new AppError({
      statusCode: 500,
      errorCode: 'ERR_INTERNAL_SERVER_ERROR',
      title: 'Failed to Create Suggestion',
      detail: 'Unable to persist price suggestion.',
    });
  }

  await appendAuditLog(trx, {
    action: 'CAT_PRICE_SUGGESTION_CREATED',
    resourceType: 'PRICE_SUGGESTION',
    resourceId: created.id,
    metadata: {
      productId: created.productId,
      scope: created.scope,
      branchId: created.branchId,
      suggestedSellingPrice: created.suggestedSellingPrice,
    },
  });

  return created;
}

export async function approvePriceSuggestion(
  trx: TenantTransactionContext,
  suggestionId: string,
  input: ApprovePriceSuggestionRequest = {},
): Promise<PriceSuggestionResponse> {
  await assertFeatureEntitlement(
    trx,
    'smartPricing',
    'Approving smart price suggestions requires the Growth plan or higher.',
    { requireWriteAccess: true },
  );
  const row = await trx.db
    .selectFrom('price_suggestions')
    .selectAll()
    .where('tenant_id', '=', trx.tenantId)
    .where('id', '=', suggestionId)
    .forUpdate()
    .executeTakeFirst();

  if (!row) {
    throw new AppError({
      statusCode: 404,
      errorCode: 'PRICING_SUGGESTION_NOT_FOUND',
      title: 'Price Suggestion Not Found',
      detail: `Price suggestion "${suggestionId}" was not found.`,
    });
  }

  if (row.status !== 'PENDING' && row.status !== 'DEFERRED') {
    throw new AppError({
      statusCode: 409,
      errorCode: 'PRICING_INVALID_SUGGESTION_STATUS',
      title: 'Suggestion Already Resolved',
      detail: `Suggestion is currently "${row.status}" and cannot be approved again.`,
    });
  }

  const settings = await ensureTenantPricingSettings(trx);

  // Enforce approval permissions & Mode A vs Mode B policy
  let isOwnerOrAdmin = false;
  if (row.scope === 'GLOBAL') {
    const authCtx = await assertAuthorized(trx, {
      permission: 'cat:pricing:approve_global',
    });
    isOwnerOrAdmin =
      authCtx.roleCodes.includes('TENANT_OWNER') ||
      authCtx.roleCodes.includes('ORG_ADMIN');
    if (!isOwnerOrAdmin) {
      throw new AppError({
        statusCode: 403,
        errorCode: 'PRICING_APPROVAL_POLICY_FORBIDDEN',
        title: 'Global Price Authority Required',
        detail: 'Only Organization Owners or Administrators can approve global catalog prices.',
      });
    }
  } else {
    const authCtx = await assertAuthorized(trx, {
      permission: 'cat:pricing:approve_branch',
      branchId: row.branch_id ?? undefined,
    });
    isOwnerOrAdmin =
      authCtx.roleCodes.includes('TENANT_OWNER') ||
      authCtx.roleCodes.includes('ORG_ADMIN');
    if (settings.branch_approval_policy === 'OWNER_ADMIN_ONLY' && !isOwnerOrAdmin) {
      throw new AppError({
        statusCode: 403,
        errorCode: 'PRICING_APPROVAL_POLICY_FORBIDDEN',
        title: 'Owner/Admin Approval Policy Enabled (Mode A)',
        detail:
          'This organization requires an Owner or Admin to approve branch price overrides (Mode A).',
      });
    }
  }

  // Self-approval restriction check
  const requiresDualControl =
    row.source_event_type === 'BRANCH_PROPOSAL' ||
    row.source_event_type === 'MANUAL_RECALC';
  if (
    !settings.allow_self_approval &&
    requiresDualControl &&
    row.created_by_user_id === trx.userId
  ) {
    throw new AppError({
      statusCode: 403,
      errorCode: 'PRICING_SELF_APPROVAL_FORBIDDEN',
      title: 'Self-Approval Not Permitted',
      detail:
        'Your pricing policy prohibits approving a price proposal you submitted yourself.',
    });
  }

  await assertSubscriptionEntitlement(trx, { requireWriteAccess: true });

  const currencyCode = await getTenantBaseCurrency(trx);
  const product = await trx.db
    .selectFrom('products')
    .selectAll()
    .where('tenant_id', '=', trx.tenantId)
    .where('id', '=', row.product_id)
    .forUpdate()
    .executeTakeFirstOrThrow();

  const rule = await resolveEffectiveRuleForProduct(trx, row.product_id, settings);

  const suggestedMoney = Money.fromDecimalString(
    String(row.suggested_selling_price),
    currencyCode,
  );
  const approvedMoney = input.overridePrice
    ? Money.fromDecimalString(input.overridePrice, currencyCode)
    : suggestedMoney;

  // Enforce minimum selling price floor unless Owner/Admin specifies override reason
  if (rule.minSellingPrice) {
    const floorMoney = Money.fromDecimalString(rule.minSellingPrice, currencyCode);
    if (
      approvedMoney.scaledUnits < floorMoney.scaledUnits &&
      !(isOwnerOrAdmin && input.bypassFloorWithReason)
    ) {
      throw new AppError({
        statusCode: 422,
        errorCode: 'PRICING_MIN_PRICE_VIOLATION',
        title: 'Selling Price Below Configured Minimum',
        detail: `Approved price (${approvedMoney.toDecimalString()}) is below configured minimum selling price (${floorMoney.toDecimalString()}).`,
      });
    }
  }

  const now = new Date();
  const effectiveDate = input.effectiveDate ?? formatDateOnly(row.effective_date);
  const isModified = approvedMoney.scaledUnits !== suggestedMoney.scaledUnits;
  const nextStatus: PriceSuggestionStatus = isModified
    ? 'MODIFIED_APPROVED'
    : 'APPROVED';

  let previousPriceStr = Money.fromDecimalString(
    String(product.selling_price),
    currencyCode,
  ).toDecimalString();

  if (row.scope === 'GLOBAL') {
    await trx.db
      .updateTable('products')
      .set({
        selling_price: approvedMoney.toDecimalString(),
        sync_version: Number(product.sync_version) + 1,
        updated_at: now,
      })
      .where('tenant_id', '=', trx.tenantId)
      .where('id', '=', product.id)
      .execute();

    // Flag active branch overrides for reassessment WITHOUT silently overwriting their prices (PRICE-16)
    await trx.db
      .updateTable('product_branch_prices')
      .set({
        needs_review: true,
        review_reason: `Global base price updated from ${previousPriceStr} to ${approvedMoney.toDecimalString()}; review branch override.`,
        updated_at: now,
      })
      .where('tenant_id', '=', trx.tenantId)
      .where('product_id', '=', product.id)
      .where('is_active', '=', true)
      .execute();
  } else if (row.scope === 'BATCH' && row.batch_id) {
    const batchRow = await trx.db
      .selectFrom('inventory_batches')
      .selectAll()
      .where('tenant_id', '=', trx.tenantId)
      .where('id', '=', row.batch_id)
      .forUpdate()
      .executeTakeFirstOrThrow();

    previousPriceStr =
      batchRow.selling_price != null
        ? Money.fromDecimalString(
            String(batchRow.selling_price),
            currencyCode,
          ).toDecimalString()
        : previousPriceStr;

    await trx.db
      .updateTable('inventory_batches')
      .set({
        selling_price: approvedMoney.toDecimalString(),
        batch_pricing_mode: 'EXPLICIT',
        updated_at: now,
      })
      .where('tenant_id', '=', trx.tenantId)
      .where('id', '=', batchRow.id)
      .execute();

    await trx.db
      .insertInto('batch_price_history')
      .values({
        id: generateUuidV7(),
        tenant_id: trx.tenantId,
        branch_id: batchRow.branch_id ?? row.branch_id ?? null,
        product_id: product.id,
        batch_id: batchRow.id,
        previous_price:
          batchRow.selling_price != null
            ? Money.fromDecimalString(
                String(batchRow.selling_price),
                currencyCode,
              ).toDecimalString()
            : null,
        new_price: approvedMoney.toDecimalString(),
        cost_snapshot: Money.fromDecimalString(
          String(batchRow.unit_cost),
          currencyCode,
        ).toDecimalString(),
        change_type: 'SMART_PRICING_APPROVAL',
        suggestion_id: row.id,
        reason: input.reviewNotes?.trim() || row.reason,
        actor_user_id: row.created_by_user_id ?? trx.userId,
        approver_user_id: trx.userId,
        created_at: now,
      })
      .execute();
  } else {
    const branchId = row.branch_id!;
    const existingBranchPrice = await trx.db
      .selectFrom('product_branch_prices')
      .selectAll()
      .where('tenant_id', '=', trx.tenantId)
      .where('product_id', '=', product.id)
      .where('branch_id', '=', branchId)
      .forUpdate()
      .executeTakeFirst();

    if (existingBranchPrice) {
      previousPriceStr = Money.fromDecimalString(
        String(existingBranchPrice.selling_price),
        currencyCode,
      ).toDecimalString();

      await trx.db
        .updateTable('product_branch_prices')
        .set({
          selling_price: approvedMoney.toDecimalString(),
          pricing_method: row.pricing_method,
          target_percentage: formatPct2(row.target_percentage),
          rounding_rule: row.rounding_rule,
          min_selling_price: rule.minSellingPrice,
          max_discount_pct: rule.maxDiscountPct,
          effective_date: effectiveDate,
          is_active: true,
          needs_review: false,
          review_reason: null,
          approved_by_user_id: trx.userId,
          approved_at: now,
          sync_version: Number(existingBranchPrice.sync_version) + 1,
          updated_at: now,
        })
        .where('tenant_id', '=', trx.tenantId)
        .where('id', '=', existingBranchPrice.id)
        .execute();
    } else {
      await trx.db
        .insertInto('product_branch_prices')
        .values({
          id: generateUuidV7(),
          tenant_id: trx.tenantId,
          product_id: product.id,
          branch_id: branchId,
          selling_price: approvedMoney.toDecimalString(),
          pricing_method: row.pricing_method,
          target_percentage: formatPct2(row.target_percentage),
          rounding_rule: row.rounding_rule,
          min_selling_price: rule.minSellingPrice,
          max_discount_pct: rule.maxDiscountPct,
          effective_date: effectiveDate,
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
  }

  await trx.db
    .updateTable('price_suggestions')
    .set({
      status: nextStatus,
      final_approved_price: approvedMoney.toDecimalString(),
      effective_date: effectiveDate,
      ...(input.marketPrice !== undefined
        ? {
            market_price:
              input.marketPrice != null
                ? Money.fromDecimalString(
                    input.marketPrice,
                    currencyCode,
                  ).toDecimalString()
                : null,
          }
        : {}),
      ...(input.marketPriceSource !== undefined
        ? { market_price_source: input.marketPriceSource }
        : {}),
      reviewed_by_user_id: trx.userId,
      review_notes: input.reviewNotes?.trim() || input.bypassFloorWithReason?.trim() || null,
      reviewed_at: now,
    })
    .where('tenant_id', '=', trx.tenantId)
    .where('id', '=', row.id)
    .execute();

  // Immutable append-only audit entry in product_price_history
  await trx.db
    .insertInto('product_price_history')
    .values({
      id: generateUuidV7(),
      tenant_id: trx.tenantId,
      product_id: row.product_id,
      scope: row.scope,
      branch_id: row.branch_id,
      batch_id: row.batch_id ?? null,
      suggestion_id: row.id,
      previous_price: previousPriceStr,
      new_price: approvedMoney.toDecimalString(),
      cost_snapshot: Money.fromDecimalString(
        String(row.new_cost),
        currencyCode,
      ).toDecimalString(),
      pricing_method: row.pricing_method,
      target_percentage: formatPct2(row.target_percentage),
      rounding_rule: row.rounding_rule,
      reason: input.reviewNotes?.trim() || row.reason,
      actor_user_id: row.created_by_user_id,
      approver_user_id: trx.userId,
      effective_date: effectiveDate,
      approved_at: now,
      created_at: now,
    })
    .execute();

  await appendAuditLog(trx, {
    action: `CAT_PRICE_SUGGESTION_${nextStatus}`,
    resourceType: 'PRICE_SUGGESTION',
    resourceId: row.id,
    metadata: {
      productId: row.product_id,
      scope: row.scope,
      branchId: row.branch_id,
      previousPrice: previousPriceStr,
      newPrice: approvedMoney.toDecimalString(),
      effectiveDate,
    },
  });

  await enqueueOutboxEvent(trx, {
    aggregateType: 'PRODUCT',
    aggregateId: row.product_id,
    eventType: 'PRICE_CHANGED',
    payload: {
      productId: row.product_id,
      scope: row.scope,
      branchId: row.branch_id,
      previousPrice: previousPriceStr,
      newPrice: approvedMoney.toDecimalString(),
      effectiveDate,
    },
  });

  realtimeEventHub.publish({
    tenantId: trx.tenantId,
    branchId: row.branch_id ?? null,
    eventType: 'PRICE_CHANGED',
    data: {
      productId: row.product_id,
      sku: product.sku,
      scope: row.scope,
      branchId: row.branch_id,
      previousPrice: previousPriceStr,
      newPrice: approvedMoney.toDecimalString(),
      effectiveDate,
    },
  });

  return (await getHydratedSuggestionById(trx, row.id))!;
}

export async function rejectOrDeferPriceSuggestion(
  trx: TenantTransactionContext,
  suggestionId: string,
  input: RejectOrDeferPriceSuggestionRequest,
): Promise<PriceSuggestionResponse> {
  const row = await trx.db
    .selectFrom('price_suggestions')
    .selectAll()
    .where('tenant_id', '=', trx.tenantId)
    .where('id', '=', suggestionId)
    .forUpdate()
    .executeTakeFirst();

  if (!row) {
    throw new AppError({
      statusCode: 404,
      errorCode: 'PRICING_SUGGESTION_NOT_FOUND',
      title: 'Price Suggestion Not Found',
      detail: `Price suggestion "${suggestionId}" was not found.`,
    });
  }

  if (row.status !== 'PENDING' && row.status !== 'DEFERRED') {
    throw new AppError({
      statusCode: 409,
      errorCode: 'PRICING_INVALID_SUGGESTION_STATUS',
      title: 'Suggestion Already Resolved',
      detail: `Suggestion is currently "${row.status}" and cannot be updated.`,
    });
  }

  if (input.action === 'DEFER') {
    await assertAuthorized(trx, {
      permission: 'cat:pricing:suggest',
      ...(row.scope === 'BRANCH' && row.branch_id
        ? { branchId: row.branch_id }
        : {}),
    });
  } else {
    const settings = await ensureTenantPricingSettings(trx);
    if (row.scope === 'GLOBAL') {
      await assertAuthorized(trx, { permission: 'cat:pricing:approve_global' });
    } else {
      const authCtx = await assertAuthorized(trx, {
        permission: 'cat:pricing:approve_branch',
        branchId: row.branch_id ?? undefined,
      });
      const isOwnerOrAdmin =
        authCtx.roleCodes.includes('TENANT_OWNER') ||
        authCtx.roleCodes.includes('ORG_ADMIN');
      if (settings.branch_approval_policy === 'OWNER_ADMIN_ONLY' && !isOwnerOrAdmin) {
        throw new AppError({
          statusCode: 403,
          errorCode: 'PRICING_APPROVAL_POLICY_FORBIDDEN',
          title: 'Owner/Admin Policy Enforced',
          detail: 'Only Owners or Admins can reject branch overrides under Mode A.',
        });
      }
    }
  }

  await assertSubscriptionEntitlement(trx, { requireWriteAccess: true });

  const now = new Date();
  const nextStatus: PriceSuggestionStatus =
    input.action === 'DEFER' ? 'DEFERRED' : 'REJECTED';

  await trx.db
    .updateTable('price_suggestions')
    .set({
      status: nextStatus,
      reviewed_by_user_id: trx.userId,
      review_notes: input.reviewNotes.trim(),
      deferred_until: input.action === 'DEFER' ? (input.deferredUntil ?? null) : null,
      reviewed_at: now,
    })
    .where('tenant_id', '=', trx.tenantId)
    .where('id', '=', row.id)
    .execute();

  await appendAuditLog(trx, {
    action: `CAT_PRICE_SUGGESTION_${nextStatus}`,
    resourceType: 'PRICE_SUGGESTION',
    resourceId: row.id,
    metadata: {
      productId: row.product_id,
      scope: row.scope,
      branchId: row.branch_id,
      reviewNotes: input.reviewNotes,
    },
  });

  return (await getHydratedSuggestionById(trx, row.id))!;
}

export async function listPriceSuggestions(
  trx: TenantTransactionContext,
  query: {
    status?: PriceSuggestionStatus;
    scope?: PricingScope;
    branchId?: string;
    productId?: string;
    limit?: number;
  } = {},
): Promise<PriceSuggestionResponse[]> {
  const authCtx = await assertAuthorized(trx, {
    permission: 'cat:pricing:read',
    ...(query.branchId ? { branchId: query.branchId } : {}),
  });
  await assertSubscriptionEntitlement(trx, { requireWriteAccess: false });

  const currencyCode = await getTenantBaseCurrency(trx);
  const limit = Math.min(Math.max(Number(query.limit ?? 50), 1), 100);

  let dbQuery = trx.db
    .selectFrom('price_suggestions')
    .innerJoin('products', (j) =>
      j
        .onRef('price_suggestions.tenant_id', '=', 'products.tenant_id')
        .onRef('price_suggestions.product_id', '=', 'products.id'),
    )
    .leftJoin('branches', (j) =>
      j
        .onRef('price_suggestions.tenant_id', '=', 'branches.tenant_id')
        .onRef('price_suggestions.branch_id', '=', 'branches.id'),
    )
    .select([
      'price_suggestions.id',
      'price_suggestions.tenant_id',
      'price_suggestions.product_id',
      'price_suggestions.scope',
      'price_suggestions.branch_id',
      'price_suggestions.source_event_type',
      'price_suggestions.source_event_key',
      'price_suggestions.cost_change_direction',
      'price_suggestions.old_cost',
      'price_suggestions.new_cost',
      'price_suggestions.cost_basis',
      'price_suggestions.current_selling_price',
      'price_suggestions.suggested_selling_price',
      'price_suggestions.final_approved_price',
      'price_suggestions.pricing_method',
      'price_suggestions.target_percentage',
      'price_suggestions.rounding_rule',
      'price_suggestions.reason',
      'price_suggestions.effective_date',
      'price_suggestions.market_price',
      'price_suggestions.market_price_source',
      'price_suggestions.incoming_purchase_cost',
      'price_suggestions.moving_avg_cost',
      'price_suggestions.status',
      'price_suggestions.created_by_user_id',
      'price_suggestions.reviewed_by_user_id',
      'price_suggestions.review_notes',
      'price_suggestions.deferred_until',
      'price_suggestions.created_at',
      'price_suggestions.reviewed_at',
      'products.name as product_name',
      'products.sku as sku',
      'products.price_uom as price_uom',
      'products.base_uom as base_uom',
      'branches.name as branch_name',
    ])
    .where('price_suggestions.tenant_id', '=', trx.tenantId)
    .orderBy('price_suggestions.created_at', 'desc')
    .limit(limit);

  if (query.status) {
    dbQuery = dbQuery.where('price_suggestions.status', '=', query.status);
  }
  if (query.scope) {
    dbQuery = dbQuery.where('price_suggestions.scope', '=', query.scope);
  }
  if (query.branchId) {
    dbQuery = dbQuery.where('price_suggestions.branch_id', '=', query.branchId);
  }
  if (query.productId) {
    dbQuery = dbQuery.where('price_suggestions.product_id', '=', query.productId);
  }

  const rows = await dbQuery.execute();
  const visibleRows = authCtx.allLocationsAccess
    ? rows
    : rows.filter(
        (r) =>
          r.scope === 'GLOBAL' ||
          (r.branch_id !== null && authCtx.allowedBranchIds.has(r.branch_id)),
      );

  return Promise.all(
    visibleRows.map((r) => hydrateSuggestionRow(trx, r, currencyCode)),
  );
}

export async function listBranchPriceOverrides(
  trx: TenantTransactionContext,
  query: {
    branchId?: string;
    productId?: string;
    needsReviewOnly?: boolean;
  } = {},
): Promise<BranchPriceOverrideResponse[]> {
  const authCtx = await assertAuthorized(trx, {
    permission: 'cat:pricing:read',
    ...(query.branchId ? { branchId: query.branchId } : {}),
  });
  await assertSubscriptionEntitlement(trx, { requireWriteAccess: false });

  const currencyCode = await getTenantBaseCurrency(trx);
  let dbQuery = trx.db
    .selectFrom('product_branch_prices')
    .innerJoin('products', (j) =>
      j
        .onRef('product_branch_prices.tenant_id', '=', 'products.tenant_id')
        .onRef('product_branch_prices.product_id', '=', 'products.id'),
    )
    .innerJoin('branches', (j) =>
      j
        .onRef('product_branch_prices.tenant_id', '=', 'branches.tenant_id')
        .onRef('product_branch_prices.branch_id', '=', 'branches.id'),
    )
    .select([
      'product_branch_prices.id',
      'product_branch_prices.tenant_id',
      'product_branch_prices.product_id',
      'products.name as product_name',
      'products.sku as sku',
      'products.selling_price as global_selling_price',
      'product_branch_prices.branch_id',
      'branches.name as branch_name',
      'product_branch_prices.selling_price',
      'product_branch_prices.pricing_method',
      'product_branch_prices.target_percentage',
      'product_branch_prices.rounding_rule',
      'product_branch_prices.min_selling_price',
      'product_branch_prices.max_discount_pct',
      'product_branch_prices.effective_date',
      'product_branch_prices.is_active',
      'product_branch_prices.needs_review',
      'product_branch_prices.review_reason',
      'product_branch_prices.approved_at',
      'product_branch_prices.sync_version',
    ])
    .where('product_branch_prices.tenant_id', '=', trx.tenantId)
    .orderBy('product_branch_prices.updated_at', 'desc');

  if (query.branchId) {
    dbQuery = dbQuery.where('product_branch_prices.branch_id', '=', query.branchId);
  }
  if (query.productId) {
    dbQuery = dbQuery.where('product_branch_prices.product_id', '=', query.productId);
  }
  if (query.needsReviewOnly) {
    dbQuery = dbQuery.where('product_branch_prices.needs_review', '=', true);
  }
  if (!authCtx.allLocationsAccess) {
    const allowed = [...authCtx.allowedBranchIds];
    if (allowed.length === 0) return [];
    dbQuery = dbQuery.where('product_branch_prices.branch_id', 'in', allowed);
  }

  const rows = await dbQuery.execute();
  return rows.map((r) => ({
    id: r.id,
    tenantId: r.tenant_id,
    productId: r.product_id,
    productName: r.product_name,
    sku: r.sku,
    branchId: r.branch_id,
    branchName: r.branch_name,
    globalSellingPrice: Money.fromDecimalString(
      String(r.global_selling_price),
      currencyCode,
    ).toDecimalString(),
    sellingPrice: Money.fromDecimalString(
      String(r.selling_price),
      currencyCode,
    ).toDecimalString(),
    pricingMethod: r.pricing_method as PricingMethodType,
    targetPercentage:
      r.target_percentage !== null && r.target_percentage !== undefined
        ? formatPct2(r.target_percentage)
        : null,
    roundingRule: r.rounding_rule as PricingRoundingRuleType,
    minSellingPrice: r.min_selling_price
      ? Money.fromDecimalString(String(r.min_selling_price), currencyCode).toDecimalString()
      : null,
    maxDiscountPct:
      r.max_discount_pct !== null && r.max_discount_pct !== undefined
        ? formatPct2(r.max_discount_pct)
        : null,
    effectiveDate: formatDateOnly(r.effective_date),
    isActive: Boolean(r.is_active),
    needsReview: Boolean(r.needs_review),
    reviewReason: r.review_reason,
    approvedAt: r.approved_at ? new Date(r.approved_at).toISOString() : null,
    syncVersion: Number(r.sync_version),
  }));
}

export async function acknowledgeOrDeactivateBranchOverride(
  trx: TenantTransactionContext,
  overrideId: string,
  action: 'CLEAR_REVIEW' | 'REVERT_TO_GLOBAL',
): Promise<BranchPriceOverrideResponse> {
  await assertFeatureEntitlement(
    trx,
    'smartPricing',
    'Branch pricing override management requires the Growth plan or higher.',
    { requireWriteAccess: true },
  );
  const existing = await trx.db
    .selectFrom('product_branch_prices')
    .selectAll()
    .where('tenant_id', '=', trx.tenantId)
    .where('id', '=', overrideId)
    .forUpdate()
    .executeTakeFirst();

  if (!existing) {
    throw new AppError({
      statusCode: 404,
      errorCode: 'ERR_NOT_FOUND',
      title: 'Branch Price Override Not Found',
      detail: `Branch price override "${overrideId}" was not found.`,
    });
  }

  const settings = await ensureTenantPricingSettings(trx);
  const authCtx = await assertAuthorized(trx, {
    permission: 'cat:pricing:approve_branch',
    branchId: existing.branch_id,
  });
  const isOwnerOrAdmin =
    authCtx.roleCodes.includes('TENANT_OWNER') ||
    authCtx.roleCodes.includes('ORG_ADMIN');
  if (settings.branch_approval_policy === 'OWNER_ADMIN_ONLY' && !isOwnerOrAdmin) {
    throw new AppError({
      statusCode: 403,
      errorCode: 'PRICING_APPROVAL_POLICY_FORBIDDEN',
      title: 'Owner/Admin Policy Enforced',
      detail: 'Mode A requires Owner or Admin authorization to manage branch overrides.',
    });
  }

  const now = new Date();
  await trx.db
    .updateTable('product_branch_prices')
    .set({
      needs_review: false,
      review_reason: null,
      ...(action === 'REVERT_TO_GLOBAL' ? { is_active: false } : {}),
      sync_version: Number(existing.sync_version) + 1,
      updated_at: now,
    })
    .where('tenant_id', '=', trx.tenantId)
    .where('id', '=', existing.id)
    .execute();

  if (action === 'REVERT_TO_GLOBAL') {
    const product = await trx.db
      .selectFrom('products')
      .select(['selling_price', 'purchase_cost', 'sku'])
      .where('tenant_id', '=', trx.tenantId)
      .where('id', '=', existing.product_id)
      .executeTakeFirstOrThrow();

    await trx.db
      .insertInto('product_price_history')
      .values({
        id: generateUuidV7(),
        tenant_id: trx.tenantId,
        product_id: existing.product_id,
        scope: 'BRANCH',
        branch_id: existing.branch_id,
        suggestion_id: null,
        previous_price: String(existing.selling_price),
        new_price: String(product.selling_price),
        cost_snapshot: String(product.purchase_cost),
        pricing_method: existing.pricing_method,
        target_percentage: existing.target_percentage,
        rounding_rule: existing.rounding_rule,
        reason: 'Branch price override deactivated; reverted to inherited global price.',
        actor_user_id: trx.userId,
        approver_user_id: trx.userId,
        effective_date: formatDateOnly(now),
        approved_at: now,
        created_at: now,
      })
      .execute();

    realtimeEventHub.publish({
      tenantId: trx.tenantId,
      branchId: existing.branch_id,
      eventType: 'PRICE_CHANGED',
      data: {
        productId: existing.product_id,
        sku: product.sku,
        scope: 'BRANCH',
        branchId: existing.branch_id,
        previousPrice: String(existing.selling_price),
        newPrice: String(product.selling_price),
      },
    });
  }

  const list = await listBranchPriceOverrides(trx, {
    branchId: existing.branch_id,
    productId: existing.product_id,
  });
  return list[0]!;
}

export async function listProductPriceHistory(
  trx: TenantTransactionContext,
  query: { productId?: string; branchId?: string; limit?: number } = {},
): Promise<ProductPriceHistoryResponse[]> {
  const authCtx = await assertAuthorized(trx, {
    permission: 'cat:pricing:read',
    ...(query.branchId ? { branchId: query.branchId } : {}),
  });
  await assertSubscriptionEntitlement(trx, { requireWriteAccess: false });

  const currencyCode = await getTenantBaseCurrency(trx);
  const limit = Math.min(Math.max(Number(query.limit ?? 50), 1), 100);

  let dbQuery = trx.db
    .selectFrom('product_price_history')
    .innerJoin('products', (j) =>
      j
        .onRef('product_price_history.tenant_id', '=', 'products.tenant_id')
        .onRef('product_price_history.product_id', '=', 'products.id'),
    )
    .leftJoin('branches', (j) =>
      j
        .onRef('product_price_history.tenant_id', '=', 'branches.tenant_id')
        .onRef('product_price_history.branch_id', '=', 'branches.id'),
    )
    .select([
      'product_price_history.id',
      'product_price_history.tenant_id',
      'product_price_history.product_id',
      'products.name as product_name',
      'products.sku as sku',
      'product_price_history.scope',
      'product_price_history.branch_id',
      'branches.name as branch_name',
      'product_price_history.suggestion_id',
      'product_price_history.previous_price',
      'product_price_history.new_price',
      'product_price_history.cost_snapshot',
      'product_price_history.pricing_method',
      'product_price_history.target_percentage',
      'product_price_history.rounding_rule',
      'product_price_history.reason',
      'product_price_history.actor_user_id',
      'product_price_history.approver_user_id',
      'product_price_history.effective_date',
      'product_price_history.approved_at',
      'product_price_history.created_at',
    ])
    .where('product_price_history.tenant_id', '=', trx.tenantId)
    .orderBy('product_price_history.approved_at', 'desc')
    .limit(limit);

  if (query.productId) {
    dbQuery = dbQuery.where('product_price_history.product_id', '=', query.productId);
  }
  if (query.branchId) {
    dbQuery = dbQuery.where('product_price_history.branch_id', '=', query.branchId);
  }

  const rows = await dbQuery.execute();
  const visible = authCtx.allLocationsAccess
    ? rows
    : rows.filter(
        (r) =>
          r.scope === 'GLOBAL' ||
          (r.branch_id !== null && authCtx.allowedBranchIds.has(r.branch_id)),
      );

  return visible.map((r) => ({
    id: r.id,
    tenantId: r.tenant_id,
    productId: r.product_id,
    productName: r.product_name,
    sku: r.sku,
    scope: r.scope,
    branchId: r.branch_id,
    branchName: r.branch_name,
    suggestionId: r.suggestion_id,
    previousPrice: Money.fromDecimalString(
      String(r.previous_price),
      currencyCode,
    ).toDecimalString(),
    newPrice: Money.fromDecimalString(
      String(r.new_price),
      currencyCode,
    ).toDecimalString(),
    costSnapshot: Money.fromDecimalString(
      String(r.cost_snapshot),
      currencyCode,
    ).toDecimalString(),
    pricingMethod: r.pricing_method as PricingMethodType | null,
    targetPercentage:
      r.target_percentage !== null && r.target_percentage !== undefined
        ? formatPct2(r.target_percentage)
        : null,
    roundingRule: r.rounding_rule,
    reason: r.reason,
    actorUserId: r.actor_user_id,
    approverUserId: r.approver_user_id,
    effectiveDate: formatDateOnly(r.effective_date),
    approvedAt: new Date(r.approved_at).toISOString(),
    createdAt: new Date(r.created_at).toISOString(),
  }));
}

export async function getPricingAnalyticsDashboard(
  trx: TenantTransactionContext,
): Promise<PricingAnalyticsDashboardResponse> {
  await assertAuthorized(trx, { permission: 'cat:pricing:read' });
  await assertSubscriptionEntitlement(trx, { requireWriteAccess: false });

  const currencyCode = await getTenantBaseCurrency(trx);
  const settingsRow = await ensureTenantPricingSettings(trx);
  const settings = mapPricingSettingsRow(settingsRow);

  const [products, rules, suggestions, branchOverrides] = await Promise.all([
    trx.db
      .selectFrom('products')
      .select(['id', 'sku', 'name', 'base_uom', 'price_uom', 'purchase_cost', 'selling_price'])
      .where('tenant_id', '=', trx.tenantId)
      .where('status', '=', 'ACTIVE')
      .orderBy('name', 'asc')
      .execute(),
    trx.db
      .selectFrom('product_pricing_rules')
      .selectAll()
      .where('tenant_id', '=', trx.tenantId)
      .execute(),
    trx.db
      .selectFrom('price_suggestions')
      .select(['id', 'scope', 'status', 'cost_change_direction'])
      .where('tenant_id', '=', trx.tenantId)
      .execute(),
    listBranchPriceOverrides(trx, {}),
  ]);

  const ruleMap = new Map(rules.map((r) => [r.product_id, r]));
  const branchCountByProduct = new Map<string, number>();
  for (const bo of branchOverrides) {
    if (bo.isActive) {
      branchCountByProduct.set(
        bo.productId,
        (branchCountByProduct.get(bo.productId) ?? 0) + 1,
      );
    }
  }

  const productHealth: PricingProductHealthRow[] = [];
  const lowMarginProducts: PricingProductHealthRow[] = [];
  let lowMarginCount = 0;
  let zeroOrNegativeMarginCount = 0;

  for (const p of products) {
    const rule = ruleMap.get(p.id);
    const minMarginPct = rule?.min_margin_pct
      ? formatPct2(rule.min_margin_pct)
      : settings.defaultMinMarginPct;
    const minSellingPrice = rule?.min_selling_price
      ? Money.fromDecimalString(String(rule.min_selling_price), currencyCode).toDecimalString()
      : null;
    const maxDiscountPct =
      rule?.max_discount_pct !== null && rule?.max_discount_pct !== undefined
        ? formatPct2(rule.max_discount_pct)
        : settings.defaultMaxDiscountPct;

    const costStr = Money.fromDecimalString(String(p.purchase_cost), currencyCode).toDecimalString();
    const priceStr = Money.fromDecimalString(String(p.selling_price), currencyCode).toDecimalString();
    const health = evaluateMarginHealth({
      cost: costStr,
      sellingPrice: priceStr,
      currencyCode,
      minMarginPct,
      minSellingPrice,
    });
    const expectedProfit = Money.fromDecimalString(priceStr, currencyCode)
      .subtract(Money.fromDecimalString(costStr, currencyCode))
      .toDecimalString();

    if (health.isLowMargin) lowMarginCount++;
    if (health.isZeroOrNegativeMargin) zeroOrNegativeMarginCount++;

    const row: PricingProductHealthRow = {
      productId: p.id,
      sku: p.sku,
      name: p.name,
      priceUom: (p.price_uom ?? p.base_uom).toUpperCase(),
      purchaseCost: costStr,
      sellingPrice: priceStr,
      minSellingPrice,
      maxDiscountPct,
      pricingMethod: (rule?.pricing_method ?? settings.defaultPricingMethod) as PricingMethodType,
      targetPercentage: formatPct2(rule?.target_percentage, settings.defaultTargetPercentage),
      costBasis: (rule?.cost_basis ?? settings.defaultCostBasis) as PricingCostBasisType,
      roundingRule: (rule?.rounding_rule ?? settings.defaultRoundingRule) as PricingRoundingRuleType,
      actualMarginPct: health.actualMarginPct,
      actualMarkupPct: health.actualMarkupPct,
      expectedProfitPerUnit: expectedProfit,
      isZeroOrNegativeMargin: health.isZeroOrNegativeMargin,
      isLowMargin: health.isLowMargin,
      isBelowMinSellingPrice: health.isBelowMinSellingPrice,
      suggestionsEnabled: rule ? Boolean(rule.suggestions_enabled) : true,
      branchOverrideCount: branchCountByProduct.get(p.id) ?? 0,
    };
    productHealth.push(row);
    if (health.isLowMargin || health.isZeroOrNegativeMargin || health.isBelowMinSellingPrice) {
      lowMarginProducts.push(row);
    }
  }

  const pending = suggestions.filter((s) => s.status === 'PENDING');
  return {
    currencyCode,
    kpis: {
      pendingGlobalSuggestions: pending.filter((s) => s.scope === 'GLOBAL').length,
      pendingBranchSuggestions: pending.filter((s) => s.scope === 'BRANCH').length,
      costIncreaseSuggestions: pending.filter((s) => s.cost_change_direction === 'INCREASE')
        .length,
      costDecreaseSuggestions: pending.filter((s) => s.cost_change_direction === 'DECREASE')
        .length,
      lowMarginCount,
      zeroOrNegativeMarginCount,
      branchReviewAlertsCount: branchOverrides.filter((b) => b.isActive && b.needsReview).length,
      recentApprovalsCount: suggestions.filter(
        (s) => s.status === 'APPROVED' || s.status === 'MODIFIED_APPROVED',
      ).length,
      recentRejectionsCount: suggestions.filter((s) => s.status === 'REJECTED').length,
      deferredCount: suggestions.filter((s) => s.status === 'DEFERRED').length,
    },
    settings,
    lowMarginProducts,
    productHealth,
    branchOverrides,
  };
}

/**
 * Resolves the active branch-specific selling price, fallback global selling price,
 * minimum selling price floor, and maximum discount percentage for POS checkout & discovery.
 */
export async function resolveBranchEffectivePriceConfig(
  trx: TenantTransactionContext,
  params: {
    readonly productId: string;
    readonly branchId: string;
    readonly globalSellingPrice: string;
    readonly currencyCode: CurrencyCode;
  },
): Promise<{
  readonly effectivePrice: string;
  readonly priceSource: 'GLOBAL' | 'BRANCH_OVERRIDE';
  readonly minSellingPrice: string | null;
  readonly maxDiscountPct: string | null;
}> {
  const todayStr = formatDateOnly(new Date());
  const [branchRow, ruleRow, settingsRow] = await Promise.all([
    trx.db
      .selectFrom('product_branch_prices')
      .select([
        'selling_price',
        'min_selling_price',
        'max_discount_pct',
        'effective_date',
      ])
      .where('tenant_id', '=', trx.tenantId)
      .where('product_id', '=', params.productId)
      .where('branch_id', '=', params.branchId)
      .where('is_active', '=', true)
      .executeTakeFirst(),
    trx.db
      .selectFrom('product_pricing_rules')
      .select(['min_selling_price', 'max_discount_pct'])
      .where('tenant_id', '=', trx.tenantId)
      .where('product_id', '=', params.productId)
      .executeTakeFirst(),
    trx.db
      .selectFrom('pricing_settings')
      .select(['default_max_discount_pct'])
      .where('tenant_id', '=', trx.tenantId)
      .executeTakeFirst(),
  ]);

  const effectiveDateOk =
    branchRow && formatDateOnly(branchRow.effective_date) <= todayStr;

  if (branchRow && effectiveDateOk) {
    return {
      effectivePrice: Money.fromDecimalString(
        String(branchRow.selling_price),
        params.currencyCode,
      ).toDecimalString(),
      priceSource: 'BRANCH_OVERRIDE',
      minSellingPrice: branchRow.min_selling_price
        ? Money.fromDecimalString(
            String(branchRow.min_selling_price),
            params.currencyCode,
          ).toDecimalString()
        : ruleRow?.min_selling_price
          ? Money.fromDecimalString(
              String(ruleRow.min_selling_price),
              params.currencyCode,
            ).toDecimalString()
          : null,
      maxDiscountPct:
        branchRow.max_discount_pct !== null && branchRow.max_discount_pct !== undefined
          ? formatPct2(branchRow.max_discount_pct)
          : ruleRow?.max_discount_pct !== null && ruleRow?.max_discount_pct !== undefined
            ? formatPct2(ruleRow.max_discount_pct)
            : settingsRow
              ? formatPct2(settingsRow.default_max_discount_pct)
              : null,
    };
  }

  return {
    effectivePrice: Money.fromDecimalString(
      params.globalSellingPrice,
      params.currencyCode,
    ).toDecimalString(),
    priceSource: 'GLOBAL',
    minSellingPrice: ruleRow?.min_selling_price
      ? Money.fromDecimalString(
          String(ruleRow.min_selling_price),
          params.currencyCode,
        ).toDecimalString()
      : null,
    maxDiscountPct:
      ruleRow?.max_discount_pct !== null && ruleRow?.max_discount_pct !== undefined
        ? formatPct2(ruleRow.max_discount_pct)
        : settingsRow
          ? formatPct2(settingsRow.default_max_discount_pct)
          : null,
  };
}

/**
 * Offline synchronization snapshot for POS registers & SQLite mirrors.
 * Exposes approved global and branch-specific selling prices cleanly without allowing offline approvals.
 */
export async function getSyncCatalogPricingSnapshot(
  trx: TenantTransactionContext,
  query: { branchId?: string } = {},
): Promise<SyncCatalogPricingResponse> {
  const authCtx = await assertAuthorized(trx, {
    permission: 'pos:sale:create',
    ...(query.branchId ? { branchId: query.branchId } : {}),
  });
  await assertSubscriptionEntitlement(trx, { requireWriteAccess: false });

  const scopedBranchIds: string[] | null = query.branchId
    ? [query.branchId]
    : authCtx.allLocationsAccess
      ? null
      : [...authCtx.allowedBranchIds];
  const hasAnyBranchScope = scopedBranchIds === null || scopedBranchIds.length > 0;

  const currencyCode = await getTenantBaseCurrency(trx);
  const [
    tenantRow,
    rawProducts,
    rules,
    settings,
    branchOverrides,
    batches,
    rawCategories,
    rawBarcodes,
    rawUnitConversions,
    taxGroups,
    taxRates,
    customers,
    branches,
    branchMainLogs,
    warehouses,
    registers,
    balances,
    serials,
    intakeLots,
    productBranchAssignments,
    categoryBranchAssignments,
  ] = await Promise.all([
    trx.db
      .selectFrom('tenants')
      .select(['shop_display_name', 'logo_url'])
      .where('id', '=', trx.tenantId)
      .executeTakeFirst(),
    trx.db
      .selectFrom('products')
      .select([
        'id',
        'origin_branch_id',
        'sku',
        'name',
        'category_id',
        'base_uom',
        'price_uom',
        'purchase_cost',
        'selling_price',
        'valuation_method',
        'tracking_mode',
        'allocation_policy',
        'require_batch_selling_price',
        'product_qty_mode',
        'measurement_category',
        'allowed_selling_uoms',
        'qty_decimal_precision',
        'tax_group_id',
        'track_inventory',
        'primary_barcode',
        'sync_version',
        'created_at',
      ])
      .where('tenant_id', '=', trx.tenantId)
      .where('status', '=', 'ACTIVE')
      .execute(),
    trx.db
      .selectFrom('product_pricing_rules')
      .select(['product_id', 'min_selling_price', 'max_discount_pct'])
      .where('tenant_id', '=', trx.tenantId)
      .execute(),
    ensureTenantPricingSettings(trx),
    hasAnyBranchScope
      ? trx.db
          .selectFrom('product_branch_prices')
          .innerJoin('products', (j) =>
            j
              .onRef('product_branch_prices.tenant_id', '=', 'products.tenant_id')
              .onRef('product_branch_prices.product_id', '=', 'products.id'),
          )
          .innerJoin('branches', (j) =>
            j
              .onRef('product_branch_prices.tenant_id', '=', 'branches.tenant_id')
              .onRef('product_branch_prices.branch_id', '=', 'branches.id'),
          )
          .select([
            'product_branch_prices.id',
            'product_branch_prices.tenant_id',
            'product_branch_prices.product_id',
            'products.name as product_name',
            'products.sku as sku',
            'products.selling_price as global_selling_price',
            'product_branch_prices.branch_id',
            'branches.name as branch_name',
            'product_branch_prices.selling_price',
            'product_branch_prices.pricing_method',
            'product_branch_prices.target_percentage',
            'product_branch_prices.rounding_rule',
            'product_branch_prices.min_selling_price',
            'product_branch_prices.max_discount_pct',
            'product_branch_prices.effective_date',
            'product_branch_prices.is_active',
            'product_branch_prices.needs_review',
            'product_branch_prices.review_reason',
            'product_branch_prices.approved_at',
            'product_branch_prices.sync_version',
          ])
          .where('product_branch_prices.tenant_id', '=', trx.tenantId)
          .where('product_branch_prices.is_active', '=', true)
          .$if(scopedBranchIds !== null, (qb) =>
            qb.where('product_branch_prices.branch_id', 'in', scopedBranchIds!),
          )
          .execute()
      : Promise.resolve([]),
    hasAnyBranchScope
      ? trx.db
          .selectFrom('inventory_batches')
          .select([
            'id',
            'product_id',
            'branch_id',
            'warehouse_id',
            'batch_number',
            'internal_barcode',
            'expiry_date',
            'received_date',
            'current_quantity',
            'reserved_quantity',
            'unit_cost',
            'selling_price',
            'min_selling_price',
            'max_discount_pct',
            'batch_pricing_mode',
            'status',
          ])
          .where('tenant_id', '=', trx.tenantId)
          .where('status', '=', 'ACTIVE')
          .$if(scopedBranchIds !== null, (qb) =>
            qb.where('branch_id', 'in', scopedBranchIds!),
          )
          .orderBy('received_date', 'asc')
          .execute()
      : Promise.resolve([]),
    trx.db
      .selectFrom('categories')
      .select(['id', 'origin_branch_id', 'parent_id', 'name', 'status', 'sync_version', 'created_at'])
      .where('tenant_id', '=', trx.tenantId)
      .where('status', '=', 'ACTIVE')
      .orderBy('name', 'asc')
      .execute(),
    trx.db
      .selectFrom('product_barcodes')
      .select([
        'id',
        'product_id',
        'branch_id',
        'barcode',
        'barcode_type',
        'uom_code',
        'is_primary',
        'is_active',
        'stock_intake_lot_id',
        'batch_id',
        'conversion_factor_to_base',
        'price_source_mode',
        'selling_price_override',
      ])
      .where('tenant_id', '=', trx.tenantId)
      .orderBy('is_active', 'desc')
      .orderBy('is_primary', 'desc')
      .execute(),
    trx.db
      .selectFrom('product_unit_conversions')
      .select([
        'id',
        'product_id',
        'uom_code',
        'uom_name',
        'conversion_factor_to_base',
        'selling_price',
        'is_active',
      ])
      .where('tenant_id', '=', trx.tenantId)
      .where('is_active', '=', true)
      .execute(),
    trx.db
      .selectFrom('tax_groups')
      .select(['id', 'code', 'name', 'is_active'])
      .where('tenant_id', '=', trx.tenantId)
      .where('is_active', '=', true)
      .execute(),
    trx.db
      .selectFrom('tax_rates')
      .select(['id', 'tax_group_id', 'code', 'name', 'rate_percentage', 'is_compound', 'priority', 'is_active'])
      .where('tenant_id', '=', trx.tenantId)
      .where('is_active', '=', true)
      .orderBy('priority', 'asc')
      .execute(),
    trx.db
      .selectFrom('customers')
      .select(['id', 'customer_number', 'name', 'phone', 'email', 'status'])
      .where('tenant_id', '=', trx.tenantId)
      .where('status', '=', 'ACTIVE')
      .orderBy('name', 'asc')
      .execute(),
    hasAnyBranchScope
      ? trx.db
          .selectFrom('branches')
          .select(['id', 'code', 'name', 'is_active', 'default_warehouse_id', 'created_at'])
          .where('tenant_id', '=', trx.tenantId)
          .where('is_active', '=', true)
          .$if(scopedBranchIds !== null, (qb) => qb.where('id', 'in', scopedBranchIds!))
          .orderBy('created_at', 'asc')
          .execute()
      : Promise.resolve([]),
    trx.db
      .selectFrom('audit_logs')
      .select(['resource_id', 'action', 'metadata_json'])
      .where('tenant_id', '=', trx.tenantId)
      .where('resource_type', '=', 'BRANCH')
      .orderBy('created_at', 'asc')
      .execute(),
    hasAnyBranchScope
      ? trx.db
          .selectFrom('warehouses')
          .select(['id', 'branch_id', 'code', 'name', 'allow_negative_stock', 'is_active'])
          .where('tenant_id', '=', trx.tenantId)
          .where('is_active', '=', true)
          .$if(scopedBranchIds !== null, (qb) => qb.where('branch_id', 'in', scopedBranchIds!))
          .execute()
      : Promise.resolve([]),
    hasAnyBranchScope
      ? trx.db
          .selectFrom('pos_registers')
          .select(['id', 'branch_id', 'warehouse_id', 'code', 'name', 'is_active'])
          .where('tenant_id', '=', trx.tenantId)
          .where('is_active', '=', true)
          .$if(scopedBranchIds !== null, (qb) => qb.where('branch_id', 'in', scopedBranchIds!))
          .orderBy('code', 'asc')
          .execute()
      : Promise.resolve([]),
    hasAnyBranchScope
      ? trx.db
          .selectFrom('inventory_balances')
          .select(['branch_id', 'warehouse_id', 'product_id', 'qty_on_hand', 'qty_reserved', 'moving_avg_cost'])
          .where('tenant_id', '=', trx.tenantId)
          .$if(scopedBranchIds !== null, (qb) => qb.where('branch_id', 'in', scopedBranchIds!))
          .execute()
      : Promise.resolve([]),
    hasAnyBranchScope
      ? trx.db
          .selectFrom('inventory_serials')
          .select(['id', 'product_id', 'warehouse_id', 'branch_id', 'batch_id', 'serial_number', 'status', 'unit_cost'])
          .where('tenant_id', '=', trx.tenantId)
          .where('status', '=', 'IN_STOCK')
          .$if(scopedBranchIds !== null, (qb) => qb.where('branch_id', 'in', scopedBranchIds!))
          .execute()
      : Promise.resolve([]),
    hasAnyBranchScope
      ? trx.db
          .selectFrom('stock_intake_lots')
          .select([
            'id',
            'product_id',
            'branch_id',
            'warehouse_id',
            'batch_id',
            'intake_code',
            'source_method',
            'received_uom',
            'received_qty',
            'conversion_factor_to_base',
            'base_qty_received',
            'base_qty_remaining',
            'purchase_cost_per_base_uom',
            'selling_price',
            'selling_uom',
            'pricing_mode',
            'is_legacy_aggregate',
            'status',
            'received_at',
          ])
          .where('tenant_id', '=', trx.tenantId)
          .where('status', '=', 'ACTIVE')
          .$if(scopedBranchIds !== null, (qb) => qb.where('branch_id', 'in', scopedBranchIds!))
          .orderBy('received_at', 'asc')
          .execute()
      : Promise.resolve([]),
    hasAnyBranchScope
      ? trx.db
          .selectFrom('product_branch_assignments')
          .select(['product_id', 'branch_id', 'status'])
          .where('tenant_id', '=', trx.tenantId)
          .execute()
      : Promise.resolve([]),
    hasAnyBranchScope
      ? trx.db
          .selectFrom('category_branch_assignments')
          .select(['category_id', 'branch_id', 'status'])
          .where('tenant_id', '=', trx.tenantId)
          .execute()
      : Promise.resolve([]),
  ]);

  const branchCreatedAtById = new Map(
    branches.map((b) => [b.id, new Date(b.created_at).getTime()]),
  );
  const effectiveScopeIds =
    scopedBranchIds !== null ? scopedBranchIds : branches.map((b) => b.id);

  let products = rawProducts;
  let categories = rawCategories;
  if (scopedBranchIds !== null) {
    const pbaByProduct = new Map<string, Array<{ branch_id: string; status: string }>>();
    for (const a of productBranchAssignments) {
      const list = pbaByProduct.get(a.product_id) ?? [];
      list.push(a);
      pbaByProduct.set(a.product_id, list);
    }

    products = rawProducts.filter((p) => {
      const assigns = pbaByProduct.get(p.id) ?? [];
      const activeMatch = assigns.some(
        (a) => scopedBranchIds.includes(a.branch_id) && a.status === 'ACTIVE',
      );
      if (activeMatch) return true;
      if (p.origin_branch_id !== null || assigns.length > 0) return false;
      const pCreated = new Date(p.created_at).getTime();
      return effectiveScopeIds.some((bid) => {
        const bCreated = branchCreatedAtById.get(bid);
        return bCreated !== undefined && pCreated >= bCreated;
      });
    });

    const cbaByCategory = new Map<string, Array<{ branch_id: string; status: string }>>();
    for (const a of categoryBranchAssignments) {
      const list = cbaByCategory.get(a.category_id) ?? [];
      list.push(a);
      cbaByCategory.set(a.category_id, list);
    }

    categories = rawCategories.filter((c) => {
      const assigns = cbaByCategory.get(c.id) ?? [];
      const activeMatch = assigns.some(
        (a) => scopedBranchIds.includes(a.branch_id) && a.status === 'ACTIVE',
      );
      if (activeMatch) return true;
      if (c.origin_branch_id !== null || assigns.length > 0) return false;
      const cCreated = new Date(c.created_at).getTime();
      return effectiveScopeIds.some((bid) => {
        const bCreated = branchCreatedAtById.get(bid);
        return bCreated !== undefined && cCreated >= bCreated;
      });
    });
  }

  const visibleProductIds = new Set(products.map((p) => p.id));
  const barcodes = rawBarcodes.filter(
    (bc) =>
      visibleProductIds.has(bc.product_id) &&
      (scopedBranchIds === null ||
        !bc.branch_id ||
        scopedBranchIds.includes(bc.branch_id)),
  );
  const unitConversions = rawUnitConversions.filter((u) =>
    visibleProductIds.has(u.product_id),
  );

  let mainBranchId: string | null = branches[0]?.id ?? null;
  const branchContactById = new Map<
    string,
    { address: string | null; phone: string | null; city: string | null; email: string | null }
  >();
  for (const log of branchMainLogs) {
    if (!log.resource_id) continue;
    const meta =
      log.metadata_json && typeof log.metadata_json === 'object'
        ? (log.metadata_json as Record<string, unknown>)
        : {};
    if (log.action === 'ORG_BRANCH_SET_MAIN' || meta.isMainBranch === true) {
      if (branches.some((b) => b.id === log.resource_id)) {
        mainBranchId = log.resource_id;
      }
    }
    const contact = branchContactById.get(log.resource_id) ?? {
      address: null,
      phone: null,
      city: null,
      email: null,
    };
    if ('address' in meta) {
      contact.address = typeof meta.address === 'string' && meta.address.trim() ? meta.address.trim() : null;
    }
    if ('phone' in meta) {
      contact.phone = typeof meta.phone === 'string' && meta.phone.trim() ? meta.phone.trim() : null;
    }
    if ('city' in meta) {
      contact.city = typeof meta.city === 'string' && meta.city.trim() ? meta.city.trim() : null;
    }
    if ('email' in meta) {
      contact.email = typeof meta.email === 'string' && meta.email.trim() ? meta.email.trim() : null;
    }
    branchContactById.set(log.resource_id, contact);
  }

  const ruleMap = new Map(rules.map((r) => [r.product_id, r]));
  const defaultMaxDisc = formatPct2(settings.default_max_discount_pct, '20.00');

  return {
    tenantId: trx.tenantId,
    branchId: query.branchId ?? null,
    currencyCode,
    syncedAt: new Date().toISOString(),
    branding: {
      shopDisplayName: tenantRow?.shop_display_name ?? null,
      logoUrl: tenantRow?.logo_url ?? null,
    },
    policies: {
      batchPricingFallbackPolicy: ((settings.batch_pricing_fallback_policy as string | undefined) ??
        'ALLOW_PRODUCT_FALLBACK') as BatchPricingFallbackPolicy,
      defaultBatchAllocationPolicy: ((settings.default_batch_allocation_policy as string | undefined) ??
        'FEFO') as BatchAllocationPolicy,
    },
    globalPrices: products.map((p) => {
      const rule = ruleMap.get(p.id);
      const rawPolicy = String(p.allocation_policy ?? 'FEFO');
      const rawAllowed = p.allowed_selling_uoms;
      const allowedSellingUoms = Array.isArray(rawAllowed)
        ? rawAllowed.map((u) => String(u).trim().toUpperCase()).filter(Boolean)
        : [p.base_uom.toUpperCase()];
      return {
        productId: p.id,
        sku: p.sku,
        name: p.name,
        categoryId: p.category_id ?? null,
        baseUom: p.base_uom,
        priceUom: (p.price_uom ?? p.base_uom).toUpperCase(),
        purchaseCost: Money.fromDecimalString(
          String(p.purchase_cost ?? '0'),
          currencyCode,
        ).toDecimalString(),
        sellingPrice: Money.fromDecimalString(
          String(p.selling_price),
          currencyCode,
        ).toDecimalString(),
        minSellingPrice: rule?.min_selling_price
          ? Money.fromDecimalString(
              String(rule.min_selling_price),
              currencyCode,
            ).toDecimalString()
          : null,
        maxDiscountPct:
          rule?.max_discount_pct !== null && rule?.max_discount_pct !== undefined
            ? formatPct2(rule.max_discount_pct)
            : defaultMaxDisc,
        valuationMethod: (p.valuation_method ?? 'MOVING_AVG') as ValuationMethod,
        trackingMode: (p.tracking_mode ?? 'NONE') as TrackingMode,
        allocationPolicy: (rawPolicy === 'FIFO' ? 'FIFO' : 'FEFO') as BatchAllocationPolicy,
        requireBatchSellingPrice: Boolean(p.require_batch_selling_price ?? false),
        productQtyMode: (p.product_qty_mode ?? 'STANDARD') as ProductQtyMode,
        measurementCategory: (p.measurement_category ?? null) as MeasurementCategory | null,
        allowedSellingUoms: allowedSellingUoms.length > 0 ? allowedSellingUoms : [p.base_uom.toUpperCase()],
        qtyDecimalPrecision: Number(p.qty_decimal_precision ?? 0),
        taxGroupId: p.tax_group_id ?? null,
        trackInventory: Boolean(p.track_inventory),
        primaryBarcode: p.primary_barcode ?? null,
        syncVersion: Number(p.sync_version),
      };
    }),
    branchOverrides: branchOverrides.map((r) => ({
      id: r.id,
      tenantId: r.tenant_id,
      productId: r.product_id,
      productName: r.product_name,
      sku: r.sku,
      branchId: r.branch_id,
      branchName: r.branch_name,
      globalSellingPrice: Money.fromDecimalString(
        String(r.global_selling_price),
        currencyCode,
      ).toDecimalString(),
      sellingPrice: Money.fromDecimalString(
        String(r.selling_price),
        currencyCode,
      ).toDecimalString(),
      pricingMethod: r.pricing_method as PricingMethodType,
      targetPercentage:
        r.target_percentage !== null && r.target_percentage !== undefined
          ? formatPct2(r.target_percentage)
          : null,
      roundingRule: r.rounding_rule as PricingRoundingRuleType,
      minSellingPrice: r.min_selling_price
        ? Money.fromDecimalString(
            String(r.min_selling_price),
            currencyCode,
          ).toDecimalString()
        : null,
      maxDiscountPct:
        r.max_discount_pct !== null && r.max_discount_pct !== undefined
          ? formatPct2(r.max_discount_pct)
          : defaultMaxDisc,
      effectiveDate: formatDateOnly(r.effective_date),
      isActive: Boolean(r.is_active),
      needsReview: Boolean(r.needs_review),
      reviewReason: r.review_reason,
      approvedAt: r.approved_at ? new Date(r.approved_at).toISOString() : null,
      syncVersion: Number(r.sync_version),
    })),
    batches: batches.map((b) => {
      const avail = Quantity.fromDecimalString(String(b.current_quantity)).subtract(
        Quantity.fromDecimalString(String(b.reserved_quantity ?? '0.000000')),
      );
      return {
        batchId: b.id,
        productId: b.product_id,
        branchId: b.branch_id ?? null,
        warehouseId: b.warehouse_id,
        batchNumber: b.batch_number,
        internalBarcode: b.internal_barcode ?? null,
        expiryDate: b.expiry_date ? formatDateOnly(b.expiry_date) : null,
        receivedDate: formatDateOnly(b.received_date),
        availableQuantity: (avail.isNegative() ? Quantity.zero() : avail).toDecimalString(),
        unitCost: Money.fromDecimalString(String(b.unit_cost), currencyCode).toDecimalString(),
        sellingPrice:
          b.selling_price != null
            ? Money.fromDecimalString(String(b.selling_price), currencyCode).toDecimalString()
            : null,
        minSellingPrice:
          b.min_selling_price != null
            ? Money.fromDecimalString(String(b.min_selling_price), currencyCode).toDecimalString()
            : null,
        maxDiscountPct:
          b.max_discount_pct !== null && b.max_discount_pct !== undefined
            ? formatPct2(b.max_discount_pct)
            : null,
        batchPricingMode: (b.batch_pricing_mode ?? 'EXPLICIT') as BatchPricingMode,
        status: b.status as BatchStatus,
      };
    }),
    categories: categories.map((c) => ({
      id: c.id,
      parentId: c.parent_id ?? null,
      name: c.name,
      status: c.status,
      syncVersion: Number(c.sync_version),
    })),
    barcodes: barcodes.map((bc) => ({
      id: bc.id,
      productId: bc.product_id,
      barcode: bc.barcode,
      barcodeType: bc.barcode_type,
      uomCode: bc.uom_code,
      isPrimary: Boolean(bc.is_primary),
      isActive: Boolean(bc.is_active),
      stockIntakeLotId: bc.stock_intake_lot_id ?? null,
      batchId: bc.batch_id ?? null,
      conversionFactorToBase:
        bc.conversion_factor_to_base != null
          ? Quantity.fromDecimalString(String(bc.conversion_factor_to_base)).toDecimalString()
          : null,
      priceSourceMode: (bc.price_source_mode ?? 'INHERIT') as
        | 'INHERIT'
        | 'INTAKE_SPECIFIC'
        | 'BATCH_SPECIFIC'
        | 'PACKAGE_EXPLICIT',
      sellingPriceOverride:
        bc.selling_price_override != null
          ? Money.fromDecimalString(String(bc.selling_price_override), currencyCode).toDecimalString()
          : null,
    })),
    unitConversions: unitConversions.map((u) => ({
      id: u.id,
      productId: u.product_id,
      uomCode: u.uom_code,
      uomName: u.uom_name,
      conversionFactorToBase: Quantity.fromDecimalString(
        String(u.conversion_factor_to_base),
      ).toDecimalString(),
      sellingPrice:
        u.selling_price != null
          ? Money.fromDecimalString(String(u.selling_price), currencyCode).toDecimalString()
          : null,
      isActive: Boolean(u.is_active),
    })),
    taxGroups: taxGroups.map((tg) => ({
      id: tg.id,
      code: tg.code,
      name: tg.name,
      isActive: Boolean(tg.is_active),
    })),
    taxRates: taxRates.map((tr) => ({
      id: tr.id,
      taxGroupId: tr.tax_group_id,
      code: tr.code,
      name: tr.name,
      ratePercentage: String(tr.rate_percentage),
      isCompound: Boolean(tr.is_compound),
      priority: Number(tr.priority),
      isActive: Boolean(tr.is_active),
    })),
    customers: customers.map((cu) => ({
      id: cu.id,
      customerNumber: cu.customer_number,
      name: cu.name,
      phone: cu.phone ?? null,
      email: cu.email ?? null,
      status: cu.status,
    })),
    branches: branches.map((b) => {
      const contact = branchContactById.get(b.id);
      return {
        id: b.id,
        code: b.code,
        name: b.name,
        isMainBranch: b.id === mainBranchId,
        isActive: Boolean(b.is_active),
        defaultWarehouseId: b.default_warehouse_id ?? null,
        address: contact?.address ?? null,
        phone: contact?.phone ?? null,
        city: contact?.city ?? null,
        email: contact?.email ?? null,
      };
    }),
    warehouses: warehouses.map((w) => ({
      id: w.id,
      branchId: w.branch_id ?? null,
      code: w.code,
      name: w.name,
      allowNegativeStock: Boolean(w.allow_negative_stock),
      isActive: Boolean(w.is_active),
    })),
    registers: registers.map((r) => ({
      id: r.id,
      branchId: r.branch_id,
      warehouseId: r.warehouse_id,
      code: r.code,
      name: r.name,
      isActive: Boolean(r.is_active),
    })),
    balances: balances.map((bal) => {
      const onHand = Quantity.fromDecimalString(String(bal.qty_on_hand || '0'));
      const reserved = Quantity.fromDecimalString(String(bal.qty_reserved || '0'));
      const avail = onHand.subtract(reserved);
      return {
        branchId: bal.branch_id,
        warehouseId: bal.warehouse_id,
        productId: bal.product_id,
        qtyOnHand: onHand.toDecimalString(),
        qtyReserved: reserved.toDecimalString(),
        availableQty: (avail.isNegative() ? Quantity.zero() : avail).toDecimalString(),
        movingAvgCost: Money.fromDecimalString(
          String(bal.moving_avg_cost || '0'),
          currencyCode,
        ).toDecimalString(),
      };
    }),
    serials: serials.map((s) => ({
      id: s.id,
      productId: s.product_id,
      warehouseId: s.warehouse_id,
      branchId: s.branch_id,
      batchId: s.batch_id ?? null,
      serialNumber: s.serial_number,
      status: s.status,
      unitCost: Money.fromDecimalString(String(s.unit_cost || '0'), currencyCode).toDecimalString(),
    })),
    intakeLots: intakeLots.map((lot) => ({
      id: lot.id,
      productId: lot.product_id,
      branchId: lot.branch_id,
      warehouseId: lot.warehouse_id,
      batchId: lot.batch_id ?? null,
      intakeCode: lot.intake_code,
      sourceMethod: lot.source_method,
      receivedUom: lot.received_uom,
      receivedQty: Quantity.fromDecimalString(
        String(lot.received_qty || lot.base_qty_received || '0.000000'),
      ).toDecimalString(),
      conversionFactorToBase: Quantity.fromDecimalString(
        String(lot.conversion_factor_to_base || '1.000000'),
      ).toDecimalString(),
      baseQtyReceived: Quantity.fromDecimalString(
        String(lot.base_qty_received || '0.000000'),
      ).toDecimalString(),
      baseQtyRemaining: Quantity.fromDecimalString(
        String(lot.base_qty_remaining || '0.000000'),
      ).toDecimalString(),
      purchaseCostPerBaseUom: Money.fromDecimalString(
        String(lot.purchase_cost_per_base_uom || '0'),
        currencyCode,
      ).toDecimalString(),
      sellingPrice:
        lot.selling_price != null
          ? Money.fromDecimalString(String(lot.selling_price), currencyCode).toDecimalString()
          : null,
      sellingUom: lot.selling_uom,
      pricingMode: lot.pricing_mode as 'INHERIT_PRODUCT' | 'INHERIT_BRANCH' | 'INTAKE_SPECIFIC',
      status: lot.status as 'ACTIVE' | 'DEPLETED' | 'INACTIVE' | 'REVERSED',
      isLegacyAggregate: Boolean(lot.is_legacy_aggregate),
      receivedAt: new Date(lot.received_at).toISOString(),
    })),
    deviceAuthorization: {
      actorUserId: authCtx.userId,
      allLocationsAccess: authCtx.allLocationsAccess,
      allowedBranchIds: [...authCtx.allowedBranchIds],
      roleCodes: [...authCtx.roleCodes],
      permissions: [...authCtx.permissions],
      offlineAuthTtlHours: 24,
    },
  };
}

/**
 * Computes Smart Stock Receiving pricing comparison metrics after GRN receipt without mutating
 * the active POS selling price; returns live recommendation row and optional PENDING suggestion ID.
 */
export async function buildGrnSmartPricingRecommendation(
  trx: TenantTransactionContext,
  params: {
    readonly productId: string;
    readonly sku: string;
    readonly productName: string;
    readonly baseUom: string;
    readonly existingSellingPrice: string;
    readonly oldPurchaseCost: string;
    readonly incomingPurchaseCost: string;
    readonly updatedMovingAvgCost: string;
    readonly marketPrice?: string | null;
    readonly marketPriceSource?: string | null;
    readonly branchId: string;
    readonly batchId?: string | null;
    readonly suggestion?: PriceSuggestionResponse | null;
  },
) {
  const currencyCode = await getTenantBaseCurrency(trx);
  const rule = await resolveEffectiveRuleForProduct(trx, params.productId);
  const effectiveBasisCostStr =
    rule.costBasis === 'LAST_PURCHASE_COST'
      ? Money.fromDecimalString(params.incomingPurchaseCost, currencyCode).toDecimalString()
      : Money.fromDecimalString(params.updatedMovingAvgCost, currencyCode).toDecimalString();

  let recommendedPriceStr = params.suggestion?.suggestedSellingPrice ?? '';
  if (!recommendedPriceStr) {
    const calc = calculateSuggestedSellingPrice({
      cost: effectiveBasisCostStr,
      currencyCode,
      pricingMethod: rule.pricingMethod,
      targetPercentage: rule.targetPercentage,
      roundingRule: rule.roundingRule,
      minSellingPrice: rule.minSellingPrice,
    });
    recommendedPriceStr = calc.suggestedPrice;
  }

  const expectedMarginPct = computeActualMarginPct({
    cost: effectiveBasisCostStr,
    sellingPrice: recommendedPriceStr,
    currencyCode,
  });
  const expectedProfitPerUnit = Money.fromDecimalString(
    recommendedPriceStr,
    currencyCode,
  )
    .subtract(Money.fromDecimalString(effectiveBasisCostStr, currencyCode))
    .toDecimalString();

  return {
    productId: params.productId,
    sku: params.sku,
    productName: params.productName,
    baseUom: params.baseUom,
    suggestionId: params.suggestion?.id ?? null,
    existingSellingPrice: Money.fromDecimalString(
      params.existingSellingPrice,
      currencyCode,
    ).toDecimalString(),
    incomingPurchaseCost: Money.fromDecimalString(
      params.incomingPurchaseCost,
      currencyCode,
    ).toDecimalString(),
    updatedMovingAvgCost: Money.fromDecimalString(
      params.updatedMovingAvgCost,
      currencyCode,
    ).toDecimalString(),
    marketPrice:
      params.marketPrice != null
        ? Money.fromDecimalString(params.marketPrice, currencyCode).toDecimalString()
        : params.suggestion?.marketPrice ?? null,
    marketPriceSource:
      params.marketPriceSource ?? params.suggestion?.marketPriceSource ?? null,
    recommendedSellingPrice: recommendedPriceStr,
    expectedMarginPct,
    expectedProfitPerUnit,
    targetPercentage: formatPct2(rule.targetPercentage),
    pricingMethod: rule.pricingMethod,
    scope: (params.batchId ? 'BATCH' : 'GLOBAL') as PricingScope,
    batchId: params.batchId ?? null,
  };
}

/**
 * Queries optional online market reference metadata with a strict timeout and
 * gracefully falls back to offline/manual entry when unavailable.
 */
export async function lookupMarketPriceReference(
  trx: TenantTransactionContext,
  query: MarketPriceLookupQuery,
): Promise<MarketPriceLookupResponse> {
  await assertAuthorized(trx, { permission: 'cat:pricing:read' });
  const currencyCode = (await getTenantBaseCurrency(trx)) as CurrencyCode;

  let barcode = query.barcode?.trim() || '';
  let searchName = query.query?.trim() || '';

  if (query.productId) {
    const prod = await trx.db
      .selectFrom('products')
      .select(['name', 'primary_barcode', 'selling_price'])
      .where('tenant_id', '=', trx.tenantId)
      .where('id', '=', query.productId)
      .executeTakeFirst();
    if (prod) {
      if (!searchName) searchName = prod.name;
      if (!barcode && prod.primary_barcode) barcode = prod.primary_barcode;
    }
  }

  // Try OpenFoodFacts lookup when barcode resembles a standard EAN/UPC (8-14 digits)
  if (/^\d{8,14}$/.test(barcode)) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 3000);
    try {
      const res = await fetch(
        `https://world.openfoodfacts.org/api/v0/product/${encodeURIComponent(barcode)}.json`,
        { signal: controller.signal },
      );
      clearTimeout(timer);
      if (res.ok) {
        const json = (await res.json()) as {
          status?: number;
          product?: { product_name?: string; brands?: string };
        };
        if (json.status === 1 && json.product?.product_name) {
          return {
            available: true,
            suggestedMarketPrice: null,
            currencyCode,
            source: 'OPENFOODFACTS_CATALOG',
            externalReferenceName: [json.product.brands, json.product.product_name]
              .filter(Boolean)
              .join(' - '),
            message:
              'External product matched; no retail price feed in catalog—enter observed market price manually.',
          };
        }
      }
    } catch {
      clearTimeout(timer);
      return {
        available: false,
        suggestedMarketPrice: null,
        currencyCode,
        source: 'MANUAL_OFFLINE',
        externalReferenceName: searchName || null,
        message: 'Online market lookup timed out or offline. Enter market price manually.',
      };
    }
  }

  return {
    available: false,
    suggestedMarketPrice: null,
    currencyCode,
    source: 'MANUAL_ENTRY',
    externalReferenceName: searchName || null,
    message:
      'Enter current competitor or market retail price manually to compare against recommended margin.',
  };
}
