-- ============================================================================
-- NexStock Migration - 0036_subscription_redesign_security_and_pricing.sql
-- TARGET ENGINE: PostgreSQL 15+ / Supabase SQL Editor
-- PREREQUISITE: Must be executed AFTER 0035_qa_product_quality_and_refund_reconciliation.sql
-- Objective: Subscription plans redesign (Starter, Growth, Scale, Enterprise),
--            regional dual-currency pricing (LKR / USD), grandfathering protection,
--            cancellation/proration columns, and Enterprise enquiry flow.
-- ============================================================================

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM schema_migrations WHERE version = 35) THEN
    RAISE EXCEPTION 'MIGRATION_SEQUENCE_ERROR: Migration 0035 must be applied before 0036.';
  END IF;
END $$;

-- ============================================================================
-- 1. EXTEND `tenant_subscriptions` FOR GRANDFATHERING, CANCELLATION & CURRENCY
-- ============================================================================

ALTER TABLE tenant_subscriptions
  ADD COLUMN IF NOT EXISTS billing_currency_code char(3) NOT NULL DEFAULT 'LKR',
  ADD COLUMN IF NOT EXISTS cancel_at_period_end boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS cancellation_reason text,
  ADD COLUMN IF NOT EXISTS cancellation_requested_at timestamptz,
  ADD COLUMN IF NOT EXISTS is_grandfathered boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS grandfathered_plan_code text,
  ADD COLUMN IF NOT EXISTS locked_monthly_price numeric(19, 4)
    CHECK (locked_monthly_price IS NULL OR locked_monthly_price >= 0),
  ADD COLUMN IF NOT EXISTS locked_limits_json jsonb,
  ADD COLUMN IF NOT EXISTS locked_features_json jsonb;

UPDATE tenant_subscriptions ts
SET billing_currency_code = CASE
  WHEN UPPER(COALESCE(t.country_code, 'LK')) = 'LK' OR UPPER(COALESCE(t.base_currency, 'LKR')) = 'LKR' THEN 'LKR'
  ELSE 'USD'
END
FROM tenants t
WHERE t.id = ts.tenant_id;

-- Safely grandfather existing tenant subscriptions BEFORE modifying plan prices, limits, or features
UPDATE tenant_subscriptions ts
SET
  is_grandfathered = true,
  grandfathered_plan_code = sp.code,
  locked_monthly_price = COALESCE(ts.custom_monthly_price, sp.monthly_price_amount),
  locked_limits_json = jsonb_build_object(
    'maxBranches', sp.max_branches,
    'maxWarehouses', sp.max_warehouses,
    'maxRegisters', sp.max_registers,
    'maxUsers', sp.max_users,
    'maxProducts', sp.max_products,
    'maxStorageMb', sp.max_storage_mb
  ),
  locked_features_json = sp.features_json,
  updated_at = clock_timestamp()
FROM subscription_plans sp
WHERE sp.id = ts.plan_id
  AND ts.is_grandfathered = false;

-- ============================================================================
-- 2. EXTEND `subscription_invoices` & `subscription_plan_history`
-- ============================================================================

ALTER TABLE subscription_invoices
  ADD COLUMN IF NOT EXISTS credit_applied_amount numeric(19, 4) NOT NULL DEFAULT 0
    CHECK (credit_applied_amount >= 0);

DO $$
DECLARE
  v_con record;
BEGIN
  FOR v_con IN
    SELECT conname
    FROM pg_constraint
    WHERE conrelid = 'subscription_plan_history'::regclass
      AND contype = 'c'
      AND pg_get_constraintdef(oid) LIKE '%change_type%'
  LOOP
    EXECUTE format('ALTER TABLE subscription_plan_history DROP CONSTRAINT IF EXISTS %I', v_con.conname);
  END LOOP;
END $$;

ALTER TABLE subscription_plan_history
  ADD CONSTRAINT subscription_plan_history_change_type_check
  CHECK (change_type IN (
    'TRIAL_STARTED', 'TRIAL_CONVERTED', 'UPGRADED', 'DOWNGRADE_SCHEDULED',
    'DOWNGRADE_APPLIED', 'DOWNGRADE_CANCELLED', 'RENEWED',
    'BRANCH_ADDON_PURCHASED', 'STATUS_CHANGED', 'LIFECYCLE_OVERRIDE',
    'CANCELLATION_SCHEDULED', 'CANCELLATION_REVOKED', 'CANCELLED',
    'GRANDFATHERED', 'ENTERPRISE_ENQUIRY'
  ));

