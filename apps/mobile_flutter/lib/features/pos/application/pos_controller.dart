import 'dart:async';

import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../app/providers.dart';
import '../../../core/barcode/gs1_parser.dart';
import '../../../core/math/fixed_point.dart';
import '../../auth/application/auth_controller.dart';
import '../../shifts/application/shift_controller.dart';
import '../../sync/application/offline_sync_engine.dart';
import '../../sync/data/offline_storage_dao.dart';
import '../domain/offline_pos_engine.dart';

class PosState {
  const PosState({
    this.products = const [],
    this.cartLines = const [],
    this.summary,
    this.searchQuery = '',
    this.paymentMethod = 'CASH',
    this.lastReceipt,
    this.recentInvoices = const [],
    this.lastScanMessage,
    this.errorMessage,
    this.isBusy = false,
  });

  final List<OfflineProductRecord> products;
  final List<CartLineInput> cartLines;
  final ComputedCartSummary? summary;
  final String searchQuery;
  final String paymentMethod;
  final CompletedOfflineSaleResult? lastReceipt;
  final List<OfflineInvoiceSummaryRecord> recentInvoices;
  final String? lastScanMessage;
  final String? errorMessage;
  final bool isBusy;

  PosState copyWith({
    List<OfflineProductRecord>? products,
    List<CartLineInput>? cartLines,
    ComputedCartSummary? summary,
    bool clearSummary = false,
    String? searchQuery,
    String? paymentMethod,
    CompletedOfflineSaleResult? lastReceipt,
    bool clearLastReceipt = false,
    List<OfflineInvoiceSummaryRecord>? recentInvoices,
    String? lastScanMessage,
    bool clearScanMessage = false,
    String? errorMessage,
    bool clearError = false,
    bool? isBusy,
  }) =>
      PosState(
        products: products ?? this.products,
        cartLines: cartLines ?? this.cartLines,
        summary: clearSummary ? null : (summary ?? this.summary),
        searchQuery: searchQuery ?? this.searchQuery,
        paymentMethod: paymentMethod ?? this.paymentMethod,
        lastReceipt:
            clearLastReceipt ? null : (lastReceipt ?? this.lastReceipt),
        recentInvoices: recentInvoices ?? this.recentInvoices,
        lastScanMessage: clearScanMessage
            ? null
            : (lastScanMessage ?? this.lastScanMessage),
        errorMessage: clearError ? null : (errorMessage ?? this.errorMessage),
        isBusy: isBusy ?? this.isBusy,
      );
}

class PosController extends Notifier<PosState> {
  @override
  PosState build() => const PosState();

  Future<void> initialize() async {
    final auth = ref.read(authControllerProvider);
    final tenant = auth.selectedTenant;
    final branch = auth.selectedBranch;
    final warehouseId = auth.selectedWarehouseId;
    final user = auth.user;
    final dao = ref.read(databaseRuntimeProvider).dao;
    if (tenant == null ||
        branch == null ||
        warehouseId == null ||
        user == null ||
        dao == null) {
      return;
    }

    await searchCatalog('');
    await ref.read(shiftControllerProvider.notifier).refresh();

    // Load persisted draft cart & recent invoices cleanly
    final rawDraft = await dao.loadDraftCart(
      tenantId: tenant.tenantId,
      branchId: branch.id,
      userId: user.id,
    );
    final draftLines = rawDraft
        .map(
          (j) => CartLineInput(
            productId: j['productId'] as String,
            quantity: j['quantity'] as String,
            uomCode: j['uomCode'] as String?,
            batchId: j['batchId'] as String?,
            stockIntakeLotId: j['stockIntakeLotId'] as String?,
            scannedBarcode: j['scannedBarcode'] as String?,
            lineDiscount: j['lineDiscount'] as String?,
            overrideSellingPrice: j['overrideSellingPrice'] as String?,
            entrySource: (j['entrySource'] as String?) ?? 'MANUAL',
          ),
        )
        .toList();

    final recentInvoices = await dao.listLocalInvoices(
      tenantId: tenant.tenantId,
      branchId: branch.id,
    );

    state = state.copyWith(
      cartLines: draftLines,
      recentInvoices: recentInvoices,
    );
    if (draftLines.isNotEmpty) {
      await _recalculateCart();
    }
  }

  Future<void> searchCatalog(String query) async {
    final auth = ref.read(authControllerProvider);
    final tenant = auth.selectedTenant;
    final branch = auth.selectedBranch;
    final warehouseId = auth.selectedWarehouseId;
    final dao = ref.read(databaseRuntimeProvider).dao;
    if (tenant == null ||
        branch == null ||
        warehouseId == null ||
        dao == null) {
      return;
    }

    final items = await dao.searchProducts(
      tenantId: tenant.tenantId,
      branchId: branch.id,
      warehouseId: warehouseId,
      query: query,
      limit: 60,
    );
    state = state.copyWith(products: items, searchQuery: query);
  }

