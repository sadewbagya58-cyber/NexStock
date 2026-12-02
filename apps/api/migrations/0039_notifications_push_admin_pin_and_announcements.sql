-- ============================================================================
-- NexStock Migration - 0039_notifications_push_admin_pin_and_announcements.sql
-- TARGET ENGINE: PostgreSQL 15+ / Supabase SQL Editor
-- PREREQUISITE: Must be executed AFTER 0038_legal_compliance_consents_and_deletion.sql
-- Objective:
--   1. Optimize notification read queries and extend subscription lifecycle event types.
--   2. Add RLS-isolated device push subscriptions, delivery logs & per-user read tracking.
--   3. Add RLS-isolated Platform Admin global & business-targeted announcements.
--   4. Migrate Platform Admin step-up verification from TOTP MFA to server-hashed PIN.
-- ============================================================================

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM schema_migrations WHERE version = 38) THEN
    RAISE EXCEPTION 'MIGRATION_SEQUENCE_ERROR: Migration 0038 must be applied before 0039.';
  END IF;
END $$;

-- ============================================================================
-- 1. SUBSCRIPTION NOTIFICATIONS INDEX & COMPLETE LIFECYCLE EVENT TYPES
-- ============================================================================

CREATE INDEX IF NOT EXISTS idx_sub_notifications_tenant_created_at
  ON subscription_notifications (tenant_id, created_at DESC);

ALTER TABLE subscription_notifications
  DROP CONSTRAINT IF EXISTS subscription_notifications_event_type_check;

ALTER TABLE subscription_notifications
  ADD CONSTRAINT subscription_notifications_event_type_check
  CHECK (
    event_type IN (
      'TRIAL_STARTED',
      'TRIAL_ENDING_SOON',
      'RENEWAL_APPROACHING',
      'PAYMENT_INITIATED',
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
      'BRANCH_ADDON_PURCHASED',
      'CANCELLATION_SCHEDULED',
      'PLAN_OVERRIDDEN',
      'ENTERPRISE_QUOTED',
      'ENTERPRISE_QUOTE_ACCEPTED',
      'ENTERPRISE_QUOTE_DECLINED'
    )
  );

-- ============================================================================
-- 2. DEVICE PUSH SUBSCRIPTIONS (`device_push_subscriptions`)
-- ============================================================================

CREATE TABLE IF NOT EXISTS device_push_subscriptions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid REFERENCES tenants(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  endpoint text NOT NULL,
  p256dh_key text NOT NULL,
  auth_key text NOT NULL,
  platform_source text NOT NULL DEFAULT 'WEB'
    CHECK (platform_source IN ('WEB', 'MOBILE_WEB', 'ANDROID_TWA', 'DESKTOP')),
  device_label text,
  permission_state text NOT NULL DEFAULT 'GRANTED'
    CHECK (permission_state IN ('GRANTED', 'DENIED', 'DEFAULT')),
  status text NOT NULL DEFAULT 'ACTIVE'
    CHECK (status IN ('ACTIVE', 'EXPIRED', 'REVOKED', 'FAILED')),
  failure_count integer NOT NULL DEFAULT 0 CHECK (failure_count >= 0),
  last_error text,
  last_delivered_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  UNIQUE (user_id, endpoint)
);

CREATE INDEX IF NOT EXISTS device_push_subscriptions_tenant_status_idx
  ON device_push_subscriptions (tenant_id, status, updated_at DESC);

CREATE INDEX IF NOT EXISTS device_push_subscriptions_user_status_idx
  ON device_push_subscriptions (user_id, status);

ALTER TABLE device_push_subscriptions ENABLE ROW LEVEL SECURITY;
ALTER TABLE device_push_subscriptions FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS device_push_subscriptions_policy ON device_push_subscriptions;
CREATE POLICY device_push_subscriptions_policy ON device_push_subscriptions
  AS PERMISSIVE
  FOR ALL
  TO nexstock_app_user
  USING (
    user_id = app_current_user_id()
    OR (tenant_id IS NOT NULL AND tenant_id = app_current_tenant_id())
    OR app_is_platform_admin()
  )
  WITH CHECK (
    user_id = app_current_user_id()
    AND (tenant_id IS NULL OR tenant_id = app_current_tenant_id())
  );

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE device_push_subscriptions TO nexstock_app_user;

