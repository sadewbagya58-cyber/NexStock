import type {
  AnnouncementScope,
  CreatePlatformAnnouncementRequest,
  PlatformAnnouncementResponse,
  PreviewAnnouncementRecipientsResponse,
  PushConfigResponse,
  PushSubscriptionRegisterRequest,
  PushSubscriptionResponse,
  SubscriptionNotificationSeverity,
  UnifiedNotificationItem,
  UnifiedNotificationListResponse,
} from '@nexstock/contracts';
import type { Kysely, Transaction } from 'kysely';
import {
  AppError,
  type NexStockDatabase,
  type TenantTransactionContext,
  generateUuidV7,
  getVapidRuntimeConfig,
  isValidPushEndpointUrl,
  realtimeEventHub,
  sendWebPushNotification,
  withTenantTransaction,
} from '../../shared/index.js';

export type SubscriptionLifecycleNotificationEvent =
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

let sharedNotificationDispatchDb: Kysely<NexStockDatabase> | undefined;

/**
 * Registers the root Kysely instance used for background Web Push dispatch
 * after subscription lifecycle transactions commit.
 */
export function setNotificationDispatchDb(
  db: Kysely<NexStockDatabase> | undefined,
): void {
  sharedNotificationDispatchDb = db;
}

export function getNotificationDispatchDb():
  | Kysely<NexStockDatabase>
  | undefined {
  return sharedNotificationDispatchDb;
}

export interface NotificationPushDispatchPayload {
  readonly tenantIds: readonly string[];
  readonly notificationKind: 'SUBSCRIPTION' | 'ANNOUNCEMENT';
  readonly notificationId: string;
  readonly eventType: string;
  readonly title: string;
  readonly message: string;
  readonly severity: SubscriptionNotificationSeverity;
  readonly subscriptionOnlyRecipients?: boolean | undefined;
  readonly urlHash?: string | undefined;
}

export async function emitSubscriptionNotificationAndSchedulePush(
  trx: TenantTransactionContext,
  db: Kysely<NexStockDatabase> | undefined,
  params: {
    readonly tenantId: string;
    readonly subscriptionId: string;
    readonly eventType: SubscriptionLifecycleNotificationEvent;
    readonly dedupeKey: string;
    readonly severity: SubscriptionNotificationSeverity;
    readonly title: string;
    readonly message: string;
    readonly metadata?: Record<string, unknown> | undefined;
  },
): Promise<{ readonly inserted: boolean; readonly id: string | null }> {
  const insertedRow = await trx.db
    .insertInto('subscription_notifications')
    .values({
      id: generateUuidV7(),
      tenant_id: params.tenantId,
      subscription_id: params.subscriptionId,
      event_type: params.eventType,
      dedupe_key: params.dedupeKey,
      severity: params.severity,
      title: params.title,
      message: params.message,
      metadata_json: JSON.stringify(params.metadata ?? {}),
    })
    .onConflict((oc) => oc.columns(['tenant_id', 'dedupe_key']).doNothing())
    .returning(['id'])
    .executeTakeFirst();

  if (!insertedRow) {
    return { inserted: false, id: null };
  }

  realtimeEventHub.publish({
    tenantId: params.tenantId,
    eventType: 'NOTIFICATION_CREATED',
    data: {
      notificationId: insertedRow.id,
      notificationKind: 'SUBSCRIPTION',
      eventType: params.eventType,
      title: params.title,
      severity: params.severity,
    },
  });

  if (db) {
    const timer = setTimeout(() => {
      void dispatchPushDeliverySafely(db, {
        tenantIds: [params.tenantId],
        notificationKind: 'SUBSCRIPTION',
        notificationId: insertedRow.id,
        eventType: params.eventType,
        title: params.title,
        message: params.message,
        severity: params.severity,
        subscriptionOnlyRecipients: true,
        urlHash: '#org-settings',
      });
    }, 25);
    timer.unref?.();
  }

  return { inserted: true, id: insertedRow.id };
}

function mapPushSubscriptionRow(row: {
  id: string;
  user_id: string;
  tenant_id: string | null;
  endpoint: string;
  platform_source: 'WEB' | 'MOBILE_WEB' | 'ANDROID_TWA' | 'DESKTOP';
  device_label: string | null;
  status: 'ACTIVE' | 'EXPIRED' | 'REVOKED' | 'FAILED';
  failure_count: number;
  last_delivered_at: Date | null;
  created_at: Date;
}): PushSubscriptionResponse {
  return {
    id: row.id,
    userId: row.user_id,
    tenantId: row.tenant_id,
    endpoint: row.endpoint,
    platformSource: row.platform_source,
    deviceLabel: row.device_label,
    status: row.status,
    failureCount: Number(row.failure_count ?? 0),
    lastDeliveredAt: row.last_delivered_at
      ? new Date(row.last_delivered_at).toISOString()
      : null,
    createdAt: new Date(row.created_at).toISOString(),
  };
}

