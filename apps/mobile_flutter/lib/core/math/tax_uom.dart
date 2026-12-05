import 'fixed_point.dart';

const int percentageRateScale = 4;
final BigInt oneHundredPercentScaled = BigInt.from(1000000);

class TaxRuleInput {
  const TaxRuleInput({
    required this.taxRateId,
    required this.name,
    required this.ratePercentage,
    required this.isCompound,
  });

  final String taxRateId;
  final String name;
  final String ratePercentage;
  final bool isCompound;
}

class TaxComponentBreakdown {
  const TaxComponentBreakdown({
    required this.taxRateId,
    required this.name,
    required this.ratePercentage,
    required this.taxableBase,
    required this.taxAmount,
  });

  final String taxRateId;
  final String name;
  final String ratePercentage;
  final DecimalMoney taxableBase;
  final DecimalMoney taxAmount;
}

class LineTaxCalculationResult {
  const LineTaxCalculationResult({
    required this.grossLineAmount,
    required this.discountAmount,
    required this.netTaxableAmount,
    required this.totalTaxAmount,
    required this.lineTotalWithTax,
    required this.taxes,
  });

  final DecimalMoney grossLineAmount;
  final DecimalMoney discountAmount;
  final DecimalMoney netTaxableAmount;
  final DecimalMoney totalTaxAmount;
  final DecimalMoney lineTotalWithTax;
  final List<TaxComponentBreakdown> taxes;
}

