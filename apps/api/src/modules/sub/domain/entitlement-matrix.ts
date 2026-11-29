import type {
  SubscriptionBillingCycle,
  SubscriptionPricingQuoteResponse,
  SubscriptionStatus,
} from '@nexstock/contracts';
import { Money } from '@nexstock/domain-core';
import { AppError } from '../../shared/index.js';

export type SubscriptionFeatureMap = Readonly<Record<string, boolean>>;

/**
 * Canonical Feature Entitlement Matrix per plan tier.
 * Used as authoritative baseline + fallback alongside `subscription_plans.features_json`,
 * tenant-level grandfathering snapshots (`locked_features_json`), and `custom_features_json`.
 *
 * V1 Commercial Plans:
 * - STARTER: Online POS, Cash checkout, Core Inventory, Purchasing, Manual Waste Log, Expenses Core, Basic Reports & CSV/PDF
 * - GROWTH: + Card/Bank/Split POS, Batch/Expiry & FEFO, Smart Pricing, Transfers, Advanced UoM, Advanced Returns, Full Credit, PWA Offline POS, Excel Exports
 * - SCALE: + Multi-Branch Comparison, Desktop Offline POS, Serial Tracking, Credit Interest/Write-off, Multi-Currency FX, Custom Roles & Advanced Permissions
 * - ENTERPRISE: + Custom Quotas/Capabilities, Extended Audit Retention, Access Policies
 * - HRM stays V2-only (`hrm: false` on all V1 plans unless explicitly unlocked via Platform Admin or `NEXSTOCK_ENABLE_V2_HRM=true`).
 */
export const STARTER_DEFAULT_FEATURES: SubscriptionFeatureMap = {
  onlinePos: true,
  posSales: true,
  posPaymentCash: true,
  posPaymentCard: false,
  posPaymentBankTransfer: false,
  posPaymentSplit: false,
  onlineInventory: true,
  inventoryCore: true,
  basicStockMovementHistory: true,
  fifoMacCosting: true,
  basicStockAdjustments: true,
  stockTransfers: false,
  batchTracking: false,
  expiryTracking: false,
  fefoFifoAllocation: false,
  serialTracking: false,
  wasteLogManual: true,
  smartPricing: false,
  advancedPricingGovernance: false,
  purchasingCore: true,
  advancedPurchasing: false,
  basicCustomerDirectory: true,
  basicCustomerCredit: true,
  advancedCustomerCredit: false,
  creditAdvancedFeesWriteoff: false,
  customerAnalytics: false,
  expensesCore: true,
  barcodeBasic: true,
  barcodeFull: false,
  advancedUom: false,
  advancedVariableQty: false,
  advancedPos: false,
  advancedReturns: false,
  multiBranchManagement: false,
  advancedMultiBranch: false,
  multiBranchComparison: false,
  multiCurrency: false,
  desktopOfflinePos: false,
  mobileOfflinePos: false,
  offlineInventory: false,
  basicReports: true,
  advancedReports: false,
  basicCsvExport: true,
  basicPdfExport: true,
  excelExport: false,
  advancedExport: false,
  basicAlerts: true,
  customRoles: false,
  advancedPermissions: false,
  customInventoryFeatures: false,
  customPosCapabilities: false,
  customPurchaseWorkflows: false,
  customReports: false,
  customReportExport: false,
  auditRetentionExtended: false,
  advancedAccessPolicies: false,
  apiAccess: false,
  hrm: false,
};

export const GROWTH_DEFAULT_FEATURES: SubscriptionFeatureMap = {
  ...STARTER_DEFAULT_FEATURES,
  posPaymentCard: true,
  posPaymentBankTransfer: true,
  posPaymentSplit: true,
  stockTransfers: true,
  batchTracking: true,
  expiryTracking: true,
  fefoFifoAllocation: true,
  smartPricing: true,
  advancedPurchasing: true,
  advancedCustomerCredit: true,
  customerAnalytics: true,
  barcodeFull: true,
  advancedUom: true,
  advancedVariableQty: true,
  advancedPos: true,
  advancedReturns: true,
  multiBranchManagement: true,
  mobileOfflinePos: true,
  offlineInventory: true,
  advancedReports: true,
  excelExport: true,
  advancedExport: true,
};