export async function getPushConfigForTenantUser(
  trx: TenantTransactionContext,
): Promise<PushConfigResponse> {
  const vapid = getVapidRuntimeConfig();
  const countRow = await trx.db
    .selectFrom('device_push_subscriptions')
    .select(({ fn }) => fn.countAll<string>().as('cnt'))
    .where('user_id', '=', trx.userId)
    .where('status', '=', 'ACTIVE')
    .where((eb) =>
      eb.or([eb('tenant_id', '=', trx.tenantId), eb('tenant_id', 'is', null)]),
    )
    .executeTakeFirst();

  return {
    webPushConfigured: Boolean(vapid),
    vapidPublicKey: vapid?.publicKey ?? null,
    activeSubscriptionsCount: Number(countRow?.cnt ?? 0),
  };
}

export async function registerDevicePushSubscription(
  trx: TenantTransactionContext,
  input: PushSubscriptionRegisterRequest,
): Promise<PushSubscriptionResponse> {
  if (!isValidPushEndpointUrl(input.endpoint)) {
    throw new AppError({
      statusCode: 400,
      errorCode: 'ERR_VALIDATION_FAILED',
      title: 'Invalid Push Endpoint',
      detail: 'Push subscription endpoint must be a valid HTTPS Web Push URL.',
    });
  }

  const now = new Date();
  const existing = await trx.db
    .selectFrom('device_push_subscriptions')
    .select(['id'])
    .where('user_id', '=', trx.userId)
    .where('endpoint', '=', input.endpoint.trim())
    .executeTakeFirst();

  if (existing) {
    const updated = await trx.db
      .updateTable('device_push_subscriptions')
      .set({
        tenant_id: trx.tenantId,
        p256dh_key: input.keys.p256dh.trim(),
        auth_key: input.keys.auth.trim(),
        platform_source: input.platformSource ?? 'WEB',
        device_label: input.deviceLabel?.trim() || null,
        permission_state: input.permissionState ?? 'GRANTED',
        status: 'ACTIVE',
        failure_count: 0,
        last_error: null,
        updated_at: now,
      })
      .where('id', '=', existing.id)
      .where('user_id', '=', trx.userId)
      .returningAll()
      .executeTakeFirstOrThrow();
    return mapPushSubscriptionRow(updated);
  }

  const inserted = await trx.db
    .insertInto('device_push_subscriptions')
    .values({
      id: generateUuidV7(),
      tenant_id: trx.tenantId,
      user_id: trx.userId,
      endpoint: input.endpoint.trim(),
      p256dh_key: input.keys.p256dh.trim(),
      auth_key: input.keys.auth.trim(),
      platform_source: input.platformSource ?? 'WEB',
      device_label: input.deviceLabel?.trim() || null,
      permission_state: input.permissionState ?? 'GRANTED',
      status: 'ACTIVE',
      failure_count: 0,
    })
    .returningAll()
    .executeTakeFirstOrThrow();

  return mapPushSubscriptionRow(inserted);
}

export async function unregisterDevicePushSubscription(
  trx: TenantTransactionContext,
  endpoint: string,
): Promise<{ readonly revoked: boolean }> {
  const res = await trx.db
    .updateTable('device_push_subscriptions')
    .set({
      status: 'REVOKED',
      updated_at: new Date(),
    })
    .where('user_id', '=', trx.userId)
    .where('endpoint', '=', endpoint.trim())
    .executeTakeFirst();

  return { revoked: Number(res.numUpdatedRows ?? 0) > 0 };
}

export async function listUserPushSubscriptions(
  trx: TenantTransactionContext,
): Promise<{ readonly items: readonly PushSubscriptionResponse[] }> {
  const rows = await trx.db
    .selectFrom('device_push_subscriptions')
    .selectAll()
    .where('user_id', '=', trx.userId)
    .where('status', '!=', 'REVOKED')
    .where((eb) =>
      eb.or([eb('tenant_id', '=', trx.tenantId), eb('tenant_id', 'is', null)]),
    )
    .orderBy('updated_at', 'desc')
    .limit(20)
    .execute();

  return { items: rows.map(mapPushSubscriptionRow) };
}

/**
 * Queries eligible active push device subscriptions inside a transaction,
 * performs non-DB-blocking encrypted Web Push HTTP requests outside locks,
 * and records explicit delivery telemetry separate from user read state.
 */