  Future<void> addProductToCart(
    OfflineProductRecord product, {
    String quantity = '1',
    String? uomCode,
    String? batchId,
    String? stockIntakeLotId,
    String? scannedBarcode,
    String? lineDiscount,
    String? overrideSellingPrice,
    String entrySource = 'MANUAL',
  }) async {
    final lines = List<CartLineInput>.from(state.cartLines);
    final effectiveUom = (uomCode ?? product.baseUom).toUpperCase();
    final idx = lines.indexWhere(
      (l) =>
          l.productId == product.id &&
          (l.uomCode ?? product.baseUom).toUpperCase() == effectiveUom &&
          l.batchId == batchId &&
          l.stockIntakeLotId == stockIntakeLotId,
    );

    if (idx >= 0) {
      final cur = DecimalQuantity.fromDecimalString(lines[idx].quantity);
      final inc = DecimalQuantity.fromDecimalString(quantity);
      final nextQty = cur.add(inc).toDecimalString();
      final existing = lines[idx];
      lines[idx] = CartLineInput(
        productId: existing.productId,
        quantity: nextQty,
        uomCode: existing.uomCode,
        batchId: existing.batchId,
        serialId: existing.serialId,
        stockIntakeLotId: existing.stockIntakeLotId,
        intakeCode: existing.intakeCode,
        scannedBarcode: existing.scannedBarcode ?? scannedBarcode,
        lineDiscount: lineDiscount ?? existing.lineDiscount,
        overrideSellingPrice:
            existing.overrideSellingPrice ?? overrideSellingPrice,
        entrySource: existing.entrySource,
      );
    } else {
      lines.add(
        CartLineInput(
          productId: product.id,
          quantity: quantity,
          uomCode: effectiveUom,
          batchId: batchId,
          stockIntakeLotId: stockIntakeLotId,
          scannedBarcode: scannedBarcode,
          lineDiscount: lineDiscount,
          overrideSellingPrice: overrideSellingPrice,
          entrySource: entrySource,
        ),
      );
    }

    await _updateCartAndPersist(lines);
  }

  Future<void> updateLine(int index, CartLineInput updated) async {
    final lines = List<CartLineInput>.from(state.cartLines);
    if (index < 0 || index >= lines.length) return;
    lines[index] = updated;
    await _updateCartAndPersist(lines);
  }

  Future<void> removeLine(int index) async {
    final lines = List<CartLineInput>.from(state.cartLines);
    if (index < 0 || index >= lines.length) return;
    lines.removeAt(index);
    await _updateCartAndPersist(lines);
  }

  Future<void> clearCart() async {
    await _updateCartAndPersist(const []);
  }

  Future<bool> handleScannedBarcode(String rawBarcode) async {
    final trimmed = rawBarcode.trim();
    if (trimmed.isEmpty) return false;
    final normalized = normalizeScannerInput(trimmed).normalized;
    if (normalized.isEmpty) return false;

    final auth = ref.read(authControllerProvider);
    final tenant = auth.selectedTenant;
    final branch = auth.selectedBranch;
    final warehouseId = auth.selectedWarehouseId;
    final dao = ref.read(databaseRuntimeProvider).dao;
    if (tenant == null ||
        branch == null ||
        warehouseId == null ||
        dao == null) {
      return false;
    }

    final parsedGs1 = parseGs1Barcode(trimmed);
    final kind = classifyBarcodeKind(trimmed);
    final match = await dao.resolveBarcode(
      tenantId: tenant.tenantId,
      branchId: branch.id,
      warehouseId: warehouseId,
      rawCode: trimmed,
    );

    if (match == null) {
      state = state.copyWith(
        errorMessage: 'Barcode "$normalized" not found in offline branch catalog.',
      );
      return false;
    }

    await addProductToCart(
      match.product,
      quantity: '1',
      uomCode: match.uomCode,
      batchId: match.batch?.batchId,
      stockIntakeLotId: match.stockIntakeLotId,
      scannedBarcode: match.scannedBarcode ?? normalized,
      overrideSellingPrice: match.overrideSellingPrice,
      entrySource: match.entrySource,
    );

    final batchNote = match.batch != null
        ? ' • Batch ${match.batch!.batchNumber}'
        : (parsedGs1.batchNumber != null
            ? ' • Lot ${parsedGs1.batchNumber}'
            : '');
    state = state.copyWith(
      lastScanMessage:
          'Scanned ${match.product.name} (${kind.name})$batchNote',
      clearError: true,
    );
    return true;
  }