LineTaxCalculationResult calculateLinePricingAndTax({
  required DecimalMoney unitPrice,
  required DecimalQuantity quantity,
  DecimalMoney? lineDiscount,
  required bool isTaxInclusive,
  required List<TaxRuleInput> taxRules,
  RoundingMode roundingMode = RoundingMode.halfEven,
}) {
  final currency = unitPrice.currencyCode;
  final grossLineAmount = unitPrice
      .multiplyByQuantity(quantity, roundingMode)
      .roundToCurrencyMinorUnits(roundingMode);

  final discountAmount = (lineDiscount ?? DecimalMoney.zero(currency))
      .roundToCurrencyMinorUnits(roundingMode);
  if (discountAmount.isNegative) {
    throw RangeError('Line discount amount cannot be negative.');
  }
  if (discountAmount.compareTo(grossLineAmount) > 0) {
    throw RangeError('Line discount amount cannot exceed gross line amount.');
  }

  final discountedLineAmount = grossLineAmount.subtract(discountAmount);
  if (taxRules.isEmpty) {
    return LineTaxCalculationResult(
      grossLineAmount: grossLineAmount,
      discountAmount: discountAmount,
      netTaxableAmount: discountedLineAmount,
      totalTaxAmount: DecimalMoney.zero(currency),
      lineTotalWithTax: discountedLineAmount,
      taxes: const [],
    );
  }

  final parsedRules = taxRules.map((rule) {
    final rateScaled = parseDecimalStringToScaledBigInt(
      rule.ratePercentage,
      percentageRateScale,
      roundingMode,
    );
    if (rateScaled < BigInt.zero) {
      throw RangeError(
        'Tax rate "${rule.name}" cannot be negative (${rule.ratePercentage}).',
      );
    }
    return (rule: rule, rateScaled: rateScaled);
  }).toList();

  if (!isTaxInclusive) {
    final netTaxableAmount = discountedLineAmount;
    final taxes = <TaxComponentBreakdown>[];
    var accumulatedNonCompoundTax = DecimalMoney.zero(currency);
    var totalTaxAmount = DecimalMoney.zero(currency);

    for (final entry in parsedRules) {
      final taxableBase = entry.rule.isCompound
          ? netTaxableAmount.add(accumulatedNonCompoundTax)
          : netTaxableAmount;
      final rawTaxScaled = divideAndRoundBigInt(
        taxableBase.scaledUnits * entry.rateScaled,
        oneHundredPercentScaled,
        roundingMode,
      );
      final taxAmount = DecimalMoney.fromScaledUnits(rawTaxScaled, currency)
          .roundToCurrencyMinorUnits(roundingMode);

      taxes.add(
        TaxComponentBreakdown(
          taxRateId: entry.rule.taxRateId,
          name: entry.rule.name,
          ratePercentage: entry.rule.ratePercentage,
          taxableBase: taxableBase,
          taxAmount: taxAmount,
        ),
      );
      if (!entry.rule.isCompound) {
        accumulatedNonCompoundTax = accumulatedNonCompoundTax.add(taxAmount);
      }
      totalTaxAmount = totalTaxAmount.add(taxAmount);
    }

    return LineTaxCalculationResult(
      grossLineAmount: grossLineAmount,
      discountAmount: discountAmount,
      netTaxableAmount: netTaxableAmount,
      totalTaxAmount: totalTaxAmount,
      lineTotalWithTax: netTaxableAmount.add(totalTaxAmount),
      taxes: taxes,
    );
  }

  var nonCompoundRateSum = BigInt.zero;
  for (final r in parsedRules) {
    if (!r.rule.isCompound) {
      nonCompoundRateSum += r.rateScaled;
    }
  }

  var effectiveTotalRateScaled = nonCompoundRateSum;
  final nonCompoundFactor = oneHundredPercentScaled + nonCompoundRateSum;

  for (final r in parsedRules) {
    if (r.rule.isCompound) {
      final effectiveCompoundRate = divideAndRoundBigInt(
        nonCompoundFactor * r.rateScaled,
        oneHundredPercentScaled,
        roundingMode,
      );
      effectiveTotalRateScaled += effectiveCompoundRate;
    }
  }

  final denominator = oneHundredPercentScaled + effectiveTotalRateScaled;
  final rawNetScaled = divideAndRoundBigInt(
    discountedLineAmount.scaledUnits * oneHundredPercentScaled,
    denominator,
    roundingMode,
  );
  final netTaxableAmount = DecimalMoney.fromScaledUnits(rawNetScaled, currency)
      .roundToCurrencyMinorUnits(roundingMode);
  final totalTaxToExtract = discountedLineAmount.subtract(netTaxableAmount);

  final weights = parsedRules
      .map(
        (r) => r.rule.isCompound
            ? divideAndRoundBigInt(
                nonCompoundFactor * r.rateScaled,
                oneHundredPercentScaled,
                roundingMode,
              )
            : r.rateScaled,
      )
      .toList();

  final allocatedTaxes = totalTaxToExtract.allocateByWeights(
    weights,
    roundingMode,
  );
  var nonCompoundTaxSum = DecimalMoney.zero(currency);
  final taxes = <TaxComponentBreakdown>[];

  for (var i = 0; i < parsedRules.length; i++) {
    final rule = parsedRules[i].rule;
    final taxAmount = allocatedTaxes[i];
    final taxableBase =
        rule.isCompound ? netTaxableAmount.add(nonCompoundTaxSum) : netTaxableAmount;
    taxes.add(
      TaxComponentBreakdown(
        taxRateId: rule.taxRateId,
        name: rule.name,
        ratePercentage: rule.ratePercentage,
        taxableBase: taxableBase,
        taxAmount: taxAmount,
      ),
    );
    if (!rule.isCompound) {
      nonCompoundTaxSum = nonCompoundTaxSum.add(taxAmount);
    }
  }

  return LineTaxCalculationResult(
    grossLineAmount: grossLineAmount,
    discountAmount: discountAmount,
    netTaxableAmount: netTaxableAmount,
    totalTaxAmount: totalTaxToExtract,
    lineTotalWithTax: discountedLineAmount,
    taxes: taxes,
  );
}

enum MeasurementCategory { weight, volume, count, length }

class UomDefinition {
  const UomDefinition({
    required this.code,
    required this.name,
    required this.category,
    required this.baseUnitCode,
    required this.conversionToBaseMicro,
    required this.decimalPrecision,
    required this.isFractional,
  });

  final String code;
  final String name;
  final MeasurementCategory category;
  final String baseUnitCode;
  final BigInt conversionToBaseMicro;
  final int decimalPrecision;
  final bool isFractional;
}

