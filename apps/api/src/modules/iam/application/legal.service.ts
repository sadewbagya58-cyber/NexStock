import {
  type AcceptedLegalBundle,
  type AccountDeletionRequestResponse,
  CURRENT_LEGAL_DOCUMENT_VERSIONS,
  type CreateAccountDeletionRequest,
  type DeletionRequestStatus,
  type LegalConsentRecord,
  type LegalConsentStatusResponse,
  type LegalDocumentType,
  type LegalLanguageCode,
  type LegalPlatformSource,
  type ListAccountDeletionRequestsResponse,
  type RecordLegalConsentsRequest,
  type ReviewAccountDeletionRequest,
} from '@nexstock/contracts';
import type { Kysely, Transaction } from 'kysely';
import {
  AppError,
  type NexStockDatabase,
  type TenantTransactionContext,
  appendAuditLog,
  generateUuidV7,
  withAppUserTransaction,
  withTenantTransaction,
} from '../../shared/index.js';

function mapConsentRow(row: {
  id: string;
  user_id: string;
  tenant_id: string | null;
  document_type: LegalDocumentType;
  document_version: string;
  language_code: LegalLanguageCode;
  platform_source: LegalPlatformSource;
  accepted_at: Date;
}): LegalConsentRecord {
  return {
    id: row.id,
    userId: row.user_id,
    tenantId: row.tenant_id,
    documentType: row.document_type,
    documentVersion: row.document_version,
    languageCode: row.language_code,
    platformSource: row.platform_source,
    acceptedAt: new Date(row.accepted_at).toISOString(),
  };
}

function mapDeletionRow(row: {
  id: string;
  user_id: string;
  tenant_id: string | null;
  request_scope: 'USER_ACCOUNT' | 'BUSINESS_WORKSPACE';
  requester_email: string;
  business_name: string | null;
  status: DeletionRequestStatus;
  reason: string | null;
  acknowledged_consequences: boolean;
  platform_source: LegalPlatformSource;
  resolution_notes: string | null;
  reviewed_by_user_id: string | null;
  reviewed_at: Date | null;
  requested_at: Date;
  updated_at: Date;
}): AccountDeletionRequestResponse {
  return {
    id: row.id,
    userId: row.user_id,
    tenantId: row.tenant_id,
    requestScope: row.request_scope,
    requesterEmail: row.requester_email,
    businessName: row.business_name,
    status: row.status,
    reason: row.reason,
    acknowledgedConsequences: row.acknowledged_consequences,
    platformSource: row.platform_source,
    resolutionNotes: row.resolution_notes,
    reviewedByUserId: row.reviewed_by_user_id,
    reviewedAt: row.reviewed_at ? new Date(row.reviewed_at).toISOString() : null,
    requestedAt: new Date(row.requested_at).toISOString(),
    updatedAt: new Date(row.updated_at).toISOString(),
  };
}

export function assertValidAcceptedLegalBundle(
  bundle: AcceptedLegalBundle | undefined,
): void {
  if (!bundle) {
    return;
  }
  if (!bundle.termsAccepted || !bundle.privacyAccepted) {
    throw new AppError({
      statusCode: 400,
      errorCode: 'ERR_VALIDATION_FAILED',
      title: 'Legal Acceptance Required',
      detail:
        'You must accept both the Terms of Service and Privacy Policy before continuing.',
    });
  }
}

export async function recordConsentsInsideTrx(
  trx: Transaction<NexStockDatabase>,
  params: {
    readonly userId: string;
    readonly tenantId?: string | null | undefined;
    readonly items: ReadonlyArray<{
      readonly documentType: LegalDocumentType;
      readonly documentVersion: string;
      readonly languageCode?: LegalLanguageCode | undefined;
    }>;
    readonly platformSource?: LegalPlatformSource | undefined;
    readonly userAgent?: string | null | undefined;
  },
): Promise<void> {
  const source: LegalPlatformSource = params.platformSource ?? 'WEB';
  const safeAgent = params.userAgent ? params.userAgent.slice(0, 300) : null;

  for (const item of params.items) {
    await trx
      .insertInto('user_legal_consents')
      .values({
        id: generateUuidV7(),
        user_id: params.userId,
        tenant_id: params.tenantId ?? null,
        document_type: item.documentType,
        document_version: item.documentVersion.trim(),
        language_code: item.languageCode ?? 'si',
        platform_source: source,
        user_agent: safeAgent,
      })
      .onConflict((oc) =>
        oc.columns(['user_id', 'document_type', 'document_version']).doNothing(),
      )
      .execute();
  }
}

