import 'dart:convert';
import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:nexstock_mobile/core/barcode/gs1_parser.dart';
import 'package:nexstock_mobile/core/math/fixed_point.dart';
import 'package:nexstock_mobile/core/math/tax_uom.dart';

void main() {
  late Map<String, dynamic> vectors;

  setUpAll(() {
    final file = File('test/fixtures/domain_golden_vectors.json');
    vectors = jsonDecode(file.readAsStringSync()) as Map<String, dynamic>;
  });

  RoundingMode parseMode(String mode) =>
      mode == 'HALF_UP' ? RoundingMode.halfUp : RoundingMode.halfEven;

  group('Fixed-Point BigInt Domain Parity', () {
    test('divideAndRoundBigInt matches TypeScript @nexstock/domain-core vectors',
        () {
      final cases = (vectors['roundingCases'] as List<dynamic>)
          .cast<Map<String, dynamic>>();
      for (final c in cases) {
        final actual = divideAndRoundBigInt(
          BigInt.parse(c['numerator'] as String),
          BigInt.parse(c['denominator'] as String),
          parseMode(c['mode'] as String),
        );
        expect(actual.toString(), equals(c['expected'] as String));
      }
    });

    test('parseDecimalStringToScaledBigInt & format match vectors', () {
      final cases = (vectors['parseFormatCases'] as List<dynamic>)
          .cast<Map<String, dynamic>>();
      for (final c in cases) {
        final scale = c['scale'] as int;
        final mode = parseMode(c['mode'] as String);
        final scaled = parseDecimalStringToScaledBigInt(
          c['input'] as String,
          scale,
          mode,
        );
        expect(scaled.toString(), equals(c['scaledUnits'] as String));
        expect(
          formatScaledBigIntToDecimalString(scaled, scale),
          equals(c['formatted'] as String),
        );
      }
    });

    test('DecimalMoney.allocateByWeights distributes remainder pennies cleanly',
        () {
      final cases = (vectors['allocateCases'] as List<dynamic>)
          .cast<Map<String, dynamic>>();
      for (final c in cases) {
        final total = DecimalMoney.fromDecimalString(
          c['total'] as String,
          c['currency'] as String,
        );
        final weights = (c['weights'] as List<dynamic>)
            .cast<String>()
            .map(BigInt.parse)
            .toList();
        final allocated =
            total.allocateByWeights(weights, parseMode(c['mode'] as String));
        expect(
          allocated.map((m) => m.toDecimalString()).toList(),
          equals((c['allocated'] as List<dynamic>).cast<String>()),
        );
      }
    });

    test('Tax calculation matches inclusive, exclusive, compound & JPY vectors',
        () {
      final cases =
          (vectors['taxCases'] as List<dynamic>).cast<Map<String, dynamic>>();
      for (final c in cases) {
        final currency = c['currency'] as String;
        final unitPrice =
            DecimalMoney.fromDecimalString(c['unitPrice'] as String, currency);
        final qty = DecimalQuantity.fromDecimalString(c['quantity'] as String);
        final disc = DecimalMoney.fromDecimalString(
          c['lineDiscount'] as String,
          currency,
        );
        final rules = (c['taxRules'] as List<dynamic>)
            .cast<Map<String, dynamic>>()
            .map(
              (r) => TaxRuleInput(
                taxRateId: r['taxRateId'] as String,
                name: r['name'] as String,
                ratePercentage: r['ratePercentage'] as String,
                isCompound: r['isCompound'] as bool,
              ),
            )
            .toList();

        final result = calculateLinePricingAndTax(
          unitPrice: unitPrice,
          quantity: qty,
          lineDiscount: disc,
          isTaxInclusive: c['isTaxInclusive'] as bool,
          taxRules: rules,
        );

        final exp = c['expected'] as Map<String, dynamic>;
        expect(
          result.grossLineAmount.toDecimalString(),
          equals(exp['grossLineAmount']),
          reason: c['name'] as String,
        );
        expect(
          result.discountAmount.toDecimalString(),
          equals(exp['discountAmount']),
          reason: c['name'] as String,
        );
        expect(
          result.netTaxableAmount.toDecimalString(),
          equals(exp['netTaxableAmount']),
          reason: c['name'] as String,
        );
        expect(
          result.totalTaxAmount.toDecimalString(),
          equals(exp['totalTaxAmount']),
          reason: c['name'] as String,
        );
        expect(
          result.lineTotalWithTax.toDecimalString(),
          equals(exp['lineTotalWithTax']),
          reason: c['name'] as String,
        );

        final expTaxes =
            (exp['taxes'] as List<dynamic>).cast<Map<String, dynamic>>();
        expect(result.taxes.length, equals(expTaxes.length));
        for (var i = 0; i < expTaxes.length; i++) {
          expect(result.taxes[i].taxRateId, equals(expTaxes[i]['taxRateId']));
          expect(
            result.taxes[i].taxableBase.toDecimalString(),
            equals(expTaxes[i]['taxableBase']),
          );
          expect(
            result.taxes[i].taxAmount.toDecimalString(),
            equals(expTaxes[i]['taxAmount']),
          );
        }
      }
    });

    test('UoM conversions including package factors & density match vectors',
        () {
      final cases =
          (vectors['uomCases'] as List<dynamic>).cast<Map<String, dynamic>>();
      for (final c in cases) {
        final convs = (c['customConversions'] as List<dynamic>)
            .cast<Map<String, dynamic>>()
            .map(
              (m) => ProductUomConversionInput(
                uomCode: m['uomCode'] as String,
                conversionFactorToBase: m['conversionFactorToBase'] as String,
              ),
            )
            .toList();

        final res = computeProportionateUnitPriceAndTotal(
          sellingPricePerPriceUom: c['sellingPricePerPriceUom'] as String,
          priceUom: c['priceUom'] as String,
          enteredQty: c['enteredQty'] as String,
          sellingUom: c['sellingUom'] as String,
          currencyCode: c['currencyCode'] as String,
          productBaseUom: c['productBaseUom'] as String?,
          customConversions: convs,
          densityGPerMl: c['densityGPerMl'] as String?,
        );
        final exp = c['expected'] as Map<String, dynamic>;
        expect(
          res.qtyInPriceUom.toDecimalString(),
          equals(exp['qtyInPriceUom']),
          reason: c['name'] as String,
        );
        expect(
          res.ratioToPriceUomDecimal6,
          equals(exp['factorDecimal6']),
          reason: c['name'] as String,
        );
        expect(
          res.unitPriceInSellingUom.toDecimalString(),
          equals(exp['unitPriceInSellingUom']),
          reason: c['name'] as String,
        );
        expect(
          res.effectiveLineSubtotal.toDecimalString(),
          equals(exp['effectiveLineSubtotal']),
          reason: c['name'] as String,
        );
      }
    });

    test('GS1-128 / NB-* / plain barcode parsing matches vectors', () {
      final cases =
          (vectors['gs1Cases'] as List<dynamic>).cast<Map<String, dynamic>>();
      for (final c in cases) {
        final raw = c['raw'] as String;
        final cls = classifyBarcodeKind(raw);
        final clsName = cls == BarcodeClassification.gs1Composite
            ? 'GS1_COMPOSITE'
            : cls == BarcodeClassification.internalBatch
                ? 'INTERNAL_BATCH'
                : 'PLAIN_BARCODE';
        expect(clsName, equals(c['classification'] as String));

        final parsed = parseGs1Barcode(raw);
        final expParsed = c['parsed'] as Map<String, dynamic>;
        expect(parsed.isGs1, equals(expParsed['isGs1']));
        expect(parsed.rawNormalized, equals(expParsed['rawNormalized']));
        expect(
          parsed.symbologyIdentifier,
          equals(expParsed['symbologyIdentifier']),
        );
        expect(parsed.gtin14, equals(expParsed['gtin14']));
        expect(parsed.batchNumber, equals(expParsed['batchNumber']));
        expect(
          parsed.manufacturingDate,
          equals(expParsed['manufacturingDate']),
        );
        expect(parsed.expiryDate, equals(expParsed['expiryDate']));
        expect(parsed.serialNumber, equals(expParsed['serialNumber']));
      }
    });
  });
}