final Map<String, UomDefinition> canonicalUomCatalog = {
  'KG': UomDefinition(code: 'KG', name: 'Kilogram', category: MeasurementCategory.weight, baseUnitCode: 'KG', conversionToBaseMicro: BigInt.from(1000000), decimalPrecision: 3, isFractional: true),
  'G': UomDefinition(code: 'G', name: 'Gram', category: MeasurementCategory.weight, baseUnitCode: 'KG', conversionToBaseMicro: BigInt.from(1000), decimalPrecision: 3, isFractional: true),
  'MG': UomDefinition(code: 'MG', name: 'Milligram', category: MeasurementCategory.weight, baseUnitCode: 'KG', conversionToBaseMicro: BigInt.from(1), decimalPrecision: 0, isFractional: false),
  'L': UomDefinition(code: 'L', name: 'Liter', category: MeasurementCategory.volume, baseUnitCode: 'L', conversionToBaseMicro: BigInt.from(1000000), decimalPrecision: 3, isFractional: true),
  'ML': UomDefinition(code: 'ML', name: 'Milliliter', category: MeasurementCategory.volume, baseUnitCode: 'L', conversionToBaseMicro: BigInt.from(1000), decimalPrecision: 2, isFractional: true),
  'M': UomDefinition(code: 'M', name: 'Meter', category: MeasurementCategory.length, baseUnitCode: 'M', conversionToBaseMicro: BigInt.from(1000000), decimalPrecision: 3, isFractional: true),
  'CM': UomDefinition(code: 'CM', name: 'Centimeter', category: MeasurementCategory.length, baseUnitCode: 'M', conversionToBaseMicro: BigInt.from(10000), decimalPrecision: 2, isFractional: true),
  'MM': UomDefinition(code: 'MM', name: 'Millimeter', category: MeasurementCategory.length, baseUnitCode: 'M', conversionToBaseMicro: BigInt.from(1000), decimalPrecision: 0, isFractional: false),
  'PCS': UomDefinition(code: 'PCS', name: 'Pieces', category: MeasurementCategory.count, baseUnitCode: 'PCS', conversionToBaseMicro: BigInt.from(1000000), decimalPrecision: 0, isFractional: false),
  'UNIT': UomDefinition(code: 'UNIT', name: 'Unit', category: MeasurementCategory.count, baseUnitCode: 'PCS', conversionToBaseMicro: BigInt.from(1000000), decimalPrecision: 0, isFractional: false),
  'DOZEN': UomDefinition(code: 'DOZEN', name: 'Dozen (12 pcs)', category: MeasurementCategory.count, baseUnitCode: 'PCS', conversionToBaseMicro: BigInt.from(12000000), decimalPrecision: 0, isFractional: false),
  'PACK': UomDefinition(code: 'PACK', name: 'Pack', category: MeasurementCategory.count, baseUnitCode: 'PCS', conversionToBaseMicro: BigInt.from(1000000), decimalPrecision: 0, isFractional: false),
  'BOX': UomDefinition(code: 'BOX', name: 'Box', category: MeasurementCategory.count, baseUnitCode: 'PCS', conversionToBaseMicro: BigInt.from(1000000), decimalPrecision: 0, isFractional: false),
  'BAG': UomDefinition(code: 'BAG', name: 'Bag', category: MeasurementCategory.count, baseUnitCode: 'PCS', conversionToBaseMicro: BigInt.from(1000000), decimalPrecision: 0, isFractional: false),
};

class ProductUomConversionInput {
  const ProductUomConversionInput({
    required this.uomCode,
    required this.conversionFactorToBase,
  });

  final String uomCode;
  final String conversionFactorToBase;
}

class UomConversionException implements Exception {
  const UomConversionException(this.code, this.message);
  final String code;
  final String message;

  @override
  String toString() => '$code: $message';
}

bool _isPackagingCountOverride(String code) =>
    code == 'BAG' || code == 'BOX' || code == 'PACK';

bool _isWeightVolumePair(MeasurementCategory a, MeasurementCategory b) =>
    (a == MeasurementCategory.weight && b == MeasurementCategory.volume) ||
    (a == MeasurementCategory.volume && b == MeasurementCategory.weight);

