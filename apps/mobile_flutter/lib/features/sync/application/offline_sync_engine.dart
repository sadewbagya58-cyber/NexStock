import '../../../core/network/api_client.dart';
import '../../../core/rbac/permissions.dart';
import '../data/offline_storage_dao.dart';

enum SyncConnectionState { online, offline, syncing, pendingSync, syncFailed, conflict }

class SyncEngineStatus {
  const SyncEngineStatus({
    required this.connectionState,
    required this.isOnline,
    required this.isSyncing,
    required this.pendingCount,
    required this.failedCount,
    required this.openConflictCount,
    this.lastSyncAttemptAt,
    this.lastSyncSuccessAt,
    this.lastError,
    required this.deviceSecurityStatus,
    this.revokedReason,
  });

  final SyncConnectionState connectionState;
  final bool isOnline;
  final bool isSyncing;
  final int pendingCount;
  final int failedCount;
  final int openConflictCount;
  final String? lastSyncAttemptAt;
  final String? lastSyncSuccessAt;
  final String? lastError;
  final String deviceSecurityStatus;
  final String? revokedReason;
}

class SyncRunResult {
  const SyncRunResult({
    required this.pushedCount,
    required this.appliedCount,
    required this.duplicateCount,
    required this.quarantinedCount,
    required this.conflictFlaggedCount,
    required this.failedCount,
    required this.recoveredInFlightCount,
    required this.deviceRevoked,
    this.lastError,
    required this.status,
  });

  final int pushedCount;
  final int appliedCount;
  final int duplicateCount;
  final int quarantinedCount;
  final int conflictFlaggedCount;
  final int failedCount;
  final int recoveredInFlightCount;
  final bool deviceRevoked;
  final String? lastError;
  final SyncEngineStatus status;
}

int computeExponentialBackoffMs(
  int retryCount, {
  int baseMs = 2000,
  int maxMs = 120000,
}) {
  final safeRetries = retryCount.clamp(0, 10);
  final delay = baseMs * (1 << safeRetries);
  return delay > maxMs ? maxMs : delay;
}

bool isRetryableSyncErrorCode(int? statusCode) {
  if (statusCode == 401 || statusCode == 403 || statusCode == 422) {
    return false;
  }
  return true;
}

abstract interface class SyncTransportPort {
  Future<Map<String, dynamic>> enrollDevice({
    required String deviceId,
    required String branchId,
    required String deviceName,
    required String appVersion,
  });

  Future<Map<String, dynamic>> fetchCatalogSnapshot({
    required String branchId,
  });

  Future<Map<String, dynamic>> fetchSubscriptionEntitlement();

  Future<Map<String, dynamic>> pushBatch({
    required String deviceId,
    required String branchId,
    required List<Map<String, dynamic>> commands,
  });

  Future<Map<String, dynamic>> pullDelta({
    required String branchId,
    required String deviceId,
    String? since,
  });

  Future<Map<String, dynamic>> resolveConflict({
    required String conflictId,
    required String action,
    String? notes,
  });
}

class ApiSyncTransport implements SyncTransportPort {
  ApiSyncTransport(this.apiClient);

  final NexStockApiClient apiClient;

  @override
  Future<Map<String, dynamic>> enrollDevice({
    required String deviceId,
    required String branchId,
    required String deviceName,
    required String appVersion,
  }) async {
    final res = await apiClient.request(
      'POST',
      '/v1/sync/devices/enroll',
      branchIdOverride: branchId,
      data: {
        'deviceId': deviceId,
        'branchId': branchId,
        'clientPlatform': 'FLUTTER_MOBILE',
        'deviceName': deviceName,
        'appVersion': appVersion,
      },
    );
    return res as Map<String, dynamic>;
  }

  @override
  Future<Map<String, dynamic>> fetchCatalogSnapshot({
    required String branchId,
  }) async {
    final res = await apiClient.request(
      'GET',
      '/v1/sync/catalog-pricing',
      branchIdOverride: branchId,
      queryParameters: {'branchId': branchId},
    );
    return res as Map<String, dynamic>;
  }