export const SCALE_DEFAULT_FEATURES: SubscriptionFeatureMap = {
  ...GROWTH_DEFAULT_FEATURES,
  serialTracking: true,
  advancedPricingGovernance: true,
  creditAdvancedFeesWriteoff: true,
  advancedMultiBranch: true,
  multiBranchComparison: true,
  multiCurrency: true,
  desktopOfflinePos: true,
  customRoles: true,
  advancedPermissions: true,
};

export const PROFESSIONAL_DEFAULT_FEATURES: SubscriptionFeatureMap = {
  ...SCALE_DEFAULT_FEATURES,
};

export const ENTERPRISE_DEFAULT_FEATURES: SubscriptionFeatureMap = {
  ...SCALE_DEFAULT_FEATURES,
  customInventoryFeatures: true,
  customPosCapabilities: true,
  customPurchaseWorkflows: true,
  customReports: true,
  customReportExport: true,
  auditRetentionExtended: true,
  advancedAccessPolicies: true,
  apiAccess: true,
  hrm: false,
};

export const FEATURE_MIN_PLAN_MAP: Readonly<Record<string, 'STARTER' | 'GROWTH' | 'SCALE' | 'ENTERPRISE'>> = {
  // Starter
  onlinePos: 'STARTER',
  posSales: 'STARTER',
  posPaymentCash: 'STARTER',
  onlineInventory: 'STARTER',
  inventoryCore: 'STARTER',
  basicStockMovementHistory: 'STARTER',
  fifoMacCosting: 'STARTER',
  basicStockAdjustments: 'STARTER',
  wasteLogManual: 'STARTER',
  purchasingCore: 'STARTER',
  basicCustomerDirectory: 'STARTER',
  basicCustomerCredit: 'STARTER',
  expensesCore: 'STARTER',
  barcodeBasic: 'STARTER',
  basicReports: 'STARTER',
  basicCsvExport: 'STARTER',
  basicPdfExport: 'STARTER',
  basicAlerts: 'STARTER',
  // Growth
  posPaymentCard: 'GROWTH',
  posPaymentBankTransfer: 'GROWTH',
  posPaymentSplit: 'GROWTH',
  stockTransfers: 'GROWTH',
  batchTracking: 'GROWTH',
  expiryTracking: 'GROWTH',
  fefoFifoAllocation: 'GROWTH',
  smartPricing: 'GROWTH',
  advancedPurchasing: 'GROWTH',
  advancedCustomerCredit: 'GROWTH',
  customerAnalytics: 'GROWTH',
  barcodeFull: 'GROWTH',
  advancedUom: 'GROWTH',
  advancedVariableQty: 'GROWTH',
  advancedPos: 'GROWTH',
  advancedReturns: 'GROWTH',
  multiBranchManagement: 'GROWTH',
  mobileOfflinePos: 'GROWTH',
  offlineInventory: 'GROWTH',
  advancedReports: 'GROWTH',
  excelExport: 'GROWTH',
  advancedExport: 'GROWTH',
  // Scale
  serialTracking: 'SCALE',
  advancedPricingGovernance: 'SCALE',
  creditAdvancedFeesWriteoff: 'SCALE',
  advancedMultiBranch: 'SCALE',
  multiBranchComparison: 'SCALE',
  multiCurrency: 'SCALE',
  desktopOfflinePos: 'SCALE',
  customRoles: 'SCALE',
  advancedPermissions: 'SCALE',
  // Enterprise
  customInventoryFeatures: 'ENTERPRISE',
  customPosCapabilities: 'ENTERPRISE',
  customPurchaseWorkflows: 'ENTERPRISE',
  customReports: 'ENTERPRISE',
  customReportExport: 'ENTERPRISE',
  auditRetentionExtended: 'ENTERPRISE',
  advancedAccessPolicies: 'ENTERPRISE',
  apiAccess: 'ENTERPRISE',
};