export async function dispatchPushDeliveryForTenantIds(
  trxOrDb: Transaction<NexStockDatabase> | Kysely<NexStockDatabase>,
  params: NotificationPushDispatchPayload,
): Promise<{
  readonly inAppAudienceTenants: number;
  readonly pushAttempted: number;
  readonly pushDelivered: number;
  readonly pushFailed: number;
  readonly pushSkippedUnconfigured: number;
  readonly registeredDevicesCount: number;
  readonly webPushConfigured: boolean;
  readonly pushStatusReason: string;
}> {
  const uniqueTenantIds = Array.from(new Set(params.tenantIds));
  if (uniqueTenantIds.length === 0) {
    return {
      inAppAudienceTenants: 0,
      pushAttempted: 0,
      pushDelivered: 0,
      pushFailed: 0,
      pushSkippedUnconfigured: 0,
      registeredDevicesCount: 0,
      webPushConfigured: Boolean(getVapidRuntimeConfig()),
      pushStatusReason: 'NO_ACTIVE_AUDIENCE',
    };
  }

  // Publish live realtime event per tenant immediately
  for (const tId of uniqueTenantIds) {
    realtimeEventHub.publish({
      tenantId: tId,
      eventType: 'NOTIFICATION_CREATED',
      data: {
        notificationId: params.notificationId,
        notificationKind: params.notificationKind,
        eventType: params.eventType,
        title: params.title,
        severity: params.severity,
      },
    });
  }

  let eligibleSubRows = await trxOrDb
    .selectFrom('device_push_subscriptions as dps')
    .innerJoin('tenant_memberships as tm', (join) =>
      join
        .onRef('tm.user_id', '=', 'dps.user_id')
        .onRef('tm.tenant_id', '=', 'dps.tenant_id'),
    )
    .select([
      'dps.id',
      'dps.tenant_id',
      'dps.user_id',
      'dps.endpoint',
      'dps.p256dh_key',
      'dps.auth_key',
      'dps.failure_count',
    ])
    .where('dps.tenant_id', 'in', uniqueTenantIds)
    .where('dps.status', '=', 'ACTIVE')
    .where('dps.permission_state', '=', 'GRANTED')
    .where('tm.status', '=', 'ACTIVE')
    .execute();

  if (params.subscriptionOnlyRecipients && eligibleSubRows.length > 0) {
    const allowedUserRows = await trxOrDb
      .selectFrom('tenant_memberships as tm')
      .innerJoin('member_role_assignments as mra', 'mra.membership_id', 'tm.id')
      .innerJoin('role_permissions as rp', 'rp.role_id', 'mra.role_id')
      .select(['tm.tenant_id', 'tm.user_id'])
      .where('tm.tenant_id', 'in', uniqueTenantIds)
      .where('tm.status', '=', 'ACTIVE')
      .where('rp.permission_key', '=', 'sub:subscription:read')
      .execute();
    const allowedKeys = new Set(
      allowedUserRows.map((r) => `${r.tenant_id}:${r.user_id}`),
    );
    eligibleSubRows = eligibleSubRows.filter((s) =>
      allowedKeys.has(`${s.tenant_id ?? ''}:${s.user_id}`),
    );
  }

  // Deduplicate by endpoint so a user never receives duplicate pushes for one event
  const dedupedByEndpoint = new Map<string, (typeof eligibleSubRows)[number]>();
  for (const row of eligibleSubRows) {
    if (!dedupedByEndpoint.has(row.endpoint)) {
      dedupedByEndpoint.set(row.endpoint, row);
    }
  }
  const targets = Array.from(dedupedByEndpoint.values());
  const vapidConfig = getVapidRuntimeConfig();

  let pushAttempted = 0;
  let pushDelivered = 0;
  let pushFailed = 0;
  let pushSkippedUnconfigured = 0;

  if (targets.length === 0) {
    await trxOrDb
      .insertInto('notification_delivery_logs')
      .values({
        id: generateUuidV7(),
        tenant_id: uniqueTenantIds.length === 1 ? uniqueTenantIds[0]! : null,
        user_id: null,
        push_subscription_id: null,
        notification_kind: params.notificationKind,
        notification_id: params.notificationId,
        event_type: params.eventType,
        delivery_channel: 'IN_APP_ONLY',
        delivery_status: vapidConfig ? 'DELIVERED' : 'SKIPPED_UNCONFIGURED',
        provider_status_code: null,
        error_message: vapidConfig
          ? 'Delivered in-app (no registered browser push devices).'
          : 'Delivered in-app (VAPID keys not configured).',
      })
      .execute()
      .catch(() => undefined);

    return {
      inAppAudienceTenants: uniqueTenantIds.length,
      pushAttempted: 0,
      pushDelivered: 0,
      pushFailed: 0,
      pushSkippedUnconfigured: 0,
      registeredDevicesCount: 0,
      webPushConfigured: Boolean(vapidConfig),
      pushStatusReason: vapidConfig ? 'NO_REGISTERED_DEVICES' : 'VAPID_NOT_CONFIGURED',
    };
  }

  for (const target of targets) {
    pushAttempted += 1;
    const result = await sendWebPushNotification(
      {
        endpoint: target.endpoint,
        p256dhKey: target.p256dh_key,
        authKey: target.auth_key,
      },
      {
        title: params.title,
        body: params.message,
        notificationId: params.notificationId,
        notificationKind: params.notificationKind,
        eventType: params.eventType,
        severity: params.severity,
        url: params.urlHash ?? '#dashboard',
      },
      vapidConfig,
    );

    const now = new Date();
    if (result.status === 'DELIVERED') {
      pushDelivered += 1;
      await trxOrDb
        .updateTable('device_push_subscriptions')
        .set({
          last_delivered_at: now,
          failure_count: 0,
          last_error: null,
          updated_at: now,
        })
        .where('id', '=', target.id)
        .execute()
        .catch(() => undefined);
    } else if (result.status === 'SKIPPED_UNCONFIGURED') {
      pushSkippedUnconfigured += 1;
    } else {
      pushFailed += 1;
      const nextFailures = Number(target.failure_count ?? 0) + 1;
      const nextStatus =
        result.status === 'EXPIRED_SUBSCRIPTION'
          ? 'EXPIRED'
          : nextFailures >= 5
            ? 'FAILED'
            : 'ACTIVE';
      await trxOrDb
        .updateTable('device_push_subscriptions')
        .set({
          status: nextStatus,
          failure_count: nextFailures,
          last_error: result.errorMessage,
          updated_at: now,
        })
        .where('id', '=', target.id)
        .execute()
        .catch(() => undefined);
    }

    await trxOrDb
      .insertInto('notification_delivery_logs')
      .values({
        id: generateUuidV7(),
        tenant_id: target.tenant_id,
        user_id: target.user_id,
        push_subscription_id: target.id,
        notification_kind: params.notificationKind,
        notification_id: params.notificationId,
        event_type: params.eventType,
        delivery_channel: 'WEB_PUSH',
        delivery_status: result.status,
        provider_status_code: result.statusCode,
        error_message: result.errorMessage,
      })
      .execute()
      .catch(() => undefined);
  }

  const pushStatusReason =
    pushSkippedUnconfigured > 0 && pushDelivered === 0 && pushFailed === 0
      ? 'VAPID_NOT_CONFIGURED'
      : pushDelivered > 0 && pushFailed === 0
        ? 'DELIVERED'
        : pushDelivered > 0 && pushFailed > 0
          ? 'PARTIAL_FAILURE'
          : pushFailed > 0
            ? 'DELIVERY_FAILED'
            : 'NO_REGISTERED_DEVICES';

  return {
    inAppAudienceTenants: uniqueTenantIds.length,
    pushAttempted,
    pushDelivered,
    pushFailed,
    pushSkippedUnconfigured,
    registeredDevicesCount: targets.length,
    webPushConfigured: Boolean(vapidConfig),
    pushStatusReason,
  };
}

