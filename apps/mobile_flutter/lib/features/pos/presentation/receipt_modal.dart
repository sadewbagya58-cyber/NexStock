import 'package:flutter/material.dart';

import '../../../app/theme/nexstock_tokens.dart';
import '../domain/offline_pos_engine.dart';

class ReceiptModal extends StatelessWidget {
  const ReceiptModal({
    super.key,
    required this.receipt,
  });

  final CompletedOfflineSaleResult receipt;

  static Future<void> show(
    BuildContext context,
    CompletedOfflineSaleResult receipt,
  ) =>
      showDialog<void>(
        context: context,
        builder: (_) => ReceiptModal(receipt: receipt),
      );

  @override
  Widget build(BuildContext context) {
    final nx = context.nx;
    final shopName = receipt.branchMeta['shopDisplayName'] ??
        receipt.branchMeta['branchName'] ??
        'NexStock POS';
    final branchAddr = receipt.branchMeta['branchAddress'];
    final branchPhone = receipt.branchMeta['branchPhone'];
    final isSynced = receipt.syncState == 'SERVER_CONFIRMED';

    return AlertDialog(
      titlePadding: const EdgeInsets.fromLTRB(20, 16, 12, 8),
      title: Row(
        children: [
          const Expanded(child: Text('POS Receipt')),
          Container(
            padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
            decoration: BoxDecoration(
              color: (isSynced ? nx.statusSuccess : nx.statusWarning)
                  .withValues(alpha: 0.14),
              borderRadius: BorderRadius.circular(999),
            ),
            child: Text(
              receipt.syncState,
              style: TextStyle(
                fontSize: 11,
                fontWeight: FontWeight.w700,
                color: isSynced ? nx.statusSuccess : nx.statusWarning,
              ),
            ),
          ),
        ],
      ),
      content: ConstrainedBox(
        constraints: const BoxConstraints(maxWidth: 360),
        child: SingleChildScrollView(
          child: Container(
            padding: const EdgeInsets.all(14),
            decoration: BoxDecoration(
              color: nx.surfaceSubtle,
              borderRadius: BorderRadius.circular(8),
              border: Border.all(color: nx.borderSubtle),
            ),
            child: DefaultTextStyle(
              style: TextStyle(
                fontFamily: 'monospace',
                fontSize: 12,
                color: nx.textPrimary,
              ),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  Text(
                    shopName.toUpperCase(),
                    textAlign: TextAlign.center,
                    style: const TextStyle(
                      fontWeight: FontWeight.w700,
                      fontSize: 14,
                    ),
                  ),
                  if (receipt.branchMeta['branchName'] != null)
                    Text(
                      receipt.branchMeta['branchName']!,
                      textAlign: TextAlign.center,
                    ),
                  if (branchAddr != null && branchAddr.isNotEmpty)
                    Text(branchAddr, textAlign: TextAlign.center),
                  if (branchPhone != null && branchPhone.isNotEmpty)
                    Text('Tel: $branchPhone', textAlign: TextAlign.center),
                  const Divider(height: 18),
                  Text('Receipt: ${receipt.invoiceNumber}'),
                  Text('Issued: ${receipt.issuedAt}'),
                  Text('Outbox Seq: #${receipt.localSeq}'),
                  const Divider(height: 18),
                  ...receipt.lines.map(
                    (line) => Padding(
                      padding: const EdgeInsets.only(bottom: 6),
                      child: Row(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Expanded(
                            child: Column(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                Text(
                                  line['productName'] as String? ?? 'Item',
                                  style: const TextStyle(
                                    fontWeight: FontWeight.w700,
                                  ),
                                ),
                                Text(
                                  '${line['enteredQuantity']} ${line['uomCode']} x ${line['unitPrice']}${line['batchNumber'] != null ? ' (${line['batchNumber']})' : ''}',
                                  style: TextStyle(
                                    fontSize: 11,
                                    color: nx.textSecondary,
                                  ),
                                ),
                              ],
                            ),
                          ),
                          Text('${line['lineTotal']}'),
                        ],
                      ),
                    ),
                  ),
                  const Divider(height: 18),
                  _ReceiptRow('Subtotal', '${receipt.currencyCode} ${receipt.subtotalAmount}'),
                  if (receipt.discountAmount != '0.0000' &&
                      receipt.discountAmount != '0.00')
                    _ReceiptRow(
                      'Discount',
                      '-${receipt.currencyCode} ${receipt.discountAmount}',
                    ),
                  _ReceiptRow('Tax', '${receipt.currencyCode} ${receipt.taxAmount}'),
                  const SizedBox(height: 4),
                  _ReceiptRow(
                    'TOTAL',
                    '${receipt.currencyCode} ${receipt.grandTotal}',
                    bold: true,
                  ),
                  _ReceiptRow(
                    'Cash Tendered',
                    '${receipt.currencyCode} ${receipt.tenderedAmount}',
                  ),
                  _ReceiptRow(
                    'Change Due',
                    '${receipt.currencyCode} ${receipt.changeGiven}',
                    bold: true,
                  ),
                ],
              ),
            ),
          ),
        ),
      ),
      actions: [
        ElevatedButton(
          onPressed: () => Navigator.of(context).pop(),
          child: const Text('Done'),
        ),
      ],
    );
  }
}

class _ReceiptRow extends StatelessWidget {
  const _ReceiptRow(this.label, this.value, {this.bold = false});
  final String label;
  final String value;
  final bool bold;

  @override
  Widget build(BuildContext context) {
    final weight = bold ? FontWeight.w700 : FontWeight.w400;
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 1.5),
      child: Row(
        mainAxisAlignment: MainAxisAlignment.spaceBetween,
        children: [
          Text(label, style: TextStyle(fontWeight: weight)),
          Text(value, style: TextStyle(fontWeight: weight)),
        ],
      ),
    );
  }
}