export function getDefaultFeaturesForPlan(planCode: string): SubscriptionFeatureMap {
  const code = planCode.trim().toUpperCase();
  if (code === 'ENTERPRISE') return ENTERPRISE_DEFAULT_FEATURES;
  if (code === 'SCALE') return SCALE_DEFAULT_FEATURES;
  if (code === 'PROFESSIONAL') return PROFESSIONAL_DEFAULT_FEATURES;
  if (code === 'GROWTH') return GROWTH_DEFAULT_FEATURES;
  return STARTER_DEFAULT_FEATURES;
}

function parseJsonBooleanRecord(raw: unknown): Record<string, boolean> {
  let obj: unknown = raw;
  if (typeof raw === 'string') {
    try {
      obj = JSON.parse(raw);
    } catch {
      obj = null;
    }
  }
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) {
    return {};
  }
  const out: Record<string, boolean> = {};
  for (const [k, v] of Object.entries(obj as Record<string, unknown>)) {
    if (typeof v === 'boolean') {
      out[k] = v;
    }
  }
  return out;
}

export function mergePlanAndCustomFeatures(params: {
  readonly planCode: string;
  readonly rawPlanFeaturesJson?: unknown;
  readonly rawLockedFeaturesJson?: unknown;
  readonly rawCustomFeaturesJson?: unknown;
}): SubscriptionFeatureMap {
  const defaults = getDefaultFeaturesForPlan(params.planCode);
  const planFlags = parseJsonBooleanRecord(params.rawPlanFeaturesJson);
  const lockedFlags = parseJsonBooleanRecord(params.rawLockedFeaturesJson);
  const customFlags = parseJsonBooleanRecord(params.rawCustomFeaturesJson);
  return {
    ...defaults,
    ...planFlags,
    ...lockedFlags,
    ...customFlags,
  };
}

export const PLAN_RANK_ORDER: Readonly<Record<string, number>> = {
  STARTER: 1,
  GROWTH: 2,
  PROFESSIONAL: 2,
  SCALE: 3,
  ENTERPRISE: 4,
};

/**
 * Valid explicit lifecycle state transitions.
 */
export const VALID_SUBSCRIPTION_TRANSITIONS: Readonly<
  Record<SubscriptionStatus, ReadonlySet<SubscriptionStatus>>
