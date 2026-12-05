import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../app/providers.dart';
import '../../../app/theme/nexstock_tokens.dart';
import '../../auth/application/auth_controller.dart';
import '../../shifts/application/shift_controller.dart';
import '../../shifts/presentation/shift_sheet.dart';
import '../../sync/data/offline_storage_dao.dart';
import '../application/pos_controller.dart';
import 'barcode_scanner_sheet.dart';
import 'receipt_modal.dart';

class PosScreen extends ConsumerStatefulWidget {
  const PosScreen({super.key});

  @override
  ConsumerState<PosScreen> createState() => _PosScreenState();
}

class _PosScreenState extends ConsumerState<PosScreen> {
  final TextEditingController _searchCtrl = TextEditingController();
  final TextEditingController _tenderedCtrl = TextEditingController();
  final StringBuffer _hidBuffer = StringBuffer();
  DateTime _lastHidKeyAt = DateTime.fromMillisecondsSinceEpoch(0);
  int _mobileTabIndex = 0;

  @override
  void initState() {
    super.initState();
    Future.microtask(() => ref.read(posControllerProvider.notifier).initialize());
  }

  @override
  void dispose() {
    _searchCtrl.dispose();
    _tenderedCtrl.dispose();
    super.dispose();
  }

  KeyEventResult _handleHidKeyEvent(FocusNode node, KeyEvent event) {
    if (event is! KeyDownEvent) return KeyEventResult.ignored;

    // Do not intercept typing inside an active TextField
    final focusedWidget = FocusManager.instance.primaryFocus;
    if (focusedWidget != null && focusedWidget != node) {
      return KeyEventResult.ignored;
    }

    final now = DateTime.now();
    if (now.difference(_lastHidKeyAt) > const Duration(milliseconds: 250)) {
      _hidBuffer.clear();
    }
    _lastHidKeyAt = now;

    if (event.logicalKey == LogicalKeyboardKey.enter ||
        event.logicalKey == LogicalKeyboardKey.numpadEnter) {
      final scanned = _hidBuffer.toString().trim();
      _hidBuffer.clear();
      if (scanned.length >= 4) {
        ref.read(posControllerProvider.notifier).handleScannedBarcode(scanned);
        return KeyEventResult.handled;
      }
      return KeyEventResult.ignored;
    }

    final ch = event.character;
    if (ch != null && ch.isNotEmpty && !ch.contains(RegExp(r'[\r\n\t]'))) {
      _hidBuffer.write(ch);
    }
    return KeyEventResult.ignored;
  }

  Future<void> _openScanner() async {
    final code = await BarcodeScannerSheet.scan(context);
    if (code != null && mounted) {
      await ref.read(posControllerProvider.notifier).handleScannedBarcode(code);
    }
  }