  @override
  Future<Map<String, dynamic>> fetchSubscriptionEntitlement() async {
    final res = await apiClient.request(
      'GET',
      '/v1/subscriptions/entitlement',
      omitBranchHeader: true,
    );
    return res as Map<String, dynamic>;
  }

  @override
  Future<Map<String, dynamic>> pushBatch({
    required String deviceId,
    required String branchId,
    required List<Map<String, dynamic>> commands,
  }) async {
    final res = await apiClient.request(
      'POST',
      '/v1/sync/push',
      branchIdOverride: branchId,
      data: {
        'deviceId': deviceId,
        'branchId': branchId,
        'commands': commands,
      },
    );
    return res as Map<String, dynamic>;
  }

  @override
  Future<Map<String, dynamic>> pullDelta({
    required String branchId,
    required String deviceId,
    String? since,
  }) async {
    final res = await apiClient.request(
      'GET',
      '/v1/sync/pull',
      branchIdOverride: branchId,
      queryParameters: {
        'branchId': branchId,
        'deviceId': deviceId,
        if (since != null) 'since': since,
      },
    );
    return res as Map<String, dynamic>;
  }

  @override
  Future<Map<String, dynamic>> resolveConflict({
    required String conflictId,
    required String action,
    String? notes,
  }) async {
    final res = await apiClient.request(
      'POST',
      '/v1/sync/conflicts/$conflictId/resolve',
      data: {
        'action': action,
        if (notes != null && notes.isNotEmpty) 'notes': notes,
      },
    );
    return res as Map<String, dynamic>;
  }
}

class OfflineSyncEngine {
  OfflineSyncEngine({
    required this.dao,
    required this.transport,
  });

  final OfflineStorageDao dao;
  final SyncTransportPort transport;

  bool _syncInFlight = false;
  bool isOnline = true;

  Future<int> recoverInterruptedSyncOnStartup(String tenantId) =>
      dao.recoverInFlightOutboxCommands(tenantId);

  Future<SyncEngineStatus> getStatus(
    String tenantId, {
    String? branchId,
  }) async {
    final outbox = await dao.listPendingOutboxCommands(tenantId, limit: 500);
    final conflicts =
        await dao.listConflicts(tenantId: tenantId, branchId: branchId);
    final openConflicts = conflicts
        .where((c) => c.status == 'OPEN' || c.status == 'QUARANTINED')
        .toList();
    final pendingCount = outbox
        .where((c) => c.status == 'PENDING' || c.status == 'IN_FLIGHT')
        .length;
    final failedCount = outbox
        .where(
          (c) =>
              c.status == 'PENDING' &&
              c.retryCount > 0 &&
              c.lastError != null,
        )
        .length;
    final sec = await dao.getDeviceSecurityState(tenantId);
    final lastSyncError = sec?['last_sync_error'] as String?;

    final SyncConnectionState connState;
    if (_syncInFlight) {
      connState = SyncConnectionState.syncing;
    } else if (!isOnline) {
      connState = SyncConnectionState.offline;
    } else if (openConflicts.isNotEmpty) {
      connState = SyncConnectionState.conflict;
    } else if (failedCount > 0 ||
        (lastSyncError != null && pendingCount > 0)) {
      connState = SyncConnectionState.syncFailed;
    } else if (pendingCount > 0) {
      connState = SyncConnectionState.pendingSync;
    } else {
      connState = SyncConnectionState.online;
    }

    return SyncEngineStatus(
      connectionState: connState,
      isOnline: isOnline,
      isSyncing: _syncInFlight,
      pendingCount: pendingCount,
      failedCount: failedCount,
      openConflictCount: openConflicts.length,
      lastSyncAttemptAt: sec?['last_sync_attempt_at'] as String?,
      lastSyncSuccessAt: sec?['last_sync_success_at'] as String?,
      lastError: lastSyncError,
      deviceSecurityStatus: (sec?['status'] as String?) ?? 'ACTIVE',
      revokedReason: sec?['revoked_reason'] as String?,
    );
  }

