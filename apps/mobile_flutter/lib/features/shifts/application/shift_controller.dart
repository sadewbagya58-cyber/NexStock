import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:uuid/uuid.dart';

import '../../../app/providers.dart';
import '../../../core/math/fixed_point.dart';
import '../../../core/network/api_client.dart';
import '../../auth/application/auth_controller.dart';
import '../../sync/data/offline_storage_dao.dart';

class ShiftState {
  const ShiftState({
    this.activeShift,
    this.recentShifts = const [],
    this.isBusy = false,
    this.errorMessage,
  });

  final OfflinePosShiftRecord? activeShift;
  final List<OfflinePosShiftRecord> recentShifts;
  final bool isBusy;
  final String? errorMessage;

  ShiftState copyWith({
    OfflinePosShiftRecord? activeShift,
    bool clearActiveShift = false,
    List<OfflinePosShiftRecord>? recentShifts,
    bool? isBusy,
    String? errorMessage,
    bool clearError = false,
  }) =>
      ShiftState(
        activeShift: clearActiveShift ? null : (activeShift ?? this.activeShift),
        recentShifts: recentShifts ?? this.recentShifts,
        isBusy: isBusy ?? this.isBusy,
        errorMessage: clearError ? null : (errorMessage ?? this.errorMessage),
      );
}

class ShiftController extends Notifier<ShiftState> {
  final Uuid _uuid = const Uuid();

  @override
  ShiftState build() => const ShiftState();

  Future<void> refresh() async {
    final auth = ref.read(authControllerProvider);
    final tenant = auth.selectedTenant;
    final branch = auth.selectedBranch;
    final dao = ref.read(databaseRuntimeProvider).dao;
    if (tenant == null || branch == null || dao == null) return;

    if (!auth.isOfflineSession && auth.selectedRegisterId != null) {
      try {
        final api = ref.read(apiClientProvider);
        final res = await api.request(
          'GET',
          '/v1/pos/shifts/active',
          tenantIdOverride: tenant.tenantId,
          branchIdOverride: branch.id,
          queryParameters: {
            'branchId': branch.id,
            'registerId': auth.selectedRegisterId!,
          },
        ) as Map<String, dynamic>;
        await dao.upsertLocalShift(
          OfflinePosShiftRecord.fromJson(res, tenantId: tenant.tenantId),
        );
      } catch (_) {
        // 404 when no shift open or network error falls back cleanly to SQLite
      }
    }

    final active = await dao.getActiveLocalShift(
      tenantId: tenant.tenantId,
      branchId: branch.id,
      registerId: auth.selectedRegisterId,
    );
    final recent = await dao.listLocalShifts(
      tenantId: tenant.tenantId,
      branchId: branch.id,
    );
    state = state.copyWith(
      activeShift: active,
      clearActiveShift: active == null,
      recentShifts: recent,
      clearError: true,
    );
  }

  Future<bool> openShift({
    required String registerId,
    required String openingCashFloat,
    String? notes,
  }) async {
    final auth = ref.read(authControllerProvider);
    final tenant = auth.selectedTenant;
    final branch = auth.selectedBranch;
    final user = auth.user;
    final dbRuntime = ref.read(databaseRuntimeProvider);
    final dao = dbRuntime.dao;
    if (tenant == null || branch == null || user == null || dao == null) {
      return false;
    }

    late final String normalizedFloat;
    try {
      final money = DecimalMoney.fromDecimalString(
        openingCashFloat.trim(),
        tenant.baseCurrency,
      );
      if (money.isNegative) {
        state = state.copyWith(errorMessage: 'Opening float cannot be negative.');
        return false;
      }
      normalizedFloat = money.toDecimalString();
    } catch (_) {
      state = state.copyWith(errorMessage: 'Enter a valid decimal float amount.');
      return false;
    }

    state = state.copyWith(isBusy: true, clearError: true);
    final now = DateTime.now().toUtc().toIso8601String();

    if (!auth.isOfflineSession) {
      try {
        final api = ref.read(apiClientProvider);
        final res = await api.request(
          'POST',
          '/v1/pos/shifts',
          tenantIdOverride: tenant.tenantId,
          branchIdOverride: branch.id,
          data: {
            'registerId': registerId,
            'openingCashFloat': normalizedFloat,
            if (notes != null && notes.trim().isNotEmpty) 'notes': notes.trim(),
          },
        ) as Map<String, dynamic>;
        final shift =
            OfflinePosShiftRecord.fromJson(res, tenantId: tenant.tenantId);
        await dao.upsertLocalShift(shift);
        await refresh();
        state = state.copyWith(isBusy: false);
        return true;
      } on ProblemDetailsException catch (err) {
        if (!err.isNetworkOrTransient) {
          state = state.copyWith(isBusy: false, errorMessage: err.detail);
          return false;
        }
        // Network failure -> fall through to offline queue
      } catch (_) {}
    }

    // Queue POS_OPEN_SHIFT offline cleanly
    final localShiftId = _uuid.v7();
    final deviceId = auth.deviceContext?.deviceId ??
        await ref.read(secureVaultProvider).getOrCreateDeviceId();
    final shift = OfflinePosShiftRecord(
      id: localShiftId,
      tenantId: tenant.tenantId,
      branchId: branch.id,
      registerId: registerId,
      openedByUserId: user.id,
      currencyCode: tenant.baseCurrency,
      openingCashFloat: normalizedFloat,
      expectedClosingCash: normalizedFloat,
      status: 'OPEN',
      openedAt: now,
      notes: notes?.trim().isNotEmpty == true ? notes!.trim() : null,
    );
    await dao.upsertLocalShift(shift);
    await dao.enqueueOutboxCommand(
      commandId: _uuid.v7(),
      tenantId: tenant.tenantId,
      branchId: branch.id,
      deviceId: deviceId,
      actorUserId: user.id,
      commandType: 'POS_OPEN_SHIFT',
      occurredAt: now,
      payload: {
        'localShiftId': localShiftId,
        'registerId': registerId,
        'openingCashFloat': normalizedFloat,
        if (notes != null && notes.trim().isNotEmpty) 'notes': notes.trim(),
      },
    );

    await refresh();
    state = state.copyWith(isBusy: false);
    return true;
  }