-- ============================================================================
-- 3. SEED & UPDATE COMMERCIAL V1 PLANS (STARTER, GROWTH, SCALE, ENTERPRISE)
-- ============================================================================

INSERT INTO subscription_plans (
  id, code, name, description, display_order, is_public, is_custom_pricing,
  max_branches, max_warehouses, max_registers, max_users, max_products, max_storage_mb,
  monthly_price_amount, annual_discount_pct, additional_branch_monthly_fee,
  currency_code, trial_days, support_level, features_json, is_active, version
) VALUES
  (
    '0192b400-0000-7000-8000-000000000001',
    'STARTER',
    'Starter',
    'Core online POS, inventory ledger, suppliers, purchasing, manual waste log & basic reports for single-shop retail.',
    1,
    true,
    false,
    1, 1, 2, 3, 1500, 2048,
    2490.0000, 15.00, 1200.0000,
    'LKR', 30, 'Email Support (24h SLA)',
    '{
      "posSales": true,
      "posPaymentCash": true,
      "posPaymentCard": false,
      "posPaymentBankTransfer": false,
      "posPaymentSplit": false,
      "inventoryCore": true,
      "basicStockMovementHistory": true,
      "fifoMacCosting": true,
      "basicStockAdjustments": true,
      "stockTransfers": false,
      "batchTracking": false,
      "expiryTracking": false,
      "fefoFifoAllocation": false,
      "serialTracking": false,
      "wasteLogManual": true,
      "smartPricing": false,
      "advancedPricingGovernance": false,
      "purchasingCore": true,
      "advancedPurchasing": false,
      "basicCustomerDirectory": true,
      "basicCustomerCredit": true,
      "advancedCustomerCredit": false,
      "creditAdvancedFeesWriteoff": false,
      "customerAnalytics": false,
      "expensesCore": true,
      "barcodeBasic": true,
      "barcodeFull": false,
      "advancedUom": false,
      "advancedVariableQty": false,
      "advancedPos": false,
      "advancedReturns": false,
      "multiBranchManagement": false,
      "advancedMultiBranch": false,
      "multiBranchComparison": false,
      "multiCurrency": false,
      "desktopOfflinePos": false,
      "mobileOfflinePos": false,
      "offlineInventory": false,
      "basicReports": true,
      "advancedReports": false,
      "basicCsvExport": true,
      "basicPdfExport": true,
      "excelExport": false,
      "advancedExport": false,
      "basicAlerts": true,
      "customRoles": false,
      "advancedPermissions": false,
      "customInventoryFeatures": false,
      "customPosCapabilities": false,
      "customPurchaseWorkflows": false,
      "customReports": false,
      "customReportExport": false,
      "auditRetentionExtended": false,
      "advancedAccessPolicies": false,
      "hrm": false
    }'::jsonb,
    true, 2
  ),
  (
    '0192b400-0000-7000-8000-000000000004',
    'GROWTH',
    'Growth',
    'Unlock Batch & Expiry tracking, Smart Pricing, Split & Card POS payments, PWA offline mode, Transfers & full Customer Credit.',
    2,
    true,
    false,
    2, 4, 6, 8, 10000, 10240,
    4990.0000, 15.00, 1750.0000,
    'LKR', 30, 'Priority Business Support',
    '{
      "posSales": true,
      "posPaymentCash": true,
      "posPaymentCard": true,
      "posPaymentBankTransfer": true,
      "posPaymentSplit": true,
      "inventoryCore": true,
      "basicStockMovementHistory": true,
      "fifoMacCosting": true,
      "basicStockAdjustments": true,
      "stockTransfers": true,
      "batchTracking": true,
      "expiryTracking": true,
      "fefoFifoAllocation": true,
      "serialTracking": false,
      "wasteLogManual": true,
      "smartPricing": true,
      "advancedPricingGovernance": false,
      "purchasingCore": true,
      "advancedPurchasing": true,
      "basicCustomerDirectory": true,
      "basicCustomerCredit": true,
      "advancedCustomerCredit": true,
      "creditAdvancedFeesWriteoff": false,
      "customerAnalytics": true,
      "expensesCore": true,
      "barcodeBasic": true,
      "barcodeFull": true,
      "advancedUom": true,
      "advancedVariableQty": true,
      "advancedPos": true,
      "advancedReturns": true,
      "multiBranchManagement": true,
      "advancedMultiBranch": false,
      "multiBranchComparison": false,
      "multiCurrency": false,
      "desktopOfflinePos": false,
      "mobileOfflinePos": true,
      "offlineInventory": true,
      "basicReports": true,
      "advancedReports": true,
      "basicCsvExport": true,
      "basicPdfExport": true,
      "excelExport": true,
      "advancedExport": true,
      "basicAlerts": true,
      "customRoles": false,
      "advancedPermissions": false,
      "customInventoryFeatures": false,
      "customPosCapabilities": false,
      "customPurchaseWorkflows": false,
      "customReports": false,
      "customReportExport": false,
      "auditRetentionExtended": false,
      "advancedAccessPolicies": false,
      "hrm": false
    }'::jsonb,
    true, 2
  ),
  (
    '0192b400-0000-7000-8000-000000000005',
    'SCALE',
    'Scale',
    'Full multi-branch operations with Desktop Offline POS, Serial tracking, Multi-Currency FX, Branch P&L Comparison & Custom RBAC Roles.',
    3,
    true,
    false,
    5, 15, 25, 25, 50000, 51200,
    9990.0000, 15.00, 2000.0000,
    'LKR', 30, 'Priority Queue & Onboarding',
    '{
      "posSales": true,
      "posPaymentCash": true,
      "posPaymentCard": true,
      "posPaymentBankTransfer": true,
      "posPaymentSplit": true,
      "inventoryCore": true,
      "basicStockMovementHistory": true,
      "fifoMacCosting": true,
      "basicStockAdjustments": true,
      "stockTransfers": true,
      "batchTracking": true,
      "expiryTracking": true,
      "fefoFifoAllocation": true,
      "serialTracking": true,
      "wasteLogManual": true,
      "smartPricing": true,
      "advancedPricingGovernance": true,
      "purchasingCore": true,
      "advancedPurchasing": true,
      "basicCustomerDirectory": true,
      "basicCustomerCredit": true,
      "advancedCustomerCredit": true,
      "creditAdvancedFeesWriteoff": true,
      "customerAnalytics": true,
      "expensesCore": true,
      "barcodeBasic": true,
      "barcodeFull": true,
      "advancedUom": true,
      "advancedVariableQty": true,
      "advancedPos": true,
      "advancedReturns": true,
      "multiBranchManagement": true,
      "advancedMultiBranch": true,
      "multiBranchComparison": true,
      "multiCurrency": true,
      "desktopOfflinePos": true,
      "mobileOfflinePos": true,
      "offlineInventory": true,
      "basicReports": true,
      "advancedReports": true,
      "basicCsvExport": true,
      "basicPdfExport": true,
      "excelExport": true,
      "advancedExport": true,
      "basicAlerts": true,
      "customRoles": true,
      "advancedPermissions": true,
      "customInventoryFeatures": false,
      "customPosCapabilities": false,
      "customPurchaseWorkflows": false,
      "customReports": false,
      "customReportExport": false,
      "auditRetentionExtended": false,
      "advancedAccessPolicies": false,
      "hrm": false
    }'::jsonb,
    true, 1
  ),
  (
    '0192b400-0000-7000-8000-000000000003',
    'ENTERPRISE',
    'Enterprise',
    'Custom commercial quotas, extended audit retention, IP/access policies, automated backups & dedicated account engineering SLA.',
    4,
    true,
    true,
    25, 50, 100, 100, 250000, 204800,
    19990.0000, 15.00, NULL,
    'LKR', 30, 'Dedicated SLA & Onboarding Specialist',
    '{
      "posSales": true,
      "posPaymentCash": true,
      "posPaymentCard": true,
      "posPaymentBankTransfer": true,
      "posPaymentSplit": true,
      "inventoryCore": true,
      "basicStockMovementHistory": true,
      "fifoMacCosting": true,
      "basicStockAdjustments": true,
      "stockTransfers": true,
      "batchTracking": true,
      "expiryTracking": true,
      "fefoFifoAllocation": true,
      "serialTracking": true,
      "wasteLogManual": true,
      "smartPricing": true,
      "advancedPricingGovernance": true,
      "purchasingCore": true,
      "advancedPurchasing": true,
      "basicCustomerDirectory": true,
      "basicCustomerCredit": true,
      "advancedCustomerCredit": true,
      "creditAdvancedFeesWriteoff": true,
      "customerAnalytics": true,
      "expensesCore": true,
      "barcodeBasic": true,
      "barcodeFull": true,
      "advancedUom": true,
      "advancedVariableQty": true,
      "advancedPos": true,
      "advancedReturns": true,
      "multiBranchManagement": true,
      "advancedMultiBranch": true,
      "multiBranchComparison": true,
      "multiCurrency": true,
      "desktopOfflinePos": true,
      "mobileOfflinePos": true,
      "offlineInventory": true,
      "basicReports": true,
      "advancedReports": true,
      "basicCsvExport": true,
      "basicPdfExport": true,
      "excelExport": true,
      "advancedExport": true,
      "basicAlerts": true,
      "customRoles": true,
      "advancedPermissions": true,
      "customInventoryFeatures": true,
      "customPosCapabilities": true,
      "customPurchaseWorkflows": true,
      "customReports": true,
      "customReportExport": true,
      "auditRetentionExtended": true,
      "advancedAccessPolicies": true,
      "hrm": false
    }'::jsonb,
    true, 2
  )
