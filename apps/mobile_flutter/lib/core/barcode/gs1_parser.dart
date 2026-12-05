// Deterministic Hybrid Barcode & GS1-128 / DataMatrix Parser matching `packages/domain-core/src/gs1.ts`.

enum BarcodeClassification { internalBatch, gs1Composite, plainBarcode }

class ParsedGs1Barcode {
  const ParsedGs1Barcode({
    required this.isGs1,
    required this.rawNormalized,
    this.symbologyIdentifier,
    this.gtin14,
    required this.candidateBarcodes,
    this.batchNumber,
    this.manufacturingDate,
    this.expiryDate,
    this.serialNumber,
    required this.warnings,
  });

  final bool isGs1;
  final String rawNormalized;
  final String? symbologyIdentifier;
  final String? gtin14;
  final List<String> candidateBarcodes;
  final String? batchNumber;
  final String? manufacturingDate;
  final String? expiryDate;
  final String? serialNumber;
  final List<String> warnings;
}

const String fnc1Char = '\u001d';
final RegExp _symbologyPrefixRe = RegExp(r'^\](C1|d2|e0|e1|E0|Q3)');
final RegExp _internalBatchPrefixRe = RegExp(r'^NB-B[A-Z0-9-]+$', caseSensitive: false);

({String normalized, String? symbologyIdentifier}) normalizeScannerInput(String rawInput) {
  final trimmed = rawInput.trim();
  final match = _symbologyPrefixRe.firstMatch(trimmed);
  var body = trimmed;
  String? symbologyIdentifier;
  if (match != null) {
    symbologyIdentifier = match.group(0);
    body = trimmed.substring(match.group(0)!.length);
  }
  final normalized = body
      .replaceAll('<GS>', fnc1Char)
      .replaceAll('{GS}', fnc1Char)
      .replaceAll(r'\x1d', fnc1Char)
      .replaceAll(r'\u001d', fnc1Char)
      .trim();
  return (normalized: normalized, symbologyIdentifier: symbologyIdentifier);
}

List<String> normalizeBarcodeCandidates(String rawCode) {
  final normalized = normalizeScannerInput(rawCode).normalized;
  final candidates = <String>{};
  final clean = normalized.replaceAll(fnc1Char, '').trim();
  if (clean.isEmpty) return const [];

  candidates.add(clean);
  if (RegExp(r'^\d{8,14}$').hasMatch(clean)) {
    final padded14 = clean.padLeft(14, '0');
    candidates.add(padded14);
    if (padded14.startsWith('0')) {
      candidates.add(padded14.substring(1));
    }
    if (padded14.startsWith('00')) {
      candidates.add(padded14.substring(2));
    }
  }
  return candidates.toList();
}

int _getLastDayOfMonth(int year, int month1To12) =>
    DateTime.utc(year, month1To12 + 1, 0).day;

String? parseGs1DateYyMmDd(String yyMmDd) {
  if (!RegExp(r'^\d{6}$').hasMatch(yyMmDd)) return null;
  final yy = int.parse(yyMmDd.substring(0, 2));
  final mm = int.parse(yyMmDd.substring(2, 4));
  final ddRaw = int.parse(yyMmDd.substring(4, 6));
  if (mm < 1 || mm > 12) return null;

  final year = 2000 + yy;
  final maxDay = _getLastDayOfMonth(year, mm);
  final day = ddRaw == 0 ? maxDay : ddRaw;
  if (day < 1 || day > maxDay) return null;

  final mmStr = mm.toString().padLeft(2, '0');
  final ddStr = day.toString().padLeft(2, '0');
  return '$year-$mmStr-$ddStr';
}

({String value, int nextIndex}) _readVariableAiValue(
  String input,
  int startIndex,
  int maxLen,
) {
  final gsIndex = input.indexOf(fnc1Char, startIndex);
  if (gsIndex != -1 && gsIndex - startIndex <= maxLen) {
    return (
      value: input.substring(startIndex, gsIndex),
      nextIndex: gsIndex + 1,
    );
  }
  final end = input.length < startIndex + maxLen ? input.length : startIndex + maxLen;
  return (value: input.substring(startIndex, end), nextIndex: end);
}

