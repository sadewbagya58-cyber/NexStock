import 'dart:convert';

import 'package:uuid/uuid.dart';

import '../../../core/barcode/gs1_parser.dart';
import '../../../core/math/fixed_point.dart';
import '../../../core/rbac/permissions.dart';
import '../../../core/storage/sqlcipher_db.dart';

class OfflinePosShiftRecord {
  const OfflinePosShiftRecord({
    required this.id,
    required this.tenantId,
    required this.branchId,
    required this.registerId,
    required this.openedByUserId,
    this.closedByUserId,
    required this.currencyCode,
    required this.openingCashFloat,
    required this.expectedClosingCash,
    this.countedClosingCash,
    this.cashVariance,
    required this.status,
    required this.openedAt,
    this.closedAt,
    this.notes,
  });

  final String id;
  final String tenantId;
  final String branchId;
  final String registerId;
  final String openedByUserId;
  final String? closedByUserId;
  final String currencyCode;
  final String openingCashFloat;
  final String expectedClosingCash;
  final String? countedClosingCash;
  final String? cashVariance;
  final String status;
  final String openedAt;
  final String? closedAt;
  final String? notes;

  factory OfflinePosShiftRecord.fromJson(
    Map<String, dynamic> json, {
    required String tenantId,
  }) =>
      OfflinePosShiftRecord(
        id: json['id'] as String,
        tenantId: (json['tenantId'] as String?) ?? tenantId,
        branchId: json['branchId'] as String,
        registerId: json['registerId'] as String,
        openedByUserId: json['openedByUserId'] as String,
        closedByUserId: json['closedByUserId'] as String?,
        currencyCode: (json['currencyCode'] as String?) ?? 'USD',
        openingCashFloat: (json['openingCashFloat'] as String?) ?? '0.0000',
        expectedClosingCash:
            (json['expectedClosingCash'] as String?) ?? '0.0000',
        countedClosingCash: json['countedClosingCash'] as String?,
        cashVariance: json['cashVariance'] as String?,
        status: (json['status'] as String?) ?? 'OPEN',
        openedAt: json['openedAt'] as String,
        closedAt: json['closedAt'] as String?,
        notes: json['notes'] as String?,
      );
}

class OfflineDevicePermissionsRecord {
  const OfflineDevicePermissionsRecord({
    required this.tenantId,
    required this.userId,
    required this.deviceId,
    required this.clientPlatform,
    required this.allLocationsAccess,
    required this.allowedBranchIds,
    required this.roleCodes,
    required this.permissions,
    required this.offlineAuthExpiresAt,
    required this.updatedAt,
  });

  final String tenantId;
  final String userId;
  final String deviceId;
  final String clientPlatform;
  final bool allLocationsAccess;
  final List<String> allowedBranchIds;
  final List<String> roleCodes;
  final List<String> permissions;
  final String offlineAuthExpiresAt;
  final String updatedAt;
}

class OutboxSummaryCounts {
  const OutboxSummaryCounts({
    required this.pending,
    required this.inFlight,
    required this.synced,
    required this.quarantined,
  });

  final int pending;
  final int inFlight;
  final int synced;
  final int quarantined;

  int get totalUnsynced => pending + inFlight;
}

class OfflineProductRecord {
  const OfflineProductRecord({
    required this.id,
    required this.sku,
    required this.name,
    this.categoryId,
    required this.baseUom,
    required this.priceUom,
    required this.purchaseCost,
    required this.effectivePrice,
    this.minSellingPrice,
    this.maxDiscountPct,
    required this.valuationMethod,
    required this.trackingMode,
    required this.allocationPolicy,
    required this.requireBatchSellingPrice,
    required this.productQtyMode,
    this.taxGroupId,
    required this.trackInventory,
    this.primaryBarcode,
    required this.availableQty,
    this.densityGPerMl,
  });

  final String id;
  final String sku;
  final String name;
  final String? categoryId;
  final String baseUom;
  final String priceUom;
  final String purchaseCost;
  final String effectivePrice;
  final String? minSellingPrice;
  final String? maxDiscountPct;
  final String valuationMethod;
  final String trackingMode;
  final String allocationPolicy;
  final bool requireBatchSellingPrice;
  final String productQtyMode;
  final String? taxGroupId;
  final bool trackInventory;
  final String? primaryBarcode;
  final String availableQty;
  final String? densityGPerMl;
}

class OfflineBatchRecord {
  const OfflineBatchRecord({
    required this.batchId,
    required this.productId,
    required this.warehouseId,
    required this.batchNumber,
    this.internalBarcode,
    required this.receivedDate,
    this.expiryDate,
    required this.availableQuantity,
    required this.unitCost,
    this.sellingPrice,
    this.minSellingPrice,
    this.maxDiscountPct,
    required this.batchPricingMode,
    required this.status,
  });

  final String batchId;
  final String productId;
  final String warehouseId;
  final String batchNumber;
  final String? internalBarcode;
  final String receivedDate;
  final String? expiryDate;
  final String availableQuantity;
  final String unitCost;
  final String? sellingPrice;
  final String? minSellingPrice;
  final String? maxDiscountPct;
  final String batchPricingMode;
  final String status;
}

class OfflineUnitConversionRecord {
  const OfflineUnitConversionRecord({
    required this.id,
    required this.productId,
    required this.uomCode,
    required this.uomName,
    required this.conversionFactorToBase,
    this.sellingPrice,
  });

  final String id;
  final String productId;
  final String uomCode;
  final String uomName;
  final String conversionFactorToBase;
  final String? sellingPrice;
}

class OfflineTaxRateRecord {
  const OfflineTaxRateRecord({
    required this.id,
    required this.taxGroupId,
    required this.code,
    required this.name,
    required this.ratePercentage,
    required this.isCompound,
  });

  final String id;
  final String taxGroupId;
  final String code;
  final String name;
  final String ratePercentage;
  final bool isCompound;
}

class OfflinePosRegisterRecord {
  const OfflinePosRegisterRecord({
    required this.id,
    required this.branchId,
    required this.warehouseId,
    required this.code,
    required this.name,
  });

  final String id;
  final String branchId;
  final String warehouseId;
  final String code;
  final String name;
}

class OfflineOutboxCommandRecord {
  const OfflineOutboxCommandRecord({
    required this.localSeq,
    required this.commandId,
    required this.tenantId,
    required this.branchId,
    required this.deviceId,
    required this.actorUserId,
    required this.commandType,
    required this.schemaVersion,
    required this.payload,
    required this.occurredAt,
    required this.status,
    required this.retryCount,
    this.lastError,
    this.serverAckAt,
  });

  final int localSeq;
  final String commandId;
  final String tenantId;
  final String branchId;
  final String deviceId;
  final String actorUserId;
  final String commandType;
  final int schemaVersion;
  final Map<String, dynamic> payload;
  final String occurredAt;
  final String status;
  final int retryCount;
  final String? lastError;
  final String? serverAckAt;
}

class OfflineInvoiceSummaryRecord {
  const OfflineInvoiceSummaryRecord({
    required this.invoiceId,
    required this.invoiceNumber,
    required this.currencyCode,
    required this.grandTotal,
    required this.totalPaid,
    required this.changeGiven,
    required this.syncState,
    required this.serverConfirmed,
    this.serverInvoiceNumber,
    this.conflictReason,
    required this.createdAt,
  });

  final String invoiceId;
  final String invoiceNumber;
  final String currencyCode;
  final String grandTotal;
  final String totalPaid;
  final String changeGiven;
  final String syncState;
  final bool serverConfirmed;
  final String? serverInvoiceNumber;
  final String? conflictReason;
  final String createdAt;
}

class OfflineSyncConflictRecord {
  const OfflineSyncConflictRecord({
    required this.id,
    required this.commandId,
    required this.commandType,
    required this.entityType,
    this.localReferenceId,
    this.localReferenceNumber,
    required this.conflictCode,
    required this.status,
    required this.details,
    required this.createdAt,
  });

  final String id;
  final String commandId;
  final String commandType;
  final String entityType;
  final String? localReferenceId;
  final String? localReferenceNumber;
  final String conflictCode;
  final String status;
  final Map<String, dynamic> details;
  final String createdAt;
}

class OfflineBarcodeMatch {
  const OfflineBarcodeMatch({
    required this.product,
    required this.uomCode,
    this.batch,
    this.stockIntakeLotId,
    this.scannedBarcode,
    this.overrideSellingPrice,
    required this.entrySource,
  });

  final OfflineProductRecord product;
  final String uomCode;
  final OfflineBatchRecord? batch;
  final String? stockIntakeLotId;
  final String? scannedBarcode;
  final String? overrideSellingPrice;
  final String entrySource;
}

class OfflineStorageDao {
  OfflineStorageDao(this.db);

  final LocalSqlDatabase db;
  static const _uuid = Uuid();

  Future<void> saveDeviceContext(OfflineDeviceContext ctx) async {
    await db.transaction((txn) async {
      await txn.rawInsert(
        '''
        INSERT INTO local_device_metadata
          (singleton_id, tenant_id, branch_id, warehouse_id, register_id, device_id, enrolled_at, offline_auth_expires_at)
        VALUES (1, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(singleton_id) DO UPDATE SET
          tenant_id = excluded.tenant_id,
          branch_id = excluded.branch_id,
          warehouse_id = excluded.warehouse_id,
          register_id = excluded.register_id,
          device_id = excluded.device_id,
          enrolled_at = excluded.enrolled_at,
          offline_auth_expires_at = excluded.offline_auth_expires_at
        ''',
        [
          ctx.tenantId,
          ctx.branchId,
          ctx.warehouseId,
          ctx.registerId,
          ctx.deviceId,
          DateTime.now().toUtc().toIso8601String(),
          ctx.offlineAuthExpiresAt,
        ],
      );

      await txn.rawInsert(
        '''
        INSERT INTO local_device_permissions
          (tenant_id, user_id, device_id, client_platform, all_locations_access, allowed_branch_ids_json, role_codes_json, permissions_json, offline_auth_expires_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(tenant_id, user_id) DO UPDATE SET
          device_id = excluded.device_id,
          client_platform = excluded.client_platform,
          all_locations_access = excluded.all_locations_access,
          allowed_branch_ids_json = excluded.allowed_branch_ids_json,
          role_codes_json = excluded.role_codes_json,
          permissions_json = excluded.permissions_json,
          offline_auth_expires_at = excluded.offline_auth_expires_at,
          updated_at = excluded.updated_at
        ''',
        [
          ctx.tenantId,
          ctx.actorUserId,
          ctx.deviceId,
          ctx.clientPlatform,
          ctx.allLocationsAccess ? 1 : 0,
          jsonEncode(ctx.allowedBranchIds),
          jsonEncode(ctx.roleCodes),
          jsonEncode(ctx.permissions),
          ctx.offlineAuthExpiresAt,
          DateTime.now().toUtc().toIso8601String(),
        ],
      );

      if (ctx.subscriptionSnapshot != null) {
        await _upsertSubscriptionSnapshotTxn(
          txn,
          ctx.tenantId,
          ctx.subscriptionSnapshot!,
        );
      }
    });
  }

  Future<void> saveSubscriptionSnapshot(
    String tenantId,
    SubscriptionEntitlementSnapshot snapshot,
  ) =>
      db.transaction((txn) => _upsertSubscriptionSnapshotTxn(txn, tenantId, snapshot));

