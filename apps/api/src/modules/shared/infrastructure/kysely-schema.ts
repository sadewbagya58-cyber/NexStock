import type { ColumnType, Generated } from 'kysely';

export interface SchemaMigrationsTable {
  version: number;
  name: string;
  filename: string;
  applied_at: Generated<Date>;
  applied_by: Generated<string>;
}

export interface IdempotencyKeysTable {
  tenant_id: string;
  idempotency_key: string;
  actor_user_id: string;
  endpoint: string;
  request_hash: string;
  status: 'PROCESSING' | 'COMPLETED';
  response_status_code: number | null;
  response_body: unknown | null;
  created_at: Generated<Date>;
  expires_at: Date;
}

export interface OutboxEventsTable {
  id: string;
  tenant_id: string;
  aggregate_type: string;
  aggregate_id: string;
  event_type: string;
  payload_json: unknown;
  status: Generated<'PENDING' | 'PROCESSED' | 'FAILED'>;
  created_at: Generated<Date>;
  processed_at: Date | null;
}

export interface AuditLogsTable {
  id: string;
  tenant_id: string;
  actor_user_id: string;
  action: string;
  resource_type: string;
  resource_id: string;
  metadata_json: unknown;
  trace_id: string;
  created_at: Generated<Date>;
}

export interface SyncCommandLogTable {
  tenant_id: string;
  command_id: string;
  branch_id: string;
  device_id: string;
  actor_user_id: string;
  local_seq: number;
  command_type: string;
  status: 'APPLIED' | 'APPLIED_WITH_CONFLICT_FLAG' | 'QUARANTINED';
  conflict_code: string | null;
  response_json: unknown;
  occurred_at: ColumnType<Date, Date | string, Date | string>;
  processed_at: Generated<Date>;
}

export interface SyncConflictsTable {
  id: string;
  tenant_id: string;
  branch_id: string;
  device_id: string;
  command_id: string;
  command_type: string | null;
  conflict_type: string;
  status: Generated<'OPEN' | 'QUARANTINED' | 'RESOLVED' | 'DISMISSED'>;
  details_json: unknown;
  original_payload_json: Generated<unknown>;
  resolution_action: string | null;
  resolution_notes: string | null;
  resolved_by_user_id: string | null;
  created_at: Generated<Date>;
  resolved_at: Date | null;
}

export interface OfflineDevicesTable {
  id: string;
  tenant_id: string;
  branch_id: string;
  user_id: string;
  client_platform: 'WEB_BROWSER' | 'TAURI_DESKTOP' | 'MOBILE_APP' | 'MOBILE_PWA' | 'FLUTTER_MOBILE';
  device_name: string | null;
  app_version: string | null;
  status: Generated<'ACTIVE' | 'REVOKED'>;
  revoked_reason: string | null;
  revoked_by_user_id: string | null;
  revoked_at: Date | null;
  enrolled_at: Generated<Date>;
  last_seen_at: Generated<Date>;
}

// ============================================================================
// Milestone 1 Tables (I18N, ORG, SUB, IAM)
// ============================================================================

export interface CurrenciesTable {
  code: string;
  name: string;
  symbol: string;
  minor_units: number;
  is_active: Generated<boolean>;
}

export type TenantLifecycleStatus =
  | 'TRIALING'
  | 'ACTIVE'
  | 'PENDING_PAYMENT'
  | 'PAYMENT_VERIFICATION_REQUIRED'
  | 'RENEWAL_DUE'
  | 'GRACE_PERIOD'
  | 'EXPIRED'
  | 'READ_ONLY'
  | 'PAST_DUE'
  | 'SUSPENDED'
  | 'CANCELLED';

export interface TenantsTable {
  id: string;
  slug: string;
  legal_name: string;
  base_currency: string;
  default_locale: Generated<string>;
  default_timezone: Generated<string>;
  country_code: Generated<string>;
  status: Generated<TenantLifecycleStatus>;
  shop_display_name?: string | null;
  logo_url?: string | null;
  onboarding_idempotency_key?: string | null;
  created_at: Generated<Date>;
  updated_at: Generated<Date>;
}

export interface BranchesTable {
  id: string;
  tenant_id: string;
  code: string;
  name: string;
  timezone: string;
  country_code: string;
  default_warehouse_id: string | null;
  is_active: Generated<boolean>;
  created_at: Generated<Date>;
  updated_at: Generated<Date>;
}

export interface WarehousesTable {
  id: string;
  tenant_id: string;
  branch_id: string | null;
  code: string;
  name: string;
  allow_negative_stock: Generated<boolean>;
  is_active: Generated<boolean>;
  created_at: Generated<Date>;
  updated_at: Generated<Date>;
}

export interface BranchWarehouseLinksTable {
  id: string;
  tenant_id: string;
  branch_id: string;
  warehouse_id: string;
  is_primary: Generated<boolean>;
  created_at: Generated<Date>;
}

export interface PosRegistersTable {
  id: string;
  tenant_id: string;
  branch_id: string;
  warehouse_id: string;
  code: string;
  name: string;
  last_invoice_seq: Generated<string | number>;
  is_active: Generated<boolean>;
  created_at: Generated<Date>;
}

export interface TenantLocalizationSettingsTable {
  id: string;
  tenant_id: string;
  locale: string;
  timezone: string;
  date_format: string;
  number_format: string;
  currency_display_mode: 'SYMBOL' | 'ISO_CODE' | 'SYMBOL_AND_CODE';
  updated_at: Generated<Date>;
}

export interface TenantExchangeRatesTable {
  id: string;
  tenant_id: string;
  source_currency: string;
  target_currency: string;
  rate: string;
  effective_from: ColumnType<Date, Date | string, Date | string>;
  created_by_user_id: string;
  created_at: Generated<Date>;
}

export interface TaxGroupsTable {
  id: string;
  tenant_id: string;
  code: string;
  name: string;
  country_code: string;
  is_active: Generated<boolean>;
  created_at: Generated<Date>;
}

export interface TaxRatesTable {
  id: string;
  tenant_id: string;
  tax_group_id: string;
  code: string;
  name: string;
  rate_percentage: string;
  is_compound: Generated<boolean>;
  priority: Generated<number>;
  is_active: Generated<boolean>;
  created_at: Generated<Date>;
}

export interface SubscriptionPlansTable {
  id: string;
  code: string;
  name: string;
  description: Generated<string>;
  display_order: Generated<number>;
  is_public: Generated<boolean>;
  is_custom_pricing: Generated<boolean>;
  max_branches: number;
  max_warehouses: number;
  max_registers: number;
  max_users: number;
  max_products: Generated<number>;
  max_storage_mb: Generated<number>;
  monthly_price_amount: string;
  annual_discount_pct: Generated<string>;
  additional_branch_monthly_fee: string | null;
  currency_code: string;
  trial_days: Generated<number>;
  support_level: Generated<string>;
  features_json: unknown;
  is_active: Generated<boolean>;
  version: Generated<number>;
  created_at: Generated<Date>;
  updated_at: Generated<Date>;
}

export interface TenantSubscriptionsTable {
  id: string;
  tenant_id: string;
  plan_id: string;
  billing_mode: Generated<'ADMIN_PROVISIONED' | 'EXTERNAL_PROVIDER'>;
  provider_code: Generated<
    'MANUAL_ADMIN' | 'PAYHERE_LK' | 'STRIPE' | 'PADDLE'
  >;
  billing_cycle: Generated<'MONTHLY' | 'ANNUAL'>;
  status: TenantLifecycleStatus;
  trial_started_at: ColumnType<Date | null, Date | string | null, Date | string | null>;
  trial_ends_at: ColumnType<Date | null, Date | string | null, Date | string | null>;
  trial_converted_at: ColumnType<Date | null, Date | string | null, Date | string | null>;
  current_period_start: ColumnType<Date, Date | string, Date | string>;
  current_period_end: ColumnType<Date, Date | string, Date | string>;
  grace_period_ends_at: ColumnType<Date | null, Date | string | null, Date | string | null>;
  read_only_entered_at: ColumnType<Date | null, Date | string | null, Date | string | null>;
  cancelled_at: ColumnType<Date | null, Date | string | null, Date | string | null>;
  scheduled_plan_id: string | null;
  scheduled_billing_cycle: 'MONTHLY' | 'ANNUAL' | null;
  scheduled_change_effective_at: ColumnType<Date | null, Date | string | null, Date | string | null>;
  additional_branch_slots: Generated<number>;
  custom_monthly_price: string | null;
  custom_limits_json: unknown | null;
  custom_features_json: unknown | null;
  allow_admin_override: Generated<boolean>;
  override_reason: string | null;
  billing_currency_code: Generated<string>;
  cancel_at_period_end: Generated<boolean>;
  cancellation_reason: string | null;
  cancellation_requested_at: ColumnType<Date | null, Date | string | null, Date | string | null>;
  is_grandfathered: Generated<boolean>;
  grandfathered_plan_code: string | null;
  locked_monthly_price: string | null;
  locked_limits_json: unknown | null;
  locked_features_json: unknown | null;
  updated_at: Generated<Date>;
}

export interface SubscriptionPlanPricesTable {
  id: string;
  plan_id: string;
  currency_code: string;
  monthly_price_amount: string;
  annual_discount_pct: Generated<string>;
  additional_branch_monthly_fee: string | null;
  is_starting_from: Generated<boolean>;
  updated_at: Generated<Date>;
}

export interface EnterpriseEnquiriesTable {
  id: string;
  tenant_id: string;
  requested_by_user_id: string;
  contact_name: string;
  contact_email: string;
  contact_phone: string | null;
  business_type: string | null;
  expected_branches: number | null;
  expected_warehouses: number | null;
  expected_registers: number | null;
  expected_users: number | null;
  expected_storage_gb: number | null;
  requested_features_notes: string | null;
  notes: string | null;
  status: Generated<'OPEN' | 'IN_REVIEW' | 'QUOTED' | 'CONVERTED' | 'CLOSED'>;
  quoted_currency_code: string | null;
  quoted_monthly_price: string | null;
  quoted_billing_cycle: 'MONTHLY' | 'ANNUAL' | null;
  contract_months: number | null;
  quoted_max_branches: number | null;
  quoted_max_warehouses: number | null;
  quoted_max_registers: number | null;
  quoted_max_users: number | null;
  quoted_max_products: number | null;
  quoted_max_storage_mb: number | null;
  quoted_features_json: unknown | null;
  quoted_support_terms: string | null;
  quoted_notes: string | null;
  quote_expires_at: ColumnType<Date | null, Date | string | null, Date | string | null>;
  quoted_by_admin_user_id: string | null;
  quoted_at: ColumnType<Date | null, Date | string | null, Date | string | null>;
  customer_decision: 'ACCEPTED' | 'DECLINED' | null;
  customer_decision_notes: string | null;
  customer_decided_at: ColumnType<Date | null, Date | string | null, Date | string | null>;
  customer_decided_by_user_id: string | null;
  generated_invoice_id: string | null;
  created_at: Generated<Date>;
  updated_at: Generated<Date>;
}

export interface SubscriptionInvoicesTable {
  id: string;
  tenant_id: string;
  subscription_id: string;
  invoice_number: string;
  currency_code: string;
  billing_cycle: Generated<'MONTHLY' | 'ANNUAL'>;
  invoice_type: Generated<
    'PLAN_SUBSCRIPTION' | 'TRIAL_CONVERSION' | 'UPGRADE' | 'RENEWAL' | 'BRANCH_ADDON' | 'CUSTOM'
  >;
  target_plan_id: string | null;
  target_billing_cycle: 'MONTHLY' | 'ANNUAL' | null;
  branch_addon_qty: Generated<number>;
  plan_amount: Generated<string>;
  discount_amount: Generated<string>;
  addon_amount: Generated<string>;
  proration_amount: Generated<string>;
  notes: string | null;
  credit_applied_amount: Generated<string>;
  custom_monthly_price: string | null;
  custom_limits_json: unknown | null;
  custom_features_json: unknown | null;
  enterprise_enquiry_id: string | null;
  contract_months: number | null;
  total_amount: string;
  amount_paid: Generated<string>;
  status: 'DRAFT' | 'OPEN' | 'PAID' | 'PAST_DUE' | 'VOID';
  due_date: ColumnType<Date | string, Date | string, Date | string>;
  issued_at: Generated<Date>;
  paid_at: ColumnType<Date | null, Date | string | null, Date | string | null>;
}

