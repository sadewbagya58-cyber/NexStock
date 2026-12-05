import 'dart:async';
import 'dart:convert';

import 'package:flutter/foundation.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:uuid/uuid.dart';

import '../../../app/providers.dart';
import '../../../core/config/env_config.dart';
import '../../../core/network/api_client.dart';
import '../../../core/rbac/permissions.dart';
import '../../../core/storage/secure_vault.dart';
import '../../sync/data/offline_storage_dao.dart';
import '../domain/auth_models.dart';

extension _FirstOrNullExt<T> on Iterable<T> {
  T? get maybeFirst => isEmpty ? null : first;
}

enum AuthStatus {
  bootstrapping,
  unauthenticated,
  needsBusinessOnboarding,
  needsTenantSelection,
  authenticated,
  lockedError,
}

class AuthState {
  const AuthState({
    required this.status,
    this.user,
    this.memberships = const [],
    this.selectedTenant,
    this.selectedBranch,
    this.selectedWarehouseId,
    this.selectedRegisterId,
    this.registers = const [],
    this.entitlement,
    this.deviceContext,
    this.deviceSecurityStatus = 'ACTIVE',
    this.sqlCipherVersion = 'uninitialized',
    this.schemaVersion = 0,
    this.isOfflineSession = false,
    this.coldStartWaking = false,
    this.isBusy = false,
    this.errorMessage,
    this.infoMessage,
  });

  final AuthStatus status;
  final AuthUser? user;
  final List<TenantMembershipSummary> memberships;
  final TenantMembershipSummary? selectedTenant;
  final TenantBranchSummary? selectedBranch;
  final String? selectedWarehouseId;
  final String? selectedRegisterId;
  final List<PosRegisterSummary> registers;
  final SubscriptionEntitlementSnapshot? entitlement;
  final OfflineDeviceContext? deviceContext;
  final String deviceSecurityStatus;
  final String sqlCipherVersion;
  final int schemaVersion;
  final bool isOfflineSession;
  final bool coldStartWaking;
  final bool isBusy;
  final String? errorMessage;
  final String? infoMessage;

  bool get isAuthenticated =>
      status == AuthStatus.authenticated ||
      status == AuthStatus.needsTenantSelection ||
      status == AuthStatus.needsBusinessOnboarding;

  bool hasPermission(String permission) {
    final t = selectedTenant;
    if (t == null) return false;
    return hasRbacPermission(
      roleCodes: t.roles,
      permissions: t.permissions,
      permissionKey: permission,
    );
  }

  AuthState copyWith({
    AuthStatus? status,
    AuthUser? user,
    List<TenantMembershipSummary>? memberships,
    TenantMembershipSummary? selectedTenant,
    TenantBranchSummary? selectedBranch,
    String? selectedWarehouseId,
    String? selectedRegisterId,
    List<PosRegisterSummary>? registers,
    SubscriptionEntitlementSnapshot? entitlement,
    OfflineDeviceContext? deviceContext,
    String? deviceSecurityStatus,
    String? sqlCipherVersion,
    int? schemaVersion,
    bool? isOfflineSession,
    bool? coldStartWaking,
    bool? isBusy,
    String? errorMessage,
    String? infoMessage,
    bool clearError = false,
    bool clearInfo = false,
  }) =>
      AuthState(
        status: status ?? this.status,
        user: user ?? this.user,
        memberships: memberships ?? this.memberships,
        selectedTenant: selectedTenant ?? this.selectedTenant,
        selectedBranch: selectedBranch ?? this.selectedBranch,
        selectedWarehouseId: selectedWarehouseId ?? this.selectedWarehouseId,
        selectedRegisterId: selectedRegisterId ?? this.selectedRegisterId,
        registers: registers ?? this.registers,
        entitlement: entitlement ?? this.entitlement,
        deviceContext: deviceContext ?? this.deviceContext,
        deviceSecurityStatus:
            deviceSecurityStatus ?? this.deviceSecurityStatus,
        sqlCipherVersion: sqlCipherVersion ?? this.sqlCipherVersion,
        schemaVersion: schemaVersion ?? this.schemaVersion,
        isOfflineSession: isOfflineSession ?? this.isOfflineSession,
        coldStartWaking: coldStartWaking ?? this.coldStartWaking,
        isBusy: isBusy ?? this.isBusy,
        errorMessage: clearError ? null : (errorMessage ?? this.errorMessage),
        infoMessage: clearInfo ? null : (infoMessage ?? this.infoMessage),
      );
}