  Future<void> _showProductConfigureDialog(OfflineProductRecord prod) async {
    final auth = ref.read(authControllerProvider);
    final dao = ref.read(databaseRuntimeProvider).dao;
    if (auth.selectedTenant == null ||
        auth.selectedWarehouseId == null ||
        dao == null) {
      return;
    }
    final convs = await dao.getProductUnitConversions(
      tenantId: auth.selectedTenant!.tenantId,
      productId: prod.id,
    );
    final batches = await dao.listBatchesForProduct(
      tenantId: auth.selectedTenant!.tenantId,
      warehouseId: auth.selectedWarehouseId!,
      productId: prod.id,
    );
    if (!mounted) return;

    final qtyCtrl = TextEditingController(
      text: prod.productQtyMode == 'VARIABLE' ? '1.250' : '1',
    );
    final discCtrl = TextEditingController();
    String selectedUom = prod.baseUom.toUpperCase();
    String? selectedBatchId;

    await showDialog<void>(
      context: context,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setLocal) => AlertDialog(
          title: Text(prod.name),
          content: SingleChildScrollView(
            child: Column(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                TextField(
                  controller: qtyCtrl,
                  keyboardType:
                      const TextInputType.numberWithOptions(decimal: true),
                  decoration: InputDecoration(
                    labelText: 'Quantity (${prod.productQtyMode})',
                  ),
                ),
                const SizedBox(height: 12),
                TextField(
                  controller: discCtrl,
                  keyboardType:
                      const TextInputType.numberWithOptions(decimal: true),
                  decoration: const InputDecoration(
                    labelText: 'Line Discount (optional)',
                  ),
                ),
                const SizedBox(height: 12),
                DropdownButtonFormField<String>(
                  initialValue: selectedUom,
                  decoration: const InputDecoration(labelText: 'Selling UoM'),
                  items: [
                    DropdownMenuItem(
                      value: prod.baseUom.toUpperCase(),
                      child: Text('${prod.baseUom.toUpperCase()} (Base)'),
                    ),
                    ...convs
                        .where((c) =>
                            c.uomCode.toUpperCase() !=
                            prod.baseUom.toUpperCase())
                        .map(
                          (c) => DropdownMenuItem(
                            value: c.uomCode.toUpperCase(),
                            child: Text(
                              '${c.uomCode.toUpperCase()} (x${c.conversionFactorToBase})',
                            ),
                          ),
                        ),
                  ],
                  onChanged: (v) =>
                      setLocal(() => selectedUom = v ?? prod.baseUom),
                ),
                if (batches.isNotEmpty) ...[
                  const SizedBox(height: 12),
                  DropdownButtonFormField<String?>(
                    initialValue: selectedBatchId,
                    decoration: const InputDecoration(
                      labelText: 'Batch (FEFO/FIFO Auto or Manual)',
                    ),
                    items: [
                      const DropdownMenuItem<String?>(
                        value: null,
                        child: Text('Auto Allocate (FEFO/FIFO)'),
                      ),
                      ...batches.map(
                        (b) => DropdownMenuItem<String?>(
                          value: b.batchId,
                          child: Text(
                            '${b.batchNumber} (${b.availableQuantity}${b.expiryDate != null ? ' exp ${b.expiryDate}' : ''})',
                          ),
                        ),
                      ),
                    ],
                    onChanged: (v) => setLocal(() => selectedBatchId = v),
                  ),
                ],
              ],
            ),
          ),
          actions: [
            TextButton(
              onPressed: () => Navigator.of(ctx).pop(),
              child: const Text('Cancel'),
            ),
            ElevatedButton(
              onPressed: () {
                final discText = discCtrl.text.trim();
                Navigator.of(ctx).pop();
                ref.read(posControllerProvider.notifier).addProductToCart(
                      prod,
                      quantity: qtyCtrl.text.trim(),
                      uomCode: selectedUom,
                      batchId: selectedBatchId,
                      lineDiscount: discText.isEmpty ? null : discText,
                    );
              },
              child: const Text('Add to Cart'),
            ),
          ],
        ),
      ),
    );
    qtyCtrl.dispose();
    discCtrl.dispose();
  }

  Future<void> _submitCheckout() async {
    final pos = ref.read(posControllerProvider);
    final summary = pos.summary;
    if (summary == null) return;

    final tendered = _tenderedCtrl.text.trim().isEmpty
        ? summary.grandTotal
        : _tenderedCtrl.text.trim();

    final res = await ref
        .read(posControllerProvider.notifier)
        .completeCheckout(tenderedAmount: tendered);
    if (res != null && mounted) {
      _tenderedCtrl.clear();
      await ReceiptModal.show(context, res);
    }
  }

  @override
  Widget build(BuildContext context) {
    final pos = ref.watch(posControllerProvider);
    final auth = ref.watch(authControllerProvider);
    final shiftState = ref.watch(shiftControllerProvider);
    final nx = context.nx;
    final isWide = MediaQuery.of(context).size.width >= 760;

    return Focus(
      autofocus: true,
      onKeyEvent: _handleHidKeyEvent,
      child: Column(
        children: [
          // Top POS Shift & Barcode Header Bar
          Container(
            padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 10),
            decoration: BoxDecoration(
              color: nx.surfaceCard,
              border: Border(bottom: BorderSide(color: nx.borderSubtle)),
            ),
            child: Row(
              children: [
                ActionChip(
                  avatar: Icon(
                    shiftState.activeShift != null
                        ? Icons.lock_open
                        : Icons.lock_outline,
                    size: 16,
                    color: shiftState.activeShift != null
                        ? nx.statusSuccess
                        : nx.statusWarning,
                  ),
                  label: Text(
                    shiftState.activeShift != null
                        ? 'Shift OPEN (${shiftState.activeShift!.expectedClosingCash})'
                        : 'No Open Shift',
                  ),
                  onPressed: () => showModalBottomSheet<void>(
                    context: context,
                    isScrollControlled: true,
                    builder: (_) => const ShiftManagementSheet(),
                  ),
                ),
                const Spacer(),
                if (pos.lastScanMessage != null)
                  Flexible(
                    child: Padding(
                      padding: const EdgeInsets.only(right: 8),
                      child: Text(
                        pos.lastScanMessage!,
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                        style: TextStyle(
                          fontSize: 12,
                          color: nx.statusSuccess,
                          fontWeight: FontWeight.w600,
                        ),
                      ),
                    ),
                  ),
                ElevatedButton.icon(
                  onPressed: _openScanner,
                  icon: const Icon(Icons.qr_code_scanner, size: 18),
                  label: const Text('Scan'),
                ),
              ],
            ),
          ),
          if (pos.errorMessage != null)
            Container(
              width: double.infinity,
              padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 8),
              color: nx.statusDanger.withValues(alpha: 0.1),
              child: Text(
                pos.errorMessage!,
                style: TextStyle(color: nx.statusDanger, fontSize: 12.5),
              ),
            ),
          if (!isWide)
            Padding(
              padding: const EdgeInsets.fromLTRB(12, 8, 12, 0),
              child: SegmentedButton<int>(
                segments: [
                  const ButtonSegment(
                    value: 0,
                    icon: Icon(Icons.inventory_2_outlined),
                    label: Text('Catalog'),
                  ),
                  ButtonSegment(
                    value: 1,
                    icon: const Icon(Icons.shopping_cart_outlined),
                    label: Text(
                      'Cart (${pos.cartLines.length})',
                    ),
                  ),
                ],
                selected: {_mobileTabIndex},
                onSelectionChanged: (s) =>
                    setState(() => _mobileTabIndex = s.first),
              ),
            ),
          Expanded(
            child: isWide
                ? Row(
                    children: [
                      Expanded(
                        flex: 6,
                        child: _CatalogPane(
                          searchCtrl: _searchCtrl,
                          pos: pos,
                          currencyCode:
                              auth.selectedTenant?.baseCurrency ?? 'USD',
                          onSearch: (q) => ref
                              .read(posControllerProvider.notifier)
                              .searchCatalog(q),
                          onQuickAdd: (p) => ref
                              .read(posControllerProvider.notifier)
                              .addProductToCart(p),
                          onConfigureAdd: _showProductConfigureDialog,
                        ),
                      ),
                      VerticalDivider(width: 1, color: nx.borderSubtle),
                      Expanded(
                        flex: 5,
                        child: _CartCheckoutPane(
                          pos: pos,
                          isOffline: auth.isOfflineSession,
                          tenderedCtrl: _tenderedCtrl,
                          onCheckout: _submitCheckout,
                        ),
                      ),
                    ],
                  )
                : (_mobileTabIndex == 0
                    ? _CatalogPane(
                        searchCtrl: _searchCtrl,
                        pos: pos,
                        currencyCode:
                            auth.selectedTenant?.baseCurrency ?? 'USD',
                        onSearch: (q) => ref
                            .read(posControllerProvider.notifier)
                            .searchCatalog(q),
                        onQuickAdd: (p) => ref
                            .read(posControllerProvider.notifier)
                            .addProductToCart(p),
                        onConfigureAdd: _showProductConfigureDialog,
                      )
                    : _CartCheckoutPane(
                        pos: pos,
                        isOffline: auth.isOfflineSession,
                        tenderedCtrl: _tenderedCtrl,
                        onCheckout: _submitCheckout,
                      )),
          ),
        ],
      ),
    );
  }
}

