-- ============================================================================
-- NexStock Migration - 0037_qa_fixes_subscription_quotes_and_country.sql
-- TARGET ENGINE: PostgreSQL 15+ / Supabase SQL Editor
-- PREREQUISITE: Must be executed AFTER 0036_subscription_redesign_security_and_pricing.sql
-- Objective: Complete Enterprise custom quotation lifecycle columns & custom
--            invoice payload propagation, plus notification/history event types.
-- ============================================================================

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM schema_migrations WHERE version = 36) THEN
    RAISE EXCEPTION 'MIGRATION_SEQUENCE_ERROR: Migration 0036 must be applied before 0037.';
  END IF;
END $$;

-- ============================================================================
-- 1. EXTEND `enterprise_enquiries` FOR FULL CUSTOM QUOTATION LIFECYCLE
-- ============================================================================

ALTER TABLE enterprise_enquiries
  ADD COLUMN IF NOT EXISTS business_type text,
  ADD COLUMN IF NOT EXISTS expected_warehouses integer,
  ADD COLUMN IF NOT EXISTS expected_registers integer,
  ADD COLUMN IF NOT EXISTS expected_storage_gb integer,
  ADD COLUMN IF NOT EXISTS requested_features_notes text,
  ADD COLUMN IF NOT EXISTS quoted_currency_code char(3)
    CHECK (quoted_currency_code IS NULL OR quoted_currency_code IN ('LKR', 'USD')),
  ADD COLUMN IF NOT EXISTS quoted_monthly_price numeric(19, 4)
    CHECK (quoted_monthly_price IS NULL OR quoted_monthly_price >= 0),
  ADD COLUMN IF NOT EXISTS quoted_billing_cycle text
    CHECK (quoted_billing_cycle IS NULL OR quoted_billing_cycle IN ('MONTHLY', 'ANNUAL')),
  ADD COLUMN IF NOT EXISTS contract_months integer
    CHECK (contract_months IS NULL OR (contract_months >= 1 AND contract_months <= 60)),
  ADD COLUMN IF NOT EXISTS quoted_max_branches integer
    CHECK (quoted_max_branches IS NULL OR quoted_max_branches >= 1),
  ADD COLUMN IF NOT EXISTS quoted_max_warehouses integer
    CHECK (quoted_max_warehouses IS NULL OR quoted_max_warehouses >= 1),
  ADD COLUMN IF NOT EXISTS quoted_max_registers integer
    CHECK (quoted_max_registers IS NULL OR quoted_max_registers >= 1),
  ADD COLUMN IF NOT EXISTS quoted_max_users integer
    CHECK (quoted_max_users IS NULL OR quoted_max_users >= 1),
  ADD COLUMN IF NOT EXISTS quoted_max_products integer
    CHECK (quoted_max_products IS NULL OR quoted_max_products >= 1),
  ADD COLUMN IF NOT EXISTS quoted_max_storage_mb integer
    CHECK (quoted_max_storage_mb IS NULL OR quoted_max_storage_mb >= 1),
  ADD COLUMN IF NOT EXISTS quoted_features_json jsonb,
  ADD COLUMN IF NOT EXISTS quoted_support_terms text,
  ADD COLUMN IF NOT EXISTS quoted_notes text,
  ADD COLUMN IF NOT EXISTS quote_expires_at timestamptz,
  ADD COLUMN IF NOT EXISTS quoted_by_admin_user_id uuid,
  ADD COLUMN IF NOT EXISTS quoted_at timestamptz,
  ADD COLUMN IF NOT EXISTS customer_decision text
    CHECK (customer_decision IS NULL OR customer_decision IN ('ACCEPTED', 'DECLINED')),
  ADD COLUMN IF NOT EXISTS customer_decision_notes text,
  ADD COLUMN IF NOT EXISTS customer_decided_at timestamptz,
  ADD COLUMN IF NOT EXISTS customer_decided_by_user_id uuid,
  ADD COLUMN IF NOT EXISTS generated_invoice_id uuid;

-- ============================================================================
-- 2. EXTEND `subscription_invoices` FOR CUSTOM QUOTE ACTIVATION METADATA
-- ============================================================================

ALTER TABLE subscription_invoices
  ADD COLUMN IF NOT EXISTS custom_monthly_price numeric(19, 4)
    CHECK (custom_monthly_price IS NULL OR custom_monthly_price >= 0),
  ADD COLUMN IF NOT EXISTS custom_limits_json jsonb,
  ADD COLUMN IF NOT EXISTS custom_features_json jsonb,
  ADD COLUMN IF NOT EXISTS enterprise_enquiry_id uuid,
  ADD COLUMN IF NOT EXISTS contract_months integer
    CHECK (contract_months IS NULL OR (contract_months >= 1 AND contract_months <= 60));

-- ============================================================================
-- 3. EXTEND `subscription_notifications` & `subscription_plan_history` CHECKS
-- ============================================================================

DO $$
DECLARE
  v_con record;
BEGIN
  FOR v_con IN
    SELECT conname
    FROM pg_constraint
    WHERE conrelid = 'subscription_notifications'::regclass
      AND contype = 'c'
      AND pg_get_constraintdef(oid) LIKE '%event_type%'
  LOOP
    EXECUTE format('ALTER TABLE subscription_notifications DROP CONSTRAINT IF EXISTS %I', v_con.conname);
  END LOOP;
END $$;

ALTER TABLE subscription_notifications
  ADD CONSTRAINT subscription_notifications_event_type_check
  CHECK (event_type IN (
    'TRIAL_STARTED',
    'TRIAL_ENDING_SOON',
    'RENEWAL_APPROACHING',
    'PAYMENT_SUBMITTED',
    'PAYMENT_VERIFIED',
    'PAYMENT_REJECTED',
    'SUBSCRIPTION_UPGRADED',
    'DOWNGRADE_SCHEDULED',
    'DOWNGRADE_APPROACHING',
    'SUBSCRIPTION_EXPIRED',
    'GRACE_PERIOD_STARTED',
    'READ_ONLY_ACTIVATED',
    'RENEWAL_COMPLETED',
    'SUBSCRIPTION_SUSPENDED',
    'SUBSCRIPTION_RESTORED',
    'ENTERPRISE_QUOTED',
    'ENTERPRISE_QUOTE_ACCEPTED',
    'ENTERPRISE_QUOTE_DECLINED'
  ));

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
    'GRANDFATHERED', 'ENTERPRISE_ENQUIRY', 'ENTERPRISE_QUOTED',
    'ENTERPRISE_QUOTE_ACCEPTED', 'ENTERPRISE_QUOTE_DECLINED'
  ));

-- ============================================================================
-- 4. RECORD MIGRATION VERSION 37
-- ============================================================================

INSERT INTO schema_migrations (version, name, filename)
VALUES (
  37,
  '0037_qa_fixes_subscription_quotes_and_country',
  '0037_qa_fixes_subscription_quotes_and_country.sql'
)
ON CONFLICT (version) DO UPDATE
  SET applied_at = clock_timestamp(),
      filename = EXCLUDED.filename;
