import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../app/theme/nexstock_tokens.dart';
import '../../auth/application/auth_controller.dart';
import '../application/shift_controller.dart';

class ShiftManagementSheet extends ConsumerStatefulWidget {
  const ShiftManagementSheet({super.key});

  @override
  ConsumerState<ShiftManagementSheet> createState() =>
      _ShiftManagementSheetState();
}

class _ShiftManagementSheetState extends ConsumerState<ShiftManagementSheet> {
  final _floatCtrl = TextEditingController(text: '100.00');
  final _countedCtrl = TextEditingController();
  final _adjAmountCtrl = TextEditingController();
  final _adjReasonCtrl = TextEditingController();
  final _notesCtrl = TextEditingController();
  String _adjType = 'CASH_IN';

  @override
  void initState() {
    super.initState();
    Future.microtask(() => ref.read(shiftControllerProvider.notifier).refresh());
  }

  @override
  void dispose() {
    _floatCtrl.dispose();
    _countedCtrl.dispose();
    _adjAmountCtrl.dispose();
    _adjReasonCtrl.dispose();
    _notesCtrl.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final shiftState = ref.watch(shiftControllerProvider);
    final auth = ref.watch(authControllerProvider);
    final nx = context.nx;
    final shift = shiftState.activeShift;
    final registerId = auth.selectedRegisterId;

    return DraggableScrollableSheet(
      initialChildSize: 0.78,
      maxChildSize: 0.94,
      minChildSize: 0.45,
      expand: false,
      builder: (context, scrollCtrl) => Container(
        decoration: BoxDecoration(
          color: nx.surfaceCard,
          borderRadius: const BorderRadius.vertical(top: Radius.circular(18)),
        ),
        child: ListView(
          controller: scrollCtrl,
          padding: const EdgeInsets.all(20),
          children: [
            Row(
              mainAxisAlignment: MainAxisAlignment.spaceBetween,
              children: [
                Text(
                  'Cashier Shift & Till',
                  style: TextStyle(
                    fontSize: 18,
                    fontWeight: FontWeight.w700,
                    color: nx.textPrimary,
                  ),
                ),
                IconButton(
                  onPressed: () => Navigator.of(context).pop(),
                  icon: const Icon(Icons.close),
                ),
              ],
            ),
            if (shiftState.errorMessage != null) ...[
              const SizedBox(height: 8),
              Container(
                padding: const EdgeInsets.all(12),
                decoration: BoxDecoration(
                  color: nx.statusDanger.withValues(alpha: 0.1),
                  borderRadius: BorderRadius.circular(8),
                ),
                child: Text(
                  shiftState.errorMessage!,
                  style: TextStyle(color: nx.statusDanger),
                ),
              ),
            ],
            const SizedBox(height: 12),
            if (shift == null) ...[
              Text(
                'No open shift on this register. Enter opening cash float to begin.',
                style: TextStyle(color: nx.textSecondary),
              ),
              const SizedBox(height: 12),
              TextField(
                controller: _floatCtrl,
                keyboardType:
                    const TextInputType.numberWithOptions(decimal: true),
                decoration: InputDecoration(
                  labelText:
                      'Opening Cash Float (${auth.selectedTenant?.baseCurrency ?? 'USD'})',
                ),
              ),
              const SizedBox(height: 12),
              TextField(
                controller: _notesCtrl,
                decoration:
                    const InputDecoration(labelText: 'Opening Notes (optional)'),
              ),
              const SizedBox(height: 16),
              ElevatedButton.icon(
                onPressed: shiftState.isBusy || registerId == null
                    ? null
                    : () async {
                        final ok = await ref
                            .read(shiftControllerProvider.notifier)
                            .openShift(
                              registerId: registerId,
                              openingCashFloat: _floatCtrl.text,
                              notes: _notesCtrl.text,
                            );
                        if (ok && context.mounted) {
                          ScaffoldMessenger.of(context).showSnackBar(
                            const SnackBar(content: Text('Shift opened.')),
                          );
                        }
                      },
                icon: const Icon(Icons.lock_open),
                label: const Text('Open Cashier Shift'),
              ),
            ] else ...[
              Card(
                color: nx.surfaceSubtle,
                child: Padding(
                  padding: const EdgeInsets.all(14),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        'Active Shift • OPEN',
                        style: TextStyle(
                          fontWeight: FontWeight.w700,
                          color: nx.statusSuccess,
                        ),
                      ),
                      const SizedBox(height: 6),
                      Text(
                        'Opening Float: ${shift.currencyCode} ${shift.openingCashFloat}',
                        style: TextStyle(color: nx.textPrimary),
                      ),
                      Text(
                        'Expected Till Cash: ${shift.currencyCode} ${shift.expectedClosingCash}',
                        style: TextStyle(
                          fontWeight: FontWeight.w700,
                          color: nx.textPrimary,
                        ),
                      ),
                      Text(
                        'Opened at: ${shift.openedAt}',
                        style: TextStyle(fontSize: 12, color: nx.textMuted),
                      ),
                    ],
                  ),
                ),
              ),
              const SizedBox(height: 16),
              Text(
                'Cash Drawer Adjustment',
                style: TextStyle(
                  fontWeight: FontWeight.w700,
                  color: nx.textPrimary,
                ),
              ),
              const SizedBox(height: 8),
              DropdownButtonFormField<String>(
                initialValue: _adjType,
                decoration: const InputDecoration(labelText: 'Adjustment Type'),
                items: const [
                  DropdownMenuItem(value: 'CASH_IN', child: Text('Cash In')),
                  DropdownMenuItem(value: 'CASH_OUT', child: Text('Cash Out')),
                  DropdownMenuItem(
                    value: 'CASH_REFUND',
                    child: Text('Cash Refund'),
                  ),
                ],
                onChanged: (v) => setState(() => _adjType = v ?? 'CASH_IN'),
              ),
              const SizedBox(height: 10),
              TextField(
                controller: _adjAmountCtrl,
                keyboardType:
                    const TextInputType.numberWithOptions(decimal: true),
                decoration: const InputDecoration(labelText: 'Amount'),
              ),
              const SizedBox(height: 10),
              TextField(
                controller: _adjReasonCtrl,
                decoration: const InputDecoration(labelText: 'Reason'),
              ),
              const SizedBox(height: 10),
              OutlinedButton(
                onPressed: shiftState.isBusy
                    ? null
                    : () async {
                        final ok = await ref
                            .read(shiftControllerProvider.notifier)
                            .recordCashAdjustment(
                              type: _adjType,
                              amount: _adjAmountCtrl.text,
                              reason: _adjReasonCtrl.text,
                            );
                        if (ok && context.mounted) {
                          _adjAmountCtrl.clear();
                          _adjReasonCtrl.clear();
                          ScaffoldMessenger.of(context).showSnackBar(
                            const SnackBar(
                              content: Text('Cash adjustment recorded.'),
                            ),
                          );
                        }
                      },
                child: const Text('Record Adjustment'),
              ),
              const Divider(height: 28),
              Text(
                'Close Shift',
                style: TextStyle(
                  fontWeight: FontWeight.w700,
                  color: nx.textPrimary,
                ),
              ),
              const SizedBox(height: 8),
              TextField(
                controller: _countedCtrl,
                keyboardType:
                    const TextInputType.numberWithOptions(decimal: true),
                decoration: InputDecoration(
                  labelText: 'Counted Closing Cash (${shift.currencyCode})',
                ),
              ),
              const SizedBox(height: 10),
              TextField(
                controller: _notesCtrl,
                decoration:
                    const InputDecoration(labelText: 'Closing Notes (optional)'),
              ),
              const SizedBox(height: 12),
              ElevatedButton.icon(
                style: ElevatedButton.styleFrom(
                  backgroundColor: nx.statusWarning,
                  foregroundColor: Colors.white,
                ),
                onPressed: shiftState.isBusy
                    ? null
                    : () async {
                        final ok = await ref
                            .read(shiftControllerProvider.notifier)
                            .closeShift(
                              countedClosingCash: _countedCtrl.text,
                              notes: _notesCtrl.text,
                            );
                        if (ok && context.mounted) {
                          Navigator.of(context).pop();
                          ScaffoldMessenger.of(context).showSnackBar(
                            const SnackBar(content: Text('Shift closed.')),
                          );
                        }
                      },
                icon: const Icon(Icons.lock_outline),
                label: const Text('Close Shift'),
              ),
            ],
          ],
        ),
      ),
    );
  }
}