  Future<void> _upsertSubscriptionSnapshotTxn(
    LocalSqlTransaction txn,
    String tenantId,
    SubscriptionEntitlementSnapshot snapshot,
  ) =>
      txn.rawInsert(
        '''
        INSERT INTO local_subscription_entitlement (singleton_id, tenant_id, snapshot_json, updated_at)
        VALUES (1, ?, ?, ?)
        ON CONFLICT(singleton_id) DO UPDATE SET
          tenant_id = excluded.tenant_id,
          snapshot_json = excluded.snapshot_json,
          updated_at = excluded.updated_at
        ''',
        [
          tenantId,
          jsonEncode(snapshot.toJson()),
          DateTime.now().toUtc().toIso8601String(),
        ],
      );

  Future<OfflineDeviceContext?> getDeviceContext() async {
    final metaRows = await db.rawQuery(
      'SELECT * FROM local_device_metadata WHERE singleton_id = 1',
    );
    if (metaRows.isEmpty) return null;
    final meta = metaRows.first;
    final tenantId = meta['tenant_id'] as String;
    final permRows = await db.rawQuery(
      '''
      SELECT * FROM local_device_permissions
      WHERE tenant_id = ?
      ORDER BY updated_at DESC LIMIT 1
      ''',
      [tenantId],
    );
    if (permRows.isEmpty) return null;
    final perm = permRows.first;

    SubscriptionEntitlementSnapshot? subSnap;
    final subRows = await db.rawQuery(
      'SELECT tenant_id, snapshot_json FROM local_subscription_entitlement WHERE singleton_id = 1',
    );
    if (subRows.isNotEmpty && subRows.first['tenant_id'] == tenantId) {
      final rawJson = subRows.first['snapshot_json'] as String;
      subSnap = SubscriptionEntitlementSnapshot.fromJson(
        jsonDecode(rawJson) as Map<String, dynamic>,
      );
    }

    return OfflineDeviceContext(
      deviceId: meta['device_id'] as String,
      tenantId: tenantId,
      branchId: meta['branch_id'] as String,
      warehouseId: meta['warehouse_id'] as String,
      registerId: meta['register_id'] as String?,
      actorUserId: perm['user_id'] as String,
      clientPlatform: perm['client_platform'] as String,
      allLocationsAccess: (perm['all_locations_access'] as int) == 1,
      allowedBranchIds: (jsonDecode(perm['allowed_branch_ids_json'] as String) as List<dynamic>)
          .cast<String>(),
      roleCodes: (jsonDecode(perm['role_codes_json'] as String) as List<dynamic>)
          .cast<String>(),
      permissions: (jsonDecode(perm['permissions_json'] as String) as List<dynamic>)
          .cast<String>(),
      offlineAuthExpiresAt: meta['offline_auth_expires_at'] as String,
      subscriptionSnapshot: subSnap,
    );
  }

  Future<void> updateDeviceSecurityState({
    required String tenantId,
    required String deviceId,
    required String status,
    String? revokedReason,
    String? lastSyncAttemptAt,
    String? lastSyncSuccessAt,
    String? lastSyncError,
  }) async {
    final now = DateTime.now().toUtc().toIso8601String();
    await db.rawInsert(
      '''
      INSERT INTO local_device_security_state
        (singleton_id, tenant_id, device_id, status, revoked_reason, last_sync_attempt_at, last_sync_success_at, last_sync_error, last_verified_at)
      VALUES (1, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(singleton_id) DO UPDATE SET
        tenant_id = excluded.tenant_id,
        device_id = excluded.device_id,
        status = excluded.status,
        revoked_reason = excluded.revoked_reason,
        last_sync_attempt_at = COALESCE(excluded.last_sync_attempt_at, local_device_security_state.last_sync_attempt_at),
        last_sync_success_at = COALESCE(excluded.last_sync_success_at, local_device_security_state.last_sync_success_at),
        last_sync_error = excluded.last_sync_error,
        last_verified_at = excluded.last_verified_at
      ''',
      [
        tenantId,
        deviceId,
        status,
        revokedReason,
        lastSyncAttemptAt,
        lastSyncSuccessAt,
        lastSyncError,
        now,
      ],
    );
  }

  Future<Map<String, dynamic>?> getDeviceSecurityState(String tenantId) async {
    final rows = await db.rawQuery(
      'SELECT * FROM local_device_security_state WHERE singleton_id = 1 AND tenant_id = ?',
      [tenantId],
    );
    return rows.isEmpty ? null : rows.first;
  }

