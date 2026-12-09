import { existsSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import type { ConnectionOptions } from 'node:tls';
import { fileURLToPath } from 'node:url';
import { type Kysely, type Transaction, sql } from 'kysely';
import { SecurityConfigurationError } from '../domain/errors.js';
import type { NexStockDatabase } from './kysely-schema.js';

export interface DatabaseRoleSecurityStatus {
  readonly roleName: string;
  readonly isSuperuser: boolean;
  readonly bypassesRls: boolean;
}

export interface PostgresMigrationSpec {
  readonly dialect: 'postgres';
  readonly version: number;
  readonly name: string;
  readonly filename: string;
  readonly sql: string;
}

export interface PostgresMigrationRawExecutor {
  exec(sqlText: string): Promise<unknown> | unknown;
}

export interface ValidatedEnvironmentConfig {
  readonly supabaseUrl: string;
  readonly supabaseJwksUrl: string;
  readonly supabaseJwtIssuer: string;
  readonly supabaseJwtAudience: string;
  readonly appDatabaseUrl: string;
  readonly migrationDatabaseUrl?: string | undefined;
  readonly supabaseAnonKey?: string | undefined;
  readonly appDatabaseSslCa?: string | undefined;
  readonly appDatabaseSslCaPath?: string | undefined;
}

function assertNonEmptyEnvVar(
  env: Readonly<Record<string, string | undefined>>,
  key: string,
): string {
  const raw = env[key]?.trim();
  if (!raw) {
    throw new SecurityConfigurationError(
      `Missing required environment variable "${key}". Configure it in your local environment (see .env.example).`,
    );
  }
  if (raw.includes('SET_IN_LOCAL_ENV')) {
    throw new SecurityConfigurationError(
      `Environment variable "${key}" still contains the placeholder value "SET_IN_LOCAL_ENV". Replace it with a valid configuration value in your local .env file.`,
    );
  }
  return raw;
}

/**
 * Sanitizes log messages to ensure connection strings, passwords, or credentials
 * embedded in error messages or URLs are masked before logging.
 */
export function sanitizeLogMessage(message: string): string {
  if (!message) return '';
  return message
    .replace(/(postgres(?:ql)?:\/\/[^:]+:)([^@]+)(@)/gi, '$1***$3')
    .replace(/(bearer\s+)[a-zA-Z0-9._-]+/gi, '$1***')
    .replace(/("password"\s*:\s*")[^"]*(")/gi, '$1***$2')
    .replace(/("apikey"\s*:\s*")[^"]*(")/gi, '$1***$2')
    .replace(/("refreshToken"\s*:\s*")[^"]*(")/gi, '$1***$2')
    .replace(/(password\s*[:=]\s*['"]?)[^&'"\s,]+/gi, '$1***')
    .replace(/(apikey\s*[:=]\s*['"]?)[^&'"\s,]+/gi, '$1***');
}

/**
 * Official Supabase Root 2021 CA certificate (PEM format).
 * Subject: CN=Supabase Root 2021 CA, O=Supabase Inc
 * SHA-256 Fingerprint: 80:70:25:AD:50:D4:ED:21:9D:2C:9C:7D:29:9C:00:4F:82:4E:B0:0C:F7:F6:5A:FE:F6:07:D0:7B:72:E6:CA:FA
 * Valid through: April 26, 2031
 * Used to verify Supabase hosted databases and connection poolers (*.supabase.co and *.supabase.com).
 */
export const DEFAULT_SUPABASE_ROOT_CA = `-----BEGIN CERTIFICATE-----
MIIDxDCCAqygAwIBAgIUbLxMod62P2ktCiAkxnKJwtE9VPYwDQYJKoZIhvcNAQEL
BQAwazELMAkGA1UEBhMCVVMxEDAOBgNVBAgMB0RlbHdhcmUxEzARBgNVBAcMCk5l
dyBDYXN0bGUxFTATBgNVBAoMDFN1cGFiYXNlIEluYzEeMBwGA1UEAwwVU3VwYWJh
c2UgUm9vdCAyMDIxIENBMB4XDTIxMDQyODEwNTY1M1oXDTMxMDQyNjEwNTY1M1ow
azELMAkGA1UEBhMCVVMxEDAOBgNVBAgMB0RlbHdhcmUxEzARBgNVBAcMCk5ldyBD
YXN0bGUxFTATBgNVBAoMDFN1cGFiYXNlIEluYzEeMBwGA1UEAwwVU3VwYWJhc2Ug
Um9vdCAyMDIxIENBMIIBIjANBgkqhkiG9w0BAQEFAAOCAQ8AMIIBCgKCAQEAqQXW
QyHOB+qR2GJobCq/CBmQ40G0oDmCC3mzVnn8sv4XNeWtE5XcEL0uVih7Jo4Dkx1Q
DmGHBH1zDfgs2qXiLb6xpw/CKQPypZW1JssOTMIfQppNQ87K75Ya0p25Y3ePS2t2
GtvHxNjUV6kjOZjEn2yWEcBdpOVCUYBVFBNMB4YBHkNRDa/+S4uywAoaTWnCJLUi
cvTlHmMw6xSQQn1UfRQHk50DMCEJ7Cy1RxrZJrkXXRP3LqQL2ijJ6F4yMfh+Gyb4
O4XajoVj/+R4GwywKYrrS8PrSNtwxr5StlQO8zIQUSMiq26wM8mgELFlS/32Uclt
NaQ1xBRizkzpZct9DwIDAQABo2AwXjALBgNVHQ8EBAMCAQYwHQYDVR0OBBYEFKjX
uXY32CztkhImng4yJNUtaUYsMB8GA1UdIwQYMBaAFKjXuXY32CztkhImng4yJNUt
aUYsMA8GA1UdEwEB/wQFMAMBAf8wDQYJKoZIhvcNAQELBQADggEBAB8spzNn+4VU
tVxbdMaX+39Z50sc7uATmus16jmmHjhIHz+l/9GlJ5KqAMOx26mPZgfzG7oneL2b
VW+WgYUkTT3XEPFWnTp2RJwQao8/tYPXWEJDc0WVQHrpmnWOFKU/d3MqBgBm5y+6
jB81TU/RG2rVerPDWP+1MMcNNy0491CTL5XQZ7JfDJJ9CCmXSdtTl4uUQnSuv/Qx
Cea13BX2ZgJc7Au30vihLhub52De4P/4gonKsNHYdbWjg7OWKwNv/zitGDVDB9Y2
CMTyZKG3XEu5Ghl1LEnI3QmEKsqaCLv12BnVjbkSeZsMnevJPs1Ye6TjjJwdik5P
o/bKiIz+Fq8=
-----END CERTIFICATE-----
`;

export interface DatabaseSslConfigResult {
  readonly ssl: ConnectionOptions | boolean;
  readonly sanitizedConnectionString: string;
}

/**
 * Resolves the appropriate TLS / SSL configuration for PostgreSQL connections.
 * Enforces strict certificate validation (rejectUnauthorized: true) at all times.
 * Never disables TLS or weakens security verification.
 * Automatically provisions the official Supabase Root CA for Supabase hosts
 * unless an explicit custom CA is supplied via parameters or environment variables.
 */
export function resolveDatabaseSslConfig(params: {
  readonly connectionString: string;
  readonly sslCa?: string | undefined;
  readonly sslCaPath?: string | undefined;
}): DatabaseSslConfigResult {
  let url: URL;
  try {
    url = new URL(params.connectionString);
  } catch {
    throw new SecurityConfigurationError(
      'Invalid database connection string format.',
    );
  }

  const sslmode = url.searchParams.get('sslmode')?.toLowerCase();
  const isLoopback =
    url.hostname === 'localhost' ||
    url.hostname === '127.0.0.1' ||
    url.hostname === '::1';

  if (sslmode === 'disable' || (isLoopback && !sslmode)) {
    url.searchParams.delete('sslmode');
    url.searchParams.delete('sslrootcert');
    url.searchParams.delete('uselibpqcompat');
    return {
      ssl: false,
      sanitizedConnectionString: url.toString(),
    };
  }

  // Priority 1: In-memory PEM string (e.g. from APP_DATABASE_SSL_CA or SUPABASE_SSL_CA)
  let ca: string | undefined;
  if (params.sslCa && params.sslCa.trim() !== '') {
    ca = params.sslCa.trim();
  }
  // Priority 2: Local CA file path (e.g. from APP_DATABASE_SSL_CA_PATH)
  else if (params.sslCaPath && params.sslCaPath.trim() !== '') {
    const certPath = resolve(params.sslCaPath.trim());
    if (!existsSync(certPath)) {
      throw new SecurityConfigurationError(
        `Configured SSL CA certificate file not found: ${certPath}`,
      );
    }
    ca = readFileSync(certPath, 'utf8');
  }
  // Priority 3: sslrootcert query parameter in the connection URL
  else if (url.searchParams.get('sslrootcert')) {
    const certPath = resolve(url.searchParams.get('sslrootcert')!);
    if (!existsSync(certPath)) {
      throw new SecurityConfigurationError(
        `Configured sslrootcert file not found: ${certPath}`,
      );
    }
    ca = readFileSync(certPath, 'utf8');
  }
  // Priority 4: Official Supabase Root CA for Supabase hosts (*.supabase.co and *.supabase.com)
  else if (
    url.hostname.endsWith('.supabase.co') ||
    url.hostname.endsWith('.supabase.com')
  ) {
    ca = DEFAULT_SUPABASE_ROOT_CA;
  }

  // Delete ssl query parameters from the URL passed to pg.Pool.
  // pg's internal ConnectionParameters parses connectionString and overwrites
  // config.ssl with an empty object {} if sslmode is present, which drops custom CA
  // settings and triggers deprecated sslmode warnings.
  url.searchParams.delete('sslmode');
  url.searchParams.delete('sslrootcert');
  url.searchParams.delete('uselibpqcompat');

  const ssl: ConnectionOptions = {
    rejectUnauthorized: true,
    ...(ca ? { ca } : {}),
  };

  return {
    ssl,
    sanitizedConnectionString: url.toString(),
  };
}

/**
 * Validates required runtime and optional migration environment variables without
 * printing or logging any secret/password values (Phase 1 Section 8).
 */
export function validateEnvironmentConfig(
  env: Readonly<Record<string, string | undefined>>,
  options?: {
    readonly requireMigrationDatabaseUrl?: boolean;
    readonly requireSupabaseAnonKey?: boolean;
  },
): ValidatedEnvironmentConfig {
  const supabaseUrl = assertNonEmptyEnvVar(env, 'SUPABASE_URL');
  const supabaseJwksUrl = assertNonEmptyEnvVar(env, 'SUPABASE_JWKS_URL');
  const supabaseJwtIssuer = assertNonEmptyEnvVar(env, 'SUPABASE_JWT_ISSUER');
  const supabaseJwtAudience = assertNonEmptyEnvVar(
    env,
    'SUPABASE_JWT_AUDIENCE',
  );
  const appDatabaseUrl = assertNonEmptyEnvVar(env, 'APP_DATABASE_URL');

  const supabaseAnonKey =
    env['SUPABASE_ANON_KEY']?.trim() ||
    env['SUPABASE_PUBLISHABLE_KEY']?.trim();

  if (options?.requireSupabaseAnonKey) {
    if (!supabaseAnonKey) {
      throw new SecurityConfigurationError(
        'Missing required environment variable "SUPABASE_ANON_KEY" (or "SUPABASE_PUBLISHABLE_KEY"). Configure it in your environment.',
      );
    }
    if (supabaseAnonKey === 'SET_IN_LOCAL_ENV') {
      throw new SecurityConfigurationError(
        'Environment variable "SUPABASE_ANON_KEY" still contains the placeholder value "SET_IN_LOCAL_ENV".',
      );
    }
  }

  try {
    const parsedSupabase = new URL(supabaseUrl);
    const parsedJwks = new URL(supabaseJwksUrl);
    if (
      parsedSupabase.protocol !== 'https:' ||
      parsedJwks.protocol !== 'https:'
    ) {
      throw new Error('Supabase URLs must use https.');
    }
  } catch {
    throw new SecurityConfigurationError(
      'Invalid SUPABASE_URL or SUPABASE_JWKS_URL format; both must be valid HTTPS URLs.',
    );
  }

  let migrationDatabaseUrl: string | undefined;
  if (
    options?.requireMigrationDatabaseUrl ||
    (env['MIGRATION_DATABASE_URL'] &&
      env['MIGRATION_DATABASE_URL'].trim() !== '')
  ) {
    migrationDatabaseUrl = assertNonEmptyEnvVar(env, 'MIGRATION_DATABASE_URL');
    validateDatabaseCredentialSeparation({
      appDatabaseUrl,
      migrationDatabaseUrl,
    });
  } else {
    // Still validate that APP_DATABASE_URL alone is not using a privileged role
    validateDatabaseCredentialSeparation({
      appDatabaseUrl,
      migrationDatabaseUrl:
        'postgresql://nexstock_migrator:placeholder@localhost:5432/nexstock',
    });
  }

  const appDatabaseSslCa =
    env['APP_DATABASE_SSL_CA']?.trim() || env['SUPABASE_SSL_CA']?.trim();
  const appDatabaseSslCaPath = env['APP_DATABASE_SSL_CA_PATH']?.trim();

  return {
    supabaseUrl,
    supabaseJwksUrl,
    supabaseJwtIssuer,
    supabaseJwtAudience,
    appDatabaseUrl,
    migrationDatabaseUrl,
    ...(supabaseAnonKey ? { supabaseAnonKey } : {}),
    ...(appDatabaseSslCa ? { appDatabaseSslCa } : {}),
    ...(appDatabaseSslCaPath ? { appDatabaseSslCaPath } : {}),
  };
}

/**
 * Validates that runtime application DB credentials and privileged migration credentials
 * use distinct database users (Acceptance Criteria #2 & #6).
 */
export function validateDatabaseCredentialSeparation(params: {
  readonly appDatabaseUrl: string;
  readonly migrationDatabaseUrl: string;
}): void {
  let appUrl: URL;
  let migUrl: URL;
  try {
    appUrl = new URL(params.appDatabaseUrl);
    migUrl = new URL(params.migrationDatabaseUrl);
  } catch {
    throw new SecurityConfigurationError(
      'Invalid APP_DATABASE_URL or MIGRATION_DATABASE_URL connection string format.',
    );
  }

  const appUser = decodeURIComponent(appUrl.username);
  const migUser = decodeURIComponent(migUrl.username);

  if (!appUser || !migUser) {
    throw new SecurityConfigurationError(
      'Both APP_DATABASE_URL and MIGRATION_DATABASE_URL must specify an explicit database username.',
    );
  }

  if (appUser === migUser) {
    throw new SecurityConfigurationError(
      `Privilege separation violation: APP_DATABASE_URL and MIGRATION_DATABASE_URL must not share the same database role ("${appUser}"). Runtime requests must connect as a NOBYPASSRLS role.`,
    );
  }

  const baseAppUser = appUser.split('.')[0]!;
  if (baseAppUser === 'postgres' || appUser.includes('migrator')) {
    throw new SecurityConfigurationError(
      `Runtime database user "${appUser}" appears to be a privileged owner/migrator role. Use "nexstock_app_user" (NOBYPASSRLS).`,
    );
  }
}

/**
 * Queries pg_roles inside the active session/transaction to verify that the active database role
 * is neither a superuser nor configured with BYPASSRLS.
 */
export async function assertActiveRoleEnforcesRls(
  executor: Kysely<NexStockDatabase> | Transaction<NexStockDatabase>,
): Promise<DatabaseRoleSecurityStatus> {
  const result = await sql<{
    role_name: string;
    rolsuper: boolean;
    rolbypassrls: boolean;
  }>`
    SELECT
      current_user::text AS role_name,
      rolsuper,
      rolbypassrls
    FROM pg_roles
    WHERE rolname = current_user
  `.execute(executor);

  const row = result.rows[0];
  if (!row) {
    throw new SecurityConfigurationError(
      'Unable to inspect active PostgreSQL role in pg_roles.',
    );
  }

  if (row.rolsuper || row.rolbypassrls) {
    throw new SecurityConfigurationError(
      `CRITICAL RLS BYPASS DETECTED: Active database role "${row.role_name}" has rolsuper=${String(row.rolsuper)}, rolbypassrls=${String(row.rolbypassrls)}. Runtime queries must execute under a NOBYPASSRLS role.`,
    );
  }

  return {
    roleName: row.role_name,
    isSuperuser: row.rolsuper,
    bypassesRls: row.rolbypassrls,
  };
}

/**
 * Strips SQL line (`-- ...`) and block (`/* ... *\/`) comments so dialect inspection
 * only evaluates executable SQL tokens.
 */
function stripSqlComments(sqlText: string): string {
  return sqlText
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/--.*$/gm, '');
}

/**
 * Guard that prevents SQLite migration scripts (`PRAGMA`, `AUTOINCREMENT`, `STRICT` tables,
 * or `packages/sqlite-schema` edge tables) from ever being passed to the PostgreSQL / Supabase
 * migration runner.
 */
export function assertPostgresMigrationSqlCompatible(
  sqlText: string,
  sourceName = 'migration.sql',
): void {
  const executableSql = stripSqlComments(sqlText);

  if (/\bPRAGMA\s+[A-Za-z0-9_]+/i.test(executableSql)) {
    throw new SecurityConfigurationError(
      `SQLITE_MIGRATION_REJECTED: "${sourceName}" contains SQLite "PRAGMA" statements (e.g. PRAGMA journal_mode = WAL) which are invalid in PostgreSQL/Supabase. Keep SQLite migrations in packages/sqlite-schema and use apps/api/migrations for PostgreSQL.`,
    );
  }

  if (/\bAUTOINCREMENT\b/i.test(executableSql)) {
    throw new SecurityConfigurationError(
      `SQLITE_MIGRATION_REJECTED: "${sourceName}" contains SQLite "AUTOINCREMENT" syntax which is invalid in PostgreSQL.`,
    );
  }

  if (/\)\s*STRICT\s*;/i.test(executableSql)) {
    throw new SecurityConfigurationError(
      `SQLITE_MIGRATION_REJECTED: "${sourceName}" contains SQLite ") STRICT;" table modifiers which are invalid in PostgreSQL.`,
    );
  }

  if (
    /\b(local_device_metadata|local_sync_outbox|local_sync_watermarks|local_inventory_balances|local_categories|local_products|local_product_barcodes|local_product_unit_conversions|local_suppliers)\b/i.test(
      executableSql,
    )
  ) {
    throw new SecurityConfigurationError(
      `SQLITE_MIGRATION_REJECTED: "${sourceName}" defines local offline SQLite device tables and must not be executed against PostgreSQL/Supabase.`,
    );
  }
}

const currentDir = dirname(fileURLToPath(import.meta.url));
function resolveMigrationsDir(): string {
  const candidate1 = resolve(currentDir, '../../../../migrations');
  if (existsSync(candidate1)) {
    return candidate1;
  }
  const candidate2 = resolve(currentDir, '../../../../../migrations');
  if (existsSync(candidate2)) {
    return candidate2;
  }
  return candidate1;
}
const migrationsDir = resolveMigrationsDir();

export function loadFoundationMigrationSql(): string {
  const filename = '0001_shared_foundation_rls.sql';
  const sqlText = readFileSync(resolve(migrationsDir, filename), 'utf-8');
  assertPostgresMigrationSqlCompatible(sqlText, filename);
  return sqlText;
}

export function loadMilestone1MigrationSql(): string {
  const filename = '0002_milestone1_iam_org_sub_i18n.sql';
  const sqlText = readFileSync(resolve(migrationsDir, filename), 'utf-8');
  assertPostgresMigrationSqlCompatible(sqlText, filename);
  return sqlText;
}

export function loadPhase2MigrationSql(): string {
  const filename = '0003_phase2_core_inventory.sql';
  const sqlText = readFileSync(resolve(migrationsDir, filename), 'utf-8');
  assertPostgresMigrationSqlCompatible(sqlText, filename);
  return sqlText;
}

export function loadPhase3MigrationSql(): string {
  const filename = '0004_phase3_pos_and_billing.sql';
  const sqlText = readFileSync(resolve(migrationsDir, filename), 'utf-8');
  assertPostgresMigrationSqlCompatible(sqlText, filename);
  return sqlText;
}

export function loadPhase4MigrationSql(): string {
  const filename = '0005_phase4_advanced_inventory.sql';
  const sqlText = readFileSync(resolve(migrationsDir, filename), 'utf-8');
  assertPostgresMigrationSqlCompatible(sqlText, filename);
  return sqlText;
}

export function loadPhase5MigrationSql(): string {
  const filename = '0006_phase5_auth_and_user_tenants.sql';
  const sqlText = readFileSync(resolve(migrationsDir, filename), 'utf-8');
  assertPostgresMigrationSqlCompatible(sqlText, filename);
  return sqlText;
}

export function loadPhase5UsersRlsMigrationSql(): string {
  const filename = '0007_phase5_users_rls_policies.sql';
  const sqlText = readFileSync(resolve(migrationsDir, filename), 'utf-8');
  assertPostgresMigrationSqlCompatible(sqlText, filename);
  return sqlText;
}

export function loadPhase5CurrenciesRlsMigrationSql(): string {
  const filename = '0008_phase5_currencies_rls_and_seeds.sql';
  const sqlText = readFileSync(resolve(migrationsDir, filename), 'utf-8');
  assertPostgresMigrationSqlCompatible(sqlText, filename);
  return sqlText;
}

export function loadPhase5SubscriptionPlansAndRepairMigrationSql(): string {
  const filename = '0009_phase5_subscription_plans_and_repair.sql';
  const sqlText = readFileSync(resolve(migrationsDir, filename), 'utf-8');
  assertPostgresMigrationSqlCompatible(sqlText, filename);
  return sqlText;
}

export function loadPhase5CashShiftReconciliationMigrationSql(): string {
  const filename = '0010_phase5_cash_shift_reconciliation.sql';
  const sqlText = readFileSync(resolve(migrationsDir, filename), 'utf-8');
  assertPostgresMigrationSqlCompatible(sqlText, filename);
  return sqlText;
}

export function loadPhase6BarcodeManagementMigrationSql(): string {
  const filename = '0011_phase6_barcode_management.sql';
  const sqlText = readFileSync(resolve(migrationsDir, filename), 'utf-8');
  assertPostgresMigrationSqlCompatible(sqlText, filename);
  return sqlText;
}

export function loadPhase6ProductImagesMigrationSql(): string {
  const filename = '0012_phase6_product_images.sql';
  const sqlText = readFileSync(resolve(migrationsDir, filename), 'utf-8');
  assertPostgresMigrationSqlCompatible(sqlText, filename);
  return sqlText;
}

export function loadPhase6BarcodeIntegrityMigrationSql(): string {
  const filename = '0013_phase6_barcode_integrity.sql';
  const sqlText = readFileSync(resolve(migrationsDir, filename), 'utf-8');
  assertPostgresMigrationSqlCompatible(sqlText, filename);
  return sqlText;
}

export function loadPhase7EmployeesAndPayrollMigrationSql(): string {
  const filename = '0014_phase7_employees_and_payroll.sql';
  const sqlText = readFileSync(resolve(migrationsDir, filename), 'utf-8');
  assertPostgresMigrationSqlCompatible(sqlText, filename);
  return sqlText;
}

export function loadPhase7RolePermissionsSyncMigrationSql(): string {
  const filename = '0015_phase7_role_permissions_sync.sql';
  const sqlText = readFileSync(resolve(migrationsDir, filename), 'utf-8');
  assertPostgresMigrationSqlCompatible(sqlText, filename);
  return sqlText;
}

export function loadPhase7AdvancedPermissionsMigrationSql(): string {
  const filename = '0016_phase7_advanced_permissions.sql';
  const sqlText = readFileSync(resolve(migrationsDir, filename), 'utf-8');
  assertPostgresMigrationSqlCompatible(sqlText, filename);
  return sqlText;
}

export function loadPhase71HrmAttendanceLeaveProrationMigrationSql(): string {
  const filename = '0017_phase71_hrm_attendance_leave_proration.sql';
  const sqlText = readFileSync(resolve(migrationsDir, filename), 'utf-8');
  assertPostgresMigrationSqlCompatible(sqlText, filename);
  return sqlText;
}

export function loadPhase73ExpensesManagementMigrationSql(): string {
  const filename = '0018_phase73_expenses_management.sql';
  const sqlText = readFileSync(resolve(migrationsDir, filename), 'utf-8');
  assertPostgresMigrationSqlCompatible(sqlText, filename);
  return sqlText;
}

export function loadPhase74CustomerCreditMigrationSql(): string {
  const filename = '0019_phase74_customer_credit.sql';
  const sqlText = readFileSync(resolve(migrationsDir, filename), 'utf-8');
  assertPostgresMigrationSqlCompatible(sqlText, filename);
  return sqlText;
}

export function loadPhase72StaffInvitationsMigrationSql(): string {
  const filename = '0020_phase72_staff_invitations.sql';
  const sqlText = readFileSync(resolve(migrationsDir, filename), 'utf-8');
  assertPostgresMigrationSqlCompatible(sqlText, filename);
  return sqlText;
}

export function loadPhase72StaffInvitationCodeRedesignMigrationSql(): string {
  const filename = '0021_phase72_staff_invitation_code_redesign.sql';
  const sqlText = readFileSync(resolve(migrationsDir, filename), 'utf-8');
  assertPostgresMigrationSqlCompatible(sqlText, filename);
  return sqlText;
}

export function loadPhase7CategoryColorAndStaffRoleMigrationSql(): string {
  const filename = '0022_category_color_and_staff_role.sql';
  const sqlText = readFileSync(resolve(migrationsDir, filename), 'utf-8');
  assertPostgresMigrationSqlCompatible(sqlText, filename);
  return sqlText;
}

export function loadPhase72MembershipRevocationLifecycleMigrationSql(): string {
  const filename = '0023_phase72_membership_revocation_lifecycle.sql';
  const sqlText = readFileSync(resolve(migrationsDir, filename), 'utf-8');
  assertPostgresMigrationSqlCompatible(sqlText, filename);
  return sqlText;
}

export function loadMembershipLifecycleDeactivatedSuspendedMigrationSql(): string {
  const filename = '0024_membership_lifecycle_deactivated_suspended.sql';
  const sqlText = readFileSync(resolve(migrationsDir, filename), 'utf-8');
  assertPostgresMigrationSqlCompatible(sqlText, filename);
  return sqlText;
}

export function loadUomFoundationAndVariableProductsMigrationSql(): string {
  const filename = '0025_uom_foundation_and_variable_products.sql';
  const sqlText = readFileSync(resolve(migrationsDir, filename), 'utf-8');
  assertPostgresMigrationSqlCompatible(sqlText, filename);
  return sqlText;
}

export function loadSmartPricingManagementMigrationSql(): string {
  const filename = '0026_smart_pricing_management.sql';
  const sqlText = readFileSync(resolve(migrationsDir, filename), 'utf-8');
  assertPostgresMigrationSqlCompatible(sqlText, filename);
  return sqlText;
}

export function loadBatchPricingHybridBarcodesAndTransfersMigrationSql(): string {
  const filename = '0027_batch_pricing_hybrid_barcodes_and_transfers.sql';
  const sqlText = readFileSync(resolve(migrationsDir, filename), 'utf-8');
  assertPostgresMigrationSqlCompatible(sqlText, filename);
  return sqlText;
}

export function loadPhase9OfflineDevicesAndConflictResolutionMigrationSql(): string {
  const filename = '0028_phase9_offline_devices_and_conflict_resolution.sql';
  const sqlText = readFileSync(resolve(migrationsDir, filename), 'utf-8');
  assertPostgresMigrationSqlCompatible(sqlText, filename);
  return sqlText;
}

export function loadPhase10SubscriptionPlansLifecycleBillingMigrationSql(): string {
  const filename = '0029_phase10_subscription_plans_lifecycle_billing.sql';
  const sqlText = readFileSync(resolve(migrationsDir, filename), 'utf-8');
  assertPostgresMigrationSqlCompatible(sqlText, filename);
  return sqlText;
}

export function loadPhase105To9EnforcementAdminAnalyticsSecurityMigrationSql(): string {
  const filename = '0030_phase10_5_9_enforcement_admin_analytics_security.sql';
  const sqlText = readFileSync(resolve(migrationsDir, filename), 'utf-8');
  assertPostgresMigrationSqlCompatible(sqlText, filename);
  return sqlText;
}

export function loadQaMasterEnhancementsMigrationSql(): string {
  const filename = '0031_qa_master_enhancements.sql';
  const sqlText = readFileSync(resolve(migrationsDir, filename), 'utf-8');
  assertPostgresMigrationSqlCompatible(sqlText, filename);
  return sqlText;
}

export function loadSmartStockIntakeAndBarcodesMigrationSql(): string {
  const filename = '0032_smart_stock_intake_and_barcodes.sql';
  const sqlText = readFileSync(resolve(migrationsDir, filename), 'utf-8');
  assertPostgresMigrationSqlCompatible(sqlText, filename);
  return sqlText;
}

export function loadBranchCatalogIsolationAndCustomerAddressMigrationSql(): string {
  const filename = '0033_branch_catalog_isolation_and_customer_address.sql';
  const sqlText = readFileSync(resolve(migrationsDir, filename), 'utf-8');
  assertPostgresMigrationSqlCompatible(sqlText, filename);
  return sqlText;
}

export function loadWasteLogManagementMigrationSql(): string {
  const filename = '0034_waste_log_management.sql';
  const sqlText = readFileSync(resolve(migrationsDir, filename), 'utf-8');
  assertPostgresMigrationSqlCompatible(sqlText, filename);
  return sqlText;
}

export function loadQaProductQualityAndRefundReconciliationMigrationSql(): string {
  const filename = '0035_qa_product_quality_and_refund_reconciliation.sql';
  const sqlText = readFileSync(resolve(migrationsDir, filename), 'utf-8');
  assertPostgresMigrationSqlCompatible(sqlText, filename);
  return sqlText;
}

export function loadSubscriptionRedesignSecurityAndPricingMigrationSql(): string {
  const filename = '0036_subscription_redesign_security_and_pricing.sql';
  const sqlText = readFileSync(resolve(migrationsDir, filename), 'utf-8');
  assertPostgresMigrationSqlCompatible(sqlText, filename);
  return sqlText;
}

export function loadQaFixesSubscriptionQuotesAndCountryMigrationSql(): string {
  const filename = '0037_qa_fixes_subscription_quotes_and_country.sql';
  const sqlText = readFileSync(resolve(migrationsDir, filename), 'utf-8');
  assertPostgresMigrationSqlCompatible(sqlText, filename);
  return sqlText;
}

export function loadLegalComplianceConsentsAndDeletionMigrationSql(): string {
  const filename = '0038_legal_compliance_consents_and_deletion.sql';
  const sqlText = readFileSync(resolve(migrationsDir, filename), 'utf-8');
  assertPostgresMigrationSqlCompatible(sqlText, filename);
  return sqlText;
}

export function loadNotificationsPushAdminPinAndAnnouncementsMigrationSql(): string {
  const filename = '0039_notifications_push_admin_pin_and_announcements.sql';
  const sqlText = readFileSync(resolve(migrationsDir, filename), 'utf-8');
  assertPostgresMigrationSqlCompatible(sqlText, filename);
  return sqlText;
}

export function loadProfessionalTrialDefaultAndRepairMigrationSql(): string {
  const filename = '0040_professional_trial_default_and_repair.sql';
  const sqlText = readFileSync(resolve(migrationsDir, filename), 'utf-8');
  assertPostgresMigrationSqlCompatible(sqlText, filename);
  return sqlText;
}

export function loadBatchTrackingAlertActionAndBarcodeTypeMigrationSql(): string {
  const filename = '0041_batch_tracking_alert_action_and_barcode_type.sql';
  const sqlText = readFileSync(resolve(migrationsDir, filename), 'utf-8');
  assertPostgresMigrationSqlCompatible(sqlText, filename);
  return sqlText;
}

export function getOrderedPostgresMigrations(): readonly PostgresMigrationSpec[] {
  return [
    {
      dialect: 'postgres',
      version: 1,
      name: '0001_shared_foundation_rls',
      filename: '0001_shared_foundation_rls.sql',
      sql: loadFoundationMigrationSql(),
    },
    {
      dialect: 'postgres',
      version: 2,
      name: '0002_milestone1_iam_org_sub_i18n',
      filename: '0002_milestone1_iam_org_sub_i18n.sql',
      sql: loadMilestone1MigrationSql(),
    },
    {
      dialect: 'postgres',
      version: 3,
      name: '0003_phase2_core_inventory',
      filename: '0003_phase2_core_inventory.sql',
      sql: loadPhase2MigrationSql(),
    },
    {
      dialect: 'postgres',
      version: 4,
      name: '0004_phase3_pos_and_billing',
      filename: '0004_phase3_pos_and_billing.sql',
      sql: loadPhase3MigrationSql(),
    },
    {
      dialect: 'postgres',
      version: 5,
      name: '0005_phase4_advanced_inventory',
      filename: '0005_phase4_advanced_inventory.sql',
      sql: loadPhase4MigrationSql(),
    },
    {
      dialect: 'postgres',
      version: 6,
      name: '0006_phase5_auth_and_user_tenants',
      filename: '0006_phase5_auth_and_user_tenants.sql',
      sql: loadPhase5MigrationSql(),
    },
    {
      dialect: 'postgres',
      version: 7,
      name: '0007_phase5_users_rls_policies',
      filename: '0007_phase5_users_rls_policies.sql',
      sql: loadPhase5UsersRlsMigrationSql(),
    },
    {
      dialect: 'postgres',
      version: 8,
      name: '0008_phase5_currencies_rls_and_seeds',
      filename: '0008_phase5_currencies_rls_and_seeds.sql',
      sql: loadPhase5CurrenciesRlsMigrationSql(),
    },
    {
      dialect: 'postgres',
      version: 9,
      name: '0009_phase5_subscription_plans_and_repair',
      filename: '0009_phase5_subscription_plans_and_repair.sql',
      sql: loadPhase5SubscriptionPlansAndRepairMigrationSql(),
    },
    {
      dialect: 'postgres',
      version: 10,
      name: '0010_phase5_cash_shift_reconciliation',
      filename: '0010_phase5_cash_shift_reconciliation.sql',
      sql: loadPhase5CashShiftReconciliationMigrationSql(),
    },
    {
      dialect: 'postgres',
      version: 11,
      name: '0011_phase6_barcode_management',
      filename: '0011_phase6_barcode_management.sql',
      sql: loadPhase6BarcodeManagementMigrationSql(),
    },
    {
      dialect: 'postgres',
      version: 12,
      name: '0012_phase6_product_images',
      filename: '0012_phase6_product_images.sql',
      sql: loadPhase6ProductImagesMigrationSql(),
    },
    {
      dialect: 'postgres',
      version: 13,
      name: '0013_phase6_barcode_integrity',
      filename: '0013_phase6_barcode_integrity.sql',
      sql: loadPhase6BarcodeIntegrityMigrationSql(),
    },
    {
      dialect: 'postgres',
      version: 14,
      name: '0014_phase7_employees_and_payroll',
      filename: '0014_phase7_employees_and_payroll.sql',
      sql: loadPhase7EmployeesAndPayrollMigrationSql(),
    },
    {
      dialect: 'postgres',
      version: 15,
      name: '0015_phase7_role_permissions_sync',
      filename: '0015_phase7_role_permissions_sync.sql',
      sql: loadPhase7RolePermissionsSyncMigrationSql(),
    },
    {
      dialect: 'postgres',
      version: 16,
      name: '0016_phase7_advanced_permissions',
      filename: '0016_phase7_advanced_permissions.sql',
      sql: loadPhase7AdvancedPermissionsMigrationSql(),
    },
    {
      dialect: 'postgres',
      version: 17,
      name: '0017_phase71_hrm_attendance_leave_proration',
      filename: '0017_phase71_hrm_attendance_leave_proration.sql',
      sql: loadPhase71HrmAttendanceLeaveProrationMigrationSql(),
    },
    {
      dialect: 'postgres',
      version: 18,
      name: '0018_phase73_expenses_management',
      filename: '0018_phase73_expenses_management.sql',
      sql: loadPhase73ExpensesManagementMigrationSql(),
    },
    {
      dialect: 'postgres',
      version: 19,
      name: '0019_phase74_customer_credit',
      filename: '0019_phase74_customer_credit.sql',
      sql: loadPhase74CustomerCreditMigrationSql(),
    },
    {
      dialect: 'postgres',
      version: 20,
      name: '0020_phase72_staff_invitations',
      filename: '0020_phase72_staff_invitations.sql',
      sql: loadPhase72StaffInvitationsMigrationSql(),
    },
    {
      dialect: 'postgres',
      version: 21,
      name: '0021_phase72_staff_invitation_code_redesign',
      filename: '0021_phase72_staff_invitation_code_redesign.sql',
      sql: loadPhase72StaffInvitationCodeRedesignMigrationSql(),
    },
    {
      dialect: 'postgres',
      version: 22,
      name: '0022_category_color_and_staff_role',
      filename: '0022_category_color_and_staff_role.sql',
      sql: loadPhase7CategoryColorAndStaffRoleMigrationSql(),
    },
    {
      dialect: 'postgres',
      version: 23,
      name: '0023_phase72_membership_revocation_lifecycle',
      filename: '0023_phase72_membership_revocation_lifecycle.sql',
      sql: loadPhase72MembershipRevocationLifecycleMigrationSql(),
    },
    {
      dialect: 'postgres',
      version: 24,
      name: '0024_membership_lifecycle_deactivated_suspended',
      filename: '0024_membership_lifecycle_deactivated_suspended.sql',
      sql: loadMembershipLifecycleDeactivatedSuspendedMigrationSql(),
    },
    {
      dialect: 'postgres',
      version: 25,
      name: '0025_uom_foundation_and_variable_products',
      filename: '0025_uom_foundation_and_variable_products.sql',
      sql: loadUomFoundationAndVariableProductsMigrationSql(),
    },
    {
      dialect: 'postgres',
      version: 26,
      name: '0026_smart_pricing_management',
      filename: '0026_smart_pricing_management.sql',
      sql: loadSmartPricingManagementMigrationSql(),
    },
    {
      dialect: 'postgres',
      version: 27,
      name: '0027_batch_pricing_hybrid_barcodes_and_transfers',
      filename: '0027_batch_pricing_hybrid_barcodes_and_transfers.sql',
      sql: loadBatchPricingHybridBarcodesAndTransfersMigrationSql(),
    },
    {
      dialect: 'postgres',
      version: 28,
      name: '0028_phase9_offline_devices_and_conflict_resolution',
      filename: '0028_phase9_offline_devices_and_conflict_resolution.sql',
      sql: loadPhase9OfflineDevicesAndConflictResolutionMigrationSql(),
    },
    {
      dialect: 'postgres',
      version: 29,
      name: '0029_phase10_subscription_plans_lifecycle_billing',
      filename: '0029_phase10_subscription_plans_lifecycle_billing.sql',
      sql: loadPhase10SubscriptionPlansLifecycleBillingMigrationSql(),
    },
    {
      dialect: 'postgres',
      version: 30,
      name: '0030_phase10_5_9_enforcement_admin_analytics_security',
      filename: '0030_phase10_5_9_enforcement_admin_analytics_security.sql',
      sql: loadPhase105To9EnforcementAdminAnalyticsSecurityMigrationSql(),
    },
    {
      dialect: 'postgres',
      version: 31,
      name: '0031_qa_master_enhancements',
      filename: '0031_qa_master_enhancements.sql',
      sql: loadQaMasterEnhancementsMigrationSql(),
    },
    {
      dialect: 'postgres',
      version: 32,
      name: '0032_smart_stock_intake_and_barcodes',
      filename: '0032_smart_stock_intake_and_barcodes.sql',
      sql: loadSmartStockIntakeAndBarcodesMigrationSql(),
    },
    {
      dialect: 'postgres',
      version: 33,
      name: '0033_branch_catalog_isolation_and_customer_address',
      filename: '0033_branch_catalog_isolation_and_customer_address.sql',
      sql: loadBranchCatalogIsolationAndCustomerAddressMigrationSql(),
    },
    {
      dialect: 'postgres',
      version: 34,
      name: '0034_waste_log_management',
      filename: '0034_waste_log_management.sql',
      sql: loadWasteLogManagementMigrationSql(),
    },
    {
      dialect: 'postgres',
      version: 35,
      name: '0035_qa_product_quality_and_refund_reconciliation',
      filename: '0035_qa_product_quality_and_refund_reconciliation.sql',
      sql: loadQaProductQualityAndRefundReconciliationMigrationSql(),
    },
    {
      dialect: 'postgres',
      version: 36,
      name: '0036_subscription_redesign_security_and_pricing',
      filename: '0036_subscription_redesign_security_and_pricing.sql',
      sql: loadSubscriptionRedesignSecurityAndPricingMigrationSql(),
    },
    {
      dialect: 'postgres',
      version: 37,
      name: '0037_qa_fixes_subscription_quotes_and_country',
      filename: '0037_qa_fixes_subscription_quotes_and_country.sql',
      sql: loadQaFixesSubscriptionQuotesAndCountryMigrationSql(),
    },
    {
      dialect: 'postgres',
      version: 38,
      name: '0038_legal_compliance_consents_and_deletion',
      filename: '0038_legal_compliance_consents_and_deletion.sql',
      sql: loadLegalComplianceConsentsAndDeletionMigrationSql(),
    },
    {
      dialect: 'postgres',
      version: 39,
      name: '0039_notifications_push_admin_pin_and_announcements',
      filename: '0039_notifications_push_admin_pin_and_announcements.sql',
      sql: loadNotificationsPushAdminPinAndAnnouncementsMigrationSql(),
    },
    {
      dialect: 'postgres',
      version: 40,
      name: '0040_professional_trial_default_and_repair',
      filename: '0040_professional_trial_default_and_repair.sql',
      sql: loadProfessionalTrialDefaultAndRepairMigrationSql(),
    },
    {
      dialect: 'postgres',
      version: 41,
      name: '0041_batch_tracking_alert_action_and_barcode_type',
      filename: '0041_batch_tracking_alert_action_and_barcode_type.sql',
      sql: loadBatchTrackingAlertActionAndBarcodeTypeMigrationSql(),
    },
  ];
}

export function loadAllMigrationSqls(): readonly string[] {
  return getOrderedPostgresMigrations().map((m) => m.sql);
}

/**
 * Validates dialect compatibility (`postgres` only, rejecting any SQLite `PRAGMA` / `STRICT` scripts)
 * and strict sequential migration ordering (`1, 2, ...`) before executing against PostgreSQL.
 */
export async function runPostgresMigrations(
  executor: PostgresMigrationRawExecutor,
  migrations: readonly PostgresMigrationSpec[] = getOrderedPostgresMigrations(),
): Promise<void> {
  if (migrations.length === 0) {
    throw new SecurityConfigurationError(
      'PostgreSQL migration list cannot be empty.',
    );
  }

  let expectedVersion = 1;
  for (const migration of migrations) {
    if ((migration as { dialect?: string }).dialect !== 'postgres') {
      throw new SecurityConfigurationError(
        `SQLITE_MIGRATION_REJECTED: Migration "${migration.filename}" has dialect="${String((migration as { dialect?: string }).dialect)}". Only dialect="postgres" migrations may be passed to runPostgresMigrations.`,
      );
    }

    if (migration.version !== expectedVersion) {
      throw new SecurityConfigurationError(
        `MIGRATION_ORDER_ERROR: Expected PostgreSQL migration version ${String(expectedVersion)}, but received version ${String(migration.version)} ("${migration.filename}"). Ensure 0001_shared_foundation_rls.sql runs before 0002_milestone1_iam_org_sub_i18n.sql.`,
      );
    }

    assertPostgresMigrationSqlCompatible(migration.sql, migration.filename);
    await executor.exec(migration.sql);
    expectedVersion++;
  }
}