-- ============================================================================
-- 3. PLATFORM ANNOUNCEMENTS & TARGETING (STRICT TENANT ISOLATION)
-- ============================================================================

CREATE TABLE IF NOT EXISTS platform_announcements (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  scope text NOT NULL CHECK (scope IN ('GLOBAL', 'TARGETED')),
  title text NOT NULL,
  message text NOT NULL,
  severity text NOT NULL DEFAULT 'INFO'
    CHECK (severity IN ('INFO', 'WARNING', 'CRITICAL', 'SUCCESS')),
  is_active boolean NOT NULL DEFAULT true,
  recipient_count integer NOT NULL DEFAULT 0 CHECK (recipient_count >= 0),
  created_by_user_id uuid NOT NULL REFERENCES users(id),
  published_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  expires_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp()
);

CREATE TABLE IF NOT EXISTS platform_announcement_targets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  announcement_id uuid NOT NULL REFERENCES platform_announcements(id) ON DELETE CASCADE,
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  UNIQUE (announcement_id, tenant_id)
);

CREATE INDEX IF NOT EXISTS platform_announcements_scope_pub_idx
  ON platform_announcements (is_active, scope, published_at DESC);

CREATE INDEX IF NOT EXISTS platform_announcement_targets_tenant_idx
  ON platform_announcement_targets (tenant_id, announcement_id);

ALTER TABLE platform_announcements ENABLE ROW LEVEL SECURITY;
ALTER TABLE platform_announcements FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS platform_announcements_select_policy ON platform_announcements;
DROP POLICY IF EXISTS platform_announcements_admin_write_policy ON platform_announcements;

CREATE POLICY platform_announcements_select_policy ON platform_announcements
  AS PERMISSIVE
  FOR SELECT
  TO nexstock_app_user
  USING (
    app_is_platform_admin()
    OR (
      is_active = true
      AND (
        scope = 'GLOBAL'
        OR EXISTS (
          SELECT 1
          FROM platform_announcement_targets t
          WHERE t.announcement_id = platform_announcements.id
            AND t.tenant_id = app_current_tenant_id()
        )
      )
    )
  );

CREATE POLICY platform_announcements_admin_write_policy ON platform_announcements
  AS PERMISSIVE
  FOR ALL
  TO nexstock_app_user
  USING (app_is_platform_admin())
  WITH CHECK (app_is_platform_admin());

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE platform_announcements TO nexstock_app_user;

ALTER TABLE platform_announcement_targets ENABLE ROW LEVEL SECURITY;
ALTER TABLE platform_announcement_targets FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS platform_announcement_targets_select_policy ON platform_announcement_targets;
DROP POLICY IF EXISTS platform_announcement_targets_admin_write_policy ON platform_announcement_targets;

CREATE POLICY platform_announcement_targets_select_policy ON platform_announcement_targets
  AS PERMISSIVE
  FOR SELECT
  TO nexstock_app_user
  USING (
    app_is_platform_admin()
    OR tenant_id = app_current_tenant_id()
  );

CREATE POLICY platform_announcement_targets_admin_write_policy ON platform_announcement_targets
  AS PERMISSIVE
  FOR ALL
  TO nexstock_app_user
  USING (app_is_platform_admin())
  WITH CHECK (app_is_platform_admin());

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE platform_announcement_targets TO nexstock_app_user;

-- ============================================================================
-- 4. PER-USER NOTIFICATION READS & PUSH DELIVERY TELEMETRY
-- ============================================================================

CREATE TABLE IF NOT EXISTS notification_user_reads (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  source_kind text NOT NULL CHECK (source_kind IN ('SUBSCRIPTION', 'ANNOUNCEMENT')),
  source_id uuid NOT NULL,
  read_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  UNIQUE (tenant_id, user_id, source_kind, source_id)
);

CREATE INDEX IF NOT EXISTS notification_user_reads_lookup_idx
  ON notification_user_reads (tenant_id, user_id, source_kind);