export async function recordAcceptedLegalBundleForUser(
  db: Kysely<NexStockDatabase>,
  params: {
    readonly userId: string;
    readonly tenantId?: string | null | undefined;
    readonly acceptedLegal: AcceptedLegalBundle;
    readonly traceId?: string | undefined;
    readonly userAgent?: string | null | undefined;
  },
): Promise<void> {
  assertValidAcceptedLegalBundle(params.acceptedLegal);
  await withAppUserTransaction(
    db,
    { userId: params.userId, traceId: params.traceId },
    async (trx) => {
      await recordConsentsInsideTrx(trx, {
        userId: params.userId,
        tenantId: params.tenantId ?? null,
        platformSource: params.acceptedLegal.platformSource ?? 'WEB',
        userAgent: params.userAgent ?? null,
        items: [
          {
            documentType: 'TERMS_OF_SERVICE',
            documentVersion: params.acceptedLegal.termsVersion,
            languageCode: params.acceptedLegal.languageCode ?? 'si',
          },
          {
            documentType: 'PRIVACY_POLICY',
            documentVersion: params.acceptedLegal.privacyVersion,
            languageCode: params.acceptedLegal.languageCode ?? 'si',
          },
        ],
      });
    },
  );
}

function buildConsentStatusFromRows(
  rows: ReadonlyArray<LegalConsentRecord>,
): LegalConsentStatusResponse {
  const currentVersions = {
    TERMS_OF_SERVICE: CURRENT_LEGAL_DOCUMENT_VERSIONS.TERMS_OF_SERVICE,
    PRIVACY_POLICY: CURRENT_LEGAL_DOCUMENT_VERSIONS.PRIVACY_POLICY,
  };

  const missingDocuments: LegalDocumentType[] = [];
  const hasTerms = rows.some(
    (r) =>
      r.documentType === 'TERMS_OF_SERVICE' &&
      r.documentVersion === currentVersions.TERMS_OF_SERVICE,
  );
  const hasPrivacy = rows.some(
    (r) =>
      r.documentType === 'PRIVACY_POLICY' &&
      r.documentVersion === currentVersions.PRIVACY_POLICY,
  );

  if (!hasTerms) missingDocuments.push('TERMS_OF_SERVICE');
  if (!hasPrivacy) missingDocuments.push('PRIVACY_POLICY');

  return {
    currentVersions,
    requiresReacceptance: missingDocuments.length > 0,
    missingDocuments,
    consents: [...rows],
  };
}

export async function getLegalConsentStatus(
  db: Kysely<NexStockDatabase>,
  userId: string,
  traceId: string,
): Promise<LegalConsentStatusResponse> {
  const rows = await withAppUserTransaction(db, { userId, traceId }, async (trx) => {
    return trx
      .selectFrom('user_legal_consents')
      .select([
        'id',
        'user_id',
        'tenant_id',
        'document_type',
        'document_version',
        'language_code',
        'platform_source',
        'accepted_at',
      ])
      .where('user_id', '=', userId)
      .orderBy('accepted_at', 'desc')
      .execute();
  });

  return buildConsentStatusFromRows(rows.map(mapConsentRow));
}