  /// Enrolls device (`FLUTTER_MOBILE`) and persists snapshot + subscription entitlement.
  Future<OfflineDeviceContext> enrollAndRefreshBranch({
    required String deviceId,
    required String tenantId,
    required String branchId,
    required String warehouseId,
    String? registerId,
    required String actorUserId,
    required List<String> roleCodes,
    required List<String> permissions,
    required bool allLocationsAccess,
    required List<String> allowedBranchIds,
    required String deviceName,
    required String appVersion,
  }) async {
    final enrolled = await transport.enrollDevice(
      deviceId: deviceId,
      branchId: branchId,
      deviceName: deviceName,
      appVersion: appVersion,
    );

    final statusStr = (enrolled['status'] as String? ?? 'ACTIVE').toUpperCase();
    await dao.updateDeviceSecurityState(
      tenantId: tenantId,
      deviceId: deviceId,
      status: statusStr,
      revokedReason: enrolled['revokedReason'] as String?,
    );

    final entJson = await transport.fetchSubscriptionEntitlement();
    final subSnap = SubscriptionEntitlementSnapshot.fromJson(entJson);

    final snapshot = await transport.fetchCatalogSnapshot(branchId: branchId);
    final devAuth = snapshot['deviceAuthorization'] as Map<String, dynamic>?;
    final ttlHours = (devAuth?['offlineAuthTtlHours'] as int?) ?? 72;
    final offlineExpiresAt =
        DateTime.now().toUtc().add(Duration(hours: ttlHours)).toIso8601String();

    final ctx = OfflineDeviceContext(
      deviceId: deviceId,
      tenantId: tenantId,
      branchId: branchId,
      warehouseId: warehouseId,
      registerId: registerId,
      actorUserId: (devAuth?['actorUserId'] as String?) ?? actorUserId,
      clientPlatform: 'FLUTTER_MOBILE',
      allLocationsAccess:
          (devAuth?['allLocationsAccess'] as bool?) ?? allLocationsAccess,
      allowedBranchIds:
          (devAuth?['allowedBranchIds'] as List<dynamic>?)?.cast<String>() ??
              allowedBranchIds,
      roleCodes:
          (devAuth?['roleCodes'] as List<dynamic>?)?.cast<String>() ?? roleCodes,
      permissions:
          (devAuth?['permissions'] as List<dynamic>?)?.cast<String>() ??
              permissions,
      offlineAuthExpiresAt: offlineExpiresAt,
      subscriptionSnapshot: subSnap,
    );

    await dao.saveDeviceContext(ctx);
    await dao.saveSyncSnapshot(
      tenantId: tenantId,
      branchId: branchId,
      snapshot: snapshot,
    );
    return ctx;
  }

