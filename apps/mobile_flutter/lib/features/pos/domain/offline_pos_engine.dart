import 'package:uuid/uuid.dart';

import '../../../core/math/fixed_point.dart';
import '../../../core/math/tax_uom.dart';
import '../../../core/rbac/permissions.dart';
import '../../sync/data/offline_storage_dao.dart';

class CartLineInput {
  const CartLineInput({
    required this.productId,
    required this.quantity,
    this.uomCode,
    this.batchId,
    this.serialId,
    this.stockIntakeLotId,
    this.intakeCode,
    this.scannedBarcode,
    this.lineDiscount,
    this.overrideSellingPrice,
    this.entrySource = 'MANUAL',
  });

  final String productId;
  final String quantity;
  final String? uomCode;
  final String? batchId;
  final String? serialId;
  final String? stockIntakeLotId;
  final String? intakeCode;
  final String? scannedBarcode;
  final String? lineDiscount;
  final String? overrideSellingPrice;
  final String entrySource;

  Map<String, dynamic> toJson() => {
        'productId': productId,
        'quantity': quantity,
        if (uomCode != null) 'uomCode': uomCode,
        if (batchId != null) 'batchId': batchId,
        if (serialId != null) 'serialId': serialId,
        if (stockIntakeLotId != null) 'stockIntakeLotId': stockIntakeLotId,
        if (intakeCode != null) 'intakeCode': intakeCode,
        if (scannedBarcode != null) 'scannedBarcode': scannedBarcode,
        if (lineDiscount != null) 'lineDiscount': lineDiscount,
        if (overrideSellingPrice != null)
          'overrideSellingPrice': overrideSellingPrice,
        'entrySource': entrySource,
      };
}

class ComputedCartSummary {
  const ComputedCartSummary({
    required this.currencyCode,
    required this.subtotalAmount,
    required this.discountAmount,
    required this.taxAmount,
    required this.grandTotal,
    required this.lines,
  });

  final String currencyCode;
  final String subtotalAmount;
  final String discountAmount;
  final String taxAmount;
  final String grandTotal;
  final List<Map<String, dynamic>> lines;
}

class CompletedOfflineSaleResult {
  const CompletedOfflineSaleResult({
    required this.invoiceId,
    required this.invoiceNumber,
    required this.outboxCommandId,
    required this.localSeq,
    required this.currencyCode,
    required this.subtotalAmount,
    required this.discountAmount,
    required this.taxAmount,
    required this.grandTotal,
    required this.tenderedAmount,
    required this.changeGiven,
    required this.syncState,
    required this.issuedAt,
    required this.lines,
    required this.branchMeta,
  });

  final String invoiceId;
  final String invoiceNumber;
  final String outboxCommandId;
  final int localSeq;
  final String currencyCode;
  final String subtotalAmount;
  final String discountAmount;
  final String taxAmount;
  final String grandTotal;
  final String tenderedAmount;
  final String changeGiven;
  final String syncState;
  final String issuedAt;
  final List<Map<String, dynamic>> lines;
  final Map<String, String?> branchMeta;
}

class OfflinePosEngine {
  OfflinePosEngine(this.dao);

  final OfflineStorageDao dao;
  static const _uuid = Uuid();