  Future<void> saveSyncSnapshot({
    required String tenantId,
    required String branchId,
    required Map<String, dynamic> snapshot,
  }) async {
    final now = (snapshot['syncedAt'] as String?) ??
        DateTime.now().toUtc().toIso8601String();
    final currencyCode = (snapshot['currencyCode'] as String?) ?? 'LKR';

    await db.transaction((txn) async {
      // Categories
      final categories =
          (snapshot['categories'] as List<dynamic>? ?? const []).cast<Map<String, dynamic>>();
      for (final c in categories) {
        await txn.rawInsert(
          '''
          INSERT INTO local_categories (id, tenant_id, parent_id, name, description, status, sync_version, updated_at)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?)
          ON CONFLICT(id) DO UPDATE SET
            parent_id = excluded.parent_id,
            name = excluded.name,
            status = excluded.status,
            sync_version = excluded.sync_version,
            updated_at = excluded.updated_at
          ''',
          [
            c['id'],
            tenantId,
            c['parentId'],
            c['name'],
            null,
            c['status'] ?? 'ACTIVE',
            c['syncVersion'] ?? 1,
            now,
          ],
        );
      }

      // Branding & policies
      final branding = snapshot['branding'] as Map<String, dynamic>?;
      final policies = snapshot['policies'] as Map<String, dynamic>?;
      await txn.rawInsert(
        '''
        INSERT INTO local_tenant_branding
          (tenant_id, shop_display_name, logo_url, batch_pricing_fallback_policy, default_batch_allocation_policy, updated_at)
        VALUES (?, ?, ?, ?, ?, ?)
        ON CONFLICT(tenant_id) DO UPDATE SET
          shop_display_name = excluded.shop_display_name,
          logo_url = excluded.logo_url,
          batch_pricing_fallback_policy = excluded.batch_pricing_fallback_policy,
          default_batch_allocation_policy = excluded.default_batch_allocation_policy,
          updated_at = excluded.updated_at
        ''',
        [
          tenantId,
          branding?['shopDisplayName'],
          branding?['logoUrl'],
          policies?['batchPricingFallbackPolicy'] ?? 'ALLOW_PRODUCT_FALLBACK',
          policies?['defaultBatchAllocationPolicy'] ?? 'FEFO',
          now,
        ],
      );

      // Products + UoM config + batch policy
      final products = (snapshot['globalPrices'] as List<dynamic>? ?? const [])
          .cast<Map<String, dynamic>>();
      for (final prod in products) {
        final purchaseCostScaled = parseDecimalStringToScaledBigInt(
          (prod['purchaseCost'] as String?) ?? '0.0000',
          moneyInternalScale,
        ).toInt();
        final sellingPriceScaled = parseDecimalStringToScaledBigInt(
          (prod['sellingPrice'] as String?) ?? '0.0000',
          moneyInternalScale,
        ).toInt();

        await txn.rawInsert(
          '''
          INSERT INTO local_products
            (id, tenant_id, sku, name, description, product_type, status, category_id, base_uom, purchase_cost_scaled, selling_price_scaled, tax_group_id, track_inventory, reorder_point_micro, reorder_qty_micro, primary_barcode, sync_version, updated_at)
          VALUES (?, ?, ?, ?, NULL, 'STANDARD', 'ACTIVE', ?, ?, ?, ?, ?, ?, 0, 0, ?, ?, ?)
          ON CONFLICT(id) DO UPDATE SET
            sku = excluded.sku,
            name = excluded.name,
            category_id = excluded.category_id,
            base_uom = excluded.base_uom,
            purchase_cost_scaled = excluded.purchase_cost_scaled,
            selling_price_scaled = excluded.selling_price_scaled,
            tax_group_id = excluded.tax_group_id,
            track_inventory = excluded.track_inventory,
            primary_barcode = excluded.primary_barcode,
            sync_version = excluded.sync_version,
            updated_at = excluded.updated_at
          ''',
          [
            prod['productId'],
            tenantId,
            prod['sku'],
            prod['name'],
            prod['categoryId'],
            prod['baseUom'] ?? 'PCS',
            purchaseCostScaled,
            sellingPriceScaled,
            prod['taxGroupId'],
            (prod['trackInventory'] as bool? ?? true) ? 1 : 0,
            prod['primaryBarcode'],
            prod['syncVersion'] ?? 1,
            now,
          ],
        );

        await txn.rawInsert(
          '''
          INSERT INTO local_product_uom_configs
            (product_id, tenant_id, product_qty_mode, measurement_category, purchase_uom, price_uom, allowed_selling_uoms_json, qty_decimal_precision, featured_pos, density_g_per_ml_micro, updated_at)
          VALUES (?, ?, ?, ?, NULL, ?, ?, ?, 0, NULL, ?)
          ON CONFLICT(product_id) DO UPDATE SET
            product_qty_mode = excluded.product_qty_mode,
            measurement_category = excluded.measurement_category,
            price_uom = excluded.price_uom,
            allowed_selling_uoms_json = excluded.allowed_selling_uoms_json,
            qty_decimal_precision = excluded.qty_decimal_precision,
            updated_at = excluded.updated_at
          ''',
          [
            prod['productId'],
            tenantId,
            prod['productQtyMode'] ?? 'STANDARD',
            prod['measurementCategory'],
            prod['priceUom'] ?? prod['baseUom'] ?? 'PCS',
            jsonEncode(prod['allowedSellingUoms'] ?? const []),
            prod['qtyDecimalPrecision'] ?? 0,
            now,
          ],
        );

        await txn.rawInsert(
          '''
          INSERT INTO local_product_batch_policies
            (product_id, tenant_id, allocation_policy, require_batch_selling_price, updated_at)
          VALUES (?, ?, ?, ?, ?)
          ON CONFLICT(product_id) DO UPDATE SET
            allocation_policy = excluded.allocation_policy,
            require_batch_selling_price = excluded.require_batch_selling_price,
            updated_at = excluded.updated_at
          ''',
          [
            prod['productId'],
            tenantId,
            prod['allocationPolicy'] ?? 'FEFO',
            (prod['requireBatchSellingPrice'] as bool? ?? false) ? 1 : 0,
            now,
          ],
        );
      }

      // Branch overrides
      final overrides =
          (snapshot['branchOverrides'] as List<dynamic>? ?? const []).cast<Map<String, dynamic>>();
      for (final ov in overrides) {
        final sellingScaled = parseDecimalStringToScaledBigInt(
          (ov['sellingPrice'] as String?) ?? '0.0000',
          moneyInternalScale,
        ).toInt();
        final minRaw = ov['minSellingPrice'] as String?;
        final minScaled = minRaw != null
            ? parseDecimalStringToScaledBigInt(minRaw, moneyInternalScale).toInt()
            : null;
        final maxDiscRaw = ov['maxDiscountPct'] as String?;
        final maxDiscX100 = maxDiscRaw != null
            ? (parseDecimalStringToScaledBigInt(maxDiscRaw, 2).toInt())
            : null;

        await txn.rawInsert(
          '''
          INSERT INTO local_product_branch_prices
            (id, tenant_id, product_id, branch_id, selling_price_scaled, min_selling_price_scaled, max_discount_pct_x100, effective_date, is_active, sync_version, updated_at)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)
          ON CONFLICT(tenant_id, product_id, branch_id) DO UPDATE SET
            selling_price_scaled = excluded.selling_price_scaled,
            min_selling_price_scaled = excluded.min_selling_price_scaled,
            max_discount_pct_x100 = excluded.max_discount_pct_x100,
            effective_date = excluded.effective_date,
            is_active = excluded.is_active,
            sync_version = excluded.sync_version,
            updated_at = excluded.updated_at
          ''',
          [
            ov['id'] ?? _uuid.v7(),
            tenantId,
            ov['productId'],
            ov['branchId'] ?? branchId,
            sellingScaled,
            minScaled,
            maxDiscX100,
            ov['effectiveDate'] ?? now.substring(0, 10),
            ov['syncVersion'] ?? 1,
            now,
          ],
        );
      }

      // Barcodes & intake barcode mappings
      final barcodes = (snapshot['barcodes'] as List<dynamic>? ?? const [])
          .cast<Map<String, dynamic>>();
      for (final bc in barcodes) {
        final rawType = (bc['barcodeType'] as String? ?? 'CUSTOM').toUpperCase();
        const allowedTypes = {'EAN13', 'UPCA', 'CODE128', 'QR', 'CUSTOM'};
        final barcodeType = allowedTypes.contains(rawType) ? rawType : 'CUSTOM';
        await txn.rawInsert(
          '''
          INSERT INTO local_product_barcodes
            (id, tenant_id, product_id, barcode, barcode_type, uom_code, is_primary)
          VALUES (?, ?, ?, ?, ?, ?, ?)
          ON CONFLICT(tenant_id, barcode) DO UPDATE SET
            product_id = excluded.product_id,
            barcode_type = excluded.barcode_type,
            uom_code = excluded.uom_code,
            is_primary = excluded.is_primary
          ''',
          [
            bc['id'],
            tenantId,
            bc['productId'],
            bc['barcode'],
            barcodeType,
            bc['uomCode'] ?? 'PCS',
            (bc['isPrimary'] as bool? ?? false) ? 1 : 0,
          ],
        );

        await txn.rawInsert(
          '''
          INSERT INTO local_barcode_intake_mappings
            (barcode_id, tenant_id, product_id, barcode, uom_code, stock_intake_lot_id, batch_id, conversion_factor_to_base, price_source_mode, selling_price_override, is_active, updated_at)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
          ON CONFLICT(barcode_id) DO UPDATE SET
            uom_code = excluded.uom_code,
            stock_intake_lot_id = excluded.stock_intake_lot_id,
            batch_id = excluded.batch_id,
            conversion_factor_to_base = excluded.conversion_factor_to_base,
            price_source_mode = excluded.price_source_mode,
            selling_price_override = excluded.selling_price_override,
            is_active = excluded.is_active,
            updated_at = excluded.updated_at
          ''',
          [
            bc['id'],
            tenantId,
            bc['productId'],
            bc['barcode'],
            bc['uomCode'] ?? 'PCS',
            bc['stockIntakeLotId'],
            bc['batchId'],
            bc['conversionFactorToBase'],
            bc['priceSourceMode'] ?? 'INHERIT',
            bc['sellingPriceOverride'],
            (bc['isActive'] as bool? ?? true) ? 1 : 0,
            now,
          ],
        );
      }

      // Unit conversions & package pricing
      final convs = (snapshot['unitConversions'] as List<dynamic>? ?? const [])
          .cast<Map<String, dynamic>>();
      for (final cv in convs) {
        final factorMicro = parseDecimalStringToScaledBigInt(
          (cv['conversionFactorToBase'] as String?) ?? '1.000000',
          quantityScale,
        ).toInt();
        await txn.rawInsert(
          '''
          INSERT INTO local_product_unit_conversions
            (id, tenant_id, product_id, uom_code, uom_name, conversion_factor_micro, is_active)
          VALUES (?, ?, ?, ?, ?, ?, ?)
          ON CONFLICT(tenant_id, product_id, uom_code) DO UPDATE SET
            uom_name = excluded.uom_name,
            conversion_factor_micro = excluded.conversion_factor_micro,
            is_active = excluded.is_active
          ''',
          [
            cv['id'],
            tenantId,
            cv['productId'],
            cv['uomCode'],
            cv['uomName'] ?? cv['uomCode'],
            factorMicro,
            (cv['isActive'] as bool? ?? true) ? 1 : 0,
          ],
        );

        await txn.rawInsert(
          '''
          INSERT INTO local_uom_package_pricing
            (conversion_id, tenant_id, product_id, uom_code, selling_price, is_default_purchasing, is_default_selling, updated_at)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?)
          ON CONFLICT(conversion_id) DO UPDATE SET
            selling_price = excluded.selling_price,
            is_default_purchasing = excluded.is_default_purchasing,
            is_default_selling = excluded.is_default_selling,
            updated_at = excluded.updated_at
          ''',
          [
            cv['id'],
            tenantId,
            cv['productId'],
            cv['uomCode'],
            cv['sellingPrice'],
            (cv['isDefaultPurchasing'] as bool? ?? false) ? 1 : 0,
            (cv['isDefaultSelling'] as bool? ?? false) ? 1 : 0,
            now,
          ],
        );
      }

      // Batches + batch pricing profiles
      final batches = (snapshot['batches'] as List<dynamic>? ?? const [])
          .cast<Map<String, dynamic>>();
      for (final b in batches) {
        final rawStatus = (b['status'] as String? ?? 'ACTIVE').toUpperCase();
        final baseStatus = (rawStatus == 'QUARANTINED' || rawStatus == 'DEPLETED')
            ? rawStatus
            : 'ACTIVE';
        await txn.rawInsert(
          '''
          INSERT INTO local_inventory_batches
            (id, tenant_id, product_id, warehouse_id, batch_number, supplier_id, status, received_date, manufacturing_date, expiry_date, initial_quantity, current_quantity, unit_cost, currency_code, quarantine_reason, created_at, updated_at)
          VALUES (?, ?, ?, ?, ?, NULL, ?, ?, NULL, ?, ?, ?, ?, ?, NULL, ?, ?)
          ON CONFLICT(tenant_id, id) DO UPDATE SET
            status = excluded.status,
            expiry_date = excluded.expiry_date,
            current_quantity = excluded.current_quantity,
            unit_cost = excluded.unit_cost,
            updated_at = excluded.updated_at
          ''',
          [
            b['batchId'],
            tenantId,
            b['productId'],
            b['warehouseId'],
            b['batchNumber'],
            baseStatus,
            b['receivedDate'] ?? now.substring(0, 10),
            b['expiryDate'],
            b['availableQuantity'] ?? '0.000000',
            b['availableQuantity'] ?? '0.000000',
            b['unitCost'] ?? '0.0000',
            currencyCode,
            now,
            now,
          ],
        );

        await txn.rawInsert(
          '''
          INSERT INTO local_batch_pricing_profiles
            (tenant_id, batch_id, product_id, warehouse_id, branch_id, batch_number, status, reserved_quantity, available_quantity, selling_price, min_selling_price, max_discount_pct, batch_pricing_mode, internal_barcode, internal_barcode_type, sync_version, updated_at)
          VALUES (?, ?, ?, ?, ?, ?, ?, '0.000000', ?, ?, ?, ?, ?, ?, 'CODE128', 1, ?)
          ON CONFLICT(tenant_id, batch_id) DO UPDATE SET
            status = excluded.status,
            available_quantity = excluded.available_quantity,
            selling_price = excluded.selling_price,
            min_selling_price = excluded.min_selling_price,
            max_discount_pct = excluded.max_discount_pct,
            batch_pricing_mode = excluded.batch_pricing_mode,
            internal_barcode = excluded.internal_barcode,
            updated_at = excluded.updated_at
          ''',
          [
            tenantId,
            b['batchId'],
            b['productId'],
            b['warehouseId'],
            b['branchId'] ?? branchId,
            b['batchNumber'],
            rawStatus,
            b['availableQuantity'] ?? '0.000000',
            b['sellingPrice'],
            b['minSellingPrice'],
            b['maxDiscountPct'],
            b['batchPricingMode'] ?? 'EXPLICIT',
            b['internalBarcode'],
            now,
          ],
        );
      }

      // Tax groups & rates
      final taxGroups = (snapshot['taxGroups'] as List<dynamic>? ?? const [])
          .cast<Map<String, dynamic>>();
      for (final tg in taxGroups) {
        await txn.rawInsert(
          '''
          INSERT INTO local_tax_groups (id, tenant_id, code, name, is_active, updated_at)
          VALUES (?, ?, ?, ?, ?, ?)
          ON CONFLICT(tenant_id, id) DO UPDATE SET
            code = excluded.code,
            name = excluded.name,
            is_active = excluded.is_active,
            updated_at = excluded.updated_at
          ''',
          [tg['id'], tenantId, tg['code'], tg['name'], (tg['isActive'] as bool? ?? true) ? 1 : 0, now],
        );
      }

      final taxRates = (snapshot['taxRates'] as List<dynamic>? ?? const [])
          .cast<Map<String, dynamic>>();
      for (final tr in taxRates) {
        await txn.rawInsert(
          '''
          INSERT INTO local_tax_rates (id, tenant_id, tax_group_id, code, name, rate_percentage, is_compound, priority, is_active, updated_at)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
          ON CONFLICT(tenant_id, id) DO UPDATE SET
            rate_percentage = excluded.rate_percentage,
            is_compound = excluded.is_compound,
            priority = excluded.priority,
            is_active = excluded.is_active,
            updated_at = excluded.updated_at
          ''',
          [
            tr['id'],
            tenantId,
            tr['taxGroupId'],
            tr['code'],
            tr['name'],
            tr['ratePercentage'].toString(),
            (tr['isCompound'] as bool? ?? false) ? 1 : 0,
            tr['priority'] ?? 1,
            (tr['isActive'] as bool? ?? true) ? 1 : 0,
            now,
          ],
        );
      }

      // Branches + branch contacts
      final branches = (snapshot['branches'] as List<dynamic>? ?? const [])
          .cast<Map<String, dynamic>>();
      for (final br in branches) {
        await txn.rawInsert(
          '''
          INSERT INTO local_branches (id, tenant_id, code, name, is_main_branch, is_active, default_warehouse_id, updated_at)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?)
          ON CONFLICT(tenant_id, id) DO UPDATE SET
            code = excluded.code,
            name = excluded.name,
            is_main_branch = excluded.is_main_branch,
            is_active = excluded.is_active,
            default_warehouse_id = excluded.default_warehouse_id,
            updated_at = excluded.updated_at
          ''',
          [
            br['id'],
            tenantId,
            br['code'],
            br['name'],
            (br['isMainBranch'] as bool? ?? false) ? 1 : 0,
            (br['isActive'] as bool? ?? true) ? 1 : 0,
            br['defaultWarehouseId'],
            now,
          ],
        );
        await txn.rawInsert(
          '''
          INSERT INTO local_branch_contacts (tenant_id, branch_id, address, phone, city, email, updated_at)
          VALUES (?, ?, ?, ?, ?, ?, ?)
          ON CONFLICT(tenant_id, branch_id) DO UPDATE SET
            address = excluded.address,
            phone = excluded.phone,
            city = excluded.city,
            email = excluded.email,
            updated_at = excluded.updated_at
          ''',
          [
            tenantId,
            br['id'],
            br['address'],
            br['phone'],
            br['city'],
            br['email'],
            now,
          ],
        );
      }

      // Warehouses
      final warehouses = (snapshot['warehouses'] as List<dynamic>? ?? const [])
          .cast<Map<String, dynamic>>();
      for (final wh in warehouses) {
        await txn.rawInsert(
          '''
          INSERT INTO local_warehouses (id, tenant_id, branch_id, code, name, allow_negative_stock, is_active, updated_at)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?)
          ON CONFLICT(tenant_id, id) DO UPDATE SET
            name = excluded.name,
            allow_negative_stock = excluded.allow_negative_stock,
            is_active = excluded.is_active,
            updated_at = excluded.updated_at
          ''',
          [
            wh['id'],
            tenantId,
            wh['branchId'],
            wh['code'],
            wh['name'],
            (wh['allowNegativeStock'] as bool? ?? false) ? 1 : 0,
            (wh['isActive'] as bool? ?? true) ? 1 : 0,
            now,
          ],
        );
      }

      // Registers
      final registers = (snapshot['registers'] as List<dynamic>? ?? const [])
          .cast<Map<String, dynamic>>();
      for (final reg in registers) {
        await txn.rawInsert(
          '''
          INSERT INTO local_pos_registers (id, tenant_id, branch_id, warehouse_id, code, name, is_active, updated_at)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?)
          ON CONFLICT(tenant_id, id) DO UPDATE SET
            code = excluded.code,
            name = excluded.name,
            is_active = excluded.is_active,
            updated_at = excluded.updated_at
          ''',
          [
            reg['id'],
            tenantId,
            reg['branchId'],
            reg['warehouseId'],
            reg['code'],
            reg['name'],
            (reg['isActive'] as bool? ?? true) ? 1 : 0,
            now,
          ],
        );
      }

      // Inventory balances (server-authoritative base + preserve local pending delta)
      final balances = (snapshot['balances'] as List<dynamic>? ?? const [])
          .cast<Map<String, dynamic>>();
      for (final bal in balances) {
        final onHandMicro = parseDecimalStringToScaledBigInt(
          (bal['qtyOnHand'] as String?) ?? '0.000000',
          quantityScale,
        ).toInt();
        final resMicro = parseDecimalStringToScaledBigInt(
          (bal['qtyReserved'] as String?) ?? '0.000000',
          quantityScale,
        ).toInt();
        await txn.rawInsert(
          '''
          INSERT INTO local_inventory_balances
            (tenant_id, warehouse_id, variant_id, server_qty_on_hand_micro, server_qty_reserved_micro, local_pending_qty_delta_micro, server_sync_version, updated_at)
          VALUES (?, ?, ?, ?, ?, 0, 1, ?)
          ON CONFLICT(tenant_id, warehouse_id, variant_id) DO UPDATE SET
            server_qty_on_hand_micro = excluded.server_qty_on_hand_micro,
            server_qty_reserved_micro = excluded.server_qty_reserved_micro,
            server_sync_version = local_inventory_balances.server_sync_version + 1,
            updated_at = excluded.updated_at
          ''',
          [tenantId, bal['warehouseId'], bal['productId'], onHandMicro, resMicro, now],
        );
      }

      // Snapshot freshness
      await txn.rawInsert(
        '''
        INSERT INTO local_snapshot_freshness
          (tenant_id, branch_id, last_successful_refresh_at, snapshot_version, counts_json, updated_at)
        VALUES (?, ?, ?, 1, ?, ?)
        ON CONFLICT(tenant_id, branch_id) DO UPDATE SET
          last_successful_refresh_at = excluded.last_successful_refresh_at,
          snapshot_version = local_snapshot_freshness.snapshot_version + 1,
          counts_json = excluded.counts_json,
          updated_at = excluded.updated_at
        ''',
        [
          tenantId,
          branchId,
          now,
          jsonEncode({
            'products': products.length,
            'batches': batches.length,
            'registers': registers.length,
          }),
          now,
        ],
      );
    });
  }

