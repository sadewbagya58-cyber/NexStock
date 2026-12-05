// Pure BigInt Fixed-Point Arithmetic matching `packages/domain-core`.
// Zero IEEE-754 floating-point (`double`) operations are used anywhere in money or quantity math.

enum RoundingMode { halfEven, halfUp }

const int quantityScale = 6;
final BigInt quantityScaleFactor = BigInt.from(1000000);

const int moneyInternalScale = 4;
final BigInt moneyScaleFactor = BigInt.from(10000);
const int exchangeRateScale = 8;
final BigInt exchangeRateScaleFactor = BigInt.from(100000000);

class CurrencyDefinition {
  const CurrencyDefinition({
    required this.code,
    required this.minorUnits,
    required this.name,
  });

  final String code;
  final int minorUnits;
  final String name;
}

const Map<String, CurrencyDefinition> supportedCurrencies = {
  'USD': CurrencyDefinition(code: 'USD', minorUnits: 2, name: 'US Dollar'),
  'LKR': CurrencyDefinition(code: 'LKR', minorUnits: 2, name: 'Sri Lankan Rupee'),
  'EUR': CurrencyDefinition(code: 'EUR', minorUnits: 2, name: 'Euro'),
  'GBP': CurrencyDefinition(code: 'GBP', minorUnits: 2, name: 'Pound Sterling'),
  'INR': CurrencyDefinition(code: 'INR', minorUnits: 2, name: 'Indian Rupee'),
  'AED': CurrencyDefinition(code: 'AED', minorUnits: 2, name: 'UAE Dirham'),
  'SGD': CurrencyDefinition(code: 'SGD', minorUnits: 2, name: 'Singapore Dollar'),
  'AUD': CurrencyDefinition(code: 'AUD', minorUnits: 2, name: 'Australian Dollar'),
  'JPY': CurrencyDefinition(code: 'JPY', minorUnits: 0, name: 'Japanese Yen'),
  'KRW': CurrencyDefinition(code: 'KRW', minorUnits: 0, name: 'South Korean Won'),
  'KWD': CurrencyDefinition(code: 'KWD', minorUnits: 3, name: 'Kuwaiti Dinar'),
  'BHD': CurrencyDefinition(code: 'BHD', minorUnits: 3, name: 'Bahraini Dinar'),
  'OMR': CurrencyDefinition(code: 'OMR', minorUnits: 3, name: 'Omani Rial'),
};

CurrencyDefinition getCurrencyDefinition(String currencyCode) {
  final normalized = currencyCode.trim().toUpperCase();
  if (!RegExp(r'^[A-Z]{3}$').hasMatch(normalized)) {
    throw RangeError('Invalid ISO 4177/4217 currency code "$currencyCode".');
  }
  return supportedCurrencies[normalized] ??
      CurrencyDefinition(code: normalized, minorUnits: 2, name: normalized);
}

BigInt divideAndRoundBigInt(
  BigInt numerator,
  BigInt denominator, [
  RoundingMode roundingMode = RoundingMode.halfEven,
]) {
  if (denominator <= BigInt.zero) {
    throw RangeError('Denominator must be a strictly positive BigInt.');
  }
  if (numerator == BigInt.zero) {
    return BigInt.zero;
  }

  final isNegative = numerator < BigInt.zero;
  final absNum = isNegative ? -numerator : numerator;
  final quotient = absNum ~/ denominator;
  final remainder = absNum % denominator;

  if (remainder == BigInt.zero) {
    return isNegative ? -quotient : quotient;
  }

  final twiceRemainder = remainder * BigInt.two;
  final bool roundUp;
  if (twiceRemainder > denominator) {
    roundUp = true;
  } else if (twiceRemainder < denominator) {
    roundUp = false;
  } else {
    roundUp = roundingMode == RoundingMode.halfUp
        ? true
        : (quotient % BigInt.two) != BigInt.zero;
  }

  final roundedAbs = roundUp ? quotient + BigInt.one : quotient;
  return isNegative ? -roundedAbs : roundedAbs;
}

BigInt parseDecimalStringToScaledBigInt(
  String input,
  int targetScale, [
  RoundingMode roundingMode = RoundingMode.halfEven,
]) {
  final trimmed = input.trim();
  final match = RegExp(r'^([+-])?(\d+)(?:\.(\d+))?$').firstMatch(trimmed);
  if (match == null) {
    throw FormatException(
      'Invalid fixed-point decimal string "$input". Expected canonical decimal digits.',
    );
  }

  final sign = match.group(1) == '-' ? -BigInt.one : BigInt.one;
  final intPart = match.group(2) ?? '0';
  final fracPart = match.group(3) ?? '';

  if (fracPart.length <= targetScale) {
    final paddedFrac = fracPart.padRight(targetScale, '0');
    final combined = BigInt.parse('$intPart$paddedFrac');
    return combined == BigInt.zero ? BigInt.zero : sign * combined;
  }

  final extraDigits = fracPart.length - targetScale;
  final divisor = BigInt.from(10).pow(extraDigits);
  final rawUnrounded = sign * BigInt.parse('$intPart$fracPart');
  return divideAndRoundBigInt(rawUnrounded, divisor, roundingMode);
}