export interface SubscriptionPaymentsTable {
  id: string;
  tenant_id: string;
  subscription_invoice_id: string;
  currency_code: string;
  amount: string;
  payment_method:
    | 'BANK_TRANSFER'
    | 'MANUAL_RECEIPT'
    | 'CHEQUE'
    | 'EXTERNAL_GATEWAY_REF';
  reference_number: string;
  recorded_by_user_id: string;
  paid_at: Generated<Date>;
}

export interface SubscriptionPlanHistoryTable {
  id: string;
  tenant_id: string;
  subscription_id: string;
  change_type:
    | 'TRIAL_STARTED'
    | 'TRIAL_CONVERTED'
    | 'UPGRADED'
    | 'DOWNGRADE_SCHEDULED'
    | 'DOWNGRADE_APPLIED'
    | 'DOWNGRADE_CANCELLED'
    | 'RENEWED'
    | 'BRANCH_ADDON_PURCHASED'
    | 'STATUS_CHANGED'
    | 'LIFECYCLE_OVERRIDE'
    | 'CANCELLATION_SCHEDULED'
    | 'CANCELLATION_REVOKED'
    | 'CANCELLED'
    | 'GRANDFATHERED'
    | 'ENTERPRISE_ENQUIRY'
    | 'ENTERPRISE_QUOTED'
    | 'ENTERPRISE_QUOTE_ACCEPTED'
    | 'ENTERPRISE_QUOTE_DECLINED';
  from_plan_id: string | null;
  to_plan_id: string | null;
  from_status: string | null;
  to_status: string | null;
  billing_cycle: Generated<'MONTHLY' | 'ANNUAL'>;
  effective_at: Generated<Date>;
  actor_user_id: string;
  notes: string | null;
  metadata_json: Generated<unknown>;
  created_at: Generated<Date>;
}

export interface SubscriptionBranchAddonsTable {
  id: string;
  tenant_id: string;
  subscription_id: string;
  invoice_id: string | null;
  quantity: number;
  unit_monthly_price: string;
  prorated_amount: string;
  currency_code: string;
  billing_cycle: 'MONTHLY' | 'ANNUAL';
  period_start: ColumnType<Date, Date | string, Date | string>;
  period_end: ColumnType<Date, Date | string, Date | string>;
  status: Generated<'PENDING_PAYMENT' | 'ACTIVE' | 'CANCELLED'>;
  created_at: Generated<Date>;
}

export interface SubscriptionPlatformSettingsTable {
  singleton_id: number;
  manual_bank_transfer_enabled: Generated<boolean>;
  bank_account_name: string;
  bank_name: string;
  bank_branch: string;
  bank_account_number: string;
  bank_instructions: string;
  online_gateway_enabled: Generated<boolean>;
  online_gateway_provider: Generated<'PAYHERE_LK' | 'STRIPE' | 'PADDLE'>;
  super_admin_email: Generated<string>;
  grace_period_days: Generated<number>;
  trial_days_default: Generated<number>;
  support_email: Generated<string>;
  support_phone: Generated<string>;
  support_hours: Generated<string>;
  updated_at: Generated<Date>;
  updated_by_user_id: string | null;
}

export interface SubscriptionPaymentSubmissionsTable {
  id: string;
  tenant_id: string;
  subscription_id: string;
  invoice_id: string;
  target_plan_id: string;
  target_billing_cycle: 'MONTHLY' | 'ANNUAL';
  payment_channel: 'MANUAL_BANK_TRANSFER' | 'ONLINE_GATEWAY';
  gateway_provider: 'PAYHERE_LK' | 'STRIPE' | 'PADDLE' | null;
  expected_amount: string;
  submitted_amount: string;
  currency_code: string;
  payment_reference: string;
  submission_notes: string | null;
  proof_storage_key: string | null;
  proof_file_name: string | null;
  proof_mime_type: string | null;
  proof_file_size: number | null;
  proof_data_bytea: Buffer | null;
  status: Generated<
    'PENDING' | 'SUBMITTED' | 'UNDER_REVIEW' | 'VERIFIED' | 'REJECTED' | 'FAILED'
  >;
  submitted_by_user_id: string;
  submitted_at: ColumnType<Date | null, Date | string | null, Date | string | null>;
  reviewed_by_user_id: string | null;
  reviewed_at: ColumnType<Date | null, Date | string | null, Date | string | null>;
  rejection_reason: string | null;
  gateway_transaction_id: string | null;
  gateway_payload_json: unknown | null;
  verified_payment_id: string | null;
  idempotency_key: string | null;
  created_at: Generated<Date>;
  updated_at: Generated<Date>;
}

export interface SubscriptionGatewayWebhookLogsTable {
  id: string;
  tenant_id: string;
  provider_code: 'PAYHERE_LK' | 'STRIPE' | 'PADDLE';
  provider_event_id: string;
  submission_id: string;
  gateway_transaction_id: string;
  event_status: string;
  payload_json: unknown;
  processed_at: Generated<Date>;
}

export interface PlatformAdminAccountsTable {
  user_id: string;
  email: string;
  platform_role: 'SUPER_ADMIN' | 'BILLING_ADMIN' | 'SUPPORT_ADMIN' | 'ANALYST';
  status: Generated<'ACTIVE' | 'SUSPENDED'>;
  mfa_enforced: Generated<boolean>;
  totp_enabled: Generated<boolean>;
  totp_secret_base32: string | null;
  mfa_verified_until: ColumnType<Date | null, Date | string | null, Date | string | null>;
  pin_hash: string | null;
  pin_salt: string | null;
  pin_failed_attempts: Generated<number>;
  pin_locked_until: ColumnType<Date | null, Date | string | null, Date | string | null>;
  pin_verified_until: ColumnType<Date | null, Date | string | null, Date | string | null>;
  pin_updated_at: ColumnType<Date | null, Date | string | null, Date | string | null>;
  last_login_at: ColumnType<Date | null, Date | string | null, Date | string | null>;
  created_by_user_id: string | null;
  created_at: Generated<Date>;
  updated_at: Generated<Date>;
}

export interface SubscriptionNotificationsTable {
  id: string;
  tenant_id: string;
  subscription_id: string;
  event_type:
    | 'TRIAL_STARTED'
    | 'TRIAL_ENDING_SOON'
    | 'RENEWAL_APPROACHING'
    | 'PAYMENT_INITIATED'
    | 'PAYMENT_SUBMITTED'
    | 'PAYMENT_VERIFIED'
    | 'PAYMENT_REJECTED'
    | 'SUBSCRIPTION_UPGRADED'
    | 'DOWNGRADE_SCHEDULED'
    | 'DOWNGRADE_APPROACHING'
    | 'SUBSCRIPTION_EXPIRED'
    | 'GRACE_PERIOD_STARTED'
    | 'READ_ONLY_ACTIVATED'
    | 'RENEWAL_COMPLETED'
    | 'SUBSCRIPTION_SUSPENDED'
    | 'SUBSCRIPTION_RESTORED'
    | 'BRANCH_ADDON_PURCHASED'
    | 'CANCELLATION_SCHEDULED'
    | 'PLAN_OVERRIDDEN'
    | 'ENTERPRISE_QUOTED'
    | 'ENTERPRISE_QUOTE_ACCEPTED'
    | 'ENTERPRISE_QUOTE_DECLINED';
  dedupe_key: string | null;
  severity: 'INFO' | 'WARNING' | 'CRITICAL' | 'SUCCESS';
  title: string;
  message: string;
  metadata_json: Generated<unknown>;
  is_read: Generated<boolean>;
  read_at: ColumnType<Date | null, Date | string | null, Date | string | null>;
  read_by_user_id: string | null;
  created_at: Generated<Date>;
}

export interface DevicePushSubscriptionsTable {
  id: string;
  tenant_id: string | null;
  user_id: string;
  endpoint: string;
  p256dh_key: string;
  auth_key: string;
  platform_source: Generated<'WEB' | 'MOBILE_WEB' | 'ANDROID_TWA' | 'DESKTOP'>;
  device_label: string | null;
  permission_state: Generated<'GRANTED' | 'DENIED' | 'DEFAULT'>;
  status: Generated<'ACTIVE' | 'EXPIRED' | 'REVOKED' | 'FAILED'>;
  failure_count: Generated<number>;
  last_error: string | null;
  last_delivered_at: ColumnType<Date | null, Date | string | null, Date | string | null>;
  created_at: Generated<Date>;
  updated_at: Generated<Date>;
}

export interface PlatformAnnouncementsTable {
  id: string;
  scope: 'GLOBAL' | 'TARGETED';
  title: string;
  message: string;
  severity: Generated<'INFO' | 'WARNING' | 'CRITICAL' | 'SUCCESS'>;
  is_active: Generated<boolean>;
  recipient_count: Generated<number>;
  created_by_user_id: string;
  published_at: Generated<Date>;
  expires_at: ColumnType<Date | null, Date | string | null, Date | string | null>;
  created_at: Generated<Date>;
}

export interface PlatformAnnouncementTargetsTable {
  id: string;
  announcement_id: string;
  tenant_id: string;
  created_at: Generated<Date>;
}

export interface NotificationUserReadsTable {
  id: string;
  tenant_id: string;
  user_id: string;
  source_kind: 'SUBSCRIPTION' | 'ANNOUNCEMENT';
  source_id: string;
  read_at: Generated<Date>;
}

export interface NotificationDeliveryLogsTable {
  id: string;
  tenant_id: string | null;
  user_id: string | null;
  push_subscription_id: string | null;
  notification_kind: 'SUBSCRIPTION' | 'ANNOUNCEMENT';
  notification_id: string;
  event_type: string;
  delivery_channel: 'WEB_PUSH' | 'REALTIME_SSE' | 'IN_APP_ONLY';
  delivery_status:
    | 'PENDING'
    | 'DELIVERED'
    | 'FAILED'
    | 'EXPIRED_SUBSCRIPTION'
    | 'SKIPPED_UNCONFIGURED';
  provider_status_code: number | null;
  error_message: string | null;
  attempted_at: Generated<Date>;
}

export interface SubscriptionPlanConfigHistoryTable {
  id: string;
  plan_id: string;
  plan_code: string;
  version: number;
  changed_by_user_id: string;
  previous_config_json: unknown;
  new_config_json: unknown;
  change_reason: string | null;
  created_at: Generated<Date>;
}

export interface PlatformAuditLogsTable {
  id: string;
  actor_user_id: string;
  actor_role: string;
  target_tenant_id: string | null;
  action: string;
  resource_type: string;
  resource_id: string;
  previous_state_json: unknown | null;
  new_state_json: unknown | null;
  correlation_id: string;
  ip_address: string | null;
  metadata_json: Generated<unknown>;
  created_at: Generated<Date>;
}

export interface PlatformSystemAlertsTable {
  id: string;
  event_category:
    | 'LIFECYCLE_FAILURE'
    | 'PAYMENT_VERIFICATION_FAILURE'
    | 'WEBHOOK_FAILURE'
    | 'RENEWAL_FAILURE'
    | 'UNAUTHORIZED_ACCESS'
    | 'AUDIT_FAILURE'
    | 'BACKUP_FAILURE'
    | 'SYNC_ERROR'
    | 'DB_ERROR';
  severity: 'INFO' | 'WARNING' | 'CRITICAL';
  status: Generated<'OPEN' | 'ACKNOWLEDGED' | 'RESOLVED'>;
  tenant_id: string | null;
  summary: string;
  details_json: Generated<unknown>;
  trace_id: string | null;
  resolved_by_user_id: string | null;
  resolved_at: ColumnType<Date | null, Date | string | null, Date | string | null>;
  created_at: Generated<Date>;
}

export interface BackupVerificationRunsTable {
  id: string;
  trigger_type: 'MANUAL_CHECK' | 'SCHEDULED_CHECK' | 'SNAPSHOT_EXPORT';
  triggered_by_user_id: string;
  status: 'VERIFIED' | 'WARNING' | 'FAILED';
  tables_verified: number;
  rls_policies_verified: number;
  ledger_checks_passed: boolean;
  checksum_sha256: string;
  duration_ms: number;
  findings_json: Generated<unknown>;
  created_at: Generated<Date>;
}

export interface UsersTable {
  id: string;
  email: string;
  full_name: string;
  is_platform_admin: Generated<boolean>;
  created_at: Generated<Date>;
  updated_at: Generated<Date>;
}