  Future<String?> getLastFreshnessTimestamp({
    required String tenantId,
    required String branchId,
  }) async {
    final rows = await db.rawQuery(
      'SELECT last_successful_refresh_at FROM local_snapshot_freshness WHERE tenant_id = ? AND branch_id = ?',
      [tenantId, branchId],
    );
    return rows.isEmpty ? null : rows.first['last_successful_refresh_at'] as String?;
  }

  Future<List<OfflinePosRegisterRecord>> listRegisters({
    required String tenantId,
    required String branchId,
  }) async {
    final rows = await db.rawQuery(
      '''
      SELECT id, branch_id, warehouse_id, code, name
      FROM local_pos_registers
      WHERE tenant_id = ? AND branch_id = ? AND is_active = 1
      ORDER BY code ASC
      ''',
      [tenantId, branchId],
    );
    return rows
        .map(
          (r) => OfflinePosRegisterRecord(
            id: r['id'] as String,
            branchId: r['branch_id'] as String,
            warehouseId: r['warehouse_id'] as String,
            code: r['code'] as String,
            name: r['name'] as String,
          ),
        )
        .toList();
  }

  Future<List<OfflineProductRecord>> searchProducts({
    required String tenantId,
    required String branchId,
    required String warehouseId,
    String query = '',
    int limit = 60,
  }) async {
    final q = '%${query.trim().toLowerCase()}%';
    final rows = await db.rawQuery(
      '''
      SELECT
        p.id,
        p.sku,
        p.name,
        p.category_id,
        p.base_uom,
        COALESCE(u.price_uom, p.base_uom) AS price_uom,
        p.purchase_cost_scaled,
        COALESCE(bp.selling_price_scaled, p.selling_price_scaled) AS effective_price_scaled,
        bp.min_selling_price_scaled,
        bp.max_discount_pct_x100,
        COALESCE(u.product_qty_mode, 'STANDARD') AS product_qty_mode,
        p.tax_group_id,
        p.track_inventory,
        p.primary_barcode,
        COALESCE(pol.allocation_policy, 'FEFO') AS allocation_policy,
        COALESCE(pol.require_batch_selling_price, 0) AS require_batch_selling_price,
        COALESCE(b.server_qty_on_hand_micro - b.server_qty_reserved_micro + b.local_pending_qty_delta_micro, 0) AS available_micro
      FROM local_products p
      LEFT JOIN local_product_uom_configs u ON u.product_id = p.id AND u.tenant_id = p.tenant_id
      LEFT JOIN local_product_branch_prices bp ON bp.product_id = p.id AND bp.tenant_id = p.tenant_id AND bp.branch_id = ? AND bp.is_active = 1
      LEFT JOIN local_product_batch_policies pol ON pol.product_id = p.id AND pol.tenant_id = p.tenant_id
      LEFT JOIN local_inventory_balances b ON b.variant_id = p.id AND b.tenant_id = p.tenant_id AND b.warehouse_id = ?
      WHERE p.tenant_id = ? AND p.status = 'ACTIVE'
        AND (? = '%%' OR LOWER(p.name) LIKE ? OR LOWER(p.sku) LIKE ? OR LOWER(COALESCE(p.primary_barcode, '')) LIKE ?)
      ORDER BY p.name ASC
      LIMIT ?
      ''',
      [branchId, warehouseId, tenantId, q, q, q, q, limit],
    );
    return rows.map(_mapProductRow).toList();
  }

  Future<OfflineProductRecord?> getProductById({
    required String tenantId,
    required String branchId,
    required String warehouseId,
    required String productId,
  }) async {
    final rows = await db.rawQuery(
      '''
      SELECT
        p.id,
        p.sku,
        p.name,
        p.category_id,
        p.base_uom,
        COALESCE(u.price_uom, p.base_uom) AS price_uom,
        p.purchase_cost_scaled,
        COALESCE(bp.selling_price_scaled, p.selling_price_scaled) AS effective_price_scaled,
        bp.min_selling_price_scaled,
        bp.max_discount_pct_x100,
        COALESCE(u.product_qty_mode, 'STANDARD') AS product_qty_mode,
        p.tax_group_id,
        p.track_inventory,
        p.primary_barcode,
        COALESCE(pol.allocation_policy, 'FEFO') AS allocation_policy,
        COALESCE(pol.require_batch_selling_price, 0) AS require_batch_selling_price,
        COALESCE(b.server_qty_on_hand_micro - b.server_qty_reserved_micro + b.local_pending_qty_delta_micro, 0) AS available_micro
      FROM local_products p
      LEFT JOIN local_product_uom_configs u ON u.product_id = p.id AND u.tenant_id = p.tenant_id
      LEFT JOIN local_product_branch_prices bp ON bp.product_id = p.id AND bp.tenant_id = p.tenant_id AND bp.branch_id = ? AND bp.is_active = 1
      LEFT JOIN local_product_batch_policies pol ON pol.product_id = p.id AND pol.tenant_id = p.tenant_id
      LEFT JOIN local_inventory_balances b ON b.variant_id = p.id AND b.tenant_id = p.tenant_id AND b.warehouse_id = ?
      WHERE p.tenant_id = ? AND p.id = ?
      LIMIT 1
      ''',
      [branchId, warehouseId, tenantId, productId],
    );
    return rows.isEmpty ? null : _mapProductRow(rows.first);
  }

  OfflineProductRecord _mapProductRow(Map<String, Object?> r) {
    final minScaled = r['min_selling_price_scaled'] as int?;
    final maxDiscX100 = r['max_discount_pct_x100'] as int?;
    return OfflineProductRecord(
      id: r['id'] as String,
      sku: r['sku'] as String,
      name: r['name'] as String,
      categoryId: r['category_id'] as String?,
      baseUom: r['base_uom'] as String,
      priceUom: r['price_uom'] as String,
      purchaseCost: formatScaledBigIntToDecimalString(
        BigInt.from(r['purchase_cost_scaled'] as int),
        moneyInternalScale,
      ),
      effectivePrice: formatScaledBigIntToDecimalString(
        BigInt.from(r['effective_price_scaled'] as int),
        moneyInternalScale,
      ),
      minSellingPrice: minScaled != null
          ? formatScaledBigIntToDecimalString(BigInt.from(minScaled), moneyInternalScale)
          : null,
      maxDiscountPct: maxDiscX100 != null
          ? formatScaledBigIntToDecimalString(BigInt.from(maxDiscX100), 2)
          : null,
      valuationMethod: 'FIFO',
      trackingMode: 'NONE',
      allocationPolicy: (r['allocation_policy'] as String?) ?? 'FEFO',
      requireBatchSellingPrice: (r['require_batch_selling_price'] as int? ?? 0) == 1,
      productQtyMode: (r['product_qty_mode'] as String?) ?? 'STANDARD',
      taxGroupId: r['tax_group_id'] as String?,
      trackInventory: (r['track_inventory'] as int? ?? 1) == 1,
      primaryBarcode: r['primary_barcode'] as String?,
      availableQty: formatScaledBigIntToDecimalString(
        BigInt.from(r['available_micro'] as int? ?? 0),
        quantityScale,
      ),
    );
  }

  Future<List<OfflineBatchRecord>> listBatchesForProduct({
    required String tenantId,
    required String warehouseId,
    required String productId,
  }) async {
    final rows = await db.rawQuery(
      '''
      SELECT
        b.id AS batch_id,
        b.product_id,
        b.warehouse_id,
        b.batch_number,
        p.internal_barcode,
        b.received_date,
        b.expiry_date,
        COALESCE(p.available_quantity, b.current_quantity) AS available_quantity,
        b.unit_cost,
        p.selling_price,
        p.min_selling_price,
        p.max_discount_pct,
        COALESCE(p.batch_pricing_mode, 'EXPLICIT') AS batch_pricing_mode,
        COALESCE(p.status, b.status) AS status
      FROM local_inventory_batches b
      LEFT JOIN local_batch_pricing_profiles p
        ON p.tenant_id = b.tenant_id AND p.batch_id = b.id
      WHERE b.tenant_id = ? AND b.warehouse_id = ? AND b.product_id = ?
      ''',
      [tenantId, warehouseId, productId],
    );
    return rows
        .map(
          (r) => OfflineBatchRecord(
            batchId: r['batch_id'] as String,
            productId: r['product_id'] as String,
            warehouseId: r['warehouse_id'] as String,
            batchNumber: r['batch_number'] as String,
            internalBarcode: r['internal_barcode'] as String?,
            receivedDate: r['received_date'] as String,
            expiryDate: r['expiry_date'] as String?,
            availableQuantity: r['available_quantity'] as String,
            unitCost: r['unit_cost'] as String,
            sellingPrice: r['selling_price'] as String?,
            minSellingPrice: r['min_selling_price'] as String?,
            maxDiscountPct: r['max_discount_pct'] as String?,
            batchPricingMode: r['batch_pricing_mode'] as String,
            status: r['status'] as String,
          ),
        )
        .toList();
  }