ParsedGs1Barcode? _parseParenthesizedGs1(
  String normalized,
  String? symbologyIdentifier,
) {
  if (!RegExp(r'^\((01|10|11|17|21)\)').hasMatch(normalized)) {
    return null;
  }

  final warnings = <String>[];
  String? gtin14;
  String? batchNumber;
  String? manufacturingDate;
  String? expiryDate;
  String? serialNumber;

  final tokenRe = RegExp(r'\((\d{2,4})\)([^()]+)');
  final matches = tokenRe.allMatches(normalized);
  if (matches.isEmpty) return null;

  for (final match in matches) {
    final ai = match.group(1)!;
    final val = match.group(2)!.replaceAll(fnc1Char, '').trim();
    if (ai == '01') {
      if (RegExp(r'^\d{14}$').hasMatch(val)) {
        gtin14 = val;
      } else {
        warnings.add('Invalid AI (01) GTIN-14 length/format: "$val"');
      }
    } else if (ai == '10') {
      batchNumber = val.length > 20 ? val.substring(0, 20) : val;
    } else if (ai == '11') {
      final parsedDate = parseGs1DateYyMmDd(val.length >= 6 ? val.substring(0, 6) : val);
      if (parsedDate != null) {
        manufacturingDate = parsedDate;
      } else {
        warnings.add('Invalid AI (11) manufacturing date: "$val"');
      }
    } else if (ai == '17') {
      final parsedDate = parseGs1DateYyMmDd(val.length >= 6 ? val.substring(0, 6) : val);
      if (parsedDate != null) {
        expiryDate = parsedDate;
      } else {
        warnings.add('Invalid AI (17) expiry date: "$val"');
      }
    } else if (ai == '21') {
      serialNumber = val.length > 20 ? val.substring(0, 20) : val;
    }
  }

  return ParsedGs1Barcode(
    isGs1: true,
    rawNormalized: normalized,
    symbologyIdentifier: symbologyIdentifier,
    gtin14: gtin14,
    candidateBarcodes:
        gtin14 != null ? normalizeBarcodeCandidates(gtin14) : const [],
    batchNumber: batchNumber,
    manufacturingDate: manufacturingDate,
    expiryDate: expiryDate,
    serialNumber: serialNumber,
    warnings: warnings,
  );
}