  Future<ComputedCartSummary> calculateCart({
    required String tenantId,
    required String branchId,
    required String warehouseId,
    required String currencyCode,
    required List<CartLineInput> lines,
    required bool isOnline,
  }) async {
    final devCtx = await dao.getDeviceContext();
    final secState = await dao.getDeviceSecurityState(tenantId);
    assertOfflineSecurityAndCapability(
      operation: OfflineOperationKey.posCartManage,
      isOnline: isOnline,
      deviceContext: devCtx,
      tenantId: tenantId,
      branchId: branchId,
      requiredPermission: 'pos:sale:create',
      deviceSecurityStatus: secState?['status'] as String?,
    );

    var subtotal = DecimalMoney.zero(currencyCode);
    var totalDiscount = DecimalMoney.zero(currencyCode);
    var totalTax = DecimalMoney.zero(currencyCode);
    var grandTotal = DecimalMoney.zero(currencyCode);
    final computedLines = <Map<String, dynamic>>[];

    for (var i = 0; i < lines.length; i++) {
      final lineInput = lines[i];
      final prod = await dao.getProductById(
        tenantId: tenantId,
        branchId: branchId,
        warehouseId: warehouseId,
        productId: lineInput.productId,
      );
      if (prod == null) {
        throw OfflineCapabilityException(
          'OFFLINE_PRODUCT_NOT_FOUND',
          'Product "${lineInput.productId}" is not available in local offline catalog.',
          404,
        );
      }

      final enteredQty = DecimalQuantity.fromDecimalString(lineInput.quantity);
      if (!enteredQty.isPositive) {
        throw OfflineCapabilityException(
          'OFFLINE_INVALID_QUANTITY',
          'Quantity must be greater than zero for "${prod.name}".',
          400,
        );
      }

      final uomCode = (lineInput.uomCode ?? prod.baseUom).toUpperCase();
      var convFactor = DecimalQuantity.fromInteger(1);
      String? explicitPackagePrice;
      if (uomCode != prod.baseUom.toUpperCase()) {
        final convs = await dao.getProductUnitConversions(
          tenantId: tenantId,
          productId: prod.id,
        );
        final matchingConvs =
            convs.where((c) => c.uomCode.toUpperCase() == uomCode);
        final matchConv = matchingConvs.isEmpty ? null : matchingConvs.first;
        if (matchConv == null) {
          throw OfflineCapabilityException(
            'OFFLINE_INVALID_UOM',
            'Unit "$uomCode" is not configured for "${prod.name}".',
            400,
          );
        }
        convFactor =
            DecimalQuantity.fromDecimalString(matchConv.conversionFactorToBase);
        explicitPackagePrice = matchConv.sellingPrice;
      }

      final baseQty = uomCode == prod.baseUom.toUpperCase()
          ? enteredQty
          : enteredQty.convertUsingFactor(convFactor.toDecimalString());

      // FEFO / FIFO Batch Allocation & Batch Pricing
      String? selectedBatchId = lineInput.batchId;
      String? selectedBatchNumber;
      var resolvedUnitPriceStr = prod.effectivePrice;
      var resolvedUnitCostStr = prod.purchaseCost;

      final batches = await dao.listBatchesForProduct(
        tenantId: tenantId,
        warehouseId: warehouseId,
        productId: prod.id,
      );
      if (batches.isNotEmpty || selectedBatchId != null) {
        final todayIso = DateTime.now().toUtc().toIso8601String().substring(0, 10);
        final eligible = batches.where((b) {
          if (b.status != 'ACTIVE') return false;
          if (b.expiryDate != null && b.expiryDate!.compareTo(todayIso) < 0) {
            return false;
          }
          return DecimalQuantity.fromDecimalString(b.availableQuantity).isPositive;
        }).toList()
          ..sort((a, b) {
            if (prod.allocationPolicy == 'FIFO') {
              return a.receivedDate.compareTo(b.receivedDate);
            }
            final ea = a.expiryDate ?? '9999-12-31';
            final eb = b.expiryDate ?? '9999-12-31';
            final cmp = ea.compareTo(eb);
            return cmp != 0 ? cmp : a.receivedDate.compareTo(b.receivedDate);
          });

        final selectedMatches = selectedBatchId != null
            ? batches.where((b) => b.batchId == selectedBatchId)
            : eligible;
        final chosen =
            selectedMatches.isEmpty ? null : selectedMatches.first;

        if (selectedBatchId != null && chosen == null) {
          throw OfflineCapabilityException(
            'OFFLINE_BATCH_UNAVAILABLE',
            'Selected batch not found in offline cache for "${prod.name}".',
            422,
          );
        }
        if (chosen != null) {
          if (chosen.expiryDate != null &&
              chosen.expiryDate!.compareTo(todayIso) < 0) {
            throw OfflineCapabilityException(
              'OFFLINE_BATCH_EXPIRED',
              'Batch "${chosen.batchNumber}" for "${prod.name}" is expired (${chosen.expiryDate}).',
              422,
            );
          }
          selectedBatchId = chosen.batchId;
          selectedBatchNumber = chosen.batchNumber;
          resolvedUnitCostStr = chosen.unitCost;
          if (chosen.batchPricingMode == 'EXPLICIT' &&
              chosen.sellingPrice != null) {
            resolvedUnitPriceStr = chosen.sellingPrice!;
          }
        }
      }

      var isPricePerSellingUom = false;
      if (lineInput.overrideSellingPrice != null) {
        resolvedUnitPriceStr = lineInput.overrideSellingPrice!;
        isPricePerSellingUom = uomCode != prod.baseUom.toUpperCase();
      } else if (explicitPackagePrice != null) {
        resolvedUnitPriceStr = explicitPackagePrice;
        isPricePerSellingUom = true;
      }

      final unitPrice =
          DecimalMoney.fromDecimalString(resolvedUnitPriceStr, currencyCode);
      final lineDisc = lineInput.lineDiscount != null
          ? DecimalMoney.fromDecimalString(lineInput.lineDiscount!, currencyCode)
          : DecimalMoney.zero(currencyCode);

      if (prod.minSellingPrice != null) {
        final minPrice =
            DecimalMoney.fromDecimalString(prod.minSellingPrice!, currencyCode);
        final effectiveMin = isPricePerSellingUom
            ? minPrice.multiplyByQuantity(convFactor)
            : minPrice;
        if (unitPrice.compareTo(effectiveMin) < 0) {
          throw OfflineCapabilityException(
            'OFFLINE_PRICE_BELOW_MIN',
            'Unit price for "${prod.name}" cannot be below minimum (${effectiveMin.toDecimalString()}).',
            422,
          );
        }
      }

      final rawTaxRates = prod.taxGroupId != null
          ? await dao.getTaxRatesForGroup(
              tenantId: tenantId,
              taxGroupId: prod.taxGroupId!,
            )
          : const <OfflineTaxRateRecord>[];

      final taxRules = rawTaxRates
          .map(
            (tr) => TaxRuleInput(
              taxRateId: tr.id,
              name: tr.name,
              ratePercentage: tr.ratePercentage,
              isCompound: tr.isCompound,
            ),
          )
          .toList();

      final lineCalc = calculateLinePricingAndTax(
        unitPrice: unitPrice,
        quantity: isPricePerSellingUom ? enteredQty : baseQty,
        lineDiscount: lineDisc,
        isTaxInclusive: false,
        taxRules: taxRules,
      );

      // Pure BigInt discount ceiling enforcement (zero float math!)
      if (prod.maxDiscountPct != null && lineCalc.grossLineAmount.isPositive) {
        final maxPctScaled = parseDecimalStringToScaledBigInt(
          prod.maxDiscountPct!,
          percentageRateScale,
        );
        // Allow 0.01% rounding tolerance (100 scaled units in 4-decimal pct scale)
        final lhs = lineCalc.discountAmount.scaledUnits * oneHundredPercentScaled;
        final rhs = lineCalc.grossLineAmount.scaledUnits *
            (maxPctScaled + BigInt.from(100));
        if (lhs > rhs) {
          throw OfflineCapabilityException(
            'OFFLINE_DISCOUNT_EXCEEDS_MAX',
            'Discount exceeds maximum allowed (${prod.maxDiscountPct}%) for "${prod.name}".',
            422,
          );
        }
      }

      subtotal = subtotal.add(lineCalc.grossLineAmount);
      totalDiscount = totalDiscount.add(lineCalc.discountAmount);
      totalTax = totalTax.add(lineCalc.totalTaxAmount);
      grandTotal = grandTotal.add(lineCalc.lineTotalWithTax);

      computedLines.add({
        'lineNumber': i + 1,
        'productId': prod.id,
        'sku': prod.sku,
        'productName': prod.name,
        'batchId': selectedBatchId,
        'batchNumber': selectedBatchNumber,
        'serialId': lineInput.serialId,
        'stockIntakeLotId': lineInput.stockIntakeLotId,
        'intakeCode': lineInput.intakeCode,
        'scannedBarcode': lineInput.scannedBarcode,
        'uomCode': uomCode,
        'enteredQty': enteredQty.toDecimalString(),
        'conversionFactorToBase': convFactor.toDecimalString(),
        'normalizedBaseQty': baseQty.toDecimalString(),
        'unitPrice': unitPrice.toDecimalString(),
        'unitCostSnapshot': resolvedUnitCostStr,
        'grossAmount': lineCalc.grossLineAmount.toDecimalString(),
        'discountAmount': lineCalc.discountAmount.toDecimalString(),
        'netTaxableAmount': lineCalc.netTaxableAmount.toDecimalString(),
        'taxAmount': lineCalc.totalTaxAmount.toDecimalString(),
        'lineTotal': lineCalc.lineTotalWithTax.toDecimalString(),
        'taxRulesApplied': lineCalc.taxes
            .map(
              (t) => {
                'taxRateId': t.taxRateId,
                'name': t.name,
                'ratePercentage': t.ratePercentage,
                'taxAmount': t.taxAmount.toDecimalString(),
              },
            )
            .toList(),
        'entrySource': lineInput.entrySource,
      });
    }

    return ComputedCartSummary(
      currencyCode: currencyCode,
      subtotalAmount: subtotal.toDecimalString(),
      discountAmount: totalDiscount.toDecimalString(),
      taxAmount: totalTax.toDecimalString(),
      grandTotal: grandTotal.toDecimalString(),
      lines: computedLines,
    );
  }