export async function recordUserLegalConsents(
  db: Kysely<NexStockDatabase>,
  userId: string,
  input: RecordLegalConsentsRequest,
  traceId: string,
  tenantId?: string | null | undefined,
  userAgent?: string | null | undefined,
): Promise<LegalConsentStatusResponse> {
  if (tenantId) {
    await withTenantTransaction(
      db,
      { tenantId, userId, traceId },
      async (trx) => {
        await recordConsentsInsideTrx(trx, {
          userId,
          tenantId,
          items: input.consents,
          platformSource: input.platformSource ?? 'WEB',
          userAgent,
        });
        await appendAuditLog(trx, {
          action: 'legal.consent.accepted',
          resourceType: 'user_legal_consent',
          resourceId: userId,
          metadata: {
            documents: input.consents.map((c) => `${c.documentType}:${c.documentVersion}`),
            platformSource: input.platformSource ?? 'WEB',
          },
        });
      },
    );
  } else {
    await withAppUserTransaction(db, { userId, traceId }, async (trx) => {
      await recordConsentsInsideTrx(trx, {
        userId,
        tenantId: null,
        items: input.consents,
        platformSource: input.platformSource ?? 'WEB',
        userAgent,
      });
    });
  }

  return getLegalConsentStatus(db, userId, traceId);
}

async function assertBusinessOwnerForDeletion(
  trx: TenantTransactionContext,
  tenantId: string,
  userId: string,
): Promise<{ readonly businessName: string; readonly requesterEmail: string }> {
  const userRow = await trx.db
    .selectFrom('users')
    .select(['id', 'email'])
    .where('id', '=', userId)
    .executeTakeFirst();

  if (!userRow) {
    throw new AppError({
      statusCode: 404,
      errorCode: 'ERR_NOT_FOUND',
      title: 'User Account Not Found',
      detail: 'Authenticated user record could not be found.',
    });
  }

  const membership = await trx.db
    .selectFrom('tenant_memberships')
    .select(['id', 'status'])
    .where('tenant_id', '=', tenantId)
    .where('user_id', '=', userId)
    .executeTakeFirst();

  if (!membership || membership.status !== 'ACTIVE') {
    throw new AppError({
      statusCode: 403,
      errorCode: 'ERR_FORBIDDEN',
      title: 'Owner Permission Required',
      detail:
        'Only an active Business Owner (TENANT_OWNER) can submit a business workspace deletion request.',
    });
  }

  const ownerRole = await trx.db
    .selectFrom('member_role_assignments')
    .innerJoin('roles', (join) =>
      join
        .onRef('roles.tenant_id', '=', 'member_role_assignments.tenant_id')
        .onRef('roles.id', '=', 'member_role_assignments.role_id'),
    )
    .select('roles.code')
    .where('member_role_assignments.tenant_id', '=', tenantId)
    .where('member_role_assignments.membership_id', '=', membership.id)
    .where('roles.code', '=', 'TENANT_OWNER')
    .executeTakeFirst();

  if (!ownerRole) {
    throw new AppError({
      statusCode: 403,
      errorCode: 'ERR_FORBIDDEN',
      title: 'Owner Permission Required',
      detail:
        'Staff members cannot delete a business workspace. Only the Business Owner (TENANT_OWNER) is authorized.',
    });
  }

  const tenant = await trx.db
    .selectFrom('tenants')
    .select(['id', 'legal_name'])
    .where('id', '=', tenantId)
    .executeTakeFirst();

  if (!tenant) {
    throw new AppError({
      statusCode: 404,
      errorCode: 'ERR_NOT_FOUND',
      title: 'Business Not Found',
      detail: 'The target business workspace could not be found.',
    });
  }

  return {
    businessName: tenant.legal_name,
    requesterEmail: userRow.email,
  };
}