  Future<List<OfflineUnitConversionRecord>> getProductUnitConversions({
    required String tenantId,
    required String productId,
  }) async {
    final rows = await db.rawQuery(
      '''
      SELECT c.id, c.product_id, c.uom_code, c.uom_name, c.conversion_factor_micro, p.selling_price
      FROM local_product_unit_conversions c
      LEFT JOIN local_uom_package_pricing p
        ON p.conversion_id = c.id AND p.tenant_id = c.tenant_id
      WHERE c.tenant_id = ? AND c.product_id = ? AND c.is_active = 1
      ''',
      [tenantId, productId],
    );
    return rows
        .map(
          (r) => OfflineUnitConversionRecord(
            id: r['id'] as String,
            productId: r['product_id'] as String,
            uomCode: r['uom_code'] as String,
            uomName: r['uom_name'] as String,
            conversionFactorToBase: formatScaledBigIntToDecimalString(
              BigInt.from(r['conversion_factor_micro'] as int),
              quantityScale,
            ),
            sellingPrice: r['selling_price'] as String?,
          ),
        )
        .toList();
  }

  Future<List<OfflineTaxRateRecord>> getTaxRatesForGroup({
    required String tenantId,
    required String taxGroupId,
  }) async {
    final rows = await db.rawQuery(
      '''
      SELECT id, tax_group_id, code, name, rate_percentage, is_compound
      FROM local_tax_rates
      WHERE tenant_id = ? AND tax_group_id = ? AND is_active = 1
      ORDER BY priority ASC
      ''',
      [tenantId, taxGroupId],
    );
    return rows
        .map(
          (r) => OfflineTaxRateRecord(
            id: r['id'] as String,
            taxGroupId: r['tax_group_id'] as String,
            code: r['code'] as String,
            name: r['name'] as String,
            ratePercentage: r['rate_percentage'] as String,
            isCompound: (r['is_compound'] as int) == 1,
          ),
        )
        .toList();
  }

  /// Resolves scanned barcodes locally:
  /// 1. Internal `NB-B*` batch codes
  /// 2. `local_barcode_intake_mappings` / `local_product_barcodes` with GS1-128 candidate expansion
  /// 3. Product `primary_barcode` or `sku`
  Future<OfflineBarcodeMatch?> resolveBarcode({
    required String tenantId,
    required String branchId,
    required String warehouseId,
    required String rawCode,
  }) async {
    final kind = classifyBarcodeKind(rawCode);
    final parsed = parseGs1Barcode(rawCode);
    final candidates = parsed.candidateBarcodes.isNotEmpty
        ? parsed.candidateBarcodes
        : normalizeBarcodeCandidates(rawCode);

    if (kind == BarcodeClassification.internalBatch) {
      final clean = parsed.rawNormalized.toUpperCase();
      final batchRows = await db.rawQuery(
        '''
        SELECT batch_id, product_id
        FROM local_batch_pricing_profiles
        WHERE tenant_id = ? AND warehouse_id = ? AND UPPER(internal_barcode) = ?
        LIMIT 1
        ''',
        [tenantId, warehouseId, clean],
      );
      if (batchRows.isNotEmpty) {
        final productId = batchRows.first['product_id'] as String;
        final batchId = batchRows.first['batch_id'] as String;
        final prod = await getProductById(
          tenantId: tenantId,
          branchId: branchId,
          warehouseId: warehouseId,
          productId: productId,
        );
        if (prod != null) {
          final batches = await listBatchesForProduct(
            tenantId: tenantId,
            warehouseId: warehouseId,
            productId: productId,
          );
          final matchingBatches = batches.where((b) => b.batchId == batchId);
          final batch = matchingBatches.isEmpty ? null : matchingBatches.first;
          return OfflineBarcodeMatch(
            product: prod,
            uomCode: prod.baseUom,
            batch: batch,
            scannedBarcode: clean,
            entrySource: 'BARCODE_SCAN',
          );
        }
      }
    }

    for (final candidate in candidates) {
      final intakeRows = await db.rawQuery(
        '''
        SELECT m.product_id, m.uom_code, m.stock_intake_lot_id, m.batch_id, m.selling_price_override
        FROM local_barcode_intake_mappings m
        WHERE m.tenant_id = ? AND m.barcode = ? AND m.is_active = 1
        LIMIT 1
        ''',
        [tenantId, candidate],
      );
      if (intakeRows.isNotEmpty) {
        final row = intakeRows.first;
        final prod = await getProductById(
          tenantId: tenantId,
          branchId: branchId,
          warehouseId: warehouseId,
          productId: row['product_id'] as String,
        );
        if (prod != null) {
          return OfflineBarcodeMatch(
            product: prod,
            uomCode: row['uom_code'] as String? ?? prod.baseUom,
            stockIntakeLotId: row['stock_intake_lot_id'] as String?,
            scannedBarcode: candidate,
            overrideSellingPrice: row['selling_price_override'] as String?,
            entrySource: 'BARCODE_SCAN',
          );
        }
      }

      final bcRows = await db.rawQuery(
        '''
        SELECT product_id, uom_code FROM local_product_barcodes
        WHERE tenant_id = ? AND barcode = ?
        LIMIT 1
        ''',
        [tenantId, candidate],
      );
      if (bcRows.isNotEmpty) {
        final prod = await getProductById(
          tenantId: tenantId,
          branchId: branchId,
          warehouseId: warehouseId,
          productId: bcRows.first['product_id'] as String,
        );
        if (prod != null) {
          return OfflineBarcodeMatch(
            product: prod,
            uomCode: bcRows.first['uom_code'] as String? ?? prod.baseUom,
            scannedBarcode: candidate,
            entrySource: 'BARCODE_SCAN',
          );
        }
      }
    }

    // Fallback: SKU or primary_barcode lookup across all GTIN/EAN normalized candidates
    final fallbackCandidates =
        candidates.isNotEmpty ? candidates : [rawCode.trim()];
    for (final fallbackCode in fallbackCandidates) {
      if (fallbackCode.isEmpty) continue;
      final prodRows = await db.rawQuery(
        '''
        SELECT id FROM local_products
        WHERE tenant_id = ? AND (primary_barcode = ? OR LOWER(sku) = LOWER(?))
        LIMIT 1
        ''',
        [tenantId, fallbackCode, fallbackCode],
      );
      if (prodRows.isNotEmpty) {
        final prodId = prodRows.first['id'] as String;
        final prod = await getProductById(
          tenantId: tenantId,
          branchId: branchId,
          warehouseId: warehouseId,
          productId: prodId,
        );
        if (prod != null) {
          OfflineBatchRecord? gs1Batch;
          if (parsed.isGs1 &&
              parsed.batchNumber != null &&
              parsed.batchNumber!.isNotEmpty) {
            final batches = await listBatchesForProduct(
              tenantId: tenantId,
              warehouseId: warehouseId,
              productId: prodId,
            );
            final want = parsed.batchNumber!.trim().toUpperCase();
            final matching =
                batches.where((b) => b.batchNumber.trim().toUpperCase() == want);
            gs1Batch = matching.isEmpty ? null : matching.first;
          }
          return OfflineBarcodeMatch(
            product: prod,
            uomCode: prod.baseUom,
            batch: gs1Batch,
            scannedBarcode: fallbackCode,
            entrySource: 'BARCODE_SCAN',
          );
        }
      }
    }
    return null;
  }

  Future<Map<String, String?>> getBranchReceiptMeta({
    required String tenantId,
    required String branchId,
  }) async {
    final rows = await db.rawQuery(
      '''
      SELECT b.code AS branch_code, b.name AS branch_name,
             c.address, c.phone, c.city, c.email,
             tb.shop_display_name
      FROM local_branches b
      LEFT JOIN local_branch_contacts c ON c.tenant_id = b.tenant_id AND c.branch_id = b.id
      LEFT JOIN local_tenant_branding tb ON tb.tenant_id = b.tenant_id
      WHERE b.tenant_id = ? AND b.id = ?
      LIMIT 1
      ''',
      [tenantId, branchId],
    );
    if (rows.isEmpty) return const {};
    final r = rows.first;
    return {
      'branchCode': r['branch_code'] as String?,
      'branchName': r['branch_name'] as String?,
      'branchAddress': r['address'] as String?,
      'branchPhone': r['phone'] as String?,
      'branchCity': r['city'] as String?,
      'branchEmail': r['email'] as String?,
      'shopDisplayName': r['shop_display_name'] as String?,
    };
  }

  Future<({int localSeq, String outboxCommandId})> enqueueOutboxCommand({
    required String commandId,
    required String tenantId,
    required String branchId,
    required String deviceId,
    required String actorUserId,
    required String commandType,
    required Map<String, dynamic> payload,
    String? occurredAt,
  }) =>
      db.transaction((txn) async {
        final seq = await _insertOutboxTxn(
          txn: txn,
          commandId: commandId,
          tenantId: tenantId,
          branchId: branchId,
          deviceId: deviceId,
          actorUserId: actorUserId,
          commandType: commandType,
          payload: payload,
          occurredAt: occurredAt ?? DateTime.now().toUtc().toIso8601String(),
        );
        return (localSeq: seq, outboxCommandId: commandId);
      });

  Future<int> _insertOutboxTxn({
    required LocalSqlTransaction txn,
    required String commandId,
    required String tenantId,
    required String branchId,
    required String deviceId,
    required String actorUserId,
    required String commandType,
    required Map<String, dynamic> payload,
    required String occurredAt,
  }) =>
      txn.rawInsert(
        '''
        INSERT INTO local_sync_outbox
          (command_id, tenant_id, branch_id, device_id, actor_user_id, command_type, schema_version, payload_json, occurred_at, status, retry_count)
        VALUES (?, ?, ?, ?, ?, ?, 1, ?, ?, 'PENDING', 0)
        ''',
        [
          commandId,
          tenantId,
          branchId,
          deviceId,
          actorUserId,
          commandType,
          jsonEncode(payload),
          occurredAt,
        ],
      );