class AuthController extends Notifier<AuthState> {
  static const _cachedProfileVaultKey = 'nx_cached_profile_v1';
  static const _lastSelectionVaultKey = 'nx_last_selection_v1';
  static const _legalVersion = '2026-12-01.v1';

  final Uuid _uuid = const Uuid();
  bool _bootstrapped = false;

  @override
  AuthState build() {
    return const AuthState(status: AuthStatus.bootstrapping);
  }

  Future<void> bootstrap({bool autoSelectSingleBranch = true}) async {
    if (_bootstrapped && state.status != AuthStatus.bootstrapping) return;
    _bootstrapped = true;

    final vault = ref.read(secureVaultProvider);
    final api = ref.read(apiClientProvider);
    final sessionCtx = ref.read(sessionContextProvider);
    final dbRuntime = ref.read(databaseRuntimeProvider);
    final bootstrapDbFn = ref.read(databaseBootstrapperFnProvider);
    final customTransport = ref.read(customSyncTransportProvider);

    try {
      await ref.read(themeModeProvider.notifier).loadSavedTheme();
      final dbBoot = await bootstrapDbFn(vault);
      dbRuntime.attach(
        database: dbBoot.db,
        apiClient: api,
        cipherVersion: dbBoot.cipherVersion,
        schemaVersion: dbBoot.schemaVersion,
        customSyncTransport: customTransport,
      );

      state = state.copyWith(
        sqlCipherVersion: dbBoot.cipherVersion,
        schemaVersion: dbBoot.schemaVersion,
      );

      // Heal unsafe persisted overrides if present in prod
      final persistedOverride = await vault.readString('nx_api_url_override');
      EnvConfig.fromDefines(
        persistedOverrideUrl: persistedOverride,
        onPurgeUnsafePersistedOverride: () {
          unawaited(vault.deleteKey('nx_api_url_override'));
        },
      );

      final savedSession = await vault.loadAuthSession();
      if (savedSession == null || savedSession.refreshToken.isEmpty) {
        unawaited(api.warmProductionApiHealth());
        state = state.copyWith(
          status: AuthStatus.unauthenticated,
          clearError: true,
        );
        return;
      }

      // Attempt online refresh & session restoration
      final refreshOk = await api.refreshAccessToken();
      if (refreshOk == false) {
        // Explicit 401/403 revocation from backend
        await vault.deleteKey(_cachedProfileVaultKey);
        state = state.copyWith(
          status: AuthStatus.unauthenticated,
          errorMessage: 'Session expired. Please sign in again.',
        );
        return;
      }

      if (refreshOk == true) {
        try {
          final me = await api.request(
            'GET',
            '/v1/auth/me',
            omitBranchHeader: true,
          ) as Map<String, dynamic>;
          final user = AuthUser.fromJson(me['user'] as Map<String, dynamic>);
          final memberships =
              (me['memberships'] as List<dynamic>? ?? const [])
                  .cast<Map<String, dynamic>>()
                  .map(TenantMembershipSummary.fromJson)
                  .toList();

          await _persistProfileSnapshot(vault, user, memberships);
          await _routeAfterUserLoaded(
            user: user,
            memberships: memberships,
            offline: false,
            autoSelectSingleBranch: autoSelectSingleBranch,
          );
          return;
        } on ProblemDetailsException catch (err) {
          if (!err.isNetworkOrTransient) {
            if (err.statusCode == 401) {
              await vault.clearAuthSession();
              state = state.copyWith(status: AuthStatus.unauthenticated);
              return;
            }
          }
          // Fall through to offline snapshot restore on transient/offline error
        } catch (_) {
          // Fall through to offline snapshot restore
        }
      }

      // Network unreachable / cold offline startup: restore from encrypted Vault + SQLCipher
      final restored = await _restoreOfflineCachedSession(
        vault: vault,
        dao: dbRuntime.dao!,
        sessionCtx: sessionCtx,
      );
      if (!restored) {
        state = state.copyWith(
          status: AuthStatus.unauthenticated,
          errorMessage:
              'Offline session cache unavailable. Connect to internet to sign in.',
        );
      }
    } catch (err) {
      debugPrint('Bootstrap error: $err');
      state = state.copyWith(
        status: AuthStatus.lockedError,
        errorMessage: 'Failed to unlock local encrypted database: $err',
      );
    }
  }