ON CONFLICT (code) DO UPDATE SET
  name = EXCLUDED.name,
  description = EXCLUDED.description,
  display_order = EXCLUDED.display_order,
  is_public = EXCLUDED.is_public,
  is_custom_pricing = EXCLUDED.is_custom_pricing,
  max_branches = EXCLUDED.max_branches,
  max_warehouses = EXCLUDED.max_warehouses,
  max_registers = EXCLUDED.max_registers,
  max_users = EXCLUDED.max_users,
  max_products = EXCLUDED.max_products,
  max_storage_mb = EXCLUDED.max_storage_mb,
  monthly_price_amount = EXCLUDED.monthly_price_amount,
  annual_discount_pct = EXCLUDED.annual_discount_pct,
  additional_branch_monthly_fee = EXCLUDED.additional_branch_monthly_fee,
  currency_code = EXCLUDED.currency_code,
  trial_days = EXCLUDED.trial_days,
  support_level = EXCLUDED.support_level,
  features_json = EXCLUDED.features_json,
  is_active = EXCLUDED.is_active,
  version = subscription_plans.version + 1,
  updated_at = clock_timestamp();

-- Keep legacy PROFESSIONAL active for grandfathered customers, hidden from new public checkouts
UPDATE subscription_plans
SET
  name = 'Professional (Legacy)',
  description = 'Legacy grandfathered multi-branch plan. Replaced publicly by Growth and Scale.',
  display_order = 99,
  is_public = false,
  is_active = true,
  trial_days = 30,
  updated_at = clock_timestamp()