> = {
  TRIALING: new Set([
    'TRIALING',
    'ACTIVE',
    'PENDING_PAYMENT',
    'PAYMENT_VERIFICATION_REQUIRED',
    'EXPIRED',
    'GRACE_PERIOD',
    'READ_ONLY',
    'PAST_DUE',
    'SUSPENDED',
    'CANCELLED',
  ]),
  ACTIVE: new Set([
    'ACTIVE',
    'PENDING_PAYMENT',
    'PAYMENT_VERIFICATION_REQUIRED',
    'RENEWAL_DUE',
    'GRACE_PERIOD',
    'EXPIRED',
    'READ_ONLY',
    'PAST_DUE',
    'SUSPENDED',
    'CANCELLED',
  ]),
  PENDING_PAYMENT: new Set([
    'PENDING_PAYMENT',
    'PAYMENT_VERIFICATION_REQUIRED',
    'ACTIVE',
    'RENEWAL_DUE',
    'GRACE_PERIOD',
    'EXPIRED',
    'READ_ONLY',
    'PAST_DUE',
    'SUSPENDED',
    'CANCELLED',
  ]),
  PAYMENT_VERIFICATION_REQUIRED: new Set([
    'PAYMENT_VERIFICATION_REQUIRED',
    'ACTIVE',
    'PENDING_PAYMENT',
    'GRACE_PERIOD',
    'EXPIRED',
    'READ_ONLY',
    'PAST_DUE',
    'SUSPENDED',
    'CANCELLED',
  ]),
  RENEWAL_DUE: new Set([
    'RENEWAL_DUE',
    'PENDING_PAYMENT',
    'PAYMENT_VERIFICATION_REQUIRED',
    'ACTIVE',
    'GRACE_PERIOD',
    'EXPIRED',
    'READ_ONLY',
    'PAST_DUE',
    'SUSPENDED',
    'CANCELLED',
  ]),
  GRACE_PERIOD: new Set([
    'GRACE_PERIOD',
    'PENDING_PAYMENT',
    'PAYMENT_VERIFICATION_REQUIRED',
    'ACTIVE',
    'EXPIRED',
    'READ_ONLY',
    'PAST_DUE',
    'SUSPENDED',
    'CANCELLED',
  ]),
  EXPIRED: new Set([
    'EXPIRED',
    'GRACE_PERIOD',
    'READ_ONLY',
    'PENDING_PAYMENT',
    'PAYMENT_VERIFICATION_REQUIRED',
    'ACTIVE',
    'SUSPENDED',
    'CANCELLED',
  ]),
  READ_ONLY: new Set([
    'READ_ONLY',
    'PENDING_PAYMENT',
    'PAYMENT_VERIFICATION_REQUIRED',
    'ACTIVE',
    'SUSPENDED',
    'CANCELLED',
  ]),
  PAST_DUE: new Set([
    'PAST_DUE',
    'ACTIVE',
    'GRACE_PERIOD',
    'EXPIRED',
    'READ_ONLY',
    'PENDING_PAYMENT',
    'PAYMENT_VERIFICATION_REQUIRED',
    'SUSPENDED',
    'CANCELLED',
  ]),
  SUSPENDED: new Set(['SUSPENDED', 'ACTIVE', 'TRIALING', 'PAST_DUE', 'CANCELLED']),
  CANCELLED: new Set(['CANCELLED', 'ACTIVE', 'PENDING_PAYMENT']),
};

export function assertValidLifecycleTransition(
  fromStatus: SubscriptionStatus,
  toStatus: SubscriptionStatus,
): void {
  const allowed = VALID_SUBSCRIPTION_TRANSITIONS[fromStatus];
  if (!allowed || !allowed.has(toStatus)) {
    throw new AppError({
      statusCode: 409,
      errorCode: 'SUB_INVALID_LIFECYCLE_TRANSITION',
      title: 'Invalid Subscription Lifecycle Transition',
      detail: `Subscription cannot transition directly from "${fromStatus}" to "${toStatus}".`,
    });
  }
}

export function divideAndRoundHalfUpBigInt(
  numerator: bigint,
  denominator: bigint,
): bigint {
  if (denominator <= 0n) {
    throw new Error('Denominator must be strictly positive.');
  }
  if (numerator === 0n) return 0n;
  const half = denominator / 2n;
  return (numerator + half) / denominator;
}

/**
 * Deterministic Fixed-Point Subscription Pricing & Proration Calculator (0 floating point).
 * Supports Monthly/Annual billing (15% default annual discount), regional currencies (LKR/USD),
 * hybrid extra branch pricing, remaining-days branch proration, and upgrade unused-period credit.
 */