  Future<bool> _restoreOfflineCachedSession({
    required SecureVaultPort vault,
    required OfflineStorageDao dao,
    required NexStockSessionContext sessionCtx,
  }) async {
    final cachedRaw = await vault.readString(_cachedProfileVaultKey);
    final devCtx = await dao.getDeviceContext();
    if (cachedRaw == null || cachedRaw.isEmpty || devCtx == null) {
      return false;
    }

    final parsed = jsonDecode(cachedRaw) as Map<String, dynamic>;
    final user = AuthUser.fromJson(parsed['user'] as Map<String, dynamic>);
    final memberships = (parsed['memberships'] as List<dynamic>? ?? const [])
        .cast<Map<String, dynamic>>()
        .map(TenantMembershipSummary.fromJson)
        .toList();

    await dao.recoverInFlightOutboxCommands(devCtx.tenantId);

    final matchedTenant = memberships
        .where((m) => m.tenantId == devCtx.tenantId)
        .maybeFirst;
    if (matchedTenant == null) return false;

    final matchedBranch = matchedTenant.branches
        .where((b) => b.id == devCtx.branchId)
        .maybeFirst;

    final secState = await dao.getDeviceSecurityState(devCtx.tenantId);
    final secStatus = (secState?['status'] as String?) ?? 'ACTIVE';

    final entitlement = await dao.getDeviceContext() != null
        ? await _loadEntitlementFromDb(dao, devCtx.tenantId)
        : null;

    final localRegs = await dao.listRegisters(
      tenantId: devCtx.tenantId,
      branchId: devCtx.branchId,
    );

    sessionCtx.tenantId = devCtx.tenantId;
    sessionCtx.branchId = devCtx.branchId;
    sessionCtx.offlineModeForced = true;

    state = state.copyWith(
      status: AuthStatus.authenticated,
      user: user,
      memberships: memberships,
      selectedTenant: matchedTenant,
      selectedBranch: matchedBranch ??
          TenantBranchSummary(
            id: devCtx.branchId,
            code: '',
            name: 'Offline Branch',
            defaultWarehouseId: devCtx.warehouseId,
          ),
      selectedWarehouseId: devCtx.warehouseId,
      selectedRegisterId: devCtx.registerId ?? localRegs.maybeFirst?.id,
      registers: localRegs
          .map(
            (r) => PosRegisterSummary(
              id: r.id,
              branchId: r.branchId,
              warehouseId: r.warehouseId,
              code: r.code,
              name: r.name,
              isActive: true,
            ),
          )
          .toList(),
      entitlement: entitlement,
      deviceContext: devCtx,
      deviceSecurityStatus: secStatus,
      isOfflineSession: true,
      clearError: true,
    );
    return true;
  }

  Future<SubscriptionEntitlementSnapshot?> _loadEntitlementFromDb(
    OfflineStorageDao dao,
    String tenantId,
  ) async {
    final rows = await dao.db.rawQuery(
      'SELECT snapshot_json FROM local_subscription_entitlement WHERE tenant_id = ? LIMIT 1',
      [tenantId],
    );
    if (rows.isEmpty) return null;
    final parsed =
        jsonDecode(rows.first['snapshot_json'] as String) as Map<String, dynamic>;
    return SubscriptionEntitlementSnapshot.fromJson(parsed);
  }