String formatScaledBigIntToDecimalString(BigInt scaledValue, int scale) {
  final isNegative = scaledValue < BigInt.zero;
  final absVal = isNegative ? -scaledValue : scaledValue;
  final signPrefix = isNegative ? '-' : '';
  if (scale == 0) {
    return '$signPrefix$absVal';
  }
  final rawDigits = absVal.toString().padLeft(scale + 1, '0');
  final splitPoint = rawDigits.length - scale;
  final intPart = rawDigits.substring(0, splitPoint);
  final fracPart = rawDigits.substring(splitPoint);
  return '$signPrefix$intPart.$fracPart';
}

class DecimalQuantity {
  const DecimalQuantity._(this.microUnits);

  final BigInt microUnits;

  static final DecimalQuantity zero = DecimalQuantity._(BigInt.zero);

  factory DecimalQuantity.fromMicroUnits(BigInt microUnits) =>
      DecimalQuantity._(microUnits);

  factory DecimalQuantity.fromInteger(int wholeUnits) =>
      DecimalQuantity._(BigInt.from(wholeUnits) * quantityScaleFactor);

  factory DecimalQuantity.fromDecimalString(
    String decimalStr, [
    RoundingMode mode = RoundingMode.halfEven,
  ]) =>
      DecimalQuantity._(
        parseDecimalStringToScaledBigInt(decimalStr, quantityScale, mode),
      );

  bool get isZero => microUnits == BigInt.zero;
  bool get isPositive => microUnits > BigInt.zero;
  bool get isNegative => microUnits < BigInt.zero;

  DecimalQuantity abs() =>
      DecimalQuantity._(microUnits < BigInt.zero ? -microUnits : microUnits);
  DecimalQuantity negate() => DecimalQuantity._(-microUnits);
  DecimalQuantity add(DecimalQuantity other) =>
      DecimalQuantity._(microUnits + other.microUnits);
  DecimalQuantity subtract(DecimalQuantity other) =>
      DecimalQuantity._(microUnits - other.microUnits);

  int compareTo(DecimalQuantity other) => microUnits.compareTo(other.microUnits);

  DecimalQuantity convertUsingFactor(
    String factorDecimalString, [
    RoundingMode mode = RoundingMode.halfEven,
  ]) {
    final factorScaled = parseDecimalStringToScaledBigInt(
      factorDecimalString,
      quantityScale,
      mode,
    );
    if (factorScaled <= BigInt.zero) {
      throw RangeError('Conversion factor must be strictly positive.');
    }
    final baseMicro = divideAndRoundBigInt(
      microUnits * factorScaled,
      quantityScaleFactor,
      mode,
    );
    return DecimalQuantity._(baseMicro);
  }

  String toDecimalString() =>
      formatScaledBigIntToDecimalString(microUnits, quantityScale);

  String toDisplayString({int maxDecimals = 3}) {
    final full = toDecimalString();
    final parts = full.split('.');
    final intPart = parts[0];
    final rawFrac = parts.length > 1 ? parts[1] : '';
    final maxD = maxDecimals.clamp(0, 6);
    final clamped = rawFrac.substring(0, maxD < rawFrac.length ? maxD : rawFrac.length);
    final trimmed = clamped.replaceFirst(RegExp(r'0+$'), '');
    return trimmed.isNotEmpty ? '$intPart.$trimmed' : intPart;
  }

  @override
  bool operator ==(Object other) =>
      other is DecimalQuantity && microUnits == other.microUnits;

  @override
  int get hashCode => microUnits.hashCode;
}

class DecimalMoney {
  DecimalMoney._(this.scaledUnits, String currencyCode)
      : currencyCode = getCurrencyDefinition(currencyCode).code;

  final BigInt scaledUnits;
  final String currencyCode;

  factory DecimalMoney.zero(String currencyCode) =>
      DecimalMoney._(BigInt.zero, currencyCode);

  factory DecimalMoney.fromScaledUnits(BigInt scaledUnits, String currencyCode) =>
      DecimalMoney._(scaledUnits, currencyCode);

  factory DecimalMoney.fromMinorUnits(BigInt minorUnits, String currencyCode) {
    final def = getCurrencyDefinition(currencyCode);
    final scaleDiff = moneyInternalScale - def.minorUnits;
    final multiplier = BigInt.from(10).pow(scaleDiff);
    return DecimalMoney._(minorUnits * multiplier, def.code);
  }

  factory DecimalMoney.fromDecimalString(
    String decimalStr,
    String currencyCode, [
    RoundingMode mode = RoundingMode.halfEven,
  ]) {
    final def = getCurrencyDefinition(currencyCode);
    final scaled = parseDecimalStringToScaledBigInt(
      decimalStr,
      moneyInternalScale,
      mode,
    );
    return DecimalMoney._(scaled, def.code);
  }