  Future<CompletedOfflineSaleResult> recordOfflineCashSale({
    required String tenantId,
    required String branchId,
    required String warehouseId,
    required String registerId,
    String? shiftId,
    String? customerId,
    String? customerName,
    required String currencyCode,
    required String paymentMethod,
    required String tenderedAmount,
    required List<CartLineInput> lines,
    required bool isOnline,
  }) async {
    final devCtx = await dao.getDeviceContext();
    final secState = await dao.getDeviceSecurityState(tenantId);

    if (paymentMethod.toUpperCase() != 'CASH') {
      assertOfflineSecurityAndCapability(
        operation: paymentMethod.toUpperCase().contains('CREDIT')
            ? OfflineOperationKey.posCreditCheckout
            : OfflineOperationKey.posCardGateway,
        isOnline: isOnline,
        deviceContext: devCtx,
        tenantId: tenantId,
        branchId: branchId,
        requiredPermission: 'pos:sale:create',
        deviceSecurityStatus: secState?['status'] as String?,
      );
      throw OfflineCapabilityException(
        'OFFLINE_ONLINE_ONLY_BLOCKED',
        '$paymentMethod payments require live online verification and cannot be completed offline.',
        422,
      );
    }

    assertOfflineSecurityAndCapability(
      operation: OfflineOperationKey.posCashCheckout,
      isOnline: isOnline,
      deviceContext: devCtx,
      tenantId: tenantId,
      branchId: branchId,
      requiredPermission: 'pos:sale:create',
      deviceSecurityStatus: secState?['status'] as String?,
    );
    final authorizedCtx = devCtx!;

    if (lines.isEmpty) {
      throw const OfflineCapabilityException(
        'POS_CART_EMPTY',
        'Cart cannot be empty.',
        422,
      );
    }

    final totals = await calculateCart(
      tenantId: tenantId,
      branchId: branchId,
      warehouseId: warehouseId,
      currencyCode: currencyCode,
      lines: lines,
      isOnline: isOnline,
    );

    final grandTotalMoney =
        DecimalMoney.fromDecimalString(totals.grandTotal, currencyCode);
    final tenderedMoney =
        DecimalMoney.fromDecimalString(tenderedAmount, currencyCode);
    if (tenderedMoney.compareTo(grandTotalMoney) < 0) {
      throw OfflineCapabilityException(
        'OFFLINE_INSUFFICIENT_CASH_TENDERED',
        'Tendered cash (${tenderedMoney.toDecimalString()}) cannot be less than grand total (${grandTotalMoney.toDecimalString()}).',
        422,
      );
    }

    final changeMoney = tenderedMoney.subtract(grandTotalMoney);
    final nowIso = DateTime.now().toUtc().toIso8601String();
    final invoiceId = _uuid.v7();
    final commandId = _uuid.v7();
    final invoiceNumber =
        'OFF-${invoiceId.replaceAll('-', '').substring(0, 10).toUpperCase()}';

    final outboxPayload = <String, dynamic>{
      'registerId': registerId,
      if (shiftId != null) 'shiftId': shiftId,
      if (customerId != null) 'customerId': customerId,
      if (customerName != null) 'customerName': customerName,
      'lines': totals.lines.map((l) {
        final disc = DecimalMoney.fromDecimalString(
          l['discountAmount'] as String,
          currencyCode,
        );
        return <String, dynamic>{
          'productId': l['productId'],
          if (l['batchId'] != null) 'batchId': l['batchId'],
          if (l['serialId'] != null) 'serialId': l['serialId'],
          if (l['stockIntakeLotId'] != null)
            'stockIntakeLotId': l['stockIntakeLotId'],
          if (l['scannedBarcode'] != null) 'scannedBarcode': l['scannedBarcode'],
          'quantity': l['enteredQty'],
          'uomCode': l['uomCode'],
          'entrySource': l['entrySource'],
          if (disc.isPositive) 'discountAmount': l['discountAmount'],
        };
      }).toList(),
      'payments': [
        {
          'paymentMethod': 'CASH',
          'amount': totals.grandTotal,
          'tenderedAmount': tenderedMoney.toDecimalString(),
        },
      ],
      'localInvoiceId': invoiceId,
      'localInvoiceNumber': invoiceNumber,
    };

    final localSeq = await dao.commitOfflineCashSale(
      invoiceId: invoiceId,
      tenantId: tenantId,
      branchId: branchId,
      warehouseId: warehouseId,
      registerId: registerId,
      shiftId: shiftId,
      customerId: customerId,
      customerName: customerName,
      cashierUserId: authorizedCtx.actorUserId,
      deviceId: authorizedCtx.deviceId,
      invoiceNumber: invoiceNumber,
      currencyCode: currencyCode,
      subtotalAmount: totals.subtotalAmount,
      discountAmount: totals.discountAmount,
      taxAmount: totals.taxAmount,
      grandTotal: totals.grandTotal,
      tenderedAmount: tenderedMoney.toDecimalString(),
      changeGiven: changeMoney.toDecimalString(),
      computedLines: totals.lines,
      outboxCommandId: commandId,
      outboxPayload: outboxPayload,
      createdAt: nowIso,
    );

    await dao.clearDraftCart(
      tenantId: tenantId,
      branchId: branchId,
      userId: authorizedCtx.actorUserId,
    );

    final branchMeta = await dao.getBranchReceiptMeta(
      tenantId: tenantId,
      branchId: branchId,
    );

    return CompletedOfflineSaleResult(
      invoiceId: invoiceId,
      invoiceNumber: invoiceNumber,
      outboxCommandId: commandId,
      localSeq: localSeq,
      currencyCode: currencyCode,
      subtotalAmount: totals.subtotalAmount,
      discountAmount: totals.discountAmount,
      taxAmount: totals.taxAmount,
      grandTotal: totals.grandTotal,
      tenderedAmount: tenderedMoney.toDecimalString(),
      changeGiven: changeMoney.toDecimalString(),
      syncState: 'PENDING_SYNC',
      issuedAt: nowIso,
      lines: totals.lines,
      branchMeta: branchMeta,
    );
  }
}