class _CatalogPane extends StatelessWidget {
  const _CatalogPane({
    required this.searchCtrl,
    required this.pos,
    required this.currencyCode,
    required this.onSearch,
    required this.onQuickAdd,
    required this.onConfigureAdd,
  });

  final TextEditingController searchCtrl;
  final PosState pos;
  final String currencyCode;
  final void Function(String q) onSearch;
  final void Function(OfflineProductRecord p) onQuickAdd;
  final void Function(OfflineProductRecord p) onConfigureAdd;

  @override
  Widget build(BuildContext context) {
    final nx = context.nx;
    return Column(
      children: [
        Padding(
          padding: const EdgeInsets.all(12),
          child: TextField(
            controller: searchCtrl,
            onChanged: onSearch,
            decoration: InputDecoration(
              hintText: 'Search SKU, product name, or barcode...',
              prefixIcon: const Icon(Icons.search),
              suffixIcon: searchCtrl.text.isNotEmpty
                  ? IconButton(
                      onPressed: () {
                        searchCtrl.clear();
                        onSearch('');
                      },
                      icon: const Icon(Icons.clear),
                    )
                  : null,
            ),
          ),
        ),
        Expanded(
          child: pos.products.isEmpty
              ? Center(
                  child: Text(
                    'No matching products in offline catalog snapshot.\nRun Sync Center pull if catalog is empty.',
                    textAlign: TextAlign.center,
                    style: TextStyle(color: nx.textSecondary),
                  ),
                )
              : ListView.separated(
                  padding: const EdgeInsets.fromLTRB(12, 0, 12, 16),
                  itemCount: pos.products.length,
                  separatorBuilder: (_, __) => const SizedBox(height: 8),
                  itemBuilder: (context, idx) {
                    final prod = pos.products[idx];
                    return Card(
                      child: ListTile(
                        onTap: () => onQuickAdd(prod),
                        title: Text(
                          prod.name,
                          style: TextStyle(
                            fontWeight: FontWeight.w600,
                            color: nx.textPrimary,
                          ),
                        ),
                        subtitle: Text(
                          'SKU: ${prod.sku} • Stock: ${prod.availableQty} ${prod.baseUom}',
                          style: TextStyle(
                            fontSize: 12,
                            color: nx.textSecondary,
                          ),
                        ),
                        trailing: Row(
                          mainAxisSize: MainAxisSize.min,
                          children: [
                            Text(
                              '$currencyCode ${prod.effectivePrice}',
                              style: TextStyle(
                                fontWeight: FontWeight.w700,
                                color: nx.accentPrimary,
                              ),
                            ),
                            IconButton(
                              tooltip: 'UoM / Decimal Qty / Batch',
                              onPressed: () => onConfigureAdd(prod),
                              icon: const Icon(Icons.tune),
                            ),
                          ],
                        ),
                      ),
                    );
                  },
                ),
        ),
      ],
    );
  }
}