async function dispatchPushDeliverySafely(
  db: Kysely<NexStockDatabase>,
  params: NotificationPushDispatchPayload,
): Promise<void> {
  try {
    const tId = params.tenantIds[0];
    if (!tId) return;
    if (params.tenantIds.length > 1) {
      await dispatchPushDeliveryForTenantIds(db, params);
      return;
    }
    // Query and update strictly under tenant RLS using system/actor user context when available
    await withTenantTransaction(
      db,
      {
        tenantId: tId,
        userId: '00000000-0000-0000-0000-000000000001',
        traceId: `push_${generateUuidV7()}`,
      },
      async (trx) => {
        await dispatchPushDeliveryForTenantIds(trx.db, params);
      },
    ).catch(async () => {
      // Fallback when executed inside standalone PGlite or non-user context
      await dispatchPushDeliveryForTenantIds(db, params);
    });
  } catch {
    // Non-blocking background push safeguard
  }
}

// ============================================================================
// Unified Tenant Notifications (Subscriptions + Announcements + User Read State)
// ============================================================================

export async function listUnifiedTenantNotifications(
  trx: TenantTransactionContext,
  options?: { readonly includeSubscriptionEvents?: boolean | undefined },
): Promise<UnifiedNotificationListResponse> {
  const now = new Date();
  const includeSub = Boolean(options?.includeSubscriptionEvents);

  const [subRows, annRows, readRows] = await Promise.all([
    includeSub
      ? trx.db
          .selectFrom('subscription_notifications')
          .select([
            'id',
            'event_type',
            'severity',
            'title',
            'message',
            'is_read',
            'read_at',
            'created_at',
          ])
          .where('tenant_id', '=', trx.tenantId)
          .orderBy('created_at', 'desc')
          .limit(50)
          .execute()
      : Promise.resolve([]),
    trx.db
      .selectFrom('platform_announcements as pa')
      .select([
        'pa.id',
        'pa.scope',
        'pa.severity',
        'pa.title',
        'pa.message',
        'pa.published_at',
        'pa.expires_at',
      ])
      .where('pa.is_active', '=', true)
      .where((eb) =>
        eb.or([eb('pa.expires_at', 'is', null), eb('pa.expires_at', '>', now)]),
      )
      .where((eb) =>
        eb.or([
          eb('pa.scope', '=', 'GLOBAL'),
          eb.exists(
            eb
              .selectFrom('platform_announcement_targets as pat')
              .select('pat.id')
              .whereRef('pat.announcement_id', '=', 'pa.id')
              .where('pat.tenant_id', '=', trx.tenantId),
          ),
        ]),
      )
      .orderBy('pa.published_at', 'desc')
      .limit(30)
      .execute(),
    trx.db
      .selectFrom('notification_user_reads')
      .select(['source_kind', 'source_id', 'read_at'])
      .where('tenant_id', '=', trx.tenantId)
      .where('user_id', '=', trx.userId)
      .execute(),
  ]);

  const userReadMap = new Map<string, string>();
  for (const r of readRows) {
    userReadMap.set(
      `${r.source_kind}:${r.source_id}`,
      new Date(r.read_at).toISOString(),
    );
  }

  const unified: UnifiedNotificationItem[] = [];

  for (const s of subRows) {
    const userReadAt = userReadMap.get(`SUBSCRIPTION:${s.id}`) ?? null;
    const effectiveRead = Boolean(s.is_read || userReadAt);
    unified.push({
      id: s.id,
      sourceKind: 'SUBSCRIPTION',
      eventType: s.event_type,
      severity: s.severity,
      title: s.title,
      message: s.message,
      isRead: effectiveRead,
      readAt: userReadAt ?? (s.read_at ? new Date(s.read_at).toISOString() : null),
      createdAt: new Date(s.created_at).toISOString(),
    });
  }

  for (const a of annRows) {
    const readAt = userReadMap.get(`ANNOUNCEMENT:${a.id}`) ?? null;
    unified.push({
      id: a.id,
      sourceKind: 'ANNOUNCEMENT',
      eventType:
        a.scope === 'GLOBAL' ? 'PLATFORM_ANNOUNCEMENT_GLOBAL' : 'PLATFORM_ANNOUNCEMENT_TARGETED',
      severity: a.severity,
      title: a.title,
      message: a.message,
      isRead: Boolean(readAt),
      readAt,
      createdAt: new Date(a.published_at).toISOString(),
      scope: a.scope,
    });
  }

  unified.sort(
    (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
  );
  const sliced = unified.slice(0, 60);
  const unreadCount = sliced.filter((n) => !n.isRead).length;

  return { items: sliced, unreadCount };
}

export async function markUnifiedNotificationRead(
  trx: TenantTransactionContext,
  notificationId: string,
  options?: { readonly includeSubscriptionEvents?: boolean | undefined },
): Promise<{ readonly ok: boolean; readonly sourceKind: 'SUBSCRIPTION' | 'ANNOUNCEMENT' | null }> {
  const now = new Date();
  if (options?.includeSubscriptionEvents) {
    const subRow = await trx.db
      .selectFrom('subscription_notifications')
      .select(['id'])
      .where('tenant_id', '=', trx.tenantId)
      .where('id', '=', notificationId)
      .executeTakeFirst();

    if (subRow) {
      await trx.db
        .updateTable('subscription_notifications')
        .set({
          is_read: true,
          read_at: now,
          read_by_user_id: trx.userId,
        })
        .where('tenant_id', '=', trx.tenantId)
        .where('id', '=', notificationId)
        .execute();

      await trx.db
        .insertInto('notification_user_reads')
        .values({
          id: generateUuidV7(),
          tenant_id: trx.tenantId,
          user_id: trx.userId,
          source_kind: 'SUBSCRIPTION',
          source_id: notificationId,
        })
        .onConflict((oc) =>
          oc.columns(['tenant_id', 'user_id', 'source_kind', 'source_id']).doNothing(),
        )
        .execute();

      return { ok: true, sourceKind: 'SUBSCRIPTION' };
    }
  }

  const annRow = await trx.db
    .selectFrom('platform_announcements as pa')
    .select(['pa.id'])
    .where('pa.id', '=', notificationId)
    .where('pa.is_active', '=', true)
    .where((eb) =>
      eb.or([
        eb('pa.scope', '=', 'GLOBAL'),
        eb.exists(
          eb
            .selectFrom('platform_announcement_targets as pat')
            .select('pat.id')
            .whereRef('pat.announcement_id', '=', 'pa.id')
            .where('pat.tenant_id', '=', trx.tenantId),
        ),
      ]),
    )
    .executeTakeFirst();

  if (annRow) {
    await trx.db
      .insertInto('notification_user_reads')
      .values({
        id: generateUuidV7(),
        tenant_id: trx.tenantId,
        user_id: trx.userId,
        source_kind: 'ANNOUNCEMENT',
        source_id: notificationId,
      })
      .onConflict((oc) =>
        oc.columns(['tenant_id', 'user_id', 'source_kind', 'source_id']).doNothing(),
      )
      .execute();

    return { ok: true, sourceKind: 'ANNOUNCEMENT' };
  }

  return { ok: true, sourceKind: null };
}

export async function markAllUnifiedNotificationsRead(
  trx: TenantTransactionContext,
  options?: { readonly includeSubscriptionEvents?: boolean | undefined },
): Promise<{ readonly ok: boolean; readonly markedCount: number }> {
  const now = new Date();
  let markedCount = 0;

  if (options?.includeSubscriptionEvents) {
    const unreadSubs = await trx.db
      .selectFrom('subscription_notifications')
      .select(['id'])
      .where('tenant_id', '=', trx.tenantId)
      .where('is_read', '=', false)
      .execute();

    if (unreadSubs.length > 0) {
      await trx.db
        .updateTable('subscription_notifications')
        .set({
          is_read: true,
          read_at: now,
          read_by_user_id: trx.userId,
        })
        .where('tenant_id', '=', trx.tenantId)
        .where('is_read', '=', false)
        .execute();

      for (const s of unreadSubs) {
        await trx.db
          .insertInto('notification_user_reads')
          .values({
            id: generateUuidV7(),
            tenant_id: trx.tenantId,
            user_id: trx.userId,
            source_kind: 'SUBSCRIPTION',
            source_id: s.id,
          })
          .onConflict((oc) =>
            oc.columns(['tenant_id', 'user_id', 'source_kind', 'source_id']).doNothing(),
          )
          .execute();
      }
      markedCount += unreadSubs.length;
    }
  }

  const visibleAnns = await trx.db
    .selectFrom('platform_announcements as pa')
    .select(['pa.id'])
    .where('pa.is_active', '=', true)
    .where((eb) =>
      eb.or([eb('pa.expires_at', 'is', null), eb('pa.expires_at', '>', now)]),
    )
    .where((eb) =>
      eb.or([
        eb('pa.scope', '=', 'GLOBAL'),
        eb.exists(
          eb
            .selectFrom('platform_announcement_targets as pat')
            .select('pat.id')
            .whereRef('pat.announcement_id', '=', 'pa.id')
            .where('pat.tenant_id', '=', trx.tenantId),
        ),
      ]),
    )
    .execute();

  for (const a of visibleAnns) {
    const res = await trx.db
      .insertInto('notification_user_reads')
      .values({
        id: generateUuidV7(),
        tenant_id: trx.tenantId,
        user_id: trx.userId,
        source_kind: 'ANNOUNCEMENT',
        source_id: a.id,
      })
      .onConflict((oc) =>
        oc.columns(['tenant_id', 'user_id', 'source_kind', 'source_id']).doNothing(),
      )
      .executeTakeFirst();
    if (Number(res?.numInsertedOrUpdatedRows ?? 0) > 0) {
      markedCount += 1;
    }
  }

  return { ok: true, markedCount };
}

// ============================================================================
// Platform Super Admin Global & Targeted Announcements (FR-ADMIN-01)
// ============================================================================

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const ELIGIBLE_ANNOUNCEMENT_SUB_STATUSES = new Set([
  'TRIALING',
  'ACTIVE',
  'GRACE_PERIOD',
  'READ_ONLY',
]);

async function resolveAudienceDetails(
  trx: TenantTransactionContext,
  scope: AnnouncementScope,
  targetTenantIds?: readonly string[] | undefined,
): Promise<{
  readonly eligibleIds: string[];
  readonly ineligibleNames: string[];
}> {
  if (scope === 'GLOBAL') {
    const activeRows = await trx.db
      .selectFrom('tenants as t')
      .leftJoin('tenant_subscriptions as ts', 'ts.tenant_id', 't.id')
      .select(['t.id'])
      .where('t.status', 'not in', ['SUSPENDED'])
      .where((eb) =>
        eb.or([
          eb('ts.status', 'is', null),
          eb('ts.status', 'in', ['TRIALING', 'ACTIVE', 'GRACE_PERIOD', 'READ_ONLY']),
        ]),
      )
      .execute();
    return { eligibleIds: activeRows.map((r) => r.id), ineligibleNames: [] };
  }

  const rawTargets = Array.from(
    new Set((targetTenantIds ?? []).map((v) => String(v || '').trim()).filter(Boolean)),
  );
  if (rawTargets.length === 0) {
    throw new AppError({
      statusCode: 400,
      errorCode: 'ERR_VALIDATION_FAILED',
      title: 'Target Business Required',
      detail: 'Select at least one business workspace for a targeted announcement.',
    });
  }

  const invalidUuid = rawTargets.find((id) => !UUID_PATTERN.test(id));
  if (invalidUuid) {
    throw new AppError({
      statusCode: 400,
      errorCode: 'ERR_VALIDATION_FAILED',
      title: 'Invalid Target Tenant ID',
      detail: `Target business identifier "${invalidUuid}" is not a valid tenant UUID.`,
    });
  }

  const matchedRows = await trx.db
    .selectFrom('tenants as t')
    .leftJoin('tenant_subscriptions as ts', 'ts.tenant_id', 't.id')
    .select(['t.id', 't.legal_name', 't.status as tenant_status', 'ts.status as sub_status'])
    .where('t.id', 'in', rawTargets)
    .execute();

  if (matchedRows.length !== rawTargets.length) {
    throw new AppError({
      statusCode: 404,
      errorCode: 'ERR_NOT_FOUND',
      title: 'Target Business Not Found',
      detail: 'One or more selected businesses could not be found.',
    });
  }

  const eligibleIds: string[] = [];
  const ineligibleNames: string[] = [];
  for (const row of matchedRows) {
    const isTenantActive = row.tenant_status !== 'SUSPENDED';
    const isSubEligible =
      !row.sub_status || ELIGIBLE_ANNOUNCEMENT_SUB_STATUSES.has(row.sub_status);
    if (isTenantActive && isSubEligible) {
      eligibleIds.push(row.id);
    } else {
      ineligibleNames.push(row.legal_name);
    }
  }

  return { eligibleIds, ineligibleNames };
}

export async function previewPlatformAnnouncementRecipients(
  trx: TenantTransactionContext,
  scope: AnnouncementScope,
  targetTenantIds?: readonly string[] | undefined,
): Promise<PreviewAnnouncementRecipientsResponse> {
  const cleanTargets = (targetTenantIds ?? [])
    .map((v) => String(v || '').trim())
    .filter(Boolean);
  const { eligibleIds, ineligibleNames } =
    scope === 'TARGETED' && cleanTargets.length === 0
      ? { eligibleIds: [], ineligibleNames: [] }
      : await resolveAudienceDetails(trx, scope, cleanTargets);

  let deviceCount = 0;
  if (eligibleIds.length > 0) {
    const devRow = await trx.db
      .selectFrom('device_push_subscriptions')
      .select(({ fn }) => fn.countAll<string>().as('cnt'))
      .where('tenant_id', 'in', eligibleIds)
      .where('status', '=', 'ACTIVE')
      .where('permission_state', '=', 'GRANTED')
      .executeTakeFirst();
    deviceCount = Number(devRow?.cnt ?? 0);
  }

  const webPushConfigured = Boolean(getVapidRuntimeConfig());
  const pushStatusReason = !webPushConfigured
    ? 'VAPID_NOT_CONFIGURED'
    : deviceCount === 0
      ? 'NO_REGISTERED_DEVICES'
      : 'READY';

  return {
    scope,
    recipientCount: eligibleIds.length,
    eligibleDeviceSubscriptionsCount: deviceCount,
    ineligibleCount: ineligibleNames.length,
    ineligibleTenantNames: ineligibleNames,
    webPushConfigured,
    pushStatusReason,
  };
}

export async function createPlatformAnnouncement(
  trx: TenantTransactionContext,
  input: CreatePlatformAnnouncementRequest,
): Promise<PlatformAnnouncementResponse> {
  const title = input.title.trim();
  const message = input.message.trim();
  const severity: SubscriptionNotificationSeverity = input.severity ?? 'INFO';
  const { eligibleIds: audienceIds, ineligibleNames } = await resolveAudienceDetails(
    trx,
    input.scope,
    input.targetTenantIds,
  );
  if (input.scope === 'TARGETED' && ineligibleNames.length > 0) {
    throw new AppError({
      statusCode: 422,
      errorCode: 'ERR_VALIDATION_FAILED',
      title: 'Ineligible Target Business Selected',
      detail: `Selected business workspace(s) are inactive or ineligible: ${ineligibleNames.join(', ')}. Deselect inactive businesses before publishing.`,
    });
  }

  const now = new Date();
  const announcementId = generateUuidV7();
  const inserted = await trx.db
    .insertInto('platform_announcements')
    .values({
      id: announcementId,
      scope: input.scope,
      title,
      message,
      severity,
      is_active: true,
      recipient_count: audienceIds.length,
      created_by_user_id: trx.userId,
      published_at: now,
      expires_at: input.expiresAt ? new Date(input.expiresAt) : null,
    })
    .returningAll()
    .executeTakeFirstOrThrow();

  if (input.scope === 'TARGETED') {
    for (const targetTenantId of audienceIds) {
      await trx.db
        .insertInto('platform_announcement_targets')
        .values({
          id: generateUuidV7(),
          announcement_id: announcementId,
          tenant_id: targetTenantId,
        })
        .onConflict((oc) => oc.columns(['announcement_id', 'tenant_id']).doNothing())
        .execute();
    }
  }

  await trx.db
    .insertInto('platform_audit_logs')
    .values({
      id: generateUuidV7(),
      actor_user_id: trx.userId,
      actor_role: trx.platformRole ?? 'SUPER_ADMIN',
      target_tenant_id: audienceIds.length === 1 ? audienceIds[0]! : null,
      action: 'PLATFORM_ANNOUNCEMENT_PUBLISHED',
      resource_type: 'PLATFORM_ANNOUNCEMENT',
      resource_id: announcementId,
      new_state_json: JSON.stringify({
        scope: input.scope,
        title,
        severity,
        recipientCount: audienceIds.length,
      }),
      correlation_id: trx.tenantContext.traceId,
      metadata_json: JSON.stringify({
        targetTenantIds: input.scope === 'TARGETED' ? audienceIds : 'GLOBAL',
      }),
    })
    .execute();

  const deliverySummary = await dispatchPushDeliveryForTenantIds(trx.db, {
    tenantIds: audienceIds,
    notificationKind: 'ANNOUNCEMENT',
    notificationId: announcementId,
    eventType:
      input.scope === 'GLOBAL'
        ? 'PLATFORM_ANNOUNCEMENT_GLOBAL'
        : 'PLATFORM_ANNOUNCEMENT_TARGETED',
    title,
    message,
    severity,
    subscriptionOnlyRecipients: false,
    urlHash: '#dashboard',
  });

  return {
    id: inserted.id,
    scope: inserted.scope,
    title: inserted.title,
    message: inserted.message,
    severity: inserted.severity,
    isActive: inserted.is_active,
    recipientCount: inserted.recipient_count,
    targetTenantIds: input.scope === 'TARGETED' ? audienceIds : [],
    createdByUserId: inserted.created_by_user_id,
    publishedAt: new Date(inserted.published_at).toISOString(),
    expiresAt: inserted.expires_at
      ? new Date(inserted.expires_at).toISOString()
      : null,
    deliverySummary,
  };
}

export async function listPlatformAnnouncements(
  trx: TenantTransactionContext,
): Promise<{ readonly items: readonly PlatformAnnouncementResponse[] }> {
  const rows = await trx.db
    .selectFrom('platform_announcements')
    .selectAll()
    .orderBy('published_at', 'desc')
    .limit(50)
    .execute();

  if (rows.length === 0) {
    return { items: [] };
  }

  const annIds = rows.map((r) => r.id);
  const targets = await trx.db
    .selectFrom('platform_announcement_targets')
    .select(['announcement_id', 'tenant_id'])
    .where('announcement_id', 'in', annIds)
    .execute();

  const targetMap = new Map<string, string[]>();
  for (const t of targets) {
    const arr = targetMap.get(t.announcement_id) ?? [];
    arr.push(t.tenant_id);
    targetMap.set(t.announcement_id, arr);
  }

  return {
    items: rows.map((r) => ({
      id: r.id,
      scope: r.scope,
      title: r.title,
      message: r.message,
      severity: r.severity,
      isActive: r.is_active,
      recipientCount: r.recipient_count,
      targetTenantIds: targetMap.get(r.id) ?? [],
      createdByUserId: r.created_by_user_id,
      publishedAt: new Date(r.published_at).toISOString(),
      expiresAt: r.expires_at ? new Date(r.expires_at).toISOString() : null,
    })),
  };
}
