// NexStock RBAC Permissions, Built-in Roles & Offline Capability Policy
// Matches `apps/api/src/modules/iam/domain/system-roles.ts` and `packages/offline-engine/src/capability-policy.ts`.

enum OfflineCapabilityClass { offlineCapable, onlineOnly }

enum OfflineOperationKey {
  posSearchCatalog,
  posScanBarcode,
  posCartManage,
  posCashCheckout,
  posLocalReceipt,
  posRecovery,
  posCardGateway,
  posCreditCheckout,
  pricingApproval,
  invTransferApproval,
  iamStaffInvite,
  reportDrilldown,
  invOfflineAdjustment,
  invOfflineMovement,
  invOfflineTransferRequest,
  invOfflineBatchInspect,
  invOfflineSerialOps,
  invOfflineWasteDraft,
  invWasteConfirm,
  syncResolveConflict,
}

const Map<OfflineOperationKey, ({OfflineCapabilityClass capability, String reason})>
    offlineCapabilityMatrix = {
  OfflineOperationKey.posSearchCatalog: (
    capability: OfflineCapabilityClass.offlineCapable,
    reason: 'Searches locally synced branch catalog and inventory projection.',
  ),
  OfflineOperationKey.posScanBarcode: (
    capability: OfflineCapabilityClass.offlineCapable,
    reason: 'Resolves manufacturer barcodes, SKUs, and internal batch barcodes locally.',
  ),
  OfflineOperationKey.posCartManage: (
    capability: OfflineCapabilityClass.offlineCapable,
    reason: 'Manages POS cart items, quantities, discounts, taxes, and draft persistence.',
  ),
  OfflineOperationKey.posCashCheckout: (
    capability: OfflineCapabilityClass.offlineCapable,
    reason: 'Records cash POS sales locally and queues POS_RECORD_SALE under Option A validation on sync.',
  ),
  OfflineOperationKey.posLocalReceipt: (
    capability: OfflineCapabilityClass.offlineCapable,
    reason: 'Generates printable local OFF-* invoices marked PENDING_SYNC.',
  ),
  OfflineOperationKey.posRecovery: (
    capability: OfflineCapabilityClass.offlineCapable,
    reason: 'Recovers unfinished draft carts and pending local transactions after restart.',
  ),
  OfflineOperationKey.posCardGateway: (
    capability: OfflineCapabilityClass.onlineOnly,
    reason: 'Card payment gateways require live authorization and cannot be completed offline.',
  ),
  OfflineOperationKey.posCreditCheckout: (
    capability: OfflineCapabilityClass.onlineOnly,
    reason: 'Customer credit limit checks require authoritative live server balance validation.',
  ),
  OfflineOperationKey.pricingApproval: (
    capability: OfflineCapabilityClass.onlineOnly,
    reason: 'Global/branch price approvals require server-side authorization.',
  ),
  OfflineOperationKey.invTransferApproval: (
    capability: OfflineCapabilityClass.onlineOnly,
    reason: 'Inter-branch stock transfers require multi-branch server coordination.',
  ),
  OfflineOperationKey.iamStaffInvite: (
    capability: OfflineCapabilityClass.onlineOnly,
    reason: 'Staff invitations and RBAC policy changes require server authority.',
  ),
  OfflineOperationKey.reportDrilldown: (
    capability: OfflineCapabilityClass.onlineOnly,
    reason: 'Consolidated multi-branch accounting drilldowns require server aggregation.',
  ),
  OfflineOperationKey.invOfflineAdjustment: (
    capability: OfflineCapabilityClass.offlineCapable,
    reason: 'Records offline stock adjustments locally for server validation on sync.',
  ),
  OfflineOperationKey.invOfflineMovement: (
    capability: OfflineCapabilityClass.offlineCapable,
    reason: 'Records offline stock movements locally for server validation on sync.',
  ),
  OfflineOperationKey.invOfflineTransferRequest: (
    capability: OfflineCapabilityClass.offlineCapable,
    reason: 'Creates local TRANSFER_REQUEST_PENDING requests; stock moves after server validation.',
  ),
  OfflineOperationKey.invOfflineBatchInspect: (
    capability: OfflineCapabilityClass.offlineCapable,
    reason: 'Inspects locally cached batches, expiry dates, and FEFO/FIFO order offline.',
  ),
  OfflineOperationKey.invOfflineSerialOps: (
    capability: OfflineCapabilityClass.offlineCapable,
    reason: 'Looks up and queues validated serial number status operations offline.',
  ),
  OfflineOperationKey.invOfflineWasteDraft: (
    capability: OfflineCapabilityClass.offlineCapable,
    reason: 'Captures local waste log drafts offline for authoritative server valuation.',
  ),
  OfflineOperationKey.invWasteConfirm: (
    capability: OfflineCapabilityClass.onlineOnly,
    reason: 'Waste confirmation requires authoritative server MAC/FIFO costing.',
  ),
  OfflineOperationKey.syncResolveConflict: (
    capability: OfflineCapabilityClass.onlineOnly,
    reason: 'Conflict resolution requires authoritative server validation and audit trail.',
  ),
};

