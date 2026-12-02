-- ============================================================================
-- NexStock Migration - 0038_legal_compliance_consents_and_deletion.sql
-- TARGET ENGINE: PostgreSQL 15+ / Supabase SQL Editor
-- PREREQUISITE: Must be executed AFTER 0037_qa_fixes_subscription_quotes_and_country.sql
-- Objective: Add auditable versioned legal consent acceptance records,
--            authorized user/workspace deletion & closure request queue,
--            and align platform support email identity cleanly.
-- ============================================================================

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM schema_migrations WHERE version = 37) THEN
    RAISE EXCEPTION 'MIGRATION_SEQUENCE_ERROR: Migration 0037 must be applied before 0038.';
  END IF;
END $$;

-- ============================================================================
-- 1. VERSIONED LEGAL CONSENT ACCEPTANCE RECORDS (`user_legal_consents`)
-- ============================================================================

CREATE TABLE IF NOT EXISTS user_legal_consents (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  tenant_id uuid REFERENCES tenants(id) ON DELETE SET NULL,
  document_type text NOT NULL
    CHECK (document_type IN ('TERMS_OF_SERVICE', 'PRIVACY_POLICY', 'ACCOUNT_DELETION_POLICY', 'SUBSCRIPTION_PAYMENT_DISCLOSURE')),
  document_version text NOT NULL,
  language_code text NOT NULL DEFAULT 'si'
    CHECK (language_code IN ('si', 'en')),
  platform_source text NOT NULL DEFAULT 'WEB'
    CHECK (platform_source IN ('WEB', 'MOBILE_WEB', 'ANDROID', 'DESKTOP')),
  user_agent text,
  accepted_at timestamptz NOT NULL DEFAULT clock_timestamp()
);

CREATE UNIQUE INDEX IF NOT EXISTS user_legal_consents_user_doc_ver_uidx
  ON user_legal_consents (user_id, document_type, document_version);

CREATE INDEX IF NOT EXISTS user_legal_consents_tenant_accepted_idx
  ON user_legal_consents (tenant_id, accepted_at DESC);

ALTER TABLE user_legal_consents ENABLE ROW LEVEL SECURITY;
ALTER TABLE user_legal_consents FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS user_legal_consents_select_policy ON user_legal_consents;
DROP POLICY IF EXISTS user_legal_consents_insert_policy ON user_legal_consents;

CREATE POLICY user_legal_consents_select_policy ON user_legal_consents
  AS PERMISSIVE
  FOR SELECT
  TO nexstock_app_user
  USING (
    user_id = app_current_user_id()
    OR (tenant_id IS NOT NULL AND tenant_id = app_current_tenant_id())
  );

CREATE POLICY user_legal_consents_insert_policy ON user_legal_consents
  AS PERMISSIVE
  FOR INSERT
  TO nexstock_app_user
  WITH CHECK (
    user_id = app_current_user_id()
    OR (
      current_setting('request.jwt.claim.sub', true) IS NOT NULL
      AND user_id = NULLIF(current_setting('request.jwt.claim.sub', true), '')::uuid
    )
  );

GRANT SELECT, INSERT ON TABLE user_legal_consents TO nexstock_app_user;

-- ============================================================================
-- 2. ACCOUNT & BUSINESS DELETION REQUEST QUEUE (`account_deletion_requests`)
-- ============================================================================

CREATE TABLE IF NOT EXISTS account_deletion_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  tenant_id uuid REFERENCES tenants(id) ON DELETE SET NULL,
  request_scope text NOT NULL
    CHECK (request_scope IN ('USER_ACCOUNT', 'BUSINESS_WORKSPACE')),
  requester_email text NOT NULL,
  business_name text,
  status text NOT NULL DEFAULT 'SUBMITTED'
    CHECK (status IN ('SUBMITTED', 'UNDER_REVIEW', 'COMPLETED', 'REJECTED', 'CANCELLED')),
  reason text,
  acknowledged_consequences boolean NOT NULL DEFAULT true,
  platform_source text NOT NULL DEFAULT 'WEB'
    CHECK (platform_source IN ('WEB', 'MOBILE_WEB', 'ANDROID', 'DESKTOP')),
  resolution_notes text,
  reviewed_by_user_id uuid REFERENCES users(id) ON DELETE SET NULL,
  reviewed_at timestamptz,
  requested_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp()
);

CREATE INDEX IF NOT EXISTS account_deletion_requests_user_idx
  ON account_deletion_requests (user_id, requested_at DESC);

CREATE INDEX IF NOT EXISTS account_deletion_requests_tenant_idx
  ON account_deletion_requests (tenant_id, requested_at DESC);

CREATE INDEX IF NOT EXISTS account_deletion_requests_status_idx
  ON account_deletion_requests (status, requested_at DESC);

ALTER TABLE account_deletion_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE account_deletion_requests FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS account_deletion_requests_select_policy ON account_deletion_requests;
DROP POLICY IF EXISTS account_deletion_requests_insert_policy ON account_deletion_requests;
DROP POLICY IF EXISTS account_deletion_requests_update_policy ON account_deletion_requests;

CREATE POLICY account_deletion_requests_select_policy ON account_deletion_requests
  AS PERMISSIVE
  FOR SELECT
  TO nexstock_app_user
  USING (
    user_id = app_current_user_id()
    OR (tenant_id IS NOT NULL AND tenant_id = app_current_tenant_id())
    OR COALESCE((SELECT u.is_platform_admin FROM users u WHERE u.id = app_current_user_id()), false) = true
  );

CREATE POLICY account_deletion_requests_insert_policy ON account_deletion_requests
  AS PERMISSIVE
  FOR INSERT
  TO nexstock_app_user
  WITH CHECK (
    user_id = app_current_user_id()
    AND (tenant_id IS NULL OR tenant_id = app_current_tenant_id())
  );

CREATE POLICY account_deletion_requests_update_policy ON account_deletion_requests
  AS PERMISSIVE
  FOR UPDATE
  TO nexstock_app_user
  USING (
    user_id = app_current_user_id()
    OR COALESCE((SELECT u.is_platform_admin FROM users u WHERE u.id = app_current_user_id()), false) = true
  )
  WITH CHECK (
    user_id = app_current_user_id()
    OR COALESCE((SELECT u.is_platform_admin FROM users u WHERE u.id = app_current_user_id()), false) = true
  );

GRANT SELECT, INSERT, UPDATE ON TABLE account_deletion_requests TO nexstock_app_user;

-- ============================================================================
-- 3. ALIGN UNCUSTOMIZED SUPPORT EMAIL DEFAULT TO SOLE OWNER CONTACT EMAIL
-- ============================================================================

ALTER TABLE subscription_platform_settings
  ALTER COLUMN support_email SET DEFAULT 'sadewbagya58@gmail.com';

UPDATE subscription_platform_settings
  SET support_email = 'sadewbagya58@gmail.com'
  WHERE support_email = 'support@nexstock.app';

-- ============================================================================
-- 4. RECORD MIGRATION VERSION 38
-- ============================================================================

INSERT INTO schema_migrations (version, name, filename)
VALUES (
  38,
  '0038_legal_compliance_consents_and_deletion',
  '0038_legal_compliance_consents_and_deletion.sql'
)
ON CONFLICT (version) DO UPDATE
  SET applied_at = clock_timestamp(),
      filename = EXCLUDED.filename;