({BigInt numerator, BigInt denominator, String factorDecimal6})
    resolveUomRationalFactor({
  required String fromUom,
  required String toUom,
  String? productBaseUom,
  List<ProductUomConversionInput> customConversions = const [],
  String? densityGPerMl,
}) {
  final fromCode = fromUom.trim().toUpperCase();
  final toCode = toUom.trim().toUpperCase();

  if (fromCode == toCode) {
    return (
      numerator: BigInt.one,
      denominator: BigInt.one,
      factorDecimal6: '1.000000',
    );
  }

  final productBase = productBaseUom?.trim().toUpperCase();
  if (productBase != null &&
      productBase.isNotEmpty &&
      customConversions.isNotEmpty) {
    final customMap = <String, BigInt>{productBase: quantityScaleFactor};
    for (final c in customConversions) {
      final code = c.uomCode.trim().toUpperCase();
      final factorMicro = parseDecimalStringToScaledBigInt(
        c.conversionFactorToBase,
        quantityScale,
      );
      if (factorMicro > BigInt.zero) {
        customMap[code] = factorMicro;
      }
    }

    final fromCustom = customMap[fromCode];
    final toCustom = customMap[toCode];
    if (fromCustom != null && toCustom != null) {
      final defFrom = canonicalUomCatalog[fromCode];
      final defTo = canonicalUomCatalog[toCode];
      if (defFrom != null &&
          defTo != null &&
          defFrom.category != defTo.category &&
          !_isPackagingCountOverride(fromCode) &&
          !_isPackagingCountOverride(toCode)) {
        if (!(densityGPerMl != null &&
            densityGPerMl.trim().isNotEmpty &&
            _isWeightVolumePair(defFrom.category, defTo.category))) {
          throw UomConversionException(
            'UOM_CROSS_DIMENSION_REJECTED',
            'Cannot convert incompatible dimensions from $fromCode to $toCode.',
          );
        }
      }
      final scaledFactor = divideAndRoundBigInt(
        fromCustom * quantityScaleFactor,
        toCustom,
        RoundingMode.halfEven,
      );
      return (
        numerator: fromCustom,
        denominator: toCustom,
        factorDecimal6:
            formatScaledBigIntToDecimalString(scaledFactor, quantityScale),
      );
    }

    if (fromCustom != null && toCustom == null && toCode != productBase) {
      final baseToTarget = resolveUomRationalFactor(
        fromUom: productBase,
        toUom: toCode,
        densityGPerMl: densityGPerMl,
      );
      final numerator = fromCustom * baseToTarget.numerator;
      final denominator = quantityScaleFactor * baseToTarget.denominator;
      final scaledFactor = divideAndRoundBigInt(
        numerator * quantityScaleFactor,
        denominator,
        RoundingMode.halfEven,
      );
      return (
        numerator: numerator,
        denominator: denominator,
        factorDecimal6:
            formatScaledBigIntToDecimalString(scaledFactor, quantityScale),
      );
    }

    if (toCustom != null && fromCustom == null && fromCode != productBase) {
      final sourceToBase = resolveUomRationalFactor(
        fromUom: fromCode,
        toUom: productBase,
        densityGPerMl: densityGPerMl,
      );
      final numerator = sourceToBase.numerator * quantityScaleFactor;
      final denominator = sourceToBase.denominator * toCustom;
      final scaledFactor = divideAndRoundBigInt(
        numerator * quantityScaleFactor,
        denominator,
        RoundingMode.halfEven,
      );
      return (
        numerator: numerator,
        denominator: denominator,
        factorDecimal6:
            formatScaledBigIntToDecimalString(scaledFactor, quantityScale),
      );
    }
  }

  final defFrom = canonicalUomCatalog[fromCode];
  final defTo = canonicalUomCatalog[toCode];
  if (defFrom == null || defTo == null) {
    throw UomConversionException(
      'UOM_CONVERSION_NOT_FOUND',
      'No unit conversion configured between "$fromCode" and "$toCode".',
    );
  }

  if (defFrom.category == defTo.category) {
    final numerator = defFrom.conversionToBaseMicro;
    final denominator = defTo.conversionToBaseMicro;
    final scaled = divideAndRoundBigInt(
      numerator * quantityScaleFactor,
      denominator,
      RoundingMode.halfEven,
    );
    return (
      numerator: numerator,
      denominator: denominator,
      factorDecimal6: formatScaledBigIntToDecimalString(scaled, quantityScale),
    );
  }

  if (densityGPerMl != null &&
      densityGPerMl.trim().isNotEmpty &&
      _isWeightVolumePair(defFrom.category, defTo.category)) {
    final densityMicro =
        parseDecimalStringToScaledBigInt(densityGPerMl, quantityScale);
    if (densityMicro <= BigInt.zero) {
      throw const UomConversionException(
        'UOM_INVALID_QUANTITY',
        'Density (g/mL) must be strictly positive.',
      );
    }
    final BigInt numerator;
    final BigInt denominator;
    if (defFrom.category == MeasurementCategory.weight &&
        defTo.category == MeasurementCategory.volume) {
      numerator = defFrom.conversionToBaseMicro * quantityScaleFactor;
      denominator = defTo.conversionToBaseMicro * densityMicro;
    } else {
      numerator = defFrom.conversionToBaseMicro * densityMicro;
      denominator = defTo.conversionToBaseMicro * quantityScaleFactor;
    }
    final scaled = divideAndRoundBigInt(
      numerator * quantityScaleFactor,
      denominator,
      RoundingMode.halfEven,
    );
    return (
      numerator: numerator,
      denominator: denominator,
      factorDecimal6: formatScaledBigIntToDecimalString(scaled, quantityScale),
    );
  }

  throw UomConversionException(
    'UOM_CROSS_DIMENSION_REJECTED',
    'Incompatible unit dimensions: cannot convert "$fromCode" to "$toCode".',
  );
}