class OfflineCapabilityException implements Exception {
  const OfflineCapabilityException(
    this.code,
    this.message, [
    this.httpStatus = 403,
  ]);

  final String code;
  final String message;
  final int httpStatus;

  @override
  String toString() => '$code: $message';
}

class SubscriptionEntitlementSnapshot {
  const SubscriptionEntitlementSnapshot({
    required this.planCode,
    required this.status,
    required this.isReadOnly,
    required this.offlineEntitled,
    required this.mobileOfflinePos,
    required this.desktopOfflinePos,
    required this.stockTransfers,
    required this.serialTracking,
    this.trialEndsAt,
    this.graceEndsAt,
  });

  final String planCode;
  final String status; // ACTIVE, TRIALING, PAST_DUE, READ_ONLY, EXPIRED, TRIAL_EXPIRED, SUSPENDED, CANCELLED
  final bool isReadOnly;
  final bool offlineEntitled;
  final bool mobileOfflinePos;
  final bool desktopOfflinePos;
  final bool stockTransfers;
  final bool serialTracking;
  final String? trialEndsAt;
  final String? graceEndsAt;

  factory SubscriptionEntitlementSnapshot.fromJson(Map<String, dynamic> json) {
    final features = (json['features'] is Map<String, dynamic>)
        ? json['features'] as Map<String, dynamic>
        : const <String, dynamic>{};
    final planCode = (json['planCode'] as String? ?? 'TRIAL').toUpperCase();
    final status = (json['status'] as String? ?? 'TRIALING').toUpperCase();
    final mobileOffline = (features['mobileOfflinePos'] as bool?) ??
        (json['mobileOfflinePos'] as bool?) ??
        (planCode == 'GROWTH' ||
            planCode == 'SCALE' ||
            planCode == 'PROFESSIONAL' ||
            planCode == 'ENTERPRISE');
    return SubscriptionEntitlementSnapshot(
      planCode: planCode,
      status: status,
      isReadOnly: (json['isReadOnly'] as bool?) ??
          (status == 'READ_ONLY' ||
              status == 'EXPIRED' ||
              status == 'PAST_DUE' ||
              status == 'TRIAL_EXPIRED'),
      offlineEntitled:
          (json['offlineEntitled'] as bool?) ?? mobileOffline,
      mobileOfflinePos: mobileOffline,
      desktopOfflinePos: (features['desktopOfflinePos'] as bool?) ??
          (planCode == 'SCALE' || planCode == 'ENTERPRISE'),
      stockTransfers: (features['stockTransfers'] as bool?) ?? true,
      serialTracking: (features['serialTracking'] as bool?) ?? true,
      trialEndsAt: json['trialEndsAt'] as String?,
      graceEndsAt: json['graceEndsAt'] as String?,
    );
  }

  Map<String, dynamic> toJson() => {
        'planCode': planCode,
        'status': status,
        'isReadOnly': isReadOnly,
        'offlineEntitled': offlineEntitled,
        'mobileOfflinePos': mobileOfflinePos,
        'desktopOfflinePos': desktopOfflinePos,
        'features': {
          'mobileOfflinePos': mobileOfflinePos,
          'desktopOfflinePos': desktopOfflinePos,
          'stockTransfers': stockTransfers,
          'serialTracking': serialTracking,
        },
        if (trialEndsAt != null) 'trialEndsAt': trialEndsAt,
        if (graceEndsAt != null) 'graceEndsAt': graceEndsAt,
      };
}

class OfflineDeviceContext {
  const OfflineDeviceContext({
    required this.deviceId,
    required this.tenantId,
    required this.branchId,
    required this.warehouseId,
    this.registerId,
    required this.actorUserId,
    required this.clientPlatform,
    required this.allLocationsAccess,
    required this.allowedBranchIds,
    required this.roleCodes,
    required this.permissions,
    required this.offlineAuthExpiresAt,
    this.subscriptionSnapshot,
  });

  final String deviceId;
  final String tenantId;
  final String branchId;
  final String warehouseId;
  final String? registerId;
  final String actorUserId;
  final String clientPlatform;
  final bool allLocationsAccess;
  final List<String> allowedBranchIds;
  final List<String> roleCodes;
  final List<String> permissions;
  final String offlineAuthExpiresAt;
  final SubscriptionEntitlementSnapshot? subscriptionSnapshot;
}

bool hasRbacPermission({
  required List<String> roleCodes,
  required List<String> permissions,
  required String permissionKey,
}) {
  if (roleCodes.contains('TENANT_OWNER') || roleCodes.contains('ORG_ADMIN')) {
    return true;
  }
  return permissions.contains(permissionKey);
}