  void _assertSameCurrency(DecimalMoney other) {
    if (currencyCode != other.currencyCode) {
      throw StateError(
        'Currency mismatch: cannot combine $currencyCode and ${other.currencyCode}.',
      );
    }
  }

  bool get isZero => scaledUnits == BigInt.zero;
  bool get isPositive => scaledUnits > BigInt.zero;
  bool get isNegative => scaledUnits < BigInt.zero;

  DecimalMoney abs() => DecimalMoney._(
        scaledUnits < BigInt.zero ? -scaledUnits : scaledUnits,
        currencyCode,
      );
  DecimalMoney negate() => DecimalMoney._(-scaledUnits, currencyCode);

  DecimalMoney add(DecimalMoney other) {
    _assertSameCurrency(other);
    return DecimalMoney._(scaledUnits + other.scaledUnits, currencyCode);
  }

  DecimalMoney subtract(DecimalMoney other) {
    _assertSameCurrency(other);
    return DecimalMoney._(scaledUnits - other.scaledUnits, currencyCode);
  }

  int compareTo(DecimalMoney other) {
    _assertSameCurrency(other);
    return scaledUnits.compareTo(other.scaledUnits);
  }

  DecimalMoney multiplyByQuantity(
    DecimalQuantity quantity, [
    RoundingMode mode = RoundingMode.halfEven,
  ]) {
    final product = divideAndRoundBigInt(
      scaledUnits * quantity.microUnits,
      quantityScaleFactor,
      mode,
    );
    return DecimalMoney._(product, currencyCode);
  }

  DecimalMoney roundToCurrencyMinorUnits([
    RoundingMode mode = RoundingMode.halfEven,
  ]) {
    final def = getCurrencyDefinition(currencyCode);
    final scaleDiff = moneyInternalScale - def.minorUnits;
    final divisor = BigInt.from(10).pow(scaleDiff);
    final minor = divideAndRoundBigInt(scaledUnits, divisor, mode);
    return DecimalMoney._(minor * divisor, currencyCode);
  }

  BigInt toMinorUnits([RoundingMode mode = RoundingMode.halfEven]) {
    final def = getCurrencyDefinition(currencyCode);
    final scaleDiff = moneyInternalScale - def.minorUnits;
    final divisor = BigInt.from(10).pow(scaleDiff);
    return divideAndRoundBigInt(scaledUnits, divisor, mode);
  }

  DecimalMoney convertCurrency(
    String targetCurrency,
    String exchangeRateDecimalStr, [
    RoundingMode mode = RoundingMode.halfEven,
  ]) {
    final rateScaled = parseDecimalStringToScaledBigInt(
      exchangeRateDecimalStr,
      exchangeRateScale,
      mode,
    );
    if (rateScaled <= BigInt.zero) {
      throw RangeError('Exchange rate must be strictly positive.');
    }
    final converted = divideAndRoundBigInt(
      scaledUnits * rateScaled,
      exchangeRateScaleFactor,
      mode,
    );
    return DecimalMoney._(converted, targetCurrency);
  }

  List<DecimalMoney> allocateByWeights(
    List<BigInt> weights, [
    RoundingMode mode = RoundingMode.halfEven,
  ]) {
    if (weights.isEmpty) {
      throw RangeError('Weights array must not be empty.');
    }
    var totalWeight = BigInt.zero;
    for (final w in weights) {
      if (w < BigInt.zero) {
        throw RangeError('Allocation weights cannot be negative.');
      }
      totalWeight += w;
    }
    if (totalWeight == BigInt.zero) {
      throw RangeError('Sum of allocation weights must be > 0.');
    }

    final totalMinor = toMinorUnits(mode);
    final sharesMinor = <BigInt>[];
    var allocatedSum = BigInt.zero;

    for (final w in weights) {
      final share = (totalMinor * w) ~/ totalWeight;
      sharesMinor.add(share);
      allocatedSum += share;
    }

    var remainder = totalMinor - allocatedSum;
    final step = remainder >= BigInt.zero ? BigInt.one : -BigInt.one;
    var idx = 0;
    while (remainder != BigInt.zero) {
      if (weights[idx] > BigInt.zero) {
        sharesMinor[idx] = sharesMinor[idx] + step;
        remainder -= step;
      }
      idx = (idx + 1) % sharesMinor.length;
    }

    return sharesMinor
        .map((minor) => DecimalMoney.fromMinorUnits(minor, currencyCode))
        .toList();
  }

  String toDecimalString() =>
      formatScaledBigIntToDecimalString(scaledUnits, moneyInternalScale);

  String toCurrencyDecimalString([RoundingMode mode = RoundingMode.halfEven]) {
    final def = getCurrencyDefinition(currencyCode);
    final minor = toMinorUnits(mode);
    return formatScaledBigIntToDecimalString(minor, def.minorUnits);
  }

  @override
  bool operator ==(Object other) =>
      other is DecimalMoney &&
      currencyCode == other.currencyCode &&
      scaledUnits == other.scaledUnits;

  @override
  int get hashCode => Object.hash(currencyCode, scaledUnits);
}