export interface TenantMembershipsTable {
  id: string;
  tenant_id: string;
  user_id: string;
  status: Generated<'INVITED' | 'ACTIVE' | 'DISABLED' | 'DEACTIVATED' | 'SUSPENDED' | 'REVOKED'>;
  all_locations_access: Generated<boolean>;
  pin_hash: string | null;
  suspension_reason: string | null;
  created_at: Generated<Date>;
  updated_at: Generated<Date>;
}

export interface RolesTable {
  id: string;
  tenant_id: string;
  code: string;
  name: string;
  description: string | null;
  is_system_role: Generated<boolean>;
  created_at: Generated<Date>;
  updated_at: Generated<Date>;
}

export interface RolePermissionsTable {
  id: string;
  tenant_id: string;
  role_id: string;
  permission_key: string;
  created_at: Generated<Date>;
}

export interface MemberRoleAssignmentsTable {
  id: string;
  tenant_id: string;
  membership_id: string;
  role_id: string;
  created_at: Generated<Date>;
}

export interface MemberLocationScopesTable {
  id: string;
  tenant_id: string;
  membership_id: string;
  branch_id: string | null;
  warehouse_id: string | null;
  created_at: Generated<Date>;
}

export interface SupervisorOverrideLogsTable {
  id: string;
  tenant_id: string;
  branch_id: string;
  actor_user_id: string;
  supervisor_user_id: string;
  permission_key: string;
  action_description: string;
  resource_id: string;
  created_at: Generated<Date>;
}

// ============================================================================
// Phase 2 Core Inventory Tables (CAT, PUR, INV)
// ============================================================================

export interface CategoriesTable {
  id: string;
  tenant_id: string;
  origin_branch_id: ColumnType<string | null, string | null | undefined, string | null | undefined>;
  parent_id: string | null;
  name: string;
  description: string | null;
  color: ColumnType<string | null, string | null | undefined, string | null | undefined>;
  status: Generated<'ACTIVE' | 'ARCHIVED'>;
  sync_version: Generated<string | number>;
  created_at: Generated<Date>;
  updated_at: Generated<Date>;
  archived_at: ColumnType<Date | null, Date | string | null, Date | string | null>;
}

export interface UnitsOfMeasureTable {
  code: string;
  name: string;
  category: 'WEIGHT' | 'VOLUME' | 'COUNT' | 'LENGTH';
  base_unit_code: string;
  conversion_to_base: string;
  decimal_precision: number;
  is_fractional: boolean;
  is_active: boolean;
  created_at: Generated<Date>;
}

export interface ProductsTable {
  id: string;
  tenant_id: string;
  origin_branch_id: ColumnType<string | null, string | null | undefined, string | null | undefined>;
  sku: string;
  name: string;
  description: string | null;
  product_type: Generated<'STANDARD' | 'SERVICE' | 'BUNDLE'>;
  tracking_mode: Generated<'NONE' | 'BATCH' | 'BATCH_EXPIRY' | 'SERIAL'>;
  valuation_method: Generated<'MOVING_AVG' | 'FIFO'>;
  allocation_policy: Generated<'FEFO' | 'FIFO' | 'MANUAL'>;
  require_batch_selling_price: Generated<boolean>;
  status: Generated<'ACTIVE' | 'ARCHIVED'>;
  category_id: string | null;
  base_uom: string;
  product_qty_mode: Generated<'STANDARD' | 'VARIABLE'>;
  measurement_category: 'WEIGHT' | 'VOLUME' | 'COUNT' | 'LENGTH' | null;
  purchase_uom: string | null;
  price_uom: string | null;
  allowed_selling_uoms: Generated<unknown>;
  qty_decimal_precision: Generated<number>;
  featured_pos: Generated<boolean>;
  density_g_per_ml: string | null;
  purchase_cost: string;
  selling_price: string;
  tax_group_id: string | null;
  track_inventory: Generated<boolean>;
  reorder_point: Generated<string>;
  reorder_qty: Generated<string>;
  image_url: string | null;
  image_alt: string | null;
  primary_barcode: string | null;
  sync_version: Generated<string | number>;
  created_at: Generated<Date>;
  updated_at: Generated<Date>;
  archived_at: ColumnType<Date | null, Date | string | null, Date | string | null>;
}

export interface ProductBarcodesTable {
  id: string;
  tenant_id: string;
  product_id: string;
  barcode: string;
  barcode_type: Generated<'EAN13' | 'EAN8' | 'UPCA' | 'UPCE' | 'CODE128' | 'CODE39' | 'ITF' | 'QR' | 'CUSTOM'>;
  uom_code: string;
  is_primary: Generated<boolean>;
  is_active: Generated<boolean>;
  stock_intake_lot_id?: ColumnType<string | null, string | null | undefined, string | null | undefined>;
  batch_id?: ColumnType<string | null, string | null | undefined, string | null | undefined>;
  branch_id?: ColumnType<string | null, string | null | undefined, string | null | undefined>;
  warehouse_id?: ColumnType<string | null, string | null | undefined, string | null | undefined>;
  conversion_factor_to_base?: ColumnType<string | null, string | null | undefined, string | null | undefined>;
  price_source_mode?: Generated<'INHERIT' | 'INTAKE_SPECIFIC' | 'BATCH_SPECIFIC' | 'PACKAGE_EXPLICIT'>;
  selling_price_override?: ColumnType<string | null, string | null | undefined, string | null | undefined>;
  label_note?: ColumnType<string | null, string | null | undefined, string | null | undefined>;
  deactivated_at?: ColumnType<Date | null, Date | string | null | undefined, Date | string | null | undefined>;
  created_at: Generated<Date>;
  updated_at: Generated<Date>;
}

export interface TenantBarcodeSettingsTable {
  tenant_id: string;
  barcode_management_enabled: Generated<boolean>;
  internal_generation_enabled: Generated<boolean>;
  internal_prefix: Generated<string>;
  labels_enabled: Generated<boolean>;
  hardware_scanner_enabled: Generated<boolean>;
  camera_scanner_enabled: Generated<boolean>;
  auto_add_to_cart: Generated<boolean>;
  increment_on_duplicate: Generated<boolean>;
  unknown_barcode_action: Generated<'PROMPT' | 'IGNORE' | 'MANUAL_SEARCH'>;
  default_scan_mode: Generated<'HARDWARE' | 'CAMERA' | 'MANUAL'>;
  created_at: Generated<Date>;
  updated_at: Generated<Date>;
}

export interface ProductMediaAssetsTable {
  id: string;
  tenant_id: string;
  file_name: string;
  mime_type: 'image/jpeg' | 'image/png' | 'image/webp';
  file_size: number;
  storage_path: string;
  data_base64: string;
  created_at: Generated<Date>;
}

export interface ProductUnitConversionsTable {
  id: string;
  tenant_id: string;
  product_id: string;
  uom_code: string;
  uom_name: string;
  conversion_factor_to_base: string;
  is_default_purchasing: Generated<boolean>;
  is_default_selling: Generated<boolean>;
  selling_price?: ColumnType<string | null, string | null | undefined, string | null | undefined>;
  is_active: Generated<boolean>;
  created_at: Generated<Date>;
  updated_at: Generated<Date>;
}

export interface SuppliersTable {
  id: string;
  tenant_id: string;
  code: string;
  business_name: string;
  contact_person: string | null;
  email: string | null;
  phone: string | null;
  address: string | null;
  tax_registration_number: string | null;
  notes: string | null;
  status: Generated<'ACTIVE' | 'ARCHIVED'>;
  sync_version: Generated<string | number>;
  created_at: Generated<Date>;
  updated_at: Generated<Date>;
  archived_at: ColumnType<Date | null, Date | string | null, Date | string | null>;
}

export interface SupplierProductsTable {
  id: string;
  tenant_id: string;
  supplier_id: string;
  product_id: string;
  supplier_sku: string | null;
  supplier_product_name: string | null;
  unit_cost: string | null;
  currency_code: string | null;
  minimum_order_qty: string | null;
  lead_time_days: number | null;
  is_preferred: Generated<boolean>;
  created_at: Generated<Date>;
  updated_at: Generated<Date>;
}

export type StockMovementTypeDb =
  | 'OPENING_STOCK'
  | 'STOCK_IN'
  | 'STOCK_OUT'
  | 'ADJUSTMENT_POSITIVE'
  | 'ADJUSTMENT_NEGATIVE'
  | 'WASTE_OUT'
  | 'CORRECTION_REVERSAL'
  | 'CUSTOMER_RETURN_RESTOCK'
  | 'SUPPLIER_RETURN'
  | 'TRANSFER_OUT'
  | 'TRANSFER_IN';

export interface StockLedgerEntriesTable {
  id: string;
  tenant_id: string;
  branch_id: string;
  warehouse_id: string;
  product_id: string;
  batch_id: string | null;
  serial_id: string | null;
  supplier_id: string | null;
  movement_type: StockMovementTypeDb;
  uom_code: string;
  input_qty: string;
  conversion_factor_to_base: string;
  qty_delta: string;
  balance_before: string;
  balance_after: string;
  unit_cost: string;
  total_cost_delta: Generated<string>;
  reference_type: string | null;
  reference_id: string | null;
  reversed_entry_id: string | null;
  reason: string | null;
  negative_stock_override_applied: Generated<boolean>;
  actor_user_id: string;
  idempotency_key: string;
  occurred_at: ColumnType<Date, Date | string, Date | string>;
  recorded_at: Generated<Date>;
  metadata_json: Generated<unknown>;
  entry_source: Generated<
    | 'OPENING_BALANCE'
    | 'PURCHASE_RECEIPT'
    | 'POS_SALE'
    | 'POS_VOID'
    | 'CUSTOMER_RETURN'
    | 'SUPPLIER_RETURN'
    | 'STOCKTAKE'
    | 'STOCK_TRANSFER'
    | 'UOM_CORRECTION'
    | 'WASTE'
    | 'MANUAL'
    | 'MANUAL_WEIGHT'
    | 'SCALE_WEIGHT'
    | 'SYSTEM_REVERSAL'
  >;
  stock_intake_lot_id?: ColumnType<string | null, string | null | undefined, string | null | undefined>;
}

export interface InventoryBalancesTable {
  id: string;
  tenant_id: string;
  branch_id: string;
  warehouse_id: string;
  product_id: string;
  uom_code: string;
  qty_on_hand: string;
  qty_reserved: Generated<string>;
  qty_in_transit: Generated<string>;
  qty_damaged: Generated<string>;
  moving_avg_cost: Generated<string>;
  total_inventory_value: Generated<string>;
  last_ledger_entry_id: string;
  last_movement_at: ColumnType<Date, Date | string, Date | string>;
  sync_version: Generated<string | number>;
  updated_at: Generated<Date>;
}

export interface PosShiftsTable {
  id: string;
  tenant_id: string;
  branch_id: string;
  register_id: string;
  opened_by_user_id: string;
  closed_by_user_id: string | null;
  currency_code: string;
  opening_cash_float: Generated<string>;
  expected_closing_cash: Generated<string>;
  counted_closing_cash: string | null;
  cash_variance: string | null;
  status: Generated<'OPEN' | 'CLOSED'>;
  opened_at: Generated<Date>;
  closed_at: Date | string | null;
  notes: string | null;
  metadata_json: Generated<unknown>;
}

export interface PosCashAdjustmentsTable {
  id: string;
  tenant_id: string;
  branch_id: string;
  register_id: string;
  shift_id: string;
  adjustment_type: 'CASH_IN' | 'CASH_OUT' | 'CASH_REFUND';
  amount: string;
  currency_code: string;
  reason: string;
  pos_return_id?: ColumnType<string | null, string | null | undefined, string | null | undefined>;
  source_type?: Generated<'MANUAL' | 'POS_RETURN'>;
  performed_by_user_id: string;
  created_at: Generated<Date>;
}

export interface SalesInvoicesTable {
  id: string;
  tenant_id: string;
  branch_id: string;
  warehouse_id: string;
  register_id: string;
  shift_id: string | null;
  customer_id: string | null;
  cashier_user_id: string;
  invoice_number: string;
  status: Generated<'COMPLETED' | 'VOIDED'>;
  currency_code: string;
  exchange_rate_to_base: Generated<string>;
  subtotal_amount: string;
  discount_amount: Generated<string>;
  tax_amount: Generated<string>;
  rounding_adjustment: Generated<string>;
  grand_total: string;
  total_paid: string;
  change_given: Generated<string>;
  customer_name: string | null;
  notes: string | null;
  voided_at: Date | string | null;
  void_reason: string | null;
  voided_by_user_id: string | null;
  idempotency_key: string;
  created_at: Generated<Date>;
  metadata_json: Generated<unknown>;
}