  Future<void> login({
    required String email,
    required String password,
  }) async {
    state = state.copyWith(
      isBusy: true,
      coldStartWaking: false,
      clearError: true,
      clearInfo: true,
    );

    final api = ref.read(apiClientProvider);
    final vault = ref.read(secureVaultProvider);
    final sessionCtx = ref.read(sessionContextProvider);

    final slowTimer = Timer(const Duration(seconds: 4), () {
      if (state.isBusy) {
        state = state.copyWith(coldStartWaking: true);
      }
    });

    try {
      await api.warmProductionApiHealth();
      final res = await api.postPublic('/v1/auth/login', {
        'email': email.trim(),
        'password': password,
      });

      final accessToken = res['token'] as String;
      final refreshToken = (res['refreshToken'] as String?) ?? '';
      sessionCtx.accessToken = accessToken;
      sessionCtx.accessTokenExpiresAtMs = decodeJwtExpiryEpochMs(accessToken);
      sessionCtx.offlineModeForced = false;

      final user = AuthUser.fromJson(res['user'] as Map<String, dynamic>);
      final memberships = (res['memberships'] as List<dynamic>? ?? const [])
          .cast<Map<String, dynamic>>()
          .map(TenantMembershipSummary.fromJson)
          .toList();

      if (refreshToken.isNotEmpty) {
        await vault.saveAuthSession(
          ProtectedAuthSession(
            refreshToken: refreshToken,
            userId: user.id,
            email: user.email,
            updatedAt: DateTime.now().toUtc().toIso8601String(),
          ),
        );
      }
      await _persistProfileSnapshot(vault, user, memberships);

      await _routeAfterUserLoaded(
        user: user,
        memberships: memberships,
        offline: false,
        autoSelectSingleBranch: true,
      );
    } on ProblemDetailsException catch (err) {
      state = state.copyWith(
        isBusy: false,
        coldStartWaking: false,
        errorMessage: err.detail,
      );
    } catch (err) {
      state = state.copyWith(
        isBusy: false,
        coldStartWaking: false,
        errorMessage: 'Unable to sign in: $err',
      );
    } finally {
      slowTimer.cancel();
    }
  }

  Future<bool> signup({
    required String fullName,
    required String email,
    required String password,
    required bool acceptedLegal,
  }) async {
    state = state.copyWith(
      isBusy: true,
      coldStartWaking: false,
      clearError: true,
      clearInfo: true,
    );
    final api = ref.read(apiClientProvider);
    final vault = ref.read(secureVaultProvider);
    final sessionCtx = ref.read(sessionContextProvider);

    try {
      await api.warmProductionApiHealth();
      final res = await api.postPublic('/v1/auth/signup', {
        'email': email.trim(),
        'password': password,
        'fullName': fullName.trim(),
        if (acceptedLegal)
          'acceptedLegal': {
            'termsAccepted': true,
            'privacyAccepted': true,
            'termsVersion': _legalVersion,
            'privacyVersion': _legalVersion,
            'languageCode': 'en',
            'platformSource': 'ANDROID',
          },
      });

      final token = res['token'] as String?;
      final refreshToken = res['refreshToken'] as String?;
      final requiresVerification =
          (res['requiresEmailVerification'] as bool?) ?? false;

      if (token != null && token.isNotEmpty && !requiresVerification) {
        sessionCtx.accessToken = token;
        sessionCtx.accessTokenExpiresAtMs = decodeJwtExpiryEpochMs(token);
        final user = AuthUser(
          id: res['userId'] as String,
          email: res['email'] as String,
          fullName: res['fullName'] as String,
        );
        if (refreshToken != null && refreshToken.isNotEmpty) {
          await vault.saveAuthSession(
            ProtectedAuthSession(
              refreshToken: refreshToken,
              userId: user.id,
              email: user.email,
              updatedAt: DateTime.now().toUtc().toIso8601String(),
            ),
          );
        }
        await _persistProfileSnapshot(vault, user, const []);
        state = state.copyWith(
          status: AuthStatus.needsBusinessOnboarding,
          user: user,
          memberships: const [],
          isBusy: false,
          clearError: true,
        );
        return true;
      }

      state = state.copyWith(
        isBusy: false,
        infoMessage: (res['message'] as String?) ??
            'Account created. Verify your email, then sign in.',
      );
      return false;
    } on ProblemDetailsException catch (err) {
      state = state.copyWith(isBusy: false, errorMessage: err.detail);
      return false;
    } catch (err) {
      state = state.copyWith(isBusy: false, errorMessage: '$err');
      return false;
    }
  }

