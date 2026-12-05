import 'package:flutter_test/flutter_test.dart';
import 'package:nexstock_mobile/core/config/env_config.dart';
import 'package:nexstock_mobile/core/rbac/permissions.dart';
import 'package:nexstock_mobile/features/sync/application/offline_sync_engine.dart';

void main() {
  group('EnvConfig & Production API Security', () {
    test('Production build defaults to Render HTTPS and purges localhost override',
        () {
      var purged = false;
      final cfg = EnvConfig.fromDefines(
        rawEnv: 'prod',
        rawApiUrl: '',
        persistedOverrideUrl: 'http://127.0.0.1:4099',
        onPurgeUnsafePersistedOverride: () => purged = true,
      );
      expect(cfg.environment, equals(AppEnvironment.prod));
      expect(cfg.apiBaseUrl, equals('https://nexstock-vu5i.onrender.com'));
      expect(purged, isTrue);
    });

    test('Production build rejects rawApiUrl loopback injection cleanly', () {
      final cfg = EnvConfig.fromDefines(
        rawEnv: 'prod',
        rawApiUrl: 'http://10.0.2.2:4000',
      );
      expect(cfg.apiBaseUrl, equals('https://nexstock-vu5i.onrender.com'));
    });

    test('Explicit dev environment honors 10.0.2.2 / local override', () {
      final cfg = EnvConfig.fromDefines(
        rawEnv: 'dev',
        rawApiUrl: '',
      );
      expect(cfg.environment, equals(AppEnvironment.dev));
      expect(cfg.apiBaseUrl, equals('http://10.0.2.2:4000'));
    });
  });

  group('RBAC & Offline Entitlement Matrix', () {
    OfflineDeviceContext makeDeviceContext({
      String planCode = 'GROWTH',
      String accessState = 'ACTIVE',
      bool mobileOfflinePos = true,
      List<String> roleCodes = const ['CASHIER'],
      List<String> permissions = const ['pos:sale:create'],
      DateTime? expiresAt,
    }) =>
        OfflineDeviceContext(
          deviceId: 'dev-1',
          tenantId: 'tenant-1',
          branchId: 'branch-1',
          warehouseId: 'wh-1',
          registerId: 'reg-1',
          actorUserId: 'user-1',
          clientPlatform: 'FLUTTER_MOBILE',
          allLocationsAccess: false,
          allowedBranchIds: const ['branch-1'],
          roleCodes: roleCodes,
          permissions: permissions,
          offlineAuthExpiresAt: (expiresAt ??
                  DateTime.now().toUtc().add(const Duration(days: 7)))
              .toIso8601String(),
          subscriptionSnapshot: SubscriptionEntitlementSnapshot(
            planCode: planCode,
            status: accessState,
            isReadOnly: accessState == 'READ_ONLY' ||
                accessState == 'EXPIRED' ||
                accessState == 'TRIAL_EXPIRED',
            offlineEntitled: mobileOfflinePos,
            mobileOfflinePos: mobileOfflinePos,
            desktopOfflinePos: planCode == 'SCALE' || planCode == 'ENTERPRISE',
            stockTransfers: true,
            serialTracking: true,
          ),
        );

    test('Allows offline CASH checkout on GROWTH plan with valid permissions', () {
      expect(
        () => assertOfflineSecurityAndCapability(
          operation: OfflineOperationKey.posCashCheckout,
          isOnline: false,
          deviceContext: makeDeviceContext(),
          tenantId: 'tenant-1',
          branchId: 'branch-1',
          requiredPermission: 'pos:sale:create',
        ),
        returnsNormally,
      );
    });

    test('Blocks ONLINE_ONLY card checkout when offline', () {
      expect(
        () => assertOfflineSecurityAndCapability(
          operation: OfflineOperationKey.posCardGateway,
          isOnline: false,
          deviceContext: makeDeviceContext(),
          tenantId: 'tenant-1',
          branchId: 'branch-1',
        ),
        throwsA(
          isA<OfflineCapabilityException>().having(
            (e) => e.code,
            'code',
            'OFFLINE_ONLINE_ONLY_BLOCKED',
          ),
        ),
      );
    });

    test('Blocks offline writes when device is REVOKED', () {
      expect(
        () => assertOfflineSecurityAndCapability(
          operation: OfflineOperationKey.posCashCheckout,
          isOnline: false,
          deviceContext: makeDeviceContext(),
          tenantId: 'tenant-1',
          branchId: 'branch-1',
          deviceSecurityStatus: 'REVOKED',
        ),
        throwsA(
          isA<OfflineCapabilityException>().having(
            (e) => e.code,
            'code',
            'OFFLINE_DEVICE_REVOKED',
          ),
        ),
      );
    });

    test('Blocks offline writes when subscription is READ_ONLY / TRIAL_EXPIRED',
        () {
      expect(
        () => assertOfflineSecurityAndCapability(
          operation: OfflineOperationKey.posCashCheckout,
          isOnline: false,
          deviceContext: makeDeviceContext(accessState: 'READ_ONLY'),
          tenantId: 'tenant-1',
          branchId: 'branch-1',
        ),
        throwsA(
          isA<OfflineCapabilityException>().having(
            (e) => e.code,
            'code',
            contains('SUBSCRIPTION'),
          ),
        ),
      );
    });

    test('Blocks cross-tenant and branch scope violations offline', () {
      expect(
        () => assertOfflineSecurityAndCapability(
          operation: OfflineOperationKey.posCashCheckout,
          isOnline: false,
          deviceContext: makeDeviceContext(),
          tenantId: 'tenant-other',
          branchId: 'branch-1',
        ),
        throwsA(
          isA<OfflineCapabilityException>().having(
            (e) => e.code,
            'code',
            'OFFLINE_TENANT_ISOLATION_DENIED',
          ),
        ),
      );

      expect(
        () => assertOfflineSecurityAndCapability(
          operation: OfflineOperationKey.posCashCheckout,
          isOnline: false,
          deviceContext: makeDeviceContext(),
          tenantId: 'tenant-1',
          branchId: 'branch-other',
        ),
        throwsA(
          isA<OfflineCapabilityException>().having(
            (e) => e.code,
            'code',
            'OFFLINE_BRANCH_SCOPE_DENIED',
          ),
        ),
      );
    });
  });

  group('Sync Backoff & Retry Classification', () {
    test('Exponential backoff bounds cleanly between 2s and 120s', () {
      expect(computeExponentialBackoffMs(0), equals(2000));
      expect(computeExponentialBackoffMs(1), equals(4000));
      expect(computeExponentialBackoffMs(3), equals(16000));
      expect(computeExponentialBackoffMs(10), equals(120000));
    });

    test('Quarantined/permission codes do not retry blindly', () {
      expect(isRetryableSyncErrorCode(401), isFalse);
      expect(isRetryableSyncErrorCode(403), isFalse);
      expect(isRetryableSyncErrorCode(422), isFalse);
      expect(isRetryableSyncErrorCode(503), isTrue);
      expect(isRetryableSyncErrorCode(null), isTrue);
    });
  });
}