export interface SalesInvoiceLinesTable {
  id: string;
  tenant_id: string;
  invoice_id: string;
  line_number: number;
  product_id: string;
  sku: string;
  product_name: string;
  uom_code: string;
  quantity: string;
  unit_price: string;
  discount_amount: Generated<string>;
  tax_amount: Generated<string>;
  line_total: string;
  tax_rate_snapshot: Generated<unknown>;
  unit_cost_snapshot: Generated<string>;
  batch_id: string | null;
  serial_id: string | null;
  serial_group_id: ColumnType<string | null, string | null | undefined, string | null | undefined>;
  serial_number: ColumnType<string | null, string | null | undefined, string | null | undefined>;
  serial_internal_barcode: ColumnType<string | null, string | null | undefined, string | null | undefined>;
  original_entered_qty: string | null;
  original_uom_code: string | null;
  conversion_factor_to_base: string | null;
  normalized_base_qty: string | null;
  price_uom: string | null;
  price_per_price_uom: string | null;
  entry_source: Generated<'BARCODE_SCAN' | 'MANUAL' | 'MANUAL_WEIGHT' | 'SCALE_WEIGHT' | 'QUICK_PICK' | 'API'>;
  stock_intake_lot_id?: ColumnType<string | null, string | null | undefined, string | null | undefined>;
  intake_code_snapshot?: ColumnType<string | null, string | null | undefined, string | null | undefined>;
  scanned_barcode?: ColumnType<string | null, string | null | undefined, string | null | undefined>;
  created_at: Generated<Date>;
}

export interface SalesPaymentsTable {
  id: string;
  tenant_id: string;
  invoice_id: string;
  payment_method: 'CASH' | 'CARD' | 'OTHER' | 'CREDIT' | 'BANK_TRANSFER' | 'CHEQUE';
  amount: string;
  currency_code: string;
  status: Generated<'COMPLETED' | 'VOIDED'>;
  tendered_amount: string;
  change_amount: Generated<string>;
  card_reference: string | null;
  card_last_four: string | null;
  notes: string | null;
  recorded_by_user_id: string;
  created_at: Generated<Date>;
}

// ============================================================================
// Phase 4 Advanced Inventory Tables (Batches, Serials, Cost Layers, Stocktakes)
// ============================================================================

export type BatchStatusDb =
  | 'ACTIVE'
  | 'QUARANTINED'
  | 'EXPIRED'
  | 'INACTIVE'
  | 'DAMAGED'
  | 'DEPLETED';

export interface InventoryBatchesTable {
  id: string;
  tenant_id: string;
  branch_id: ColumnType<string | null, string | null | undefined, string | null | undefined>;
  product_id: string;
  warehouse_id: string;
  batch_number: string;
  supplier_id: string | null;
  status: Generated<BatchStatusDb>;
  received_date: ColumnType<Date, Date | string, Date | string>;
  manufacturing_date: ColumnType<Date | null, Date | string | null, Date | string | null>;
  expiry_date: ColumnType<Date | null, Date | string | null, Date | string | null>;
  initial_quantity: string;
  current_quantity: Generated<string>;
  reserved_quantity: Generated<string>;
  unit_cost: Generated<string>;
  selling_price: ColumnType<string | null, string | number | null | undefined, string | number | null | undefined>;
  min_selling_price: ColumnType<string | null, string | number | null | undefined, string | number | null | undefined>;
  max_discount_pct: ColumnType<string | null, string | number | null | undefined, string | number | null | undefined>;
  batch_pricing_mode: Generated<'EXPLICIT' | 'INHERIT_PRODUCT'>;
  internal_barcode: ColumnType<string | null, string | null | undefined, string | null | undefined>;
  internal_barcode_type: ColumnType<
    'CODE128' | 'GS1_128' | 'EAN13' | 'EAN8' | 'UPCA' | 'UPCE' | 'CODE39' | 'ITF' | 'QR' | 'CUSTOM',
    'CODE128' | 'GS1_128' | 'EAN13' | 'EAN8' | 'UPCA' | 'UPCE' | 'CODE39' | 'ITF' | 'QR' | 'CUSTOM' | undefined,
    'CODE128' | 'GS1_128' | 'EAN13' | 'EAN8' | 'UPCA' | 'UPCE' | 'CODE39' | 'ITF' | 'QR' | 'CUSTOM' | undefined
  >;
  goods_receipt_id: ColumnType<string | null, string | null | undefined, string | null | undefined>;
  goods_receipt_line_id: ColumnType<string | null, string | null | undefined, string | null | undefined>;
  currency_code: string;
  quarantine_reason: string | null;
  created_at: Generated<Date>;
  updated_at: Generated<Date>;
}

export type SerialStatusDb =
  | 'IN_STOCK'
  | 'RESERVED'
  | 'SOLD'
  | 'RETURNED'
  | 'QUARANTINED'
  | 'DAMAGED'
  | 'WRITTEN_OFF';

export interface SerialStockGroupsTable {
  id: string;
  tenant_id: string;
  branch_id: string;
  warehouse_id: string;
  product_id: string;
  supplier_id: string | null;
  goods_receipt_id: string | null;
  group_code: string;
  purchase_cost: string;
  selling_price: string;
  currency_code: string;
  initial_quantity: number;
  remaining_quantity: number;
  received_at: Generated<Date>;
  notes: string | null;
  created_by_user_id: string | null;
  created_at: Generated<Date>;
  updated_at: Generated<Date>;
}

export interface SerialBarcodePrintLogsTable {
  id: string;
  tenant_id: string;
  branch_id: string | null;
  product_id: string;
  serial_group_id: string | null;
  serial_id: string;
  internal_barcode: string;
  label_format:
    | 'THERMAL_40X30'
    | 'THERMAL_50X30'
    | 'THERMAL_50X40'
    | 'THERMAL_58'
    | 'THERMAL_80'
    | 'A4_SHEET';
  is_reprint: Generated<boolean>;
  printed_by_user_id: string;
  printed_at: Generated<Date>;
}

export interface InventorySerialsTable {
  id: string;
  tenant_id: string;
  product_id: string;
  batch_id: string | null;
  serial_group_id: ColumnType<string | null, string | null | undefined, string | null | undefined>;
  warehouse_id: string;
  branch_id: string;
  serial_number: string;
  internal_barcode: ColumnType<string | null, string | null | undefined, string | null | undefined>;
  status: Generated<SerialStatusDb>;
  unit_cost: Generated<string>;
  selling_price: ColumnType<string | null, string | null | undefined, string | null | undefined>;
  currency_code: string;
  label_print_count: Generated<number>;
  last_label_printed_at: Date | string | null;
  received_at: Generated<Date>;
  sold_at: Date | string | null;
  last_movement_id: string | null;
  last_sale_invoice_id: string | null;
  notes: string | null;
  created_at: Generated<Date>;
  updated_at: Generated<Date>;
}

export interface InventorySerialTransitionsTable {
  id: string;
  tenant_id: string;
  serial_id: string;
  from_status: string;
  to_status: string;
  reference_type: string | null;
  reference_id: string | null;
  actor_user_id: string;
  notes: string | null;
  occurred_at: Generated<Date>;
}

export interface InventoryCostLayersTable {
  id: string;
  tenant_id: string;
  warehouse_id: string;
  product_id: string;
  batch_id: string | null;
  ledger_entry_id: string;
  layer_date: ColumnType<Date, Date | string, Date | string>;
  received_qty: string;
  remaining_qty: string;
  unit_cost: string;
  currency_code: string;
  status: Generated<'OPEN' | 'DEPLETED'>;
  created_at: Generated<Date>;
  updated_at: Generated<Date>;
}

export type StocktakeScopeDb = 'FULL_WAREHOUSE' | 'CATEGORY' | 'PARTIAL';
export type StocktakeStatusDb =
  | 'DRAFT'
  | 'IN_PROGRESS'
  | 'SUBMITTED'
  | 'APPROVED'
  | 'REJECTED'
  | 'POSTED';

export interface StocktakeSessionsTable {
  id: string;
  tenant_id: string;
  count_number: string;
  branch_id: string;
  warehouse_id: string;
  scope: StocktakeScopeDb;
  category_id: string | null;
  status: Generated<StocktakeStatusDb>;
  started_at: Date | string | null;
  completed_at: Date | string | null;
  counted_by_user_id: string | null;
  reviewed_by_user_id: string | null;
  rejection_reason: string | null;
  notes: string | null;
  sync_version: Generated<string | number>;
  created_at: Generated<Date>;
  updated_at: Generated<Date>;
}

export interface StocktakeLinesTable {
  id: string;
  tenant_id: string;
  session_id: string;
  product_id: string;
  batch_id: string | null;
  expected_qty: string;
  counted_qty: string | null;
  variance_qty: string | null;
  unit_cost: Generated<string>;
  variance_value: Generated<string>;
  adjustment_movement_id: string | null;
  notes: string | null;
}

// ============================================================================
// Phase 7.1 Tables (HRM, Employee Management & Flexible Payroll)
// ============================================================================

export type EmploymentStatus =
  | 'ACTIVE'
  | 'PROBATION'
  | 'INACTIVE'
  | 'SUSPENDED'
  | 'TERMINATED';

export type PayrollFrequency = 'MONTHLY' | 'WEEKLY' | 'DAILY';

export type DocumentCategory =
  | 'NIC_PASSPORT'
  | 'CONTRACT'
  | 'CERTIFICATE'
  | 'RESUME'
  | 'OTHER';

export type SalaryPaymentMethod = 'BANK_TRANSFER' | 'CASH' | 'CHEQUE';

export type SalaryComponentType = 'EARNING' | 'DEDUCTION';

export type SalaryCalculationType = 'FIXED_AMOUNT' | 'PERCENTAGE_OF_BASIC';

export type PayrollRunStatus =
  | 'DRAFT'
  | 'PENDING_APPROVAL'
  | 'APPROVED'
  | 'PARTIALLY_PAID'
  | 'PAID'
  | 'CANCELLED';

export type PayrollPaymentStatus = 'UNPAID' | 'PARTIALLY_PAID' | 'PAID';

export interface EmployeesTable {
  id: string;
  tenant_id: string;
  employee_code: string;
  first_name: string;
  last_name: string;
  display_name: string;
  email: string | null;
  phone: string | null;
  national_id: string | null;
  gender: string | null;
  date_of_birth: ColumnType<Date | string | null, Date | string | null, Date | string | null>;
  joined_date: ColumnType<Date | string, Date | string, Date | string>;
  designation: string;
  department: string;
  employment_status: Generated<EmploymentStatus>;
  payroll_frequency: Generated<PayrollFrequency>;
  primary_branch_id: string | null;
  primary_warehouse_id: string | null;
  linked_user_id: string | null;
  avatar_url: string | null;
  bank_name: string | null;
  bank_account_number: string | null;
  bank_branch: string | null;
  epf_number: string | null;
  address_line1: string | null;
  address_line2: string | null;
  city: string | null;
  district: string | null;
  postal_code: string | null;
  leaving_date: ColumnType<Date | string | null, Date | string | null, Date | string | null>;
  emergency_contact_name: string | null;
  emergency_contact_phone: string | null;
  notes: string | null;
  created_at: Generated<Date>;
  updated_at: Generated<Date>;
}

export interface EmployeeBranchAssignmentsTable {
  id: string;
  tenant_id: string;
  employee_id: string;
  branch_id: string;
  is_primary: Generated<boolean>;
  assigned_at: Generated<Date>;
}

export interface EmployeeWarehouseAssignmentsTable {
  id: string;
  tenant_id: string;
  employee_id: string;
  warehouse_id: string;
  is_primary: Generated<boolean>;
  assigned_at: Generated<Date>;
}

export interface EmployeeDocumentsTable {
  id: string;
  tenant_id: string;
  employee_id: string;
  document_category: DocumentCategory;
  document_title: string;
  file_name: string;
  file_size: number;
  mime_type: string;
  storage_path: string;
  data_base64: string;
  uploaded_by_user_id: string;
  notes: string | null;
  created_at: Generated<Date>;
  updated_at: Generated<Date>;
}

export interface EmployeeSalaryStructuresTable {
  id: string;
  tenant_id: string;
  employee_id: string;
  effective_from: ColumnType<Date | string, Date | string, Date | string>;
  basic_salary: string;
  currency_code: string;
  payment_method: Generated<SalaryPaymentMethod>;
  is_active: Generated<boolean>;
  notes: string | null;
  created_at: Generated<Date>;
  updated_at: Generated<Date>;
}