export function calculateSubscriptionQuote(params: {
  readonly planCode: string;
  readonly planName: string;
  readonly currencyCode: string;
  readonly isCustomPricing: boolean;
  readonly monthlyPriceAmount: string;
  readonly annualDiscountPct: string;
  readonly additionalBranchMonthlyFee: string | null;
  readonly billingCycle: SubscriptionBillingCycle;
  readonly additionalBranchCount?: number | undefined;
  readonly prorateBranchDaysRemaining?: number | undefined;
  readonly prorateCycleTotalDays?: number | undefined;
  readonly customMonthlyPriceOverride?: string | null | undefined;
  readonly creditAppliedAmount?: string | null | undefined;
}): SubscriptionPricingQuoteResponse {
  const currency = params.currencyCode.trim().toUpperCase();
  const baseStr =
    params.customMonthlyPriceOverride ?? params.monthlyPriceAmount;
  const monthlyMoney = Money.fromDecimalString(baseStr, currency);
  const monthlyMicro = monthlyMoney.toMinorUnits(); // scale 4 fixed-point bigint

  const cycleMonths = params.billingCycle === 'ANNUAL' ? 12n : 1n;
  const planGrossMicro = monthlyMicro * cycleMonths;

  let annualDiscountMicro = 0n;
  if (params.billingCycle === 'ANNUAL') {
    const pctBasisPoints = BigInt(
      Math.round((Number.parseFloat(params.annualDiscountPct || '0') || 0) * 100),
    );
    annualDiscountMicro = divideAndRoundHalfUpBigInt(
      planGrossMicro * pctBasisPoints,
      10000n,
    );
  }
  const planNetMicro = planGrossMicro - annualDiscountMicro;

  const extraCount = BigInt(Math.max(0, params.additionalBranchCount ?? 0));
  const extraMonthlyMoney = params.additionalBranchMonthlyFee
    ? Money.fromDecimalString(params.additionalBranchMonthlyFee, currency)
    : Money.zero(currency);
  const extraMonthlyTotalMicro = extraMonthlyMoney.toMinorUnits() * extraCount;
  const extraFullCycleMicro = extraMonthlyTotalMicro * cycleMonths;

  let proratedBranchMicro = extraFullCycleMicro;
  if (
    params.prorateBranchDaysRemaining !== undefined &&
    params.prorateCycleTotalDays !== undefined &&
    params.prorateCycleTotalDays > 0 &&
    extraCount > 0n
  ) {
    const remDays = BigInt(
      Math.max(0, Math.min(params.prorateBranchDaysRemaining, params.prorateCycleTotalDays)),
    );
    const totalDays = BigInt(params.prorateCycleTotalDays);
    proratedBranchMicro = divideAndRoundHalfUpBigInt(
      extraFullCycleMicro * remDays,
      totalDays,
    );
  }

  let creditMicro = 0n;
  if (params.creditAppliedAmount) {
    creditMicro = Money.fromDecimalString(
      params.creditAppliedAmount,
      currency,
    ).toMinorUnits();
  }

  const grossDueNowMicro = planNetMicro + proratedBranchMicro;
  const totalDueNowMicro =
    grossDueNowMicro > creditMicro ? grossDueNowMicro - creditMicro : 0n;
  const recurringNextCycleMicro = planNetMicro + extraFullCycleMicro;

  const fmt = (micro: bigint) =>
    Money.fromMinorUnits(micro, currency).toDecimalString();

  return {
    planCode: params.planCode,
    planName: params.planName,
    billingCycle: params.billingCycle,
    currencyCode: currency,
    isCustomPricing: params.isCustomPricing && !params.customMonthlyPriceOverride,
    monthlyBaseAmount: fmt(monthlyMicro),
    planCycleGrossAmount: fmt(planGrossMicro),
    annualDiscountPct: params.annualDiscountPct,
    annualDiscountAmount: fmt(annualDiscountMicro),
    planCycleNetAmount: fmt(planNetMicro),
    additionalBranchCount: Number(extraCount),
    additionalBranchMonthlyFee: params.additionalBranchMonthlyFee
      ? extraMonthlyMoney.toDecimalString()
      : null,
    additionalBranchCycleAmount: fmt(extraFullCycleMicro),
    proratedAdditionalBranchAmount: fmt(proratedBranchMicro),
    creditAppliedAmount: fmt(creditMicro),
    totalDueNow: fmt(totalDueNowMicro),
    recurringNextCycleTotal: fmt(recurringNextCycleMicro),
  };
}