  Future<int> commitOfflineCashSale({
    required String invoiceId,
    required String tenantId,
    required String branchId,
    required String warehouseId,
    required String registerId,
    String? shiftId,
    String? customerId,
    String? customerName,
    required String cashierUserId,
    required String deviceId,
    required String invoiceNumber,
    required String currencyCode,
    required String subtotalAmount,
    required String discountAmount,
    required String taxAmount,
    required String grandTotal,
    required String tenderedAmount,
    required String changeGiven,
    required List<Map<String, dynamic>> computedLines,
    required String outboxCommandId,
    required Map<String, dynamic> outboxPayload,
    required String createdAt,
  }) =>
      db.transaction((txn) async {
        final idempotencyKey = _uuid.v7();
        final paymentId = _uuid.v7();

        await txn.rawInsert(
          '''
          INSERT INTO local_sales_invoices
            (id, tenant_id, branch_id, warehouse_id, register_id, shift_id, customer_id, cashier_user_id, invoice_number, status, currency_code, subtotal_amount, discount_amount, tax_amount, grand_total, total_paid, change_given, customer_name, idempotency_key, created_at)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'COMPLETED', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
          ''',
          [
            invoiceId,
            tenantId,
            branchId,
            warehouseId,
            registerId,
            shiftId,
            customerId,
            cashierUserId,
            invoiceNumber,
            currencyCode,
            subtotalAmount,
            discountAmount,
            taxAmount,
            grandTotal,
            grandTotal,
            changeGiven,
            customerName,
            idempotencyKey,
            createdAt,
          ],
        );

        for (final l in computedLines) {
          final lineId = _uuid.v7();
          await txn.rawInsert(
            '''
            INSERT INTO local_sales_invoice_lines
              (id, tenant_id, invoice_id, line_number, product_id, sku, product_name, uom_code, quantity, unit_price, discount_amount, tax_amount, line_total, tax_rate_snapshot, unit_cost_snapshot, created_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            ''',
            [
              lineId,
              tenantId,
              invoiceId,
              l['lineNumber'],
              l['productId'],
              l['sku'],
              l['productName'],
              l['uomCode'],
              l['enteredQty'],
              l['unitPrice'],
              l['discountAmount'],
              l['taxAmount'],
              l['lineTotal'],
              jsonEncode(l['taxRulesApplied'] ?? const []),
              l['unitCostSnapshot'] ?? '0.0000',
              createdAt,
            ],
          );

          if (l['batchId'] != null || l['serialId'] != null) {
            await txn.rawInsert(
              '''
              INSERT INTO local_sales_line_batch_links
                (line_id, tenant_id, invoice_id, batch_id, serial_id, unit_cost_snapshot, selling_price_snapshot, created_at)
              VALUES (?, ?, ?, ?, ?, ?, ?, ?)
              ''',
              [
                lineId,
                tenantId,
                invoiceId,
                l['batchId'],
                l['serialId'],
                l['unitCostSnapshot'] ?? '0.0000',
                l['unitPrice'],
                createdAt,
              ],
            );
          }

          if (l['stockIntakeLotId'] != null || l['scannedBarcode'] != null) {
            await txn.rawInsert(
              '''
              INSERT INTO local_sales_line_intake_links
                (line_id, tenant_id, invoice_id, stock_intake_lot_id, intake_code_snapshot, selling_uom, conversion_factor_to_base, normalized_base_qty, scanned_barcode, created_at)
              VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
              ''',
              [
                lineId,
                tenantId,
                invoiceId,
                l['stockIntakeLotId'],
                l['intakeCode'],
                l['uomCode'],
                l['conversionFactorToBase'] ?? '1.000000',
                l['normalizedBaseQty'] ?? l['enteredQty'],
                l['scannedBarcode'],
                createdAt,
              ],
            );
          }

          // Option A optimistic local balance deduction (micro-units via BigInt, never float)
          final baseDeltaMicro = parseDecimalStringToScaledBigInt(
            (l['normalizedBaseQty'] as String?) ?? '0.000000',
            quantityScale,
          ).toInt();

          await txn.rawInsert(
            '''
            INSERT INTO local_inventory_balances
              (tenant_id, warehouse_id, variant_id, server_qty_on_hand_micro, server_qty_reserved_micro, local_pending_qty_delta_micro, server_sync_version, updated_at)
            VALUES (?, ?, ?, 0, 0, ?, 0, ?)
            ON CONFLICT(tenant_id, warehouse_id, variant_id) DO UPDATE SET
              local_pending_qty_delta_micro = local_inventory_balances.local_pending_qty_delta_micro - ?,
              updated_at = excluded.updated_at
            ''',
            [
              tenantId,
              warehouseId,
              l['productId'],
              -baseDeltaMicro,
              createdAt,
              baseDeltaMicro,
            ],
          );

          if (l['batchId'] != null) {
            final batchId = l['batchId'] as String;
            final batchRows = await txn.rawQuery(
              'SELECT current_quantity FROM local_inventory_batches WHERE tenant_id = ? AND id = ?',
              [tenantId, batchId],
            );
            if (batchRows.isNotEmpty) {
              final cur = DecimalQuantity.fromDecimalString(
                batchRows.first['current_quantity'] as String,
              );
              final deducted = DecimalQuantity.fromMicroUnits(
                BigInt.from(baseDeltaMicro),
              );
              final remaining = cur.compareTo(deducted) > 0
                  ? cur.subtract(deducted)
                  : DecimalQuantity.zero;
              final remStr = remaining.toDecimalString();
              await txn.rawUpdate(
                '''
                UPDATE local_inventory_batches
                SET current_quantity = ?, status = ?, updated_at = ?
                WHERE tenant_id = ? AND id = ?
                ''',
                [
                  remStr,
                  remaining.isZero ? 'DEPLETED' : 'ACTIVE',
                  createdAt,
                  tenantId,
                  batchId,
                ],
              );
              await txn.rawUpdate(
                '''
                UPDATE local_batch_pricing_profiles
                SET available_quantity = ?, status = ?, updated_at = ?
                WHERE tenant_id = ? AND batch_id = ?
                ''',
                [
                  remStr,
                  remaining.isZero ? 'DEPLETED' : 'ACTIVE',
                  createdAt,
                  tenantId,
                  batchId,
                ],
              );
            }
          }
        }

        await txn.rawInsert(
          '''
          INSERT INTO local_sales_payments
            (id, tenant_id, invoice_id, payment_method, amount, currency_code, status, tendered_amount, change_amount, recorded_by_user_id, created_at)
          VALUES (?, ?, ?, 'CASH', ?, ?, 'COMPLETED', ?, ?, ?, ?)
          ''',
          [
            paymentId,
            tenantId,
            invoiceId,
            grandTotal,
            currencyCode,
            tenderedAmount,
            changeGiven,
            cashierUserId,
            createdAt,
          ],
        );

        await txn.rawInsert(
          '''
          INSERT INTO local_sales_invoice_sync_meta
            (tenant_id, invoice_id, sync_state, outbox_command_id, server_confirmed, updated_at)
          VALUES (?, ?, 'PENDING_SYNC', ?, 0, ?)
          ''',
          [tenantId, invoiceId, outboxCommandId, createdAt],
        );

        return _insertOutboxTxn(
          txn: txn,
          commandId: outboxCommandId,
          tenantId: tenantId,
          branchId: branchId,
          deviceId: deviceId,
          actorUserId: cashierUserId,
          commandType: 'POS_RECORD_SALE',
          payload: outboxPayload,
          occurredAt: createdAt,
        );
      });

  Future<int> recoverInFlightOutboxCommands(String tenantId) async {
    final rows = await db.rawQuery(
      "SELECT command_id FROM local_sync_outbox WHERE tenant_id = ? AND status = 'IN_FLIGHT'",
      [tenantId],
    );
    if (rows.isEmpty) return 0;
    final now = DateTime.now().toUtc().toIso8601String();
    await db.transaction((txn) async {
      await txn.rawUpdate(
        '''
        UPDATE local_sync_outbox
        SET status = 'PENDING',
            retry_count = retry_count + 1,
            last_error = COALESCE(last_error, 'Recovered from interrupted sync session')
        WHERE tenant_id = ? AND status = 'IN_FLIGHT'
        ''',
        [tenantId],
      );
      await txn.rawUpdate(
        '''
        UPDATE local_sales_invoice_sync_meta
        SET sync_state = 'PENDING_SYNC', updated_at = ?
        WHERE tenant_id = ? AND sync_state = 'SYNC_IN_FLIGHT'
        ''',
        [now, tenantId],
      );
    });
    return rows.length;
  }

  Future<List<OfflineOutboxCommandRecord>> listPendingOutboxCommands(
    String tenantId, {
    int limit = 200,
  }) async {
    final rows = await db.rawQuery(
      '''
      SELECT * FROM local_sync_outbox
      WHERE tenant_id = ? AND status IN ('PENDING', 'IN_FLIGHT')
      ORDER BY local_seq ASC
      LIMIT ?
      ''',
      [tenantId, limit],
    );
    return rows
        .map(
          (r) => OfflineOutboxCommandRecord(
            localSeq: r['local_seq'] as int,
            commandId: r['command_id'] as String,
            tenantId: r['tenant_id'] as String,
            branchId: r['branch_id'] as String,
            deviceId: r['device_id'] as String,
            actorUserId: r['actor_user_id'] as String,
            commandType: r['command_type'] as String,
            schemaVersion: r['schema_version'] as int,
            payload: jsonDecode(r['payload_json'] as String) as Map<String, dynamic>,
            occurredAt: r['occurred_at'] as String,
            status: r['status'] as String,
            retryCount: r['retry_count'] as int,
            lastError: r['last_error'] as String?,
            serverAckAt: r['server_ack_at'] as String?,
          ),
        )
        .toList();
  }

  Future<void> markOutboxCommandsInFlight({
    required String tenantId,
    required List<String> commandIds,
  }) async {
    if (commandIds.isEmpty) return;
    final now = DateTime.now().toUtc().toIso8601String();
    await db.transaction((txn) async {
      for (final cid in commandIds) {
        await txn.rawUpdate(
          "UPDATE local_sync_outbox SET status = 'IN_FLIGHT' WHERE tenant_id = ? AND command_id = ?",
          [tenantId, cid],
        );
        await txn.rawUpdate(
          '''
          UPDATE local_sales_invoice_sync_meta
          SET sync_state = 'SYNC_IN_FLIGHT', updated_at = ?
          WHERE tenant_id = ? AND outbox_command_id = ? AND server_confirmed = 0
          ''',
          [now, tenantId, cid],
        );
      }
    });
  }

  Future<void> markOutboxCommandsRetryFailed({
    required String tenantId,
    required List<String> commandIds,
    required String errorMessage,
  }) async {
    if (commandIds.isEmpty) return;
    final now = DateTime.now().toUtc().toIso8601String();
    await db.transaction((txn) async {
      for (final cid in commandIds) {
        await txn.rawUpdate(
          '''
          UPDATE local_sync_outbox
          SET status = 'PENDING', retry_count = retry_count + 1, last_error = ?
          WHERE tenant_id = ? AND command_id = ?
          ''',
          [errorMessage, tenantId, cid],
        );
        await txn.rawUpdate(
          '''
          UPDATE local_sales_invoice_sync_meta
          SET sync_state = 'PENDING_SYNC', updated_at = ?
          WHERE tenant_id = ? AND outbox_command_id = ? AND server_confirmed = 0
          ''',
          [now, tenantId, cid],
        );
      }
    });
  }