  Future<bool> recordCashAdjustment({
    required String type,
    required String amount,
    required String reason,
  }) async {
    final shift = state.activeShift;
    final auth = ref.read(authControllerProvider);
    final tenant = auth.selectedTenant;
    final branch = auth.selectedBranch;
    final dao = ref.read(databaseRuntimeProvider).dao;
    if (shift == null || tenant == null || branch == null || dao == null) {
      return false;
    }

    late final String normalizedAmount;
    try {
      final money = DecimalMoney.fromDecimalString(
        amount.trim(),
        shift.currencyCode,
      );
      if (!money.isPositive) {
        state = state.copyWith(errorMessage: 'Adjustment amount must be > 0.');
        return false;
      }
      normalizedAmount = money.toDecimalString();
    } catch (_) {
      state = state.copyWith(errorMessage: 'Invalid adjustment amount.');
      return false;
    }

    if (reason.trim().length < 3) {
      state = state.copyWith(
        errorMessage: 'Reason must be at least 3 characters.',
      );
      return false;
    }

    state = state.copyWith(isBusy: true, clearError: true);

    try {
      if (!auth.isOfflineSession) {
        final api = ref.read(apiClientProvider);
        final res = await api.request(
          'POST',
          '/v1/pos/shifts/${shift.id}/adjustments',
          tenantIdOverride: tenant.tenantId,
          branchIdOverride: branch.id,
          data: {
            'type': type,
            'amount': normalizedAmount,
            'reason': reason.trim(),
          },
        ) as Map<String, dynamic>;
        await dao.upsertLocalShift(
          OfflinePosShiftRecord.fromJson(res, tenantId: tenant.tenantId),
        );
      } else {
        await dao.adjustLocalShiftCash(
          tenantId: tenant.tenantId,
          shiftId: shift.id,
          adjustmentType: type,
          amount: normalizedAmount,
        );
      }
      await refresh();
      state = state.copyWith(isBusy: false);
      return true;
    } on ProblemDetailsException catch (err) {
      if (err.isNetworkOrTransient) {
        await dao.adjustLocalShiftCash(
          tenantId: tenant.tenantId,
          shiftId: shift.id,
          adjustmentType: type,
          amount: normalizedAmount,
        );
        await refresh();
        state = state.copyWith(isBusy: false);
        return true;
      }
      state = state.copyWith(isBusy: false, errorMessage: err.detail);
      return false;
    } catch (err) {
      state = state.copyWith(isBusy: false, errorMessage: '$err');
      return false;
    }
  }

  Future<bool> closeShift({
    required String countedClosingCash,
    String? notes,
  }) async {
    final shift = state.activeShift;
    final auth = ref.read(authControllerProvider);
    final tenant = auth.selectedTenant;
    final branch = auth.selectedBranch;
    final user = auth.user;
    final dao = ref.read(databaseRuntimeProvider).dao;
    if (shift == null ||
        tenant == null ||
        branch == null ||
        user == null ||
        dao == null) {
      return false;
    }

    late final String normalizedCounted;
    try {
      final money = DecimalMoney.fromDecimalString(
        countedClosingCash.trim(),
        shift.currencyCode,
      );
      if (money.isNegative) {
        state = state.copyWith(
          errorMessage: 'Counted cash cannot be negative.',
        );
        return false;
      }
      normalizedCounted = money.toDecimalString();
    } catch (_) {
      state = state.copyWith(errorMessage: 'Enter a valid counted cash value.');
      return false;
    }

    state = state.copyWith(isBusy: true, clearError: true);
    final deviceId = auth.deviceContext?.deviceId ??
        await ref.read(secureVaultProvider).getOrCreateDeviceId();

    if (!auth.isOfflineSession) {
      try {
        final api = ref.read(apiClientProvider);
        final res = await api.request(
          'POST',
          '/v1/pos/shifts/${shift.id}/close',
          tenantIdOverride: tenant.tenantId,
          branchIdOverride: branch.id,
          data: {
            'countedClosingCash': normalizedCounted,
            if (notes != null && notes.trim().isNotEmpty) 'notes': notes.trim(),
          },
        ) as Map<String, dynamic>;
        await dao.upsertLocalShift(
          OfflinePosShiftRecord.fromJson(res, tenantId: tenant.tenantId),
        );
        await refresh();
        state = state.copyWith(isBusy: false);
        return true;
      } on ProblemDetailsException catch (err) {
        if (!err.isNetworkOrTransient) {
          state = state.copyWith(isBusy: false, errorMessage: err.detail);
          return false;
        }
      } catch (_) {}
    }

    await dao.closeLocalShift(
      tenantId: tenant.tenantId,
      branchId: branch.id,
      deviceId: deviceId,
      userId: user.id,
      shiftId: shift.id,
      countedClosingCash: normalizedCounted,
      notes: notes,
      queueOutbox: true,
    );
    await refresh();
    state = state.copyWith(isBusy: false);
    return true;
  }
}

final shiftControllerProvider = NotifierProvider<ShiftController, ShiftState>(
  ShiftController.new,
);