export interface EmployeeSalaryComponentsTable {
  id: string;
  tenant_id: string;
  structure_id: string;
  component_type: SalaryComponentType;
  component_name: string;
  calculation_type: SalaryCalculationType;
  component_value: string;
  is_taxable: Generated<boolean>;
  is_statutory: Generated<boolean>;
  is_enabled: Generated<boolean>;
  proration_rule: Generated<'PRORATE' | 'FULL'>;
}

export interface PayrollRunsTable {
  id: string;
  tenant_id: string;
  run_number: string;
  frequency: PayrollFrequency;
  period_start: ColumnType<Date | string, Date | string, Date | string>;
  period_end: ColumnType<Date | string, Date | string, Date | string>;
  payment_date: ColumnType<Date | string, Date | string, Date | string>;
  currency_code: string;
  status: Generated<PayrollRunStatus>;
  total_gross_pay: Generated<string>;
  total_deductions: Generated<string>;
  total_net_pay: Generated<string>;
  total_paid_amount: Generated<string>;
  employee_count: Generated<number>;
  created_by_user_id: string;
  approved_by_user_id: string | null;
  approved_at: ColumnType<Date | string | null, Date | string | null, Date | string | null>;
  notes: string | null;
  created_at: Generated<Date>;
  updated_at: Generated<Date>;
}

export interface PayrollItemsTable {
  id: string;
  tenant_id: string;
  payroll_run_id: string;
  employee_id: string;
  basic_salary: Generated<string>;
  allowances_total: Generated<string>;
  overtime_hours: Generated<string>;
  overtime_pay: Generated<string>;
  bonus_pay: Generated<string>;
  commissions_pay: Generated<string>;
  gross_pay: Generated<string>;
  deductions_total: Generated<string>;
  net_pay: Generated<string>;
  paid_amount: Generated<string>;
  payment_status: Generated<PayrollPaymentStatus>;
  components_snapshot: Generated<unknown>;
  calculation_breakdown: Generated<unknown>;
  notes: string | null;
  created_at: Generated<Date>;
  updated_at: Generated<Date>;
}

export interface PayrollPaymentsTable {
  id: string;
  tenant_id: string;
  payroll_run_id: string;
  payroll_item_id: string;
  employee_id: string;
  payment_method: SalaryPaymentMethod;
  payment_amount: string;
  currency_code: string;
  payment_date: ColumnType<Date | string, Date | string, Date | string>;
  reference_number: string | null;
  recorded_by_user_id: string;
  notes: string | null;
  created_at: Generated<Date>;
}

export interface EmployeeWorkSchedulesTable {
  id: string;
  tenant_id: string;
  employee_id: string;
  shift_name: Generated<string>;
  shift_type: Generated<'DAY' | 'NIGHT' | 'ROTATING'>;
  shift_start_time: Generated<string>;
  shift_end_time: Generated<string>;
  break_duration_minutes: Generated<number>;
  monday_working: Generated<boolean>;
  tuesday_working: Generated<boolean>;
  wednesday_working: Generated<boolean>;
  thursday_working: Generated<boolean>;
  friday_working: Generated<boolean>;
  saturday_working: Generated<boolean>;
  sunday_working: Generated<boolean>;
  effective_from: ColumnType<Date | string, Date | string, Date | string>;
  effective_to: ColumnType<Date | string | null, Date | string | null, Date | string | null>;
  is_active: Generated<boolean>;
  notes: string | null;
  created_at: Generated<Date>;
  updated_at: Generated<Date>;
}

export interface EmployeeAttendanceTable {
  id: string;
  tenant_id: string;
  employee_id: string;
  attendance_date: ColumnType<Date | string, Date | string, Date | string>;
  check_in_time: ColumnType<Date | string | null, Date | string | null, Date | string | null>;
  check_out_time: ColumnType<Date | string | null, Date | string | null, Date | string | null>;
  status: Generated<'PRESENT' | 'ABSENT' | 'LATE' | 'HALF_DAY' | 'PAID_LEAVE' | 'NO_PAY_LEAVE' | 'WEEKLY_OFF' | 'PUBLIC_HOLIDAY'>;
  latitude: string | number | null;
  longitude: string | number | null;
  gps_verified: Generated<boolean>;
  notes: string | null;
  is_manual: Generated<boolean>;
  adjustment_reason: string | null;
  adjusted_by_user_id: string | null;
  created_at: Generated<Date>;
  updated_at: Generated<Date>;
}

export interface EmployeeLeaveRequestsTable {
  id: string;
  tenant_id: string;
  employee_id: string;
  leave_type: 'ANNUAL' | 'CASUAL' | 'SICK' | 'NO_PAY' | 'HALF_DAY' | 'SPECIAL';
  start_date: ColumnType<Date | string, Date | string, Date | string>;
  end_date: ColumnType<Date | string, Date | string, Date | string>;
  days_count: string | number;
  is_half_day: Generated<boolean>;
  reason: string;
  status: Generated<'PENDING' | 'APPROVED' | 'REJECTED' | 'CANCELLED'>;
  requested_by_user_id: string | null;
  reviewed_by_user_id: string | null;
  reviewed_at: ColumnType<Date | string | null, Date | string | null, Date | string | null>;
  review_notes: string | null;
  created_at: Generated<Date>;
  updated_at: Generated<Date>;
}

export interface EmployeeLeaveBalancesTable {
  id: string;
  tenant_id: string;
  employee_id: string;
  year: number;
  leave_type: 'ANNUAL' | 'CASUAL' | 'SICK' | 'NO_PAY' | 'HALF_DAY' | 'SPECIAL';
  annual_entitlement: Generated<string | number>;
  used_days: Generated<string | number>;
  pending_days: Generated<string | number>;
  created_at: Generated<Date>;
  updated_at: Generated<Date>;
}

export interface OrgHolidaysTable {
  id: string;
  tenant_id: string;
  holiday_date: ColumnType<Date | string, Date | string, Date | string>;
  name: string;
  holiday_type: Generated<'PUBLIC' | 'ORG' | 'SPECIAL'>;
  is_recurring: Generated<boolean>;
  notes: string | null;
  created_at: Generated<Date>;
}

export interface OrgPayrollSettingsTable {
  tenant_id: string;
  proration_method: Generated<'CALENDAR_DAYS' | 'WORKING_DAYS' | 'FIXED_30_DAYS'>;
  gps_attendance_enabled: Generated<boolean>;
  allowance_proration_policy: Generated<'PRORATE' | 'FULL'>;
  workplace_latitude: string | number | null;
  workplace_longitude: string | number | null;
  geofence_radius_meters: Generated<number>;
  created_at: Generated<Date>;
  updated_at: Generated<Date>;
}

export interface ExpenseCategoriesTable {
  id: string;
  tenant_id: string;
  code: string;
  name: string;
  description: string | null;
  is_active: Generated<boolean>;
  is_system_default: Generated<boolean>;
  created_at: Generated<Date>;
  updated_at: Generated<Date>;
}

export interface ExpensesTable {
  id: string;
  tenant_id: string;
  reference_number: string;
  title: string;
  description: string | null;
  category_id: string;
  amount: string | number;
  currency_code: string;
  expense_date: string | Date;
  vendor_payee: string | null;
  payment_method: Generated<'CASH' | 'BANK_TRANSFER' | 'CARD' | 'CHEQUE' | 'OTHER'>;
  branch_id: string | null;
  status: Generated<'DRAFT' | 'PENDING_APPROVAL' | 'APPROVED' | 'REJECTED' | 'PAID'>;
  rejection_reason: string | null;
  created_by_user_id: string;
  submitted_at: Date | string | null;
  submitted_by_user_id: string | null;
  approved_at: Date | string | null;
  approved_by_user_id: string | null;
  rejected_at: Date | string | null;
  rejected_by_user_id: string | null;
  paid_at: Date | string | null;
  paid_by_user_id: string | null;
  payment_reference: string | null;
  payment_notes: string | null;
  created_at: Generated<Date>;
  updated_at: Generated<Date>;
}

export interface ExpenseAttachmentsTable {
  id: string;
  tenant_id: string;
  expense_id: string;
  file_name: string;
  file_size_bytes: number;
  mime_type: string;
  storage_path: string;
  data_base64: string;
  uploaded_by_user_id: string;
  created_at: Generated<Date>;
}

export interface CustomersTable {
  id: string;
  tenant_id: string;
  customer_number: string;
  name: string;
  email: string | null;
  phone: string | null;
  address: string | null;
  address_line1: ColumnType<string | null, string | null | undefined, string | null | undefined>;
  city: ColumnType<string | null, string | null | undefined, string | null | undefined>;
  postal_code: ColumnType<string | null, string | null | undefined, string | null | undefined>;
  company_name: ColumnType<string | null, string | null | undefined, string | null | undefined>;
  tax_id: string | null;
  notes: string | null;
  status: Generated<'ACTIVE' | 'INACTIVE' | 'ARCHIVED'>;
  created_at: Generated<Date>;
  updated_at: Generated<Date>;
}

export interface CustomerCreditSettingsTable {
  id: string;
  tenant_id: string;
  default_credit_limit: string | number;
  default_credit_terms: Generated<'IMMEDIATE' | 'NET_7' | 'NET_14' | 'NET_30' | 'NET_60' | 'NET_90' | 'CUSTOM'>;
  default_custom_days: number | null;
  approval_policy: Generated<'AUTO_WITHIN_LIMIT' | 'ALWAYS_REQUIRE_APPROVAL' | 'THRESHOLD_REQUIRED' | 'OVERRIDE_ONLY'>;
  approval_threshold_amount: string | number;
  require_approval_for_overrides: Generated<boolean>;
  require_approval_for_adjustments: Generated<boolean>;
  interest_enabled: Generated<boolean>;
  interest_calculation_mode: Generated<'DAILY' | 'MONTHLY' | 'ANNUAL' | 'FIXED'>;
  interest_rate_percentage: string | number;
  interest_grace_period_days: Generated<number>;
  compounding_enabled: Generated<boolean>;
  late_fee_enabled: Generated<boolean>;
  late_fee_type: Generated<'FIXED' | 'PERCENTAGE' | 'PER_DAY'>;
  late_fee_amount: string | number;
  late_fee_percentage: string | number;
  late_fee_grace_period_days: Generated<number>;
  late_fee_max_amount: string | number;
  auto_hold_enabled: Generated<boolean>;
  auto_hold_max_overdue_days: Generated<number>;
  auto_hold_max_overdue_amount: string | number;
  auto_hold_utilization_threshold: string | number;
  currency_code: Generated<string>;
  created_at: Generated<Date>;
  updated_at: Generated<Date>;
}

export interface CustomerCreditAccountsTable {
  id: string;
  tenant_id: string;
  customer_id: string;
  account_number: string;
  credit_limit: string | number;
  current_balance: string | number;
  available_credit: string | number;
  total_credit_sales: string | number;
  total_payments: string | number;
  total_interest_charged: string | number;
  total_late_fees: string | number;
  total_written_off: string | number;
  unallocated_payment_balance: string | number;
  credit_terms: Generated<'IMMEDIATE' | 'NET_7' | 'NET_14' | 'NET_30' | 'NET_60' | 'NET_90' | 'CUSTOM'>;
  custom_term_days: number | null;
  status: Generated<'ACTIVE' | 'ON_HOLD' | 'SUSPENDED' | 'BLOCKED' | 'CLOSED'>;
  hold_reason: string | null;
  held_at: Date | string | null;
  held_by_user_id: string | null;
  risk_classification: Generated<'LOW_RISK' | 'MEDIUM_RISK' | 'HIGH_RISK' | 'CRITICAL_RISK'>;
  branch_id: string | null;
  currency_code: Generated<string>;
  opened_at: Generated<Date>;
  closed_at: Date | string | null;
  closed_by_user_id: string | null;
  created_by_user_id: string;
  created_at: Generated<Date>;
  updated_at: Generated<Date>;
}

export interface CustomerCreditLimitHistoryTable {
  id: string;
  tenant_id: string;
  account_id: string;
  previous_limit: string | number;
  new_limit: string | number;
  change_type: 'INITIAL' | 'INCREASE' | 'DECREASE' | 'TEMPORARY_OVERRIDE' | 'RESTORE';
  reason: string;
  effective_date: Generated<string | Date>;
  expiry_date: string | Date | null;
  requested_by_user_id: string;
  approved_by_user_id: string | null;
  approval_status: Generated<'PENDING' | 'APPROVED' | 'REJECTED'>;
  created_at: Generated<Date>;
}