  void setPaymentMethod(String method) {
    state = state.copyWith(paymentMethod: method, clearError: true);
  }

  Future<CompletedOfflineSaleResult?> completeCheckout({
    required String tenderedAmount,
  }) async {
    final auth = ref.read(authControllerProvider);
    final tenant = auth.selectedTenant;
    final branch = auth.selectedBranch;
    final warehouseId = auth.selectedWarehouseId;
    final registerId = auth.selectedRegisterId;
    final user = auth.user;
    final dbRuntime = ref.read(databaseRuntimeProvider);
    final posEngine = dbRuntime.posEngine;
    final dao = dbRuntime.dao;
    if (tenant == null ||
        branch == null ||
        warehouseId == null ||
        registerId == null ||
        user == null ||
        posEngine == null ||
        dao == null) {
      return null;
    }

    state = state.copyWith(isBusy: true, clearError: true);

    try {
      final shift = ref.read(shiftControllerProvider).activeShift;
      final res = await posEngine.recordOfflineCashSale(
        tenantId: tenant.tenantId,
        branchId: branch.id,
        warehouseId: warehouseId,
        registerId: registerId,
        shiftId: shift?.id,
        currencyCode: tenant.baseCurrency,
        paymentMethod: state.paymentMethod,
        tenderedAmount: tenderedAmount.trim(),
        lines: state.cartLines,
        isOnline: !auth.isOfflineSession,
      );

      await dao.clearDraftCart(
        tenantId: tenant.tenantId,
        branchId: branch.id,
        userId: user.id,
      );
      await searchCatalog(state.searchQuery);
      await ref.read(shiftControllerProvider.notifier).refresh();
      final recent = await dao.listLocalInvoices(
        tenantId: tenant.tenantId,
        branchId: branch.id,
      );

      state = state.copyWith(
        cartLines: const [],
        clearSummary: true,
        lastReceipt: res,
        recentInvoices: recent,
        isBusy: false,
      );

      // Background auto-sync push when online
      if (!auth.isOfflineSession && dbRuntime.syncEngine != null) {
        unawaited(_triggerQuietSync(dbRuntime.syncEngine!));
      }

      return res;
    } catch (err) {
      state = state.copyWith(isBusy: false, errorMessage: err.toString());
      return null;
    }
  }

  Future<void> _triggerQuietSync(OfflineSyncEngine syncEngine) async {
    try {
      final result = await syncEngine.syncNow();
      final auth = ref.read(authControllerProvider);
      final dao = ref.read(databaseRuntimeProvider).dao;
      if (result.deviceRevoked) {
        ref.read(authControllerProvider.notifier).markDeviceRevoked();
      }
      if (dao != null &&
          auth.selectedTenant != null &&
          auth.selectedBranch != null) {
        final recent = await dao.listLocalInvoices(
          tenantId: auth.selectedTenant!.tenantId,
          branchId: auth.selectedBranch!.id,
        );
        state = state.copyWith(recentInvoices: recent);
      }
    } catch (_) {}
  }

  Future<void> _updateCartAndPersist(List<CartLineInput> lines) async {
    final auth = ref.read(authControllerProvider);
    final tenant = auth.selectedTenant;
    final branch = auth.selectedBranch;
    final user = auth.user;
    final dao = ref.read(databaseRuntimeProvider).dao;

    state = state.copyWith(cartLines: lines, clearError: true);

    if (tenant != null && branch != null && user != null && dao != null) {
      await dao.saveDraftCart(
        tenantId: tenant.tenantId,
        branchId: branch.id,
        userId: user.id,
        registerId: auth.selectedRegisterId,
        lines: lines.map((l) => l.toJson()).toList(),
      );
    }

    if (lines.isEmpty) {
      state = state.copyWith(clearSummary: true);
      return;
    }
    await _recalculateCart();
  }

  Future<void> _recalculateCart() async {
    final auth = ref.read(authControllerProvider);
    final tenant = auth.selectedTenant;
    final branch = auth.selectedBranch;
    final warehouseId = auth.selectedWarehouseId;
    final posEngine = ref.read(databaseRuntimeProvider).posEngine;
    if (tenant == null ||
        branch == null ||
        warehouseId == null ||
        posEngine == null) {
      return;
    }

    try {
      final summary = await posEngine.calculateCart(
        tenantId: tenant.tenantId,
        branchId: branch.id,
        warehouseId: warehouseId,
        currencyCode: tenant.baseCurrency,
        lines: state.cartLines,
        isOnline: !auth.isOfflineSession,
      );
      state = state.copyWith(summary: summary, clearError: true);
    } catch (err) {
      state = state.copyWith(errorMessage: err.toString());
    }
  }
}

final posControllerProvider = NotifierProvider<PosController, PosState>(
  PosController.new,
);
