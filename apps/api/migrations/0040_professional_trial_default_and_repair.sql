-- ============================================================================
-- NexStock Migration - 0040_professional_trial_default_and_repair.sql
-- TARGET ENGINE: PostgreSQL 15+ / Supabase SQL Editor
-- PREREQUISITE: Must be executed AFTER 0039_notifications_push_admin_pin_and_announcements.sql
-- Objective (QA-SUB-04):
--   1. Restore canonical 'Professional' plan display naming for PROFESSIONAL.
--   2. Safely assign unmodified active STARTER TRIALING accounts (no converted
--      payments or submissions) to the canonical PROFESSIONAL plan without
--      corrupting active subscriptions, overrides, or payment history.
-- ============================================================================

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM schema_migrations WHERE version = 39) THEN
    RAISE EXCEPTION 'MIGRATION_SEQUENCE_ERROR: Migration 0039 must be applied before 0040.';
  END IF;
END $$;

UPDATE subscription_plans
SET
  name = 'Professional',
  description = 'Multi-branch operations, Desktop & Mobile Offline POS, batch/expiry/serial tracking, transfers, smart pricing, and advanced analytics.',
  is_active = true,
  trial_days = 30,
  updated_at = clock_timestamp()
WHERE code = 'PROFESSIONAL';

DO $$
DECLARE
  v_starter_id uuid;
  v_pro_id uuid;
  v_rec record;
BEGIN
  SELECT id INTO v_starter_id FROM subscription_plans WHERE code = 'STARTER' LIMIT 1;
  SELECT id INTO v_pro_id FROM subscription_plans WHERE code = 'PROFESSIONAL' AND is_active = true LIMIT 1;

  IF v_starter_id IS NOT NULL AND v_pro_id IS NOT NULL THEN
    FOR v_rec IN
      SELECT
        ts.id AS subscription_id,
        ts.tenant_id,
        ts.billing_cycle
      FROM tenant_subscriptions ts
      WHERE ts.plan_id = v_starter_id
        AND ts.status = 'TRIALING'
        AND ts.trial_converted_at IS NULL
        AND ts.allow_admin_override = false
        AND ts.is_grandfathered = false
        AND NOT EXISTS (
          SELECT 1 FROM subscription_payments spm WHERE spm.tenant_id = ts.tenant_id
        )
        AND NOT EXISTS (
          SELECT 1 FROM subscription_payment_submissions sps WHERE sps.tenant_id = ts.tenant_id
        )
    LOOP
      UPDATE tenant_subscriptions
      SET
        plan_id = v_pro_id,
        updated_at = clock_timestamp()
      WHERE id = v_rec.subscription_id;

      INSERT INTO subscription_plan_history (
        id,
        tenant_id,
        subscription_id,
        change_type,
        from_plan_id,
        to_plan_id,
        from_status,
        to_status,
        billing_cycle,
        effective_at,
        notes,
        metadata_json
      ) VALUES (
        gen_random_uuid(),
        v_rec.tenant_id,
        v_rec.subscription_id,
        'STATUS_CHANGED',
        v_starter_id,
        v_pro_id,
        'TRIALING',
        'TRIALING',
        v_rec.billing_cycle,
        clock_timestamp(),
        'Aligned unmodified free trial subscription to canonical Professional plan (QA-SUB-04)',
        jsonb_build_object('migration', '0040', 'fromPlanCode', 'STARTER', 'toPlanCode', 'PROFESSIONAL')
      );
    END LOOP;
  END IF;
END $$;

INSERT INTO schema_migrations (version, name, filename)
VALUES (
  40,
  '0040_professional_trial_default_and_repair',
  '0040_professional_trial_default_and_repair.sql'
)
ON CONFLICT (version) DO UPDATE
  SET applied_at = clock_timestamp(),
      filename = EXCLUDED.filename;