export interface CustomerCreditTransactionsTable {
  id: string;
  tenant_id: string;
  account_id: string;
  customer_id: string;
  branch_id: string | null;
  transaction_reference: string;
  transaction_type:
    | 'OPENING_BALANCE'
    | 'CREDIT_SALE'
    | 'PAYMENT'
    | 'SALES_RETURN'
    | 'CREDIT_NOTE'
    | 'DEBIT_NOTE'
    | 'INTEREST_CHARGE'
    | 'LATE_FEE'
    | 'ADJUSTMENT_DEBIT'
    | 'ADJUSTMENT_CREDIT'
    | 'PAYMENT_REVERSAL'
    | 'CREDIT_REVERSAL'
    | 'WRITE_OFF'
    | 'ADVANCE_PAYMENT';
  entry_direction: 'DEBIT' | 'CREDIT';
  amount: string | number;
  currency_code: Generated<string>;
  balance_after: string | number;
  unpaid_amount: string | number;
  transaction_date: string | Date;
  posting_date: Generated<Date>;
  due_date: string | Date | null;
  source_reference_type: string;
  source_reference_id: string | null;
  source_reference_number: string | null;
  description: string;
  created_by_user_id: string;
  approval_id: string | null;
  reversal_of_transaction_id: string | null;
  is_reversed: Generated<boolean>;
  reversed_at: Date | string | null;
  reversed_by_user_id: string | null;
  created_at: Generated<Date>;
  updated_at: Generated<Date>;
}

export interface CustomerCreditPaymentsTable {
  id: string;
  tenant_id: string;
  account_id: string;
  customer_id: string;
  payment_reference: string;
  receipt_number: string;
  amount: string | number;
  allocated_amount: string | number;
  unallocated_amount: string | number;
  currency_code: Generated<string>;
  payment_date: string | Date;
  payment_method: 'CASH' | 'BANK_TRANSFER' | 'CARD' | 'CHEQUE' | 'OTHER';
  external_reference: string | null;
  branch_id: string | null;
  received_by_user_id: string;
  status: Generated<'COMPLETED' | 'REVERSED'>;
  reversal_reason: string | null;
  reversed_at: Date | string | null;
  reversed_by_user_id: string | null;
  notes: string | null;
  created_at: Generated<Date>;
  updated_at: Generated<Date>;
}

export interface CustomerCreditAllocationsTable {
  id: string;
  tenant_id: string;
  payment_id: string;
  invoice_id: string | null;
  transaction_id: string;
  amount: string | number;
  allocated_at: Generated<Date>;
  allocated_by_user_id: string;
  status: Generated<'ACTIVE' | 'REVERSED'>;
  reversal_reason: string | null;
  reversed_at: Date | string | null;
  reversed_by_user_id: string | null;
}

export interface CustomerCreditApprovalsTable {
  id: string;
  tenant_id: string;
  approval_type: 'CREDIT_SALE' | 'LIMIT_CHANGE' | 'LIMIT_OVERRIDE' | 'MANUAL_ADJUSTMENT' | 'INTEREST_WAIVER' | 'WRITE_OFF';
  reference_id: string | null;
  account_id: string;
  requested_by_user_id: string;
  approved_by_user_id: string | null;
  status: Generated<'PENDING' | 'APPROVED' | 'REJECTED'>;
  requested_amount: string | number | null;
  reason: string;
  rejection_reason: string | null;
  decided_at: Date | string | null;
  created_at: Generated<Date>;
}

export interface CustomerCreditInterestEntriesTable {
  id: string;
  tenant_id: string;
  account_id: string;
  transaction_id: string | null;
  source_invoice_id: string | null;
  calculation_period_start: string | Date;
  calculation_period_end: string | Date;
  eligible_principal: string | number;
  rate_percentage: string | number;
  calculation_mode: string;
  calculated_amount: string | number;
  status: Generated<'POSTED' | 'WAIVED' | 'REVERSED'>;
  waiver_reason: string | null;
  waived_by_user_id: string | null;
  waived_at: Date | string | null;
  created_at: Generated<Date>;
}

export interface CustomerCreditLateFeeEntriesTable {
  id: string;
  tenant_id: string;
  account_id: string;
  transaction_id: string | null;
  source_invoice_id: string | null;
  fee_type: string;
  overdue_days: number;
  fee_amount: string | number;
  status: Generated<'POSTED' | 'WAIVED' | 'REVERSED'>;
  waiver_reason: string | null;
  waived_by_user_id: string | null;
  waived_at: Date | string | null;
  created_at: Generated<Date>;
}

export interface CustomerCreditCollectionsTable {
  id: string;
  tenant_id: string;
  account_id: string;
  customer_id: string;
  follow_up_date: string | Date;
  collector_user_id: string;
  contact_method: 'PHONE' | 'VISIT' | 'EMAIL' | 'MESSAGE' | 'OTHER';
  contact_person: string | null;
  notes: string;
  promise_to_pay_date: string | Date | null;
  promise_amount: string | number | null;
  outcome: 'PROMISED_TO_PAY' | 'DISPUTED' | 'UNREACHABLE' | 'REFUSED' | 'FOLLOW_UP_REQUIRED' | 'PAID' | 'OTHER';
  next_follow_up_date: string | Date | null;
  created_at: Generated<Date>;
}

export interface CustomerCreditWriteoffsTable {
  id: string;
  tenant_id: string;
  account_id: string;
  customer_id: string;
  transaction_id: string;
  original_outstanding: string | number;
  writeoff_amount: string | number;
  remaining_balance: string | number;
  reason: string;
  supporting_notes: string | null;
  approved_by_user_id: string;
  created_at: Generated<Date>;
}

export interface CustomerCreditNotesTable {
  id: string;
  tenant_id: string;
  account_id: string;
  customer_id: string;
  transaction_id: string;
  note_number: string;
  note_type: 'CREDIT_NOTE' | 'DEBIT_NOTE' | 'ADJUSTMENT';
  amount: string | number;
  reason: string;
  reference_invoice_id: string | null;
  approved_by_user_id: string | null;
  created_by_user_id: string;
  created_at: Generated<Date>;
}

export interface TenantInvitationsTable {
  id: string;
  tenant_id: string;
  email: string;
  role_code: string;
  employee_id: string | null;
  token_hash: string;
  code_encrypted: string | null;
  failed_attempts: Generated<number>;
  locked_until: ColumnType<Date | null, Date | string | null, Date | string | null>;
  status: 'PENDING' | 'ACCEPTED' | 'EXPIRED' | 'CANCELLED' | 'FAILED';
  invited_by_user_id: string;
  accepted_by_user_id: string | null;
  expires_at: ColumnType<Date, Date | string, Date | string>;
  accepted_at: ColumnType<Date | null, Date | string | null, Date | string | null>;
  cancelled_at: ColumnType<Date | null, Date | string | null, Date | string | null>;
  created_at: Generated<Date>;
  updated_at: Generated<Date>;
}

export interface PurchaseOrdersTable {
  id: string;
  tenant_id: string;
  branch_id: string;
  warehouse_id: string;
  supplier_id: string;
  po_number: string;
  status: Generated<'DRAFT' | 'APPROVED' | 'PARTIALLY_RECEIVED' | 'RECEIVED' | 'CANCELLED'>;
  currency_code: string;
  total_amount: Generated<string>;
  notes: string | null;
  expected_at: ColumnType<Date | null, Date | string | null, Date | string | null>;
  created_by_user_id: string;
  approved_by_user_id: string | null;
  approved_at: ColumnType<Date | null, Date | string | null, Date | string | null>;
  created_at: Generated<Date>;
  updated_at: Generated<Date>;
}

export interface PurchaseOrderLinesTable {
  id: string;
  tenant_id: string;
  purchase_order_id: string;
  line_number: number;
  product_id: string;
  ordered_uom: string;
  ordered_qty: string;
  conversion_factor_to_base: string;
  normalized_base_qty: string;
  received_base_qty: Generated<string>;
  unit_cost: string;
  line_total: string;
  created_at: Generated<Date>;
}

export interface GoodsReceiptsTable {
  id: string;
  tenant_id: string;
  purchase_order_id: string | null;
  supplier_id: string;
  branch_id: string;
  warehouse_id: string;
  grn_number: string;
  status: Generated<'POSTED' | 'CANCELLED'>;
  currency_code: string;
  total_cost: Generated<string>;
  notes: string | null;
  received_by_user_id: string;
  idempotency_key: string;
  received_at: ColumnType<Date, Date | string, Date | string>;
  created_at: Generated<Date>;
}

export interface GoodsReceiptLinesTable {
  id: string;
  tenant_id: string;
  goods_receipt_id: string;
  purchase_order_line_id: string | null;
  line_number: number;
  product_id: string;
  received_uom: string;
  received_qty: string;
  conversion_factor_to_base: string;
  normalized_base_qty: string;
  unit_cost_per_received_uom: string;
  unit_cost_per_base_uom: string;
  line_total_cost: string;
  batch_number: string | null;
  expiry_date: ColumnType<Date | null, Date | string | null, Date | string | null>;
  batch_id: ColumnType<string | null, string | null | undefined, string | null | undefined>;
  manufacturing_date: ColumnType<Date | null, Date | string | null | undefined, Date | string | null | undefined>;
  selling_price: ColumnType<string | null, string | number | null | undefined, string | number | null | undefined>;
  ledger_entry_id: string | null;
  created_at: Generated<Date>;
}

export interface SupplierReturnsTable {
  id: string;
  tenant_id: string;
  supplier_id: string;
  goods_receipt_id: string | null;
  branch_id: string;
  warehouse_id: string;
  return_number: string;
  product_id: string;
  return_uom: string;
  return_qty: string;
  conversion_factor_to_base: string;
  normalized_base_qty: string;
  unit_cost: string;
  total_cost: string;
  reason: string;
  ledger_entry_id: string | null;
  created_by_user_id: string;
  idempotency_key: string;
  created_at: Generated<Date>;
}

export interface PosReturnsTable {
  id: string;
  tenant_id: string;
  invoice_id: string;
  branch_id: string;
  warehouse_id: string;
  shift_id?: ColumnType<string | null, string | null | undefined, string | null | undefined>;
  register_id?: ColumnType<string | null, string | null | undefined, string | null | undefined>;
  cash_adjustment_id?: ColumnType<string | null, string | null | undefined, string | null | undefined>;
  return_number: string;
  reason: string;
  refund_method: 'CASH' | 'CARD' | 'CREDIT_ADJUSTMENT' | 'OTHER';
  refund_status?: Generated<'PAID' | 'PENDING' | 'RECORDED' | 'FAILED'>;
  refund_paid_at?: ColumnType<Date | null, Date | string | null | undefined, Date | string | null | undefined>;
  refund_paid_by_user_id?: ColumnType<string | null, string | null | undefined, string | null | undefined>;
  refund_reference?: ColumnType<string | null, string | null | undefined, string | null | undefined>;
  total_refund_amount: string;
  currency_code: string;
  created_by_user_id: string;
  idempotency_key: string;
  created_at: Generated<Date>;
}

export interface PosReturnLinesTable {
  id: string;
  tenant_id: string;
  pos_return_id: string;
  invoice_line_id: string;
  product_id: string;
  return_uom: string;
  return_qty: string;
  conversion_factor_to_base: string;
  normalized_base_qty: string;
  restock_condition: Generated<'RESELLABLE' | 'DAMAGED'>;
  unit_price: string;
  refund_amount: string;
  batch_id: ColumnType<string | null, string | null | undefined, string | null | undefined>;
  serial_id: ColumnType<string | null, string | null | undefined, string | null | undefined>;
  stock_intake_lot_id?: ColumnType<string | null, string | null | undefined, string | null | undefined>;
  ledger_entry_id: string | null;
  disposition_status?: Generated<'PENDING_INSPECTION' | 'PARTIAL' | 'RESTOCKED' | 'WASTED' | 'MIXED' | 'DAMAGED_UNPOSTED'>;
  restocked_base_qty?: Generated<string>;
  wasted_base_qty?: Generated<string>;
  pending_base_qty?: Generated<string>;
  waste_log_id?: ColumnType<string | null, string | null | undefined, string | null | undefined>;
  created_at: Generated<Date>;
}