export async function createAccountDeletionRequest(
  db: Kysely<NexStockDatabase>,
  userId: string,
  input: CreateAccountDeletionRequest,
  traceId: string,
  tenantId?: string | null | undefined,
): Promise<AccountDeletionRequestResponse> {
  const cleanReason = input.reason?.trim() ? input.reason.trim() : null;
  const source: LegalPlatformSource = input.platformSource ?? 'WEB';

  if (input.requestScope === 'BUSINESS_WORKSPACE') {
    if (!tenantId) {
      throw new AppError({
        statusCode: 400,
        errorCode: 'ERR_TENANT_CONTEXT_MISSING',
        title: 'Business Context Required',
        detail:
          'A valid X-Tenant-Id header is required to request permanent closure or deletion of a business workspace.',
      });
    }

    const row = await withTenantTransaction(
      db,
      { tenantId, userId, traceId },
      async (trx) => {
        const { businessName, requesterEmail } =
          await assertBusinessOwnerForDeletion(trx, tenantId, userId);

        const existingOpen = await trx.db
          .selectFrom('account_deletion_requests')
          .select('id')
          .where('tenant_id', '=', tenantId)
          .where('request_scope', '=', 'BUSINESS_WORKSPACE')
          .where('status', 'in', ['SUBMITTED', 'UNDER_REVIEW'])
          .executeTakeFirst();

        if (existingOpen) {
          throw new AppError({
            statusCode: 409,
            errorCode: 'ERR_CONFLICT',
            title: 'Deletion Request Already Pending',
            detail:
              'An open business workspace deletion request already exists for this workspace.',
          });
        }

        const id = generateUuidV7();
        const inserted = await trx.db
          .insertInto('account_deletion_requests')
          .values({
            id,
            user_id: userId,
            tenant_id: tenantId,
            request_scope: 'BUSINESS_WORKSPACE',
            requester_email: requesterEmail,
            business_name: businessName,
            status: 'SUBMITTED',
            reason: cleanReason,
            acknowledged_consequences: true,
            platform_source: source,
          })
          .returningAll()
          .executeTakeFirstOrThrow();

        await appendAuditLog(trx, {
          action: 'legal.deletion_request.created',
          resourceType: 'account_deletion_request',
          resourceId: id,
          metadata: {
            requestScope: 'BUSINESS_WORKSPACE',
            businessName,
            platformSource: source,
          },
        });

        return inserted;
      },
    );

    return mapDeletionRow(row);
  }

  // Personal USER_ACCOUNT deletion request (kept private to userId via tenant_id = null)
  const row = await withAppUserTransaction(db, { userId, traceId }, async (trx) => {
    const userRow = await trx
      .selectFrom('users')
      .select(['id', 'email'])
      .where('id', '=', userId)
      .executeTakeFirst();

    if (!userRow) {
      throw new AppError({
        statusCode: 404,
        errorCode: 'ERR_NOT_FOUND',
        title: 'User Account Not Found',
        detail: 'Authenticated user account record could not be found.',
      });
    }

    const existingOpen = await trx
      .selectFrom('account_deletion_requests')
      .select('id')
      .where('user_id', '=', userId)
      .where('request_scope', '=', 'USER_ACCOUNT')
      .where('status', 'in', ['SUBMITTED', 'UNDER_REVIEW'])
      .executeTakeFirst();

    if (existingOpen) {
      throw new AppError({
        statusCode: 409,
        errorCode: 'ERR_CONFLICT',
        title: 'Deletion Request Already Pending',
        detail: 'You already have an open personal account deletion request.',
      });
    }

    const id = generateUuidV7();
    return trx
      .insertInto('account_deletion_requests')
      .values({
        id,
        user_id: userId,
        tenant_id: null,
        request_scope: 'USER_ACCOUNT',
        requester_email: userRow.email,
        business_name: null,
        status: 'SUBMITTED',
        reason: cleanReason,
        acknowledged_consequences: true,
        platform_source: source,
      })
      .returningAll()
      .executeTakeFirstOrThrow();
  });

  return mapDeletionRow(row);
}

export async function listUserDeletionRequests(
  db: Kysely<NexStockDatabase>,
  userId: string,
  traceId: string,
  tenantId?: string | null | undefined,
): Promise<ListAccountDeletionRequestsResponse> {
  const rows = await (tenantId
    ? withTenantTransaction(db, { tenantId, userId, traceId }, async (trx) => {
        return trx.db
          .selectFrom('account_deletion_requests')
          .selectAll()
          .where((eb) =>
            eb.or([
              eb('user_id', '=', userId),
              eb.and([
                eb('tenant_id', '=', tenantId),
                eb('request_scope', '=', 'BUSINESS_WORKSPACE'),
              ]),
            ]),
          )
          .orderBy('requested_at', 'desc')
          .execute();
      })
    : withAppUserTransaction(db, { userId, traceId }, async (trx) => {
        return trx
          .selectFrom('account_deletion_requests')
          .selectAll()
          .where('user_id', '=', userId)
          .orderBy('requested_at', 'desc')
          .execute();
      }));

  return { items: rows.map(mapDeletionRow) };
}