({
  DecimalQuantity convertedQuantity,
  String factorDecimal6,
  BigInt numerator,
  BigInt denominator,
}) convertQuantityBetweenUoms({
  required String quantity,
  required String fromUom,
  required String toUom,
  String? productBaseUom,
  List<ProductUomConversionInput> customConversions = const [],
  String? densityGPerMl,
  RoundingMode roundingMode = RoundingMode.halfEven,
}) {
  final qty = DecimalQuantity.fromDecimalString(quantity, roundingMode);
  final ratio = resolveUomRationalFactor(
    fromUom: fromUom,
    toUom: toUom,
    productBaseUom: productBaseUom,
    customConversions: customConversions,
    densityGPerMl: densityGPerMl,
  );
  final convertedMicro = divideAndRoundBigInt(
    qty.microUnits * ratio.numerator,
    ratio.denominator,
    roundingMode,
  );
  return (
    convertedQuantity: DecimalQuantity.fromMicroUnits(convertedMicro),
    factorDecimal6: ratio.factorDecimal6,
    numerator: ratio.numerator,
    denominator: ratio.denominator,
  );
}

({
  DecimalMoney unitPriceInSellingUom,
  DecimalMoney effectiveLineSubtotal,
  DecimalQuantity qtyInPriceUom,
  String ratioToPriceUomDecimal6,
}) computeProportionateUnitPriceAndTotal({
  required String sellingPricePerPriceUom,
  required String priceUom,
  required String enteredQty,
  required String sellingUom,
  required String currencyCode,
  String? productBaseUom,
  List<ProductUomConversionInput> customConversions = const [],
  String? densityGPerMl,
  RoundingMode roundingMode = RoundingMode.halfEven,
}) {
  final basePrice = DecimalMoney.fromDecimalString(
    sellingPricePerPriceUom,
    currencyCode,
    roundingMode,
  );
  final conv = convertQuantityBetweenUoms(
    quantity: enteredQty,
    fromUom: sellingUom,
    toUom: priceUom,
    productBaseUom: productBaseUom,
    customConversions: customConversions,
    densityGPerMl: densityGPerMl,
    roundingMode: roundingMode,
  );
  final unitPriceScaled = divideAndRoundBigInt(
    basePrice.scaledUnits * conv.numerator,
    conv.denominator,
    roundingMode,
  );
  final qty = DecimalQuantity.fromDecimalString(enteredQty, roundingMode);
  final lineSubtotalScaled = divideAndRoundBigInt(
    basePrice.scaledUnits * qty.microUnits * conv.numerator,
    quantityScaleFactor * conv.denominator,
    roundingMode,
  );
  return (
    unitPriceInSellingUom:
        DecimalMoney.fromScaledUnits(unitPriceScaled, basePrice.currencyCode),
    effectiveLineSubtotal:
        DecimalMoney.fromScaledUnits(lineSubtotalScaled, basePrice.currencyCode),
    qtyInPriceUom: conv.convertedQuantity,
    ratioToPriceUomDecimal6: conv.factorDecimal6,
  );
}