export interface PosReturnDispositionsTable {
  id: string;
  tenant_id: string;
  pos_return_id: string;
  pos_return_line_id: string;
  disposition_type: 'RESTOCK' | 'WASTE';
  quantity: string;
  uom_code: string;
  normalized_base_qty: string;
  from_restocked_stock: Generated<boolean>;
  waste_log_id: string | null;
  ledger_entry_id: string | null;
  reason_code: string | null;
  notes: string | null;
  actor_user_id: string;
  idempotency_key: string | null;
  created_at: Generated<Date>;
}

export interface WasteReasonsTable {
  id: string;
  tenant_id: string;
  code: string;
  name: string;
  description: string | null;
  is_system_default: Generated<boolean>;
  requires_description: Generated<boolean>;
  is_active: Generated<boolean>;
  sort_order: Generated<number>;
  created_by_user_id: string | null;
  created_at: Generated<Date>;
  updated_at: Generated<Date>;
}

export interface WasteLogsTable {
  id: string;
  tenant_id: string;
  waste_number: string;
  branch_id: string;
  warehouse_id: string;
  source_type: Generated<'MANUAL' | 'CUSTOMER_RETURN'>;
  source_reference_id: string | null;
  status: Generated<'DRAFT' | 'CONFIRMED' | 'CANCELLED' | 'REVERSED'>;
  reason_id: string;
  reason_code: string;
  reason_name: string;
  description: string | null;
  currency_code: string;
  total_base_qty: Generated<string>;
  total_cost: Generated<string>;
  sync_command_id: string | null;
  created_by_user_id: string;
  confirmed_by_user_id: string | null;
  confirmed_at: ColumnType<Date | null, Date | string | null | undefined, Date | string | null | undefined>;
  cancelled_by_user_id: string | null;
  cancelled_at: ColumnType<Date | null, Date | string | null | undefined, Date | string | null | undefined>;
  reversed_by_user_id: string | null;
  reversed_at: ColumnType<Date | null, Date | string | null | undefined, Date | string | null | undefined>;
  reversal_reason: string | null;
  idempotency_key: string | null;
  created_at: Generated<Date>;
  updated_at: Generated<Date>;
}

export interface WasteLogLinesTable {
  id: string;
  tenant_id: string;
  waste_log_id: string;
  line_number: number;
  product_id: string;
  batch_id: string | null;
  serial_id: string | null;
  stock_intake_lot_id: string | null;
  pos_return_line_id: string | null;
  sales_invoice_id: string | null;
  sales_invoice_line_id: string | null;
  waste_uom: string;
  waste_qty: string;
  conversion_factor_to_base: string;
  normalized_base_qty: string;
  deducted_from_on_hand: Generated<boolean>;
  valuation_method_snapshot: Generated<'MOVING_AVG' | 'FIFO'>;
  unit_cost_snapshot: Generated<string>;
  total_cost_snapshot: Generated<string>;
  consumed_cost_layers_json: ColumnType<unknown, unknown, unknown>;
  prior_batch_status: string | null;
  prior_serial_status: string | null;
  ledger_entry_id: string | null;
  reversal_ledger_entry_id: string | null;
  notes: string | null;
  created_at: Generated<Date>;
  updated_at: Generated<Date>;
}

export interface PricingSettingsTable {
  tenant_id: string;
  default_pricing_method: Generated<'PROFIT_MARGIN' | 'COST_MARKUP'>;
  default_target_percentage: Generated<string>;
  default_cost_basis: Generated<'LAST_PURCHASE_COST' | 'MOVING_AVERAGE_COST' | 'HIGHEST_RECENT_COST'>;
  default_rounding_rule: Generated<
    'NONE' | 'NEAREST_0_01' | 'NEAREST_0_50' | 'NEAREST_1' | 'NEAREST_5' | 'NEAREST_10' | 'CEIL_0_50' | 'CEIL_1' | 'CEIL_5' | 'CEIL_10'
  >;
  default_min_margin_pct: Generated<string>;
  default_max_discount_pct: Generated<string>;
  branch_approval_policy: Generated<'OWNER_ADMIN_ONLY' | 'BRANCH_MANAGER_OWN_BRANCH'>;
  allow_self_approval: Generated<boolean>;
  auto_create_suggestions_on_cost_change: Generated<boolean>;
  auto_create_suggestions_on_cost_decrease: Generated<boolean>;
  batch_pricing_fallback_policy: Generated<'BLOCK_MISSING' | 'ALLOW_PRODUCT_FALLBACK'>;
  default_batch_allocation_policy: Generated<'FEFO' | 'FIFO'>;
  updated_by_user_id: string | null;
  created_at: Generated<Date>;
  updated_at: Generated<Date>;
}

export interface ProductPricingRulesTable {
  tenant_id: string;
  product_id: string;
  pricing_method: Generated<'PROFIT_MARGIN' | 'COST_MARKUP'>;
  target_percentage: Generated<string>;
  cost_basis: Generated<'LAST_PURCHASE_COST' | 'MOVING_AVERAGE_COST' | 'HIGHEST_RECENT_COST'>;
  rounding_rule: Generated<
    'NONE' | 'NEAREST_0_01' | 'NEAREST_0_50' | 'NEAREST_1' | 'NEAREST_5' | 'NEAREST_10' | 'CEIL_0_50' | 'CEIL_1' | 'CEIL_5' | 'CEIL_10'
  >;
  min_selling_price: string | null;
  min_margin_pct: string | null;
  max_discount_pct: string | null;
  suggestions_enabled: Generated<boolean>;
  effective_date: Generated<string | Date>;
  updated_by_user_id: string | null;
  created_at: Generated<Date>;
  updated_at: Generated<Date>;
}

export interface ProductBranchPricesTable {
  id: string;
  tenant_id: string;
  product_id: string;
  branch_id: string;
  selling_price: string;
  pricing_method: Generated<'PROFIT_MARGIN' | 'COST_MARKUP'>;
  target_percentage: string | null;
  rounding_rule: Generated<
    'NONE' | 'NEAREST_0_01' | 'NEAREST_0_50' | 'NEAREST_1' | 'NEAREST_5' | 'NEAREST_10' | 'CEIL_0_50' | 'CEIL_1' | 'CEIL_5' | 'CEIL_10'
  >;
  min_selling_price: string | null;
  max_discount_pct: string | null;
  effective_date: Generated<string | Date>;
  is_active: Generated<boolean>;
  needs_review: Generated<boolean>;
  review_reason: string | null;
  approved_by_user_id: string | null;
  approved_at: Date | null;
  sync_version: Generated<string | number>;
  created_at: Generated<Date>;
  updated_at: Generated<Date>;
}

export interface PriceSuggestionsTable {
  id: string;
  tenant_id: string;
  product_id: string;
  scope: 'GLOBAL' | 'BRANCH' | 'BATCH';
  branch_id: string | null;
  batch_id: ColumnType<string | null, string | null | undefined, string | null | undefined>;
  source_event_type:
    | 'GRN_POSTED'
    | 'COST_EDIT'
    | 'STOCK_MOVEMENT'
    | 'BRANCH_PROPOSAL'
    | 'GLOBAL_RULE_CHANGE'
    | 'MANUAL_RECALC';
  source_event_key: string | null;
  cost_change_direction: 'INCREASE' | 'DECREASE' | 'UNCHANGED';
  old_cost: string;
  new_cost: string;
  cost_basis: 'LAST_PURCHASE_COST' | 'MOVING_AVERAGE_COST' | 'HIGHEST_RECENT_COST';
  current_selling_price: string;
  suggested_selling_price: string;
  final_approved_price: string | null;
  pricing_method: 'PROFIT_MARGIN' | 'COST_MARKUP';
  target_percentage: string;
  rounding_rule:
    | 'NONE'
    | 'NEAREST_0_01'
    | 'NEAREST_0_50'
    | 'NEAREST_1'
    | 'NEAREST_5'
    | 'NEAREST_10'
    | 'CEIL_0_50'
    | 'CEIL_1'
    | 'CEIL_5'
    | 'CEIL_10';
  reason: string;
  effective_date: Generated<string | Date>;
  market_price: ColumnType<string | null, string | null | undefined, string | null | undefined>;
  market_price_source: ColumnType<string | null, string | null | undefined, string | null | undefined>;
  incoming_purchase_cost: ColumnType<string | null, string | null | undefined, string | null | undefined>;
  moving_avg_cost: ColumnType<string | null, string | null | undefined, string | null | undefined>;
  status: Generated<'PENDING' | 'APPROVED' | 'MODIFIED_APPROVED' | 'REJECTED' | 'DEFERRED' | 'SUPERSEDED'>;
  created_by_user_id: string;
  reviewed_by_user_id: string | null;
  review_notes: string | null;
  deferred_until: string | Date | null;
  created_at: Generated<Date>;
  reviewed_at: Date | null;
}

export interface ProductPriceHistoryTable {
  id: string;
  tenant_id: string;
  product_id: string;
  scope: 'GLOBAL' | 'BRANCH' | 'BATCH';
  branch_id: string | null;
  batch_id: ColumnType<string | null, string | null | undefined, string | null | undefined>;
  suggestion_id: string | null;
  previous_price: string;
  new_price: string;
  cost_snapshot: string;
  pricing_method: 'PROFIT_MARGIN' | 'COST_MARKUP' | null;
  target_percentage: string | null;
  rounding_rule: string | null;
  reason: string;
  actor_user_id: string;
  approver_user_id: string;
  effective_date: Generated<string | Date>;
  approved_at: Generated<Date>;
  created_at: Generated<Date>;
}

export interface BatchPriceHistoryTable {
  id: string;
  tenant_id: string;
  branch_id: string | null;
  product_id: string;
  batch_id: string;
  previous_price: string | null;
  new_price: string;
  cost_snapshot: Generated<string>;
  change_type:
    | 'GRN_INTAKE'
    | 'MANUAL_UPDATE'
    | 'SMART_PRICING_APPROVAL'
    | 'POS_OVERRIDE'
    | 'REVERSAL';
  suggestion_id: string | null;
  reason: string;
  actor_user_id: string;
  approver_user_id: string | null;
  created_at: Generated<Date>;
}

export type ThermalLabelFormatDb =
  | 'THERMAL_40X30'
  | 'THERMAL_50X30'
  | 'THERMAL_50X40'
  | 'THERMAL_58'
  | 'THERMAL_80'
  | 'A4_SHEET';

export interface BatchBarcodePrintLogsTable {
  id: string;
  tenant_id: string;
  branch_id: string | null;
  product_id: string;
  batch_id: string;
  barcode_value: string;
  label_format: ThermalLabelFormatDb;
  print_quantity: number;
  is_reprint: Generated<boolean>;
  printed_by_user_id: string;
  printed_at: Generated<Date>;
}

export interface StockTransfersTable {
  id: string;
  tenant_id: string;
  transfer_number: string;
  source_branch_id: string;
  source_warehouse_id: string;
  destination_branch_id: string;
  destination_warehouse_id: string;
  status: Generated<'DRAFT' | 'IN_TRANSIT' | 'RECEIVED' | 'CANCELLED'>;
  notes: string | null;
  created_by_user_id: string;
  dispatched_by_user_id: string | null;
  received_by_user_id: string | null;
  dispatched_at: Date | null;
  received_at: Date | null;
  idempotency_key: string | null;
  created_at: Generated<Date>;
  updated_at: Generated<Date>;
}

export interface StockTransferLinesTable {
  id: string;
  tenant_id: string;
  transfer_id: string;
  line_number: number;
  product_id: string;
  source_batch_id: string | null;
  destination_batch_id: string | null;
  serial_id: string | null;
  uom_code: string;
  requested_qty: string;
  dispatched_qty: string | null;
  received_qty: string | null;
  transfer_unit_cost: Generated<string>;
  transfer_selling_price: string | null;
  expiry_date: ColumnType<Date | null, Date | string | null, Date | string | null>;
  batch_number_snapshot: string | null;
  dispatch_ledger_entry_id: string | null;
  receive_ledger_entry_id: string | null;
  source_intake_lot_id?: ColumnType<string | null, string | null | undefined, string | null | undefined>;
  destination_intake_lot_id?: ColumnType<string | null, string | null | undefined, string | null | undefined>;
  created_at: Generated<Date>;
}

export type StockIntakeSourceMethodDb =
  | 'GRN'
  | 'OPENING_STOCK'
  | 'STOCK_IN'
  | 'ADJUSTMENT_POSITIVE'
  | 'STOCKTAKE'
  | 'TRANSFER_IN'
  | 'LEGACY_BACKFILL'
  | 'FIFO_LAYER_BACKFILL';