void assertOfflineSecurityAndCapability({
  required OfflineOperationKey operation,
  required bool isOnline,
  required OfflineDeviceContext? deviceContext,
  required String tenantId,
  required String branchId,
  String? requiredPermission,
  String? deviceSecurityStatus,
  DateTime? nowUtc,
}) {
  if (deviceSecurityStatus == 'REVOKED') {
    throw const OfflineCapabilityException(
      'OFFLINE_DEVICE_REVOKED',
      'This device has been revoked by an administrator. New offline operations are locked; pending data remains preserved safely.',
      403,
    );
  }

  final descriptor = offlineCapabilityMatrix[operation]!;
  if (!isOnline && descriptor.capability == OfflineCapabilityClass.onlineOnly) {
    throw OfflineCapabilityException(
      'OFFLINE_ONLINE_ONLY_BLOCKED',
      descriptor.reason,
      503,
    );
  }

  if (deviceContext == null) {
    throw const OfflineCapabilityException(
      'OFFLINE_DEVICE_UNBOUND',
      'No authorized offline device session is enrolled on this device.',
      401,
    );
  }

  if (deviceContext.tenantId != tenantId) {
    throw OfflineCapabilityException(
      'OFFLINE_TENANT_ISOLATION_DENIED',
      'Device is bound to tenant "${deviceContext.tenantId}" and cannot access "$tenantId".',
      403,
    );
  }

  final current = (nowUtc ?? DateTime.now().toUtc());
  final expiry = DateTime.tryParse(deviceContext.offlineAuthExpiresAt)?.toUtc();
  if (!isOnline && (expiry == null || current.isAfter(expiry))) {
    throw const OfflineCapabilityException(
      'OFFLINE_AUTH_EXPIRED',
      'Offline authorization window has expired. Connect to the internet to re-authenticate.',
      401,
    );
  }

  if (!deviceContext.allLocationsAccess &&
      !deviceContext.allowedBranchIds.contains(branchId)) {
    throw OfflineCapabilityException(
      'OFFLINE_BRANCH_SCOPE_DENIED',
      'User is not authorized for branch "$branchId".',
      403,
    );
  }

  if (requiredPermission != null &&
      !hasRbacPermission(
        roleCodes: deviceContext.roleCodes,
        permissions: deviceContext.permissions,
        permissionKey: requiredPermission,
      )) {
    throw OfflineCapabilityException(
      'OFFLINE_PERMISSION_DENIED',
      'Missing required permission "$requiredPermission".',
      403,
    );
  }

  final snap = deviceContext.subscriptionSnapshot;
  if (snap != null) {
    const writeOps = {
      OfflineOperationKey.posCashCheckout,
      OfflineOperationKey.posCardGateway,
      OfflineOperationKey.posCreditCheckout,
      OfflineOperationKey.invOfflineAdjustment,
      OfflineOperationKey.invOfflineMovement,
      OfflineOperationKey.invOfflineTransferRequest,
      OfflineOperationKey.invOfflineSerialOps,
      OfflineOperationKey.invOfflineWasteDraft,
    };
    final isWriteOp = writeOps.contains(operation);

    if (snap.status == 'SUSPENDED' || snap.status == 'CANCELLED') {
      throw OfflineCapabilityException(
        'OFFLINE_SUBSCRIPTION_INACTIVE',
        'Subscription is "${snap.status}". Pending offline transactions remain preserved safely until restoration.',
        403,
      );
    }

    final isTrialExpired = snap.status == 'TRIAL_EXPIRED' ||
        (snap.status == 'TRIALING' &&
            snap.trialEndsAt != null &&
            DateTime.tryParse(snap.trialEndsAt!) != null &&
            current.isAfter(DateTime.parse(snap.trialEndsAt!).toUtc()));

    if (isWriteOp &&
        (snap.isReadOnly ||
            isTrialExpired ||
            snap.status == 'READ_ONLY' ||
            snap.status == 'EXPIRED' ||
            snap.status == 'PAST_DUE')) {
      throw OfflineCapabilityException(
        'OFFLINE_SUBSCRIPTION_READ_ONLY',
        'Subscription is in Read-Only Mode (${isTrialExpired ? 'TRIAL_EXPIRED' : snap.status}). Existing offline records are preserved; renew to resume writes.',
        403,
      );
    }

    if (!isOnline &&
        isWriteOp &&
        deviceContext.clientPlatform == 'FLUTTER_MOBILE' &&
        (!snap.mobileOfflinePos || !snap.offlineEntitled)) {
      throw OfflineCapabilityException(
        'OFFLINE_SUBSCRIPTION_NOT_ENTITLED',
        'Mobile Offline POS requires Growth plan or higher (current plan: ${snap.planCode}).',
        403,
      );
    }
  }
}