  Future<String?> requestPasswordReset(String email) async {
    state = state.copyWith(isBusy: true, clearError: true, clearInfo: true);
    final api = ref.read(apiClientProvider);
    try {
      await api.warmProductionApiHealth();
      final res = await api.postPublic('/v1/auth/recover', {
        'email': email.trim(),
      });
      final msg = (res['message'] as String?) ??
          'If an account matches that email, reset instructions have been sent.';
      state = state.copyWith(isBusy: false, infoMessage: msg);
      return msg;
    } on ProblemDetailsException catch (err) {
      state = state.copyWith(isBusy: false, errorMessage: err.detail);
      return null;
    } catch (err) {
      state = state.copyWith(isBusy: false, errorMessage: '$err');
      return null;
    }
  }

  Future<void> onboardBusiness({
    required String businessName,
    required String businessType,
    required String currency,
    required String firstBranchName,
  }) async {
    state = state.copyWith(isBusy: true, clearError: true);
    final api = ref.read(apiClientProvider);
    final vault = ref.read(secureVaultProvider);

    try {
      final onboarded = await api.request(
        'POST',
        '/v1/org/onboard',
        omitBranchHeader: true,
        idempotencyKey: _uuid.v7(),
        data: {
          'businessName': businessName.trim(),
          'businessType': businessType,
          'currency': currency.trim().toUpperCase(),
          'firstBranchName': firstBranchName.trim(),
        },
      ) as Map<String, dynamic>;

      final me = await api.request(
        'GET',
        '/v1/auth/me',
        omitBranchHeader: true,
      ) as Map<String, dynamic>;
      final user = AuthUser.fromJson(me['user'] as Map<String, dynamic>);
      final memberships = (me['memberships'] as List<dynamic>? ?? const [])
          .cast<Map<String, dynamic>>()
          .map(TenantMembershipSummary.fromJson)
          .toList();
      await _persistProfileSnapshot(vault, user, memberships);

      final tenantId = (onboarded['tenant'] as Map<String, dynamic>)['id'] as String;
      final branchId = (onboarded['branch'] as Map<String, dynamic>)['id'] as String;
      state = state.copyWith(user: user, memberships: memberships);
      await selectTenantAndBranch(tenantId: tenantId, branchId: branchId);
    } on ProblemDetailsException catch (err) {
      state = state.copyWith(isBusy: false, errorMessage: err.detail);
    } catch (err) {
      state = state.copyWith(isBusy: false, errorMessage: '$err');
    }
  }

  Future<void> _routeAfterUserLoaded({
    required AuthUser user,
    required List<TenantMembershipSummary> memberships,
    required bool offline,
    required bool autoSelectSingleBranch,
  }) async {
    if (memberships.isEmpty) {
      state = state.copyWith(
        status: AuthStatus.needsBusinessOnboarding,
        user: user,
        memberships: memberships,
        isOfflineSession: offline,
        isBusy: false,
        clearError: true,
      );
      return;
    }

    final vault = ref.read(secureVaultProvider);
    final lastRaw = await vault.readString(_lastSelectionVaultKey);
    if (lastRaw != null && lastRaw.isNotEmpty) {
      try {
        final decoded = jsonDecode(lastRaw) as Map<String, dynamic>;
        final lastTenantId = decoded['tenantId'] as String?;
        final lastBranchId = decoded['branchId'] as String?;
        final m = memberships
            .where((t) => t.tenantId == lastTenantId)
            .maybeFirst;
        final b = m?.branches.where((br) => br.id == lastBranchId).maybeFirst;
        if (m != null && b != null) {
          state = state.copyWith(user: user, memberships: memberships);
          await selectTenantAndBranch(tenantId: m.tenantId, branchId: b.id);
          return;
        }
      } catch (_) {}
    }

    if (autoSelectSingleBranch &&
        memberships.length == 1 &&
        memberships.first.branches.length == 1) {
      final m = memberships.first;
      state = state.copyWith(user: user, memberships: memberships);
      await selectTenantAndBranch(
        tenantId: m.tenantId,
        branchId: m.branches.first.id,
      );
      return;
    }

    state = state.copyWith(
      status: AuthStatus.needsTenantSelection,
      user: user,
      memberships: memberships,
      isOfflineSession: offline,
      isBusy: false,
      clearError: true,
    );
  }