export interface StockIntakeLotsTable {
  id: string;
  tenant_id: string;
  branch_id: string;
  warehouse_id: string;
  product_id: string;
  batch_id: string | null;
  ledger_entry_id: string | null;
  supplier_id: string | null;
  intake_code: string;
  source_method: StockIntakeSourceMethodDb;
  source_reference_type: string | null;
  source_reference_id: string | null;
  received_uom: string;
  received_qty: string;
  conversion_factor_to_base: Generated<string>;
  base_qty_received: string;
  base_qty_remaining: string;
  base_qty_reserved: Generated<string>;
  purchase_cost_per_received_uom: Generated<string>;
  purchase_cost_per_base_uom: Generated<string>;
  pricing_mode: Generated<'INHERIT_PRODUCT' | 'INHERIT_BRANCH' | 'INTAKE_SPECIFIC'>;
  selling_uom: string;
  selling_price: string | null;
  min_selling_price: string | null;
  max_discount_pct: string | null;
  currency_code: Generated<string>;
  is_legacy_aggregate: Generated<boolean>;
  status: Generated<'ACTIVE' | 'DEPLETED' | 'INACTIVE' | 'REVERSED'>;
  config_snapshot_json: Generated<unknown>;
  notes: string | null;
  received_at: ColumnType<Date, Date | string | undefined, Date | string | undefined>;
  created_by_user_id: string | null;
  created_at: Generated<Date>;
  updated_at: Generated<Date>;
}

export type StockConfigAlertResolutionActionDb =
  | 'KEEP_GLOBAL_PRICE'
  | 'SET_INTAKE_SPECIFIC_PRICE'
  | 'CREATE_INTAKE_BARCODE'
  | 'UPDATE_GLOBAL_WITH_APPROVAL'
  | 'UPDATE_UOM_CONVERSION'
  | 'ENABLE_BATCH_TRACKING'
  | 'DISMISS';

export interface StockConfigAlertsTable {
  id: string;
  tenant_id: string;
  branch_id: string;
  warehouse_id: string;
  product_id: string;
  stock_intake_lot_id: string | null;
  batch_id: string | null;
  ledger_entry_id: string | null;
  price_suggestion_id: string | null;
  source_method: string;
  source_event_key: string;
  severity: 'INFO' | 'WARNING' | 'CONFLICT';
  change_types_json: Generated<unknown>;
  previous_config_json: Generated<unknown>;
  incoming_config_json: Generated<unknown>;
  summary: string;
  impact_explanation: string;
  recommended_action: string;
  status: Generated<'PENDING' | 'RESOLVED' | 'DISMISSED'>;
  resolution_action: StockConfigAlertResolutionActionDb | null;
  resolution_notes: string | null;
  resolution_payload_json: unknown | null;
  created_by_user_id: string | null;
  resolved_by_user_id: string | null;
  created_at: Generated<Date>;
  resolved_at: ColumnType<Date | null, Date | string | null | undefined, Date | string | null | undefined>;
  updated_at: Generated<Date>;
}

export interface NexStockDatabase {
  schema_migrations: SchemaMigrationsTable;
  idempotency_keys: IdempotencyKeysTable;
  outbox_events: OutboxEventsTable;
  audit_logs: AuditLogsTable;
  sync_command_log: SyncCommandLogTable;
  sync_conflicts: SyncConflictsTable;
  offline_devices: OfflineDevicesTable;
  currencies: CurrenciesTable;
  units_of_measure: UnitsOfMeasureTable;
  tenants: TenantsTable;
  branches: BranchesTable;
  warehouses: WarehousesTable;
  branch_warehouse_links: BranchWarehouseLinksTable;
  pos_registers: PosRegistersTable;
  tenant_localization_settings: TenantLocalizationSettingsTable;
  tenant_exchange_rates: TenantExchangeRatesTable;
  tax_groups: TaxGroupsTable;
  tax_rates: TaxRatesTable;
  subscription_plans: SubscriptionPlansTable;
  subscription_plan_prices: SubscriptionPlanPricesTable;
  tenant_subscriptions: TenantSubscriptionsTable;
  subscription_invoices: SubscriptionInvoicesTable;
  enterprise_enquiries: EnterpriseEnquiriesTable;
  subscription_payments: SubscriptionPaymentsTable;
  subscription_plan_history: SubscriptionPlanHistoryTable;
  subscription_branch_addons: SubscriptionBranchAddonsTable;
  subscription_platform_settings: SubscriptionPlatformSettingsTable;
  subscription_payment_submissions: SubscriptionPaymentSubmissionsTable;
  subscription_gateway_webhook_logs: SubscriptionGatewayWebhookLogsTable;
  platform_admin_accounts: PlatformAdminAccountsTable;
  subscription_notifications: SubscriptionNotificationsTable;
  device_push_subscriptions: DevicePushSubscriptionsTable;
  platform_announcements: PlatformAnnouncementsTable;
  platform_announcement_targets: PlatformAnnouncementTargetsTable;
  notification_user_reads: NotificationUserReadsTable;
  notification_delivery_logs: NotificationDeliveryLogsTable;
  subscription_plan_config_history: SubscriptionPlanConfigHistoryTable;
  platform_audit_logs: PlatformAuditLogsTable;
  platform_system_alerts: PlatformSystemAlertsTable;
  backup_verification_runs: BackupVerificationRunsTable;
  users: UsersTable;
  tenant_memberships: TenantMembershipsTable;
  roles: RolesTable;
  role_permissions: RolePermissionsTable;
  member_role_assignments: MemberRoleAssignmentsTable;
  member_location_scopes: MemberLocationScopesTable;
  supervisor_override_logs: SupervisorOverrideLogsTable;
  categories: CategoriesTable;
  products: ProductsTable;
  product_barcodes: ProductBarcodesTable;
  product_unit_conversions: ProductUnitConversionsTable;
  suppliers: SuppliersTable;
  supplier_products: SupplierProductsTable;
  stock_ledger_entries: StockLedgerEntriesTable;
  inventory_balances: InventoryBalancesTable;
  pos_shifts: PosShiftsTable;
  pos_cash_adjustments: PosCashAdjustmentsTable;
  sales_invoices: SalesInvoicesTable;
  sales_invoice_lines: SalesInvoiceLinesTable;
  sales_payments: SalesPaymentsTable;
  inventory_batches: InventoryBatchesTable;
  serial_stock_groups: SerialStockGroupsTable;
  serial_barcode_print_logs: SerialBarcodePrintLogsTable;
  inventory_serials: InventorySerialsTable;
  inventory_serial_transitions: InventorySerialTransitionsTable;
  inventory_cost_layers: InventoryCostLayersTable;
  stocktake_sessions: StocktakeSessionsTable;
  stocktake_lines: StocktakeLinesTable;
  tenant_barcode_settings: TenantBarcodeSettingsTable;
  product_media_assets: ProductMediaAssetsTable;
  employees: EmployeesTable;
  employee_branch_assignments: EmployeeBranchAssignmentsTable;
  employee_warehouse_assignments: EmployeeWarehouseAssignmentsTable;
  employee_documents: EmployeeDocumentsTable;
  employee_salary_structures: EmployeeSalaryStructuresTable;
  employee_salary_components: EmployeeSalaryComponentsTable;
  payroll_runs: PayrollRunsTable;
  payroll_items: PayrollItemsTable;
  payroll_payments: PayrollPaymentsTable;
  employee_work_schedules: EmployeeWorkSchedulesTable;
  employee_attendance: EmployeeAttendanceTable;
  employee_leave_requests: EmployeeLeaveRequestsTable;
  employee_leave_balances: EmployeeLeaveBalancesTable;
  org_holidays: OrgHolidaysTable;
  org_payroll_settings: OrgPayrollSettingsTable;
  expense_categories: ExpenseCategoriesTable;
  expenses: ExpensesTable;
  expense_attachments: ExpenseAttachmentsTable;
  customers: CustomersTable;
  customer_credit_settings: CustomerCreditSettingsTable;
  customer_credit_accounts: CustomerCreditAccountsTable;
  customer_credit_limit_history: CustomerCreditLimitHistoryTable;
  customer_credit_transactions: CustomerCreditTransactionsTable;
  customer_credit_payments: CustomerCreditPaymentsTable;
  customer_credit_allocations: CustomerCreditAllocationsTable;
  customer_credit_approvals: CustomerCreditApprovalsTable;
  customer_credit_interest_entries: CustomerCreditInterestEntriesTable;
  customer_credit_late_fee_entries: CustomerCreditLateFeeEntriesTable;
  customer_credit_collections: CustomerCreditCollectionsTable;
  customer_credit_writeoffs: CustomerCreditWriteoffsTable;
  customer_credit_notes: CustomerCreditNotesTable;
  tenant_invitations: TenantInvitationsTable;
  purchase_orders: PurchaseOrdersTable;
  purchase_order_lines: PurchaseOrderLinesTable;
  goods_receipts: GoodsReceiptsTable;
  goods_receipt_lines: GoodsReceiptLinesTable;
  supplier_returns: SupplierReturnsTable;
  pos_returns: PosReturnsTable;
  pos_return_lines: PosReturnLinesTable;
  pricing_settings: PricingSettingsTable;
  product_pricing_rules: ProductPricingRulesTable;
  product_branch_prices: ProductBranchPricesTable;
  price_suggestions: PriceSuggestionsTable;
  product_price_history: ProductPriceHistoryTable;
  batch_price_history: BatchPriceHistoryTable;
  batch_barcode_print_logs: BatchBarcodePrintLogsTable;
  stock_transfers: StockTransfersTable;
  stock_transfer_lines: StockTransferLinesTable;
  stock_intake_lots: StockIntakeLotsTable;
  stock_config_alerts: StockConfigAlertsTable;
  product_branch_assignments: ProductBranchAssignmentsTable;
  category_branch_assignments: CategoryBranchAssignmentsTable;
  waste_reasons: WasteReasonsTable;
  waste_logs: WasteLogsTable;
  waste_log_lines: WasteLogLinesTable;
  pos_return_dispositions: PosReturnDispositionsTable;
  user_legal_consents: UserLegalConsentsTable;
  account_deletion_requests: AccountDeletionRequestsTable;
}

export interface UserLegalConsentsTable {
  id: Generated<string>;
  user_id: string;
  tenant_id: string | null;
  document_type:
    | 'TERMS_OF_SERVICE'
    | 'PRIVACY_POLICY'
    | 'ACCOUNT_DELETION_POLICY'
    | 'SUBSCRIPTION_PAYMENT_DISCLOSURE';
  document_version: string;
  language_code: Generated<'si' | 'en'>;
  platform_source: Generated<'WEB' | 'MOBILE_WEB' | 'ANDROID' | 'DESKTOP'>;
  user_agent: string | null;
  accepted_at: Generated<Date>;
}

export interface AccountDeletionRequestsTable {
  id: Generated<string>;
  user_id: string;
  tenant_id: string | null;
  request_scope: 'USER_ACCOUNT' | 'BUSINESS_WORKSPACE';
  requester_email: string;
  business_name: string | null;
  status: Generated<'SUBMITTED' | 'UNDER_REVIEW' | 'COMPLETED' | 'REJECTED' | 'CANCELLED'>;
  reason: string | null;
  acknowledged_consequences: Generated<boolean>;
  platform_source: Generated<'WEB' | 'MOBILE_WEB' | 'ANDROID' | 'DESKTOP'>;
  resolution_notes: string | null;
  reviewed_by_user_id: string | null;
  reviewed_at: ColumnType<Date | null, Date | string | null, Date | string | null>;
  requested_at: Generated<Date>;
  updated_at: Generated<Date>;
}

export interface ProductBranchAssignmentsTable {
  id: Generated<string>;
  tenant_id: string;
  product_id: string;
  branch_id: string;
  assignment_source: Generated<
    'CREATED' | 'STOCK_MOVEMENT' | 'GRN' | 'TRANSFER_IN' | 'MANUAL_ASSIGN' | 'LEGACY_BACKFILL'
  >;
  status: Generated<'ACTIVE' | 'ARCHIVED'>;
  created_at: Generated<Date>;
  updated_at: Generated<Date>;
}

export interface CategoryBranchAssignmentsTable {
  id: Generated<string>;
  tenant_id: string;
  category_id: string;
  branch_id: string;
  status: Generated<'ACTIVE' | 'ARCHIVED'>;
  created_at: Generated<Date>;
  updated_at: Generated<Date>;
}