export async function cancelAccountDeletionRequest(
  db: Kysely<NexStockDatabase>,
  userId: string,
  requestId: string,
  traceId: string,
): Promise<AccountDeletionRequestResponse> {
  const updated = await withAppUserTransaction(db, { userId, traceId }, async (trx) => {
    const existing = await trx
      .selectFrom('account_deletion_requests')
      .selectAll()
      .where('id', '=', requestId)
      .where('user_id', '=', userId)
      .executeTakeFirst();

    if (!existing) {
      throw new AppError({
        statusCode: 404,
        errorCode: 'ERR_NOT_FOUND',
        title: 'Deletion Request Not Found',
        detail: 'No matching account or workspace deletion request was found for your account.',
      });
    }

    if (existing.status !== 'SUBMITTED' && existing.status !== 'UNDER_REVIEW') {
      throw new AppError({
        statusCode: 409,
        errorCode: 'ERR_CONFLICT',
        title: 'Request Cannot Be Cancelled',
        detail: `Deletion request is already "${existing.status}" and can no longer be cancelled.`,
      });
    }

    return trx
      .updateTable('account_deletion_requests')
      .set({
        status: 'CANCELLED',
        updated_at: new Date(),
      })
      .where('id', '=', requestId)
      .where('user_id', '=', userId)
      .returningAll()
      .executeTakeFirstOrThrow();
  });

  return mapDeletionRow(updated);
}

export async function listPlatformDeletionRequests(
  trx: TenantTransactionContext,
  statusFilter?: DeletionRequestStatus,
): Promise<ListAccountDeletionRequestsResponse> {
  let query = trx.db
    .selectFrom('account_deletion_requests')
    .selectAll()
    .orderBy('requested_at', 'desc');

  if (statusFilter) {
    query = query.where('status', '=', statusFilter);
  }

  const rows = await query.limit(100).execute();
  return { items: rows.map(mapDeletionRow) };
}

export async function reviewPlatformDeletionRequest(
  trx: TenantTransactionContext,
  requestId: string,
  input: ReviewAccountDeletionRequest,
): Promise<AccountDeletionRequestResponse> {
  const existing = await trx.db
    .selectFrom('account_deletion_requests')
    .selectAll()
    .where('id', '=', requestId)
    .executeTakeFirst();

  if (!existing) {
    throw new AppError({
      statusCode: 404,
      errorCode: 'ERR_NOT_FOUND',
      title: 'Deletion Request Not Found',
      detail: `Deletion request "${requestId}" was not found.`,
    });
  }

  if (existing.status === 'CANCELLED') {
    throw new AppError({
      statusCode: 409,
      errorCode: 'ERR_CONFLICT',
      title: 'Request Already Cancelled',
      detail: 'A user-cancelled deletion request cannot be updated.',
    });
  }

  const now = new Date();
  const updated = await trx.db
    .updateTable('account_deletion_requests')
    .set({
      status: input.status,
      resolution_notes: input.resolutionNotes?.trim()
        ? input.resolutionNotes.trim()
        : existing.resolution_notes,
      reviewed_by_user_id: trx.userId,
      reviewed_at: now,
      updated_at: now,
    })
    .where('id', '=', requestId)
    .returningAll()
    .executeTakeFirstOrThrow();

  await trx.db
    .insertInto('platform_audit_logs')
    .values({
      id: generateUuidV7(),
      actor_user_id: trx.userId,
      actor_role: trx.platformRole ?? 'SUPER_ADMIN',
      target_tenant_id: existing.tenant_id,
      action: 'PLATFORM_LEGAL_DELETION_REVIEWED',
      resource_type: 'ACCOUNT_DELETION_REQUEST',
      resource_id: requestId,
      previous_state_json: JSON.stringify({ status: existing.status }),
      new_state_json: JSON.stringify({
        status: input.status,
        requestScope: existing.request_scope,
        resolutionNotes: updated.resolution_notes,
      }),
      correlation_id: trx.tenantContext.traceId,
      ip_address: null,
      metadata_json: JSON.stringify({}),
    })
    .execute();

  return mapDeletionRow(updated);
}