  Future<void> selectTenantAndBranch({
    required String tenantId,
    required String branchId,
  }) async {
    state = state.copyWith(isBusy: true, clearError: true);
    final api = ref.read(apiClientProvider);
    final vault = ref.read(secureVaultProvider);
    final sessionCtx = ref.read(sessionContextProvider);
    final dbRuntime = ref.read(databaseRuntimeProvider);
    final dao = dbRuntime.dao;
    final syncEngine = dbRuntime.syncEngine;

    final membership =
        state.memberships.where((m) => m.tenantId == tenantId).maybeFirst;
    if (membership == null) {
      state = state.copyWith(
        isBusy: false,
        errorMessage: 'Selected business membership not found.',
      );
      return;
    }
    final branch = membership.branches
        .where((b) => b.id == branchId)
        .maybeFirst;
    if (branch == null) {
      state = state.copyWith(
        isBusy: false,
        errorMessage: 'Selected branch not found.',
      );
      return;
    }

    sessionCtx.tenantId = tenantId;
    sessionCtx.branchId = branchId;

    try {
      String? warehouseId = branch.defaultWarehouseId;
      if (warehouseId == null || warehouseId.isEmpty) {
        final whRes = await api.request(
          'GET',
          '/v1/org/warehouses',
          tenantIdOverride: tenantId,
          branchIdOverride: branchId,
          queryParameters: {'branchId': branchId},
        ) as Map<String, dynamic>;
        final whItems = (whRes['items'] as List<dynamic>? ?? const [])
            .cast<Map<String, dynamic>>();
        if (whItems.isNotEmpty) {
          warehouseId = whItems.first['id'] as String;
        }
      }

      // Ensure at least one active POS register exists for the branch
      var rawRegs = await api.request(
        'GET',
        '/v1/pos/registers',
        tenantIdOverride: tenantId,
        branchIdOverride: branchId,
        queryParameters: {'branchId': branchId},
      ) as List<dynamic>;

      if (rawRegs.isEmpty) {
        final ensured = await api.request(
          'POST',
          '/v1/pos/registers/ensure-default',
          tenantIdOverride: tenantId,
          branchIdOverride: branchId,
          data: {'branchId': branchId},
        ) as Map<String, dynamic>;
        rawRegs = [ensured];
      }

      final registers = rawRegs
          .cast<Map<String, dynamic>>()
          .map(PosRegisterSummary.fromJson)
          .toList();
      final primaryRegister =
          registers.where((r) => r.isActive).maybeFirst ?? registers.first;
      warehouseId ??= primaryRegister.warehouseId;

      final deviceId = await vault.getOrCreateDeviceId();

      // Persist RBAC permissions locally inside SQLCipher for offline cold-start
      if (dao != null && state.user != null) {
        await dao.saveUserPermissionsSnapshot(
          tenantId: tenantId,
          userId: state.user!.id,
          deviceId: deviceId,
          clientPlatform: 'FLUTTER_MOBILE',
          allLocationsAccess: membership.allLocationsAccess,
          allowedBranchIds: membership.allowedBranchIds ?? const [],
          roleCodes: membership.roles,
          permissions: membership.permissions,
          offlineAuthExpiresAt: DateTime.now()
              .toUtc()
              .add(const Duration(days: 7))
              .toIso8601String(),
        );
      }

      // Enroll FLUTTER_MOBILE offline device & pull branch catalog/pricing snapshot
      OfflineDeviceContext? devCtx;
      SubscriptionEntitlementSnapshot? entitlement;
      if (syncEngine != null && state.user != null) {
        await syncEngine.recoverInterruptedSyncOnStartup(tenantId);
        final enrolledCtx = await syncEngine.enrollAndRefreshBranch(
          tenantId: tenantId,
          branchId: branchId,
          warehouseId: warehouseId,
          registerId: primaryRegister.id,
          deviceId: deviceId,
          actorUserId: state.user!.id,
          roleCodes: membership.roles,
          permissions: membership.permissions,
          allLocationsAccess: membership.allLocationsAccess,
          allowedBranchIds: membership.allowedBranchIds ?? const [],
          deviceName: 'NexStock Android POS',
          appVersion: ref.read(envConfigProvider).appVersion,
        );
        devCtx = enrolledCtx;
        entitlement = enrolledCtx.subscriptionSnapshot;

        // Pull any open online shift into local_pos_shifts for continuity
        try {
          final activeShift = await api.request(
            'GET',
            '/v1/pos/shifts/active',
            tenantIdOverride: tenantId,
            branchIdOverride: branchId,
            queryParameters: {
              'branchId': branchId,
              'registerId': primaryRegister.id,
            },
          ) as Map<String, dynamic>;
          await dao?.upsertLocalShift(
            OfflinePosShiftRecord.fromJson(activeShift, tenantId: tenantId),
          );
        } catch (_) {
          // 404 when no shift is open is completely normal
        }
      }

      await vault.writeString(
        _lastSelectionVaultKey,
        jsonEncode({'tenantId': tenantId, 'branchId': branchId}),
      );

      state = state.copyWith(
        status: AuthStatus.authenticated,
        selectedTenant: membership,
        selectedBranch: branch,
        selectedWarehouseId: warehouseId,
        selectedRegisterId: primaryRegister.id,
        registers: registers,
        deviceContext: devCtx,
        entitlement: entitlement,
        isOfflineSession: false,
        isBusy: false,
        clearError: true,
      );
    } on ProblemDetailsException catch (err) {
      if (err.isNetworkOrTransient && dao != null) {
        final secState = await dao.getDeviceSecurityState(tenantId);
        final devCtx = await dao.getDeviceContext();
        final ent = await _loadEntitlementFromDb(dao, tenantId);
        if (devCtx != null && devCtx.tenantId == tenantId) {
          state = state.copyWith(
            status: AuthStatus.authenticated,
            selectedTenant: membership,
            selectedBranch: branch,
            selectedWarehouseId:
                branch.defaultWarehouseId ?? devCtx.warehouseId,
            selectedRegisterId: devCtx.registerId,
            deviceContext: devCtx,
            entitlement: ent,
            deviceSecurityStatus:
                (secState?['status'] as String?) ?? 'ACTIVE',
            isOfflineSession: true,
            isBusy: false,
            clearError: true,
          );
          return;
        }
      }
      state = state.copyWith(isBusy: false, errorMessage: err.detail);
    } catch (err) {
      state = state.copyWith(isBusy: false, errorMessage: '$err');
    }
  }