ParsedGs1Barcode parseGs1Barcode(String rawInput) {
  final scanned = normalizeScannerInput(rawInput);
  final normalized = scanned.normalized;
  final symbologyIdentifier = scanned.symbologyIdentifier;

  if (normalized.isEmpty || _internalBatchPrefixRe.hasMatch(normalized)) {
    return ParsedGs1Barcode(
      isGs1: false,
      rawNormalized: normalized,
      symbologyIdentifier: symbologyIdentifier,
      candidateBarcodes: normalizeBarcodeCandidates(normalized),
      warnings: const [],
    );
  }

  final hri = _parseParenthesizedGs1(normalized, symbologyIdentifier);
  if (hri != null) return hri;

  final hasExplicitGs1Aim =
      symbologyIdentifier == ']C1' || symbologyIdentifier == ']d2';
  final startsWith01 = normalized.startsWith('01') &&
      normalized.length >= 16 &&
      RegExp(r'^\d{14}').hasMatch(normalized.substring(2, 16));
  final startsWithLotOrExp = normalized.contains(fnc1Char) &&
      RegExp(r'^(01|10|11|17|21)').hasMatch(normalized);

  if (!hasExplicitGs1Aim && !startsWith01 && !startsWithLotOrExp) {
    return ParsedGs1Barcode(
      isGs1: false,
      rawNormalized: normalized,
      symbologyIdentifier: symbologyIdentifier,
      candidateBarcodes: normalizeBarcodeCandidates(normalized),
      warnings: const [],
    );
  }

  if (startsWith01 && normalized.length == 16 && !hasExplicitGs1Aim) {
    return ParsedGs1Barcode(
      isGs1: false,
      rawNormalized: normalized,
      candidateBarcodes: normalizeBarcodeCandidates(normalized),
      warnings: const [],
    );
  }

  final warnings = <String>[];
  String? gtin14;
  String? batchNumber;
  String? manufacturingDate;
  String? expiryDate;
  String? serialNumber;

  var cursor = 0;
  var parsedAiCount = 0;
  while (cursor < normalized.length) {
    if (normalized[cursor] == fnc1Char) {
      cursor += 1;
      continue;
    }
    if (cursor + 2 > normalized.length) break;
    final ai = normalized.substring(cursor, cursor + 2);

    if (ai == '01' && cursor + 16 <= normalized.length) {
      final candidateGtin = normalized.substring(cursor + 2, cursor + 16);
      if (RegExp(r'^\d{14}$').hasMatch(candidateGtin)) {
        gtin14 = candidateGtin;
        cursor += 16;
        parsedAiCount += 1;
        continue;
      }
      break;
    }

    if (ai == '17' && cursor + 8 <= normalized.length) {
      final yyMmDd = normalized.substring(cursor + 2, cursor + 8);
      final parsedDate = parseGs1DateYyMmDd(yyMmDd);
      if (parsedDate != null) {
        expiryDate = parsedDate;
      } else {
        warnings.add('Invalid AI (17) expiry date: "$yyMmDd"');
      }
      cursor += 8;
      parsedAiCount += 1;
      continue;
    }

    if (ai == '11' && cursor + 8 <= normalized.length) {
      final yyMmDd = normalized.substring(cursor + 2, cursor + 8);
      final parsedDate = parseGs1DateYyMmDd(yyMmDd);
      if (parsedDate != null) {
        manufacturingDate = parsedDate;
      } else {
        warnings.add('Invalid AI (11) manufacturing date: "$yyMmDd"');
      }
      cursor += 8;
      parsedAiCount += 1;
      continue;
    }

    if (ai == '10') {
      final res = _readVariableAiValue(normalized, cursor + 2, 20);
      if (res.value.isNotEmpty) {
        batchNumber = res.value;
        parsedAiCount += 1;
      }
      cursor = res.nextIndex;
      continue;
    }

    if (ai == '21') {
      final res = _readVariableAiValue(normalized, cursor + 2, 20);
      if (res.value.isNotEmpty) {
        serialNumber = res.value;
        parsedAiCount += 1;
      }
      cursor = res.nextIndex;
      continue;
    }

    if (parsedAiCount > 0) {
      final previewEnd = normalized.length < cursor + 4 ? normalized.length : cursor + 4;
      warnings.add('Stopped parsing at unsupported AI near "${normalized.substring(cursor, previewEnd)}"');
    }
    break;
  }

  if (parsedAiCount == 0) {
    return ParsedGs1Barcode(
      isGs1: false,
      rawNormalized: normalized,
      symbologyIdentifier: symbologyIdentifier,
      candidateBarcodes: normalizeBarcodeCandidates(normalized),
      warnings: warnings,
    );
  }

  return ParsedGs1Barcode(
    isGs1: true,
    rawNormalized: normalized,
    symbologyIdentifier: symbologyIdentifier,
    gtin14: gtin14,
    candidateBarcodes:
        gtin14 != null ? normalizeBarcodeCandidates(gtin14) : normalizeBarcodeCandidates(normalized),
    batchNumber: batchNumber,
    manufacturingDate: manufacturingDate,
    expiryDate: expiryDate,
    serialNumber: serialNumber,
    warnings: warnings,
  );
}

BarcodeClassification classifyBarcodeKind(String rawInput) {
  final scanned = normalizeScannerInput(rawInput);
  final compact = scanned.normalized.replaceAll(fnc1Char, '').trim();
  if (_internalBatchPrefixRe.hasMatch(compact)) {
    return BarcodeClassification.internalBatch;
  }
  final parsed = parseGs1Barcode(rawInput);
  if (parsed.isGs1 ||
      scanned.symbologyIdentifier == ']C1' ||
      scanned.symbologyIdentifier == ']d2') {
    if (parsed.gtin14 != null ||
        parsed.batchNumber != null ||
        parsed.expiryDate != null ||
        parsed.serialNumber != null) {
      return BarcodeClassification.gs1Composite;
    }
  }
  return BarcodeClassification.plainBarcode;
}