WHERE code = 'PROFESSIONAL';

-- ============================================================================
-- 4. REGIONAL MULTI-CURRENCY PRICING TABLE (`LKR` & `USD`)
-- ============================================================================

CREATE TABLE IF NOT EXISTS subscription_plan_prices (
  id uuid PRIMARY KEY,
  plan_id uuid NOT NULL REFERENCES subscription_plans (id) ON DELETE CASCADE,
  currency_code char(3) NOT NULL CHECK (currency_code IN ('LKR', 'USD')),
  monthly_price_amount numeric(19, 4) NOT NULL CHECK (monthly_price_amount >= 0),
  annual_discount_pct numeric(5, 2) NOT NULL DEFAULT 15.00
    CHECK (annual_discount_pct >= 0 AND annual_discount_pct <= 100),
  additional_branch_monthly_fee numeric(19, 4)
    CHECK (additional_branch_monthly_fee IS NULL OR additional_branch_monthly_fee >= 0),
  is_starting_from boolean NOT NULL DEFAULT false,
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  UNIQUE (plan_id, currency_code)
);

ALTER TABLE subscription_plan_prices ENABLE ROW LEVEL SECURITY;
ALTER TABLE subscription_plan_prices FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS subscription_plan_prices_read ON subscription_plan_prices;
CREATE POLICY subscription_plan_prices_read ON subscription_plan_prices
  AS PERMISSIVE
  FOR SELECT
  TO nexstock_app_user
  USING (true);

DROP POLICY IF EXISTS subscription_plan_prices_admin_write ON subscription_plan_prices;
CREATE POLICY subscription_plan_prices_admin_write ON subscription_plan_prices
  AS PERMISSIVE
  FOR ALL
  TO nexstock_app_user
  USING (app_is_platform_admin())
  WITH CHECK (app_is_platform_admin());

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE subscription_plan_prices TO nexstock_app_user;