  Future<void> applySyncPushReceipts({
    required String tenantId,
    required String deviceId,
    required String branchId,
    required List<Map<String, dynamic>> receipts,
    required String pushedAt,
  }) async {
    if (receipts.isEmpty) return;
    await db.transaction((txn) async {
      for (final rec in receipts) {
        final cmdId = rec['commandId'] as String;
        final status = (rec['status'] as String).toUpperCase();
        final isQuarantined = status == 'QUARANTINED';
        final isConflictFlag = status == 'APPLIED_WITH_CONFLICT_FLAG';
        final errMsg =
            (rec['errorMessage'] as String?) ?? (rec['conflictCode'] as String?);
        final serverRefId = rec['serverReferenceId'] as String?;
        final serverRefNum = rec['serverReferenceNumber'] as String?;

        final cmdRows = await txn.rawQuery(
          'SELECT command_type, payload_json FROM local_sync_outbox WHERE tenant_id = ? AND command_id = ?',
          [tenantId, cmdId],
        );
        final cmdType = cmdRows.isNotEmpty
            ? (cmdRows.first['command_type'] as String)
            : 'UNKNOWN';
        final rawPayloadJson = cmdRows.isNotEmpty
            ? (cmdRows.first['payload_json'] as String)
            : '{}';

        await txn.rawUpdate(
          '''
          UPDATE local_sync_outbox
          SET status = ?, last_error = ?, server_ack_at = ?
          WHERE tenant_id = ? AND command_id = ?
          ''',
          [
            isQuarantined ? 'QUARANTINED' : 'SYNCED',
            errMsg,
            pushedAt,
            tenantId,
            cmdId,
          ],
        );

        // If an offline POS_OPEN_SHIFT was confirmed with a server shiftId,
        // remap local_pos_shifts and any pending outbox commands pointing to the
        // client-generated shiftId so subsequent POS_RECORD_SALE / POS_CLOSE_SHIFT succeed.
        if (cmdType == 'POS_OPEN_SHIFT' &&
            !isQuarantined &&
            serverRefId != null &&
            serverRefId.isNotEmpty) {
          final parsedPayload = jsonDecode(rawPayloadJson) as Map<String, dynamic>;
          final localShiftId = parsedPayload['localShiftId'] as String?;
          if (localShiftId != null &&
              localShiftId.isNotEmpty &&
              localShiftId != serverRefId) {
            await txn.rawUpdate(
              'UPDATE local_pos_shifts SET id = ? WHERE tenant_id = ? AND id = ?',
              [serverRefId, tenantId, localShiftId],
            );
            final dependentRows = await txn.rawQuery(
              '''
              SELECT command_id, payload_json FROM local_sync_outbox
              WHERE tenant_id = ? AND status IN ('PENDING', 'IN_FLIGHT')
                AND payload_json LIKE ?
              ''',
              [tenantId, '%$localShiftId%'],
            );
            for (final dep in dependentRows) {
              final updatedPayload = (dep['payload_json'] as String)
                  .replaceAll(localShiftId, serverRefId);
              await txn.rawUpdate(
                'UPDATE local_sync_outbox SET payload_json = ? WHERE tenant_id = ? AND command_id = ?',
                [updatedPayload, tenantId, dep['command_id']],
              );
            }
          }
        }

        final nextSyncState = isQuarantined
            ? 'QUARANTINED'
            : isConflictFlag
                ? 'CONFLICT_FLAGGED'
                : 'SERVER_CONFIRMED';

        await txn.rawUpdate(
          '''
          UPDATE local_sales_invoice_sync_meta
          SET sync_state = ?,
              server_confirmed = ?,
              server_invoice_id = COALESCE(?, server_invoice_id),
              server_invoice_number = COALESCE(?, server_invoice_number),
              conflict_reason = ?,
              updated_at = ?
          WHERE tenant_id = ? AND outbox_command_id = ?
          ''',
          [
            nextSyncState,
            isQuarantined ? 0 : 1,
            serverRefId,
            serverRefNum,
            errMsg,
            pushedAt,
            tenantId,
            cmdId,
          ],
        );

        if ((isQuarantined || isConflictFlag) && rec['conflictId'] != null) {
          final cmdType = cmdRows.isNotEmpty
              ? (cmdRows.first['command_type'] as String)
              : 'UNKNOWN';
          final payloadJson = cmdRows.isNotEmpty
              ? (cmdRows.first['payload_json'] as String)
              : '{}';
          await txn.rawInsert(
            '''
            INSERT INTO local_sync_conflicts
              (id, tenant_id, branch_id, device_id, command_id, command_type, entity_type, local_reference_id, local_reference_number, conflict_code, status, details_json, original_payload_json, created_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            ON CONFLICT(tenant_id, command_id) DO UPDATE SET
              status = excluded.status,
              details_json = excluded.details_json
            ''',
            [
              rec['conflictId'],
              tenantId,
              branchId,
              deviceId,
              cmdId,
              cmdType,
              cmdType.startsWith('POS_') ? 'POS_SALE' : 'INVENTORY',
              cmdId,
              serverRefNum,
              rec['conflictCode'] ?? status,
              isQuarantined ? 'QUARANTINED' : 'OPEN',
              jsonEncode(rec['serverDetails'] ?? {'errorMessage': errMsg}),
              payloadJson,
              pushedAt,
            ],
          );
        }
      }
    });
  }

  Future<void> upsertServerConflicts({
    required String tenantId,
    required List<Map<String, dynamic>> conflicts,
  }) async {
    if (conflicts.isEmpty) return;
    await db.transaction((txn) async {
      for (final c in conflicts) {
        await txn.rawInsert(
          '''
          INSERT INTO local_sync_conflicts
            (id, tenant_id, branch_id, device_id, command_id, command_type, entity_type, local_reference_id, local_reference_number, conflict_code, status, details_json, original_payload_json, resolution_action, resolution_notes, resolved_by_user_id, created_at, resolved_at)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
          ON CONFLICT(tenant_id, command_id) DO UPDATE SET
            status = excluded.status,
            details_json = excluded.details_json,
            resolution_action = excluded.resolution_action,
            resolution_notes = excluded.resolution_notes,
            resolved_at = excluded.resolved_at
          ''',
          [
            c['id'],
            tenantId,
            c['branchId'],
            c['deviceId'],
            c['commandId'],
            c['commandType'],
            c['entityType'],
            c['localReferenceId'],
            c['localReferenceNumber'],
            c['conflictCode'],
            c['status'] ?? 'OPEN',
            jsonEncode(c['details'] ?? const {}),
            jsonEncode(c['originalPayload'] ?? const {}),
            c['resolutionAction'],
            c['resolutionNotes'],
            c['resolvedByUserId'],
            c['createdAt'] ?? DateTime.now().toUtc().toIso8601String(),
            c['resolvedAt'],
          ],
        );
      }
    });
  }

  Future<List<OfflineInvoiceSummaryRecord>> listLocalInvoices({
    required String tenantId,
    required String branchId,
    int limit = 100,
  }) async {
    final rows = await db.rawQuery(
      '''
      SELECT i.id, i.invoice_number, i.currency_code, i.grand_total, i.total_paid, i.change_given,
             COALESCE(m.sync_state, 'LOCAL_SAVED') AS sync_state,
             COALESCE(m.server_confirmed, 0) AS server_confirmed,
             m.server_invoice_number, m.conflict_reason, i.created_at
      FROM local_sales_invoices i
      LEFT JOIN local_sales_invoice_sync_meta m
        ON m.tenant_id = i.tenant_id AND m.invoice_id = i.id
      WHERE i.tenant_id = ? AND i.branch_id = ?
      ORDER BY i.created_at DESC
      LIMIT ?
      ''',
      [tenantId, branchId, limit],
    );
    return rows
        .map(
          (r) => OfflineInvoiceSummaryRecord(
            invoiceId: r['id'] as String,
            invoiceNumber: r['invoice_number'] as String,
            currencyCode: r['currency_code'] as String,
            grandTotal: r['grand_total'] as String,
            totalPaid: r['total_paid'] as String,
            changeGiven: r['change_given'] as String,
            syncState: r['sync_state'] as String,
            serverConfirmed: (r['server_confirmed'] as int) == 1,
            serverInvoiceNumber: r['server_invoice_number'] as String?,
            conflictReason: r['conflict_reason'] as String?,
            createdAt: r['created_at'] as String,
          ),
        )
        .toList();
  }

  Future<List<OfflineSyncConflictRecord>> listConflicts({
    required String tenantId,
    String? branchId,
  }) async {
    final rows = branchId == null
        ? await db.rawQuery(
            'SELECT * FROM local_sync_conflicts WHERE tenant_id = ? ORDER BY created_at DESC',
            [tenantId],
          )
        : await db.rawQuery(
            'SELECT * FROM local_sync_conflicts WHERE tenant_id = ? AND branch_id = ? ORDER BY created_at DESC',
            [tenantId, branchId],
          );
    return rows
        .map(
          (r) => OfflineSyncConflictRecord(
            id: r['id'] as String,
            commandId: r['command_id'] as String,
            commandType: r['command_type'] as String,
            entityType: r['entity_type'] as String,
            localReferenceId: r['local_reference_id'] as String?,
            localReferenceNumber: r['local_reference_number'] as String?,
            conflictCode: r['conflict_code'] as String,
            status: r['status'] as String,
            details: jsonDecode(r['details_json'] as String) as Map<String, dynamic>,
            createdAt: r['created_at'] as String,
          ),
        )
        .toList();
  }

  Future<void> markConflictResolved({
    required String tenantId,
    required String conflictId,
    required String status,
    required String action,
    String? notes,
  }) async {
    final now = DateTime.now().toUtc().toIso8601String();
    await db.rawUpdate(
      '''
      UPDATE local_sync_conflicts
      SET status = ?, resolution_action = ?, resolution_notes = ?, resolved_at = ?
      WHERE tenant_id = ? AND id = ?
      ''',
      [status, action, notes, now, tenantId, conflictId],
    );
  }

  Future<void> saveDraftCart({
    required String tenantId,
    required String branchId,
    required String userId,
    String? registerId,
    String? customerName,
    required List<Map<String, dynamic>> lines,
  }) async {
    final now = DateTime.now().toUtc().toIso8601String();
    await db.rawInsert(
      '''
      INSERT INTO local_pos_draft_carts
        (id, tenant_id, branch_id, user_id, register_id, customer_id, customer_name, cart_lines_json, notes, updated_at)
      VALUES (?, ?, ?, ?, ?, NULL, ?, ?, NULL, ?)
      ON CONFLICT(tenant_id, branch_id, user_id) DO UPDATE SET
        register_id = excluded.register_id,
        customer_name = excluded.customer_name,
        cart_lines_json = excluded.cart_lines_json,
        updated_at = excluded.updated_at
      ''',
      [
        _uuid.v7(),
        tenantId,
        branchId,
        userId,
        registerId,
        customerName,
        jsonEncode(lines),
        now,
      ],
    );
  }

  Future<List<Map<String, dynamic>>> loadDraftCart({
    required String tenantId,
    required String branchId,
    required String userId,
  }) async {
    final rows = await db.rawQuery(
      '''
      SELECT cart_lines_json FROM local_pos_draft_carts
      WHERE tenant_id = ? AND branch_id = ? AND user_id = ?
      ''',
      [tenantId, branchId, userId],
    );
    if (rows.isEmpty) return const [];
    return (jsonDecode(rows.first['cart_lines_json'] as String) as List<dynamic>)
        .cast<Map<String, dynamic>>();
  }

  Future<void> clearDraftCart({
    required String tenantId,
    required String branchId,
    required String userId,
  }) async {
    await db.rawUpdate(
      'DELETE FROM local_pos_draft_carts WHERE tenant_id = ? AND branch_id = ? AND user_id = ?',
      [tenantId, branchId, userId],
    );
  }

  Future<void> saveUserPermissionsSnapshot({
    required String tenantId,
    required String userId,
    required String deviceId,
    required String clientPlatform,
    required bool allLocationsAccess,
    required List<String> allowedBranchIds,
    required List<String> roleCodes,
    required List<String> permissions,
    required String offlineAuthExpiresAt,
  }) async {
    final now = DateTime.now().toUtc().toIso8601String();
    await db.rawInsert(
      '''
      INSERT INTO local_device_permissions
        (tenant_id, user_id, device_id, client_platform, all_locations_access, allowed_branch_ids_json, role_codes_json, permissions_json, offline_auth_expires_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(tenant_id, user_id) DO UPDATE SET
        device_id = excluded.device_id,
        client_platform = excluded.client_platform,
        all_locations_access = excluded.all_locations_access,
        allowed_branch_ids_json = excluded.allowed_branch_ids_json,
        role_codes_json = excluded.role_codes_json,
        permissions_json = excluded.permissions_json,
        offline_auth_expires_at = excluded.offline_auth_expires_at,
        updated_at = excluded.updated_at
      ''',
      [
        tenantId,
        userId,
        deviceId,
        clientPlatform,
        allLocationsAccess ? 1 : 0,
        jsonEncode(allowedBranchIds),
        jsonEncode(roleCodes),
        jsonEncode(permissions),
        offlineAuthExpiresAt,
        now,
      ],
    );
  }