  void markOfflineMode(bool offline) {
    if (state.isOfflineSession != offline) {
      state = state.copyWith(isOfflineSession: offline);
    }
  }

  void updateEntitlement(SubscriptionEntitlementSnapshot entitlement) {
    state = state.copyWith(entitlement: entitlement);
  }

  void markDeviceRevoked() {
    state = state.copyWith(deviceSecurityStatus: 'REVOKED');
  }

  Future<void> logout() async {
    final api = ref.read(apiClientProvider);
    final vault = ref.read(secureVaultProvider);
    final sessionCtx = ref.read(sessionContextProvider);

    try {
      if (sessionCtx.accessToken != null) {
        await api.request(
          'POST',
          '/v1/auth/logout',
          omitBranchHeader: true,
        );
      }
    } catch (_) {
      // Best-effort remote logout; always clear local tokens
    }

    sessionCtx.accessToken = null;
    sessionCtx.accessTokenExpiresAtMs = null;
    sessionCtx.tenantId = null;
    sessionCtx.branchId = null;

    await vault.clearAuthSession();
    await vault.deleteKey(_cachedProfileVaultKey);

    state = AuthState(
      status: AuthStatus.unauthenticated,
      sqlCipherVersion: state.sqlCipherVersion,
      schemaVersion: state.schemaVersion,
    );
  }

  Future<void> _persistProfileSnapshot(
    SecureVaultPort vault,
    AuthUser user,
    List<TenantMembershipSummary> memberships,
  ) async {
    await vault.writeString(
      _cachedProfileVaultKey,
      jsonEncode({
        'user': user.toJson(),
        'memberships': memberships.map((m) => m.toJson()).toList(),
      }),
    );
  }
}

final authControllerProvider = NotifierProvider<AuthController, AuthState>(
  AuthController.new,
);