class _CartCheckoutPane extends ConsumerWidget {
  const _CartCheckoutPane({
    required this.pos,
    required this.isOffline,
    required this.tenderedCtrl,
    required this.onCheckout,
  });

  final PosState pos;
  final bool isOffline;
  final TextEditingController tenderedCtrl;
  final VoidCallback onCheckout;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final nx = context.nx;
    final summary = pos.summary;
    final controller = ref.read(posControllerProvider.notifier);

    return Column(
      children: [
        Expanded(
          child: pos.cartLines.isEmpty
              ? Center(
                  child: Text(
                    'Cart is empty. Tap or scan items to sell.',
                    style: TextStyle(color: nx.textSecondary),
                  ),
                )
              : ListView.separated(
                  padding: const EdgeInsets.all(12),
                  itemCount: pos.cartLines.length,
                  separatorBuilder: (_, __) => const SizedBox(height: 8),
                  itemBuilder: (context, idx) {
                    final input = pos.cartLines[idx];
                    final computed = summary != null && idx < summary.lines.length
                        ? summary.lines[idx]
                        : null;
                    return Card(
                      child: ListTile(
                        title: Text(
                          (computed?['productName'] as String?) ??
                              input.productId,
                          style: const TextStyle(fontWeight: FontWeight.w600),
                        ),
                        subtitle: Text(
                          '${input.quantity} ${input.uomCode ?? ''}${computed?['batchNumber'] != null ? ' • Batch ${computed!['batchNumber']}' : ''}',
                        ),
                        trailing: Row(
                          mainAxisSize: MainAxisSize.min,
                          children: [
                            if (computed != null)
                              Text(
                                '${summary!.currencyCode} ${computed['lineTotal']}',
                                style: const TextStyle(
                                  fontWeight: FontWeight.w700,
                                ),
                              ),
                            IconButton(
                              onPressed: () => controller.removeLine(idx),
                              icon: Icon(
                                Icons.delete_outline,
                                color: nx.statusDanger,
                              ),
                            ),
                          ],
                        ),
                      ),
                    );
                  },
                ),
        ),
        if (summary != null)
          Container(
            padding: const EdgeInsets.all(14),
            decoration: BoxDecoration(
              color: nx.surfaceCard,
              border: Border(top: BorderSide(color: nx.borderSubtle)),
            ),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                Row(
                  mainAxisAlignment: MainAxisAlignment.spaceBetween,
                  children: [
                    Text('Subtotal', style: TextStyle(color: nx.textSecondary)),
                    Text('${summary.currencyCode} ${summary.subtotalAmount}'),
                  ],
                ),
                Row(
                  mainAxisAlignment: MainAxisAlignment.spaceBetween,
                  children: [
                    Text('Tax', style: TextStyle(color: nx.textSecondary)),
                    Text('${summary.currencyCode} ${summary.taxAmount}'),
                  ],
                ),
                const SizedBox(height: 4),
                Row(
                  mainAxisAlignment: MainAxisAlignment.spaceBetween,
                  children: [
                    Text(
                      'Grand Total',
                      style: TextStyle(
                        fontSize: 16,
                        fontWeight: FontWeight.w700,
                        color: nx.textPrimary,
                      ),
                    ),
                    Text(
                      '${summary.currencyCode} ${summary.grandTotal}',
                      style: TextStyle(
                        fontSize: 18,
                        fontWeight: FontWeight.w800,
                        color: nx.accentPrimary,
                      ),
                    ),
                  ],
                ),
                const SizedBox(height: 10),
                Wrap(
                  spacing: 8,
                  children: [
                    ChoiceChip(
                      label: const Text('CASH'),
                      selected: pos.paymentMethod == 'CASH',
                      onSelected: (_) => controller.setPaymentMethod('CASH'),
                    ),
                    ChoiceChip(
                      label: Text(
                        isOffline ? 'CARD (ONLINE_ONLY)' : 'CARD',
                      ),
                      selected: pos.paymentMethod == 'CARD',
                      onSelected: isOffline
                          ? null
                          : (_) => controller.setPaymentMethod('CARD'),
                    ),
                    ChoiceChip(
                      label: Text(
                        isOffline ? 'CREDIT (ONLINE_ONLY)' : 'CREDIT',
                      ),
                      selected: pos.paymentMethod == 'CREDIT',
                      onSelected: isOffline
                          ? null
                          : (_) => controller.setPaymentMethod('CREDIT'),
                    ),
                  ],
                ),
                const SizedBox(height: 10),
                TextField(
                  controller: tenderedCtrl,
                  keyboardType:
                      const TextInputType.numberWithOptions(decimal: true),
                  decoration: InputDecoration(
                    labelText:
                        'Cash Tendered (default exact ${summary.grandTotal})',
                  ),
                ),
                const SizedBox(height: 10),
                Row(
                  children: [
                    OutlinedButton(
                      onPressed: controller.clearCart,
                      child: const Text('Clear'),
                    ),
                    const SizedBox(width: 10),
                    Expanded(
                      child: ElevatedButton.icon(
                        key: const Key('pos_complete_checkout_button'),
                        onPressed: pos.isBusy ? null : onCheckout,
                        icon: const Icon(Icons.check_circle_outline),
                        label: Text(
                          pos.isBusy
                              ? 'Recording...'
                              : 'Complete ${pos.paymentMethod} Sale',
                        ),
                      ),
                    ),
                  ],
                ),
              ],
            ),
          ),
      ],
    );
  }
}