  Future<OfflineDevicePermissionsRecord?> loadUserPermissionsSnapshot({
    required String tenantId,
    required String userId,
  }) async {
    final rows = await db.rawQuery(
      '''
      SELECT * FROM local_device_permissions
      WHERE tenant_id = ? AND user_id = ?
      LIMIT 1
      ''',
      [tenantId, userId],
    );
    if (rows.isEmpty) return null;
    final row = rows.first;
    return OfflineDevicePermissionsRecord(
      tenantId: row['tenant_id'] as String,
      userId: row['user_id'] as String,
      deviceId: row['device_id'] as String,
      clientPlatform: row['client_platform'] as String,
      allLocationsAccess: (row['all_locations_access'] as int? ?? 0) == 1,
      allowedBranchIds:
          (jsonDecode(row['allowed_branch_ids_json'] as String) as List<dynamic>)
              .cast<String>(),
      roleCodes:
          (jsonDecode(row['role_codes_json'] as String) as List<dynamic>)
              .cast<String>(),
      permissions:
          (jsonDecode(row['permissions_json'] as String) as List<dynamic>)
              .cast<String>(),
      offlineAuthExpiresAt: row['offline_auth_expires_at'] as String,
      updatedAt: row['updated_at'] as String,
    );
  }

  Future<void> upsertLocalShift(OfflinePosShiftRecord shift) async {
    await db.rawInsert(
      '''
      INSERT INTO local_pos_shifts
        (id, tenant_id, branch_id, register_id, opened_by_user_id, closed_by_user_id, currency_code, opening_cash_float, expected_closing_cash, counted_closing_cash, cash_variance, status, opened_at, closed_at, notes, metadata_json)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(tenant_id, id) DO UPDATE SET
        closed_by_user_id = excluded.closed_by_user_id,
        expected_closing_cash = excluded.expected_closing_cash,
        counted_closing_cash = excluded.counted_closing_cash,
        cash_variance = excluded.cash_variance,
        status = excluded.status,
        closed_at = excluded.closed_at,
        notes = excluded.notes
      ''',
      [
        shift.id,
        shift.tenantId,
        shift.branchId,
        shift.registerId,
        shift.openedByUserId,
        shift.closedByUserId,
        shift.currencyCode,
        shift.openingCashFloat,
        shift.expectedClosingCash,
        shift.countedClosingCash,
        shift.cashVariance,
        shift.status,
        shift.openedAt,
        shift.closedAt,
        shift.notes,
        '{}',
      ],
    );
  }

  Future<OfflinePosShiftRecord?> getActiveLocalShift({
    required String tenantId,
    required String branchId,
    String? registerId,
  }) async {
    final rows = registerId != null
        ? await db.rawQuery(
            '''
            SELECT * FROM local_pos_shifts
            WHERE tenant_id = ? AND branch_id = ? AND register_id = ? AND status = 'OPEN'
            ORDER BY opened_at DESC
            LIMIT 1
            ''',
            [tenantId, branchId, registerId],
          )
        : await db.rawQuery(
            '''
            SELECT * FROM local_pos_shifts
            WHERE tenant_id = ? AND branch_id = ? AND status = 'OPEN'
            ORDER BY opened_at DESC
            LIMIT 1
            ''',
            [tenantId, branchId],
          );
    if (rows.isEmpty) return null;
    return _mapLocalShiftRow(rows.first);
  }

  Future<List<OfflinePosShiftRecord>> listLocalShifts({
    required String tenantId,
    required String branchId,
    int limit = 20,
  }) async {
    final rows = await db.rawQuery(
      '''
      SELECT * FROM local_pos_shifts
      WHERE tenant_id = ? AND branch_id = ?
      ORDER BY opened_at DESC
      LIMIT ?
      ''',
      [tenantId, branchId, limit],
    );
    return rows.map(_mapLocalShiftRow).toList();
  }

  OfflinePosShiftRecord _mapLocalShiftRow(Map<String, Object?> r) =>
      OfflinePosShiftRecord(
        id: r['id'] as String,
        tenantId: r['tenant_id'] as String,
        branchId: r['branch_id'] as String,
        registerId: r['register_id'] as String,
        openedByUserId: r['opened_by_user_id'] as String,
        closedByUserId: r['closed_by_user_id'] as String?,
        currencyCode: r['currency_code'] as String,
        openingCashFloat: r['opening_cash_float'] as String,
        expectedClosingCash: r['expected_closing_cash'] as String,
        countedClosingCash: r['counted_closing_cash'] as String?,
        cashVariance: r['cash_variance'] as String?,
        status: r['status'] as String,
        openedAt: r['opened_at'] as String,
        closedAt: r['closed_at'] as String?,
        notes: r['notes'] as String?,
      );

  Future<OfflinePosShiftRecord> adjustLocalShiftCash({
    required String tenantId,
    required String shiftId,
    required String adjustmentType,
    required String amount,
  }) async {
    final rows = await db.rawQuery(
      'SELECT * FROM local_pos_shifts WHERE tenant_id = ? AND id = ? LIMIT 1',
      [tenantId, shiftId],
    );
    if (rows.isEmpty) {
      throw StateError('Shift $shiftId not found locally.');
    }
    final current = _mapLocalShiftRow(rows.first);
    final currentExpected = DecimalMoney.fromDecimalString(
      current.expectedClosingCash,
      current.currencyCode,
    );
    final delta = DecimalMoney.fromDecimalString(amount, current.currencyCode);
    final nextExpected = adjustmentType == 'CASH_IN'
        ? currentExpected.add(delta)
        : currentExpected.subtract(delta);
    final formatted = nextExpected.toDecimalString();
    await db.rawUpdate(
      'UPDATE local_pos_shifts SET expected_closing_cash = ? WHERE tenant_id = ? AND id = ?',
      [formatted, tenantId, shiftId],
    );
    return OfflinePosShiftRecord(
      id: current.id,
      tenantId: current.tenantId,
      branchId: current.branchId,
      registerId: current.registerId,
      openedByUserId: current.openedByUserId,
      closedByUserId: current.closedByUserId,
      currencyCode: current.currencyCode,
      openingCashFloat: current.openingCashFloat,
      expectedClosingCash: formatted,
      countedClosingCash: current.countedClosingCash,
      cashVariance: current.cashVariance,
      status: current.status,
      openedAt: current.openedAt,
      closedAt: current.closedAt,
      notes: current.notes,
    );
  }

  Future<OfflinePosShiftRecord> closeLocalShift({
    required String tenantId,
    required String branchId,
    required String deviceId,
    required String userId,
    required String shiftId,
    required String countedClosingCash,
    String? notes,
    bool queueOutbox = true,
  }) async {
    final now = DateTime.now().toUtc().toIso8601String();
    return db.transaction((txn) async {
      final rows = await txn.rawQuery(
        'SELECT * FROM local_pos_shifts WHERE tenant_id = ? AND id = ? LIMIT 1',
        [tenantId, shiftId],
      );
      if (rows.isEmpty) {
        throw StateError('Shift $shiftId not found locally.');
      }
      final current = _mapLocalShiftRow(rows.first);
      final expected = DecimalMoney.fromDecimalString(
        current.expectedClosingCash,
        current.currencyCode,
      );
      final counted = DecimalMoney.fromDecimalString(
        countedClosingCash,
        current.currencyCode,
      );
      final variance = counted.subtract(expected).toDecimalString();
      await txn.rawUpdate(
        '''
        UPDATE local_pos_shifts
        SET status = 'CLOSED',
            closed_by_user_id = ?,
            counted_closing_cash = ?,
            cash_variance = ?,
            closed_at = ?,
            notes = COALESCE(?, notes)
        WHERE tenant_id = ? AND id = ?
        ''',
        [
          userId,
          counted.toDecimalString(),
          variance,
          now,
          notes,
          tenantId,
          shiftId,
        ],
      );
      if (queueOutbox) {
        await _insertOutboxTxn(
          txn: txn,
          commandId: _uuid.v7(),
          tenantId: tenantId,
          branchId: branchId,
          deviceId: deviceId,
          actorUserId: userId,
          commandType: 'POS_CLOSE_SHIFT',
          occurredAt: now,
          payload: {
            'shiftId': shiftId,
            'countedClosingCash': counted.toDecimalString(),
            if (notes != null && notes.isNotEmpty) 'notes': notes,
          },
        );
      }
      return OfflinePosShiftRecord(
        id: current.id,
        tenantId: current.tenantId,
        branchId: current.branchId,
        registerId: current.registerId,
        openedByUserId: current.openedByUserId,
        closedByUserId: userId,
        currencyCode: current.currencyCode,
        openingCashFloat: current.openingCashFloat,
        expectedClosingCash: current.expectedClosingCash,
        countedClosingCash: counted.toDecimalString(),
        cashVariance: variance,
        status: 'CLOSED',
        openedAt: current.openedAt,
        closedAt: now,
        notes: notes ?? current.notes,
      );
    });
  }

  Future<List<OfflineOutboxCommandRecord>> listAllOutboxCommands(
    String tenantId, {
    int limit = 100,
  }) async {
    final rows = await db.rawQuery(
      '''
      SELECT * FROM local_sync_outbox
      WHERE tenant_id = ?
      ORDER BY local_seq DESC
      LIMIT ?
      ''',
      [tenantId, limit],
    );
    return rows
        .map(
          (r) => OfflineOutboxCommandRecord(
            localSeq: r['local_seq'] as int,
            commandId: r['command_id'] as String,
            tenantId: r['tenant_id'] as String,
            branchId: r['branch_id'] as String,
            deviceId: r['device_id'] as String,
            actorUserId: r['actor_user_id'] as String,
            commandType: r['command_type'] as String,
            schemaVersion: r['schema_version'] as int,
            payload: jsonDecode(r['payload_json'] as String)
                as Map<String, dynamic>,
            occurredAt: r['occurred_at'] as String,
            status: r['status'] as String,
            retryCount: r['retry_count'] as int,
            lastError: r['last_error'] as String?,
          ),
        )
        .toList();
  }

  Future<OutboxSummaryCounts> getOutboxCounts(String tenantId) async {
    final rows = await db.rawQuery(
      '''
      SELECT status, COUNT(*) AS cnt
      FROM local_sync_outbox
      WHERE tenant_id = ?
      GROUP BY status
      ''',
      [tenantId],
    );
    var pending = 0;
    var inFlight = 0;
    var synced = 0;
    var quarantined = 0;
    for (final r in rows) {
      final st = r['status'] as String;
      final cnt = r['cnt'] as int? ?? 0;
      if (st == 'PENDING') pending += cnt;
      if (st == 'IN_FLIGHT') inFlight += cnt;
      if (st == 'SYNCED') synced += cnt;
      if (st == 'QUARANTINED') quarantined += cnt;
    }
    return OutboxSummaryCounts(
      pending: pending,
      inFlight: inFlight,
      synced: synced,
      quarantined: quarantined,
    );
  }
}