ALTER TABLE notification_user_reads ENABLE ROW LEVEL SECURITY;
ALTER TABLE notification_user_reads FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS notification_user_reads_policy ON notification_user_reads;
CREATE POLICY notification_user_reads_policy ON notification_user_reads
  AS PERMISSIVE
  FOR ALL
  TO nexstock_app_user
  USING (
    (tenant_id = app_current_tenant_id() AND user_id = app_current_user_id())
    OR app_is_platform_admin()
  )
  WITH CHECK (
    tenant_id = app_current_tenant_id()
    AND user_id = app_current_user_id()
  );

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE notification_user_reads TO nexstock_app_user;

CREATE TABLE IF NOT EXISTS notification_delivery_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid REFERENCES tenants(id) ON DELETE CASCADE,
  user_id uuid REFERENCES users(id) ON DELETE CASCADE,
  push_subscription_id uuid REFERENCES device_push_subscriptions(id) ON DELETE SET NULL,
  notification_kind text NOT NULL CHECK (notification_kind IN ('SUBSCRIPTION', 'ANNOUNCEMENT')),
  notification_id uuid NOT NULL,
  event_type text NOT NULL,
  delivery_channel text NOT NULL CHECK (delivery_channel IN ('WEB_PUSH', 'REALTIME_SSE', 'IN_APP_ONLY')),
  delivery_status text NOT NULL
    CHECK (delivery_status IN ('PENDING', 'DELIVERED', 'FAILED', 'EXPIRED_SUBSCRIPTION', 'SKIPPED_UNCONFIGURED')),
  provider_status_code integer,
  error_message text,
  attempted_at timestamptz NOT NULL DEFAULT clock_timestamp()
);

CREATE INDEX IF NOT EXISTS notification_delivery_logs_notif_idx
  ON notification_delivery_logs (notification_kind, notification_id, attempted_at DESC);

CREATE INDEX IF NOT EXISTS notification_delivery_logs_tenant_idx
  ON notification_delivery_logs (tenant_id, attempted_at DESC);

ALTER TABLE notification_delivery_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE notification_delivery_logs FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS notification_delivery_logs_policy ON notification_delivery_logs;
CREATE POLICY notification_delivery_logs_policy ON notification_delivery_logs
  AS PERMISSIVE
  FOR ALL
  TO nexstock_app_user
  USING (
    app_is_platform_admin()
    OR user_id = app_current_user_id()
    OR (tenant_id IS NOT NULL AND tenant_id = app_current_tenant_id())
  )
  WITH CHECK (
    app_is_platform_admin()
    OR user_id = app_current_user_id()
    OR (tenant_id IS NOT NULL AND tenant_id = app_current_tenant_id())
  );

GRANT SELECT, INSERT, UPDATE ON TABLE notification_delivery_logs TO nexstock_app_user;

-- ============================================================================
-- 5. PLATFORM SUPER ADMIN PIN-ONLY AUTHENTICATION (REPLACES TOTP STEP-UP)
-- ============================================================================

ALTER TABLE platform_admin_accounts
  ADD COLUMN IF NOT EXISTS pin_hash text,
  ADD COLUMN IF NOT EXISTS pin_salt text,
  ADD COLUMN IF NOT EXISTS pin_failed_attempts integer NOT NULL DEFAULT 0 CHECK (pin_failed_attempts >= 0),
  ADD COLUMN IF NOT EXISTS pin_locked_until timestamptz,
  ADD COLUMN IF NOT EXISTS pin_verified_until timestamptz,
  ADD COLUMN IF NOT EXISTS pin_updated_at timestamptz;

UPDATE platform_admin_accounts
  SET mfa_enforced = false
  WHERE mfa_enforced = true;

-- ============================================================================
-- 6. RECORD MIGRATION VERSION 39
-- ============================================================================

INSERT INTO schema_migrations (version, name, filename)
VALUES (
  39,
  '0039_notifications_push_admin_pin_and_announcements',
  '0039_notifications_push_admin_pin_and_announcements.sql'
)
ON CONFLICT (version) DO UPDATE
  SET applied_at = clock_timestamp(),
      filename = EXCLUDED.filename;