INSERT INTO subscription_plan_prices (
  id, plan_id, currency_code, monthly_price_amount, annual_discount_pct,
  additional_branch_monthly_fee, is_starting_from
)
SELECT
  v.id::uuid,
  sp.id,
  v.currency_code,
  v.monthly_price_amount,
  15.00,
  v.additional_branch_monthly_fee,
  v.is_starting_from
FROM (
  VALUES
    ('0192b401-0001-7000-8000-000000000001', 'STARTER', 'LKR', 2490.0000, 1200.0000, false),
    ('0192b401-0001-7000-8000-000000000002', 'STARTER', 'USD', 19.0000,   8.0000,    false),
    ('0192b401-0002-7000-8000-000000000001', 'GROWTH',  'LKR', 4990.0000, 1750.0000, false),
    ('0192b401-0002-7000-8000-000000000002', 'GROWTH',  'USD', 39.0000,   12.0000,   false),
    ('0192b401-0003-7000-8000-000000000001', 'SCALE',   'LKR', 9990.0000, 2000.0000, false),
    ('0192b401-0003-7000-8000-000000000002', 'SCALE',   'USD', 79.0000,   15.0000,   false),
    ('0192b401-0004-7000-8000-000000000001', 'ENTERPRISE', 'LKR', 19990.0000, NULL::numeric, true),
    ('0192b401-0004-7000-8000-000000000002', 'ENTERPRISE', 'USD', 199.0000,   NULL::numeric, true),
    ('0192b401-0005-7000-8000-000000000001', 'PROFESSIONAL', 'LKR', 5990.0000, 2000.0000, false),
    ('0192b401-0005-7000-8000-000000000002', 'PROFESSIONAL', 'USD', 49.0000,   15.0000,   false)
) AS v(id, plan_code, currency_code, monthly_price_amount, additional_branch_monthly_fee, is_starting_from)
JOIN subscription_plans sp ON sp.code = v.plan_code
ON CONFLICT (plan_id, currency_code) DO UPDATE SET
  monthly_price_amount = EXCLUDED.monthly_price_amount,
  annual_discount_pct = EXCLUDED.annual_discount_pct,
  additional_branch_monthly_fee = EXCLUDED.additional_branch_monthly_fee,
  is_starting_from = EXCLUDED.is_starting_from,
  updated_at = clock_timestamp();

-- ============================================================================
-- 5. ENTERPRISE COMMERCIAL ENQUIRY TABLE
-- ============================================================================

CREATE TABLE IF NOT EXISTS enterprise_enquiries (
  id uuid PRIMARY KEY,
  tenant_id uuid NOT NULL REFERENCES tenants (id) ON DELETE CASCADE,
  requested_by_user_id uuid NOT NULL,
  contact_name text NOT NULL,
  contact_email text NOT NULL,
  contact_phone text,
  expected_branches integer,
  expected_users integer,
  notes text,
  status text NOT NULL DEFAULT 'OPEN'
    CHECK (status IN ('OPEN', 'IN_REVIEW', 'QUOTED', 'CONVERTED', 'CLOSED')),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp()
);

CREATE INDEX IF NOT EXISTS idx_enterprise_enquiries_tenant_created
  ON enterprise_enquiries (tenant_id, created_at DESC);

ALTER TABLE enterprise_enquiries ENABLE ROW LEVEL SECURITY;
ALTER TABLE enterprise_enquiries FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS enterprise_enquiries_tenant_policy ON enterprise_enquiries;
CREATE POLICY enterprise_enquiries_tenant_policy ON enterprise_enquiries
  AS PERMISSIVE
  FOR ALL
  TO nexstock_app_user
  USING (tenant_id = app_current_tenant_id() OR app_is_platform_admin())
  WITH CHECK (tenant_id = app_current_tenant_id() OR app_is_platform_admin());

GRANT SELECT, INSERT, UPDATE ON TABLE enterprise_enquiries TO nexstock_app_user;

-- ============================================================================
-- 6. RECORD MIGRATION VERSION 36
-- ============================================================================

INSERT INTO schema_migrations (version, name, filename)
VALUES (
  36,
  '0036_subscription_redesign_security_and_pricing',
  '0036_subscription_redesign_security_and_pricing.sql'
)
ON CONFLICT (version) DO UPDATE
  SET applied_at = clock_timestamp(),
      filename = EXCLUDED.filename;