  Future<SyncRunResult> syncNow({
    int batchSize = 50,
    bool forceEvenIfOfflineFlagFalse = false,
  }) async {
    final devCtx = await dao.getDeviceContext();
    if (devCtx == null) {
      throw const OfflineCapabilityException(
        'OFFLINE_DEVICE_UNBOUND',
        'No enrolled mobile device context is present.',
        401,
      );
    }

    if (_syncInFlight) {
      final st =
          await getStatus(devCtx.tenantId, branchId: devCtx.branchId);
      return SyncRunResult(
        pushedCount: 0,
        appliedCount: 0,
        duplicateCount: 0,
        quarantinedCount: 0,
        conflictFlaggedCount: 0,
        failedCount: 0,
        recoveredInFlightCount: 0,
        deviceRevoked: st.deviceSecurityStatus == 'REVOKED',
        lastError: st.lastError,
        status: st,
      );
    }

    if (!isOnline && !forceEvenIfOfflineFlagFalse) {
      final st =
          await getStatus(devCtx.tenantId, branchId: devCtx.branchId);
      return SyncRunResult(
        pushedCount: 0,
        appliedCount: 0,
        duplicateCount: 0,
        quarantinedCount: 0,
        conflictFlaggedCount: 0,
        failedCount: 0,
        recoveredInFlightCount: 0,
        deviceRevoked: st.deviceSecurityStatus == 'REVOKED',
        lastError: 'Device is offline.',
        status: st,
      );
    }

    _syncInFlight = true;
    final nowIso = DateTime.now().toUtc().toIso8601String();
    var pushedCount = 0;
    var appliedCount = 0;
    var duplicateCount = 0;
    var quarantinedCount = 0;
    var conflictFlaggedCount = 0;
    var failedCount = 0;
    var deviceRevoked = false;
    var recoveredInFlightCount = 0;
    String? lastError;

    try {
      recoveredInFlightCount =
          await recoverInterruptedSyncOnStartup(devCtx.tenantId);

      final effectiveBatch = batchSize.clamp(1, 50);
      for (var pass = 0; pass < 25; pass++) {
        final pendingAll =
            await dao.listPendingOutboxCommands(devCtx.tenantId, limit: 500);
        final rawPushable = pendingAll
            .where((c) => c.status == 'PENDING')
            .take(effectiveBatch)
            .toList();
        if (rawPushable.isEmpty) break;

        // If POS_OPEN_SHIFT appears in the batch, split immediately after it so
        // the server shiftId can be remapped onto any queued sales/close commands
        // in applySyncPushReceipts before the next pass pushes them.
        final openShiftIdx = rawPushable
            .indexWhere((c) => c.commandType == 'POS_OPEN_SHIFT');
        final pushable = openShiftIdx >= 0
            ? rawPushable.sublist(0, openShiftIdx + 1)
            : rawPushable;

        final commandIds = pushable.map((c) => c.commandId).toList();
        await dao.markOutboxCommandsInFlight(
          tenantId: devCtx.tenantId,
          commandIds: commandIds,
        );

        try {
          final pushRes = await transport.pushBatch(
            deviceId: devCtx.deviceId,
            branchId: devCtx.branchId,
            commands: pushable
                .map(
                  (c) => {
                    'localSeq': c.localSeq,
                    'commandId': c.commandId,
                    'tenantId': c.tenantId,
                    'branchId': c.branchId,
                    'deviceId': c.deviceId,
                    'actorUserId': c.actorUserId,
                    'commandType': c.commandType,
                    'schemaVersion': c.schemaVersion,
                    'occurredAt': c.occurredAt,
                    'payload': c.payload,
                  },
                )
                .toList(),
          );

          final receipts = (pushRes['receipts'] as List<dynamic>? ?? const [])
              .cast<Map<String, dynamic>>();
          pushedCount += pushable.length;
          for (final r in receipts) {
            final s = (r['status'] as String).toUpperCase();
            if (s == 'APPLIED') appliedCount++;
            if (s == 'DUPLICATE_IGNORED') duplicateCount++;
            if (s == 'QUARANTINED') quarantinedCount++;
            if (s == 'APPLIED_WITH_CONFLICT_FLAG') conflictFlaggedCount++;
          }

          await dao.applySyncPushReceipts(
            tenantId: devCtx.tenantId,
            deviceId: devCtx.deviceId,
            branchId: devCtx.branchId,
            receipts: receipts,
            pushedAt: nowIso,
          );
          if (openShiftIdx < 0 && rawPushable.length < effectiveBatch) {
            break;
          }
        } catch (err) {
          lastError = err.toString();
          failedCount += pushable.length;
          await dao.markOutboxCommandsRetryFailed(
            tenantId: devCtx.tenantId,
            commandIds: commandIds,
            errorMessage: lastError,
          );

          final isRevoked = lastError.contains('SYNC_DEVICE_REVOKED') ||
              (err is ProblemDetailsException &&
                  err.errorCode == 'SYNC_DEVICE_REVOKED');
          if (isRevoked) {
            deviceRevoked = true;
            await dao.updateDeviceSecurityState(
              tenantId: devCtx.tenantId,
              deviceId: devCtx.deviceId,
              status: 'REVOKED',
              revokedReason: lastError,
              lastSyncAttemptAt: nowIso,
              lastSyncError: lastError,
            );
          } else {
            await dao.updateDeviceSecurityState(
              tenantId: devCtx.tenantId,
              deviceId: devCtx.deviceId,
              status: 'ACTIVE',
              lastSyncAttemptAt: nowIso,
              lastSyncError: lastError,
            );
          }
          break;
        }
      }

      if (!deviceRevoked && lastError == null) {
        try {
          final since = await dao.getLastFreshnessTimestamp(
            tenantId: devCtx.tenantId,
            branchId: devCtx.branchId,
          );
          final pullRes = await transport.pullDelta(
            branchId: devCtx.branchId,
            deviceId: devCtx.deviceId,
            since: since,
          );

          final authorized = (pullRes['deviceAuthorized'] as bool?) ?? true;
          if (!authorized) {
            deviceRevoked = true;
            lastError =
                (pullRes['revokedReason'] as String?) ?? 'Device revoked';
            await dao.updateDeviceSecurityState(
              tenantId: devCtx.tenantId,
              deviceId: devCtx.deviceId,
              status: 'REVOKED',
              revokedReason: lastError,
              lastSyncAttemptAt: nowIso,
              lastSyncError: lastError,
            );
          } else {
            final snapshot = pullRes['snapshot'] as Map<String, dynamic>?;
            if (snapshot != null) {
              await dao.saveSyncSnapshot(
                tenantId: devCtx.tenantId,
                branchId: devCtx.branchId,
                snapshot: snapshot,
              );
            }
            if (pullRes['subscriptionState'] is Map<String, dynamic>) {
              await dao.saveSubscriptionSnapshot(
                devCtx.tenantId,
                SubscriptionEntitlementSnapshot.fromJson(
                  pullRes['subscriptionState'] as Map<String, dynamic>,
                ),
              );
            }
            final openConflicts =
                (pullRes['openConflicts'] as List<dynamic>? ?? const [])
                    .cast<Map<String, dynamic>>();
            await dao.upsertServerConflicts(
              tenantId: devCtx.tenantId,
              conflicts: openConflicts,
            );
            await dao.updateDeviceSecurityState(
              tenantId: devCtx.tenantId,
              deviceId: devCtx.deviceId,
              status: 'ACTIVE',
              revokedReason: null,
              lastSyncAttemptAt: nowIso,
              lastSyncSuccessAt: nowIso,
              lastSyncError: null,
            );
          }
        } catch (err) {
          lastError = err.toString();
          final isRevoked = lastError.contains('SYNC_DEVICE_REVOKED');
          if (isRevoked) {
            deviceRevoked = true;
          }
          await dao.updateDeviceSecurityState(
            tenantId: devCtx.tenantId,
            deviceId: devCtx.deviceId,
            status: isRevoked ? 'REVOKED' : 'ACTIVE',
            revokedReason: isRevoked ? lastError : null,
            lastSyncAttemptAt: nowIso,
            lastSyncError: lastError,
          );
        }
      }

      final finalStatus =
          await getStatus(devCtx.tenantId, branchId: devCtx.branchId);
      return SyncRunResult(
        pushedCount: pushedCount,
        appliedCount: appliedCount,
        duplicateCount: duplicateCount,
        quarantinedCount: quarantinedCount,
        conflictFlaggedCount: conflictFlaggedCount,
        failedCount: failedCount,
        recoveredInFlightCount: recoveredInFlightCount,
        deviceRevoked: deviceRevoked,
        lastError: lastError,
        status: finalStatus,
      );
    } finally {
      _syncInFlight = false;
    }
  }

  Future<Map<String, dynamic>> resolveConflictOnline({
    required String tenantId,
    required String branchId,
    required String conflictId,
    required String action,
    String? notes,
  }) async {
    final devCtx = await dao.getDeviceContext();
    assertOfflineSecurityAndCapability(
      operation: OfflineOperationKey.syncResolveConflict,
      isOnline: isOnline,
      deviceContext: devCtx,
      tenantId: tenantId,
      branchId: branchId,
    );

    final res = await transport.resolveConflict(
      conflictId: conflictId,
      action: action,
      notes: notes,
    );
    await dao.markConflictResolved(
      tenantId: tenantId,
      conflictId: conflictId,
      status: action == 'DISMISS' ? 'DISMISSED' : 'RESOLVED',
      action: action,
      notes: notes,
    );
    return res;
  }
}
