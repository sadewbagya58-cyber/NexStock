import 'package:flutter/material.dart';

/// Canonical NexStock Brand Colors matching `packages/ui/src/index.ts` and `apps/web/public/index.html`.
class NexStockPalette {
  const NexStockPalette({
    required this.brightness,
    required this.backgroundPrimary,
    required this.surfaceCard,
    required this.surfaceElevated,
    required this.surfaceSubtle,
    required this.hover,
    required this.borderSubtle,
    required this.textPrimary,
    required this.textSecondary,
    required this.textMuted,
    required this.accentPrimary,
    required this.accentHover,
    required this.accentLight,
    required this.statusSuccess,
    required this.statusWarning,
    required this.statusDanger,
    required this.statusInfo,
  });

  final Brightness brightness;
  final Color backgroundPrimary;
  final Color surfaceCard;
  final Color surfaceElevated;
  final Color surfaceSubtle;
  final Color hover;
  final Color borderSubtle;
  final Color textPrimary;
  final Color textSecondary;
  final Color textMuted;
  final Color accentPrimary;
  final Color accentHover;
  final Color accentLight;
  final Color statusSuccess;
  final Color statusWarning;
  final Color statusDanger;
  final Color statusInfo;

  static const light = NexStockPalette(
    brightness: Brightness.light,
    backgroundPrimary: Color(0xFFF8FAFC),
    surfaceCard: Color(0xFFFFFFFF),
    surfaceElevated: Color(0xFFF8FAFC),
    surfaceSubtle: Color(0xFFF1F5F9),
    hover: Color(0xFFF1F5F9),
    borderSubtle: Color(0xFFE2E8F0),
    textPrimary: Color(0xFF0F172A),
    textSecondary: Color(0xFF475569),
    textMuted: Color(0xFF64748B),
    accentPrimary: Color(0xFF2563EB),
    accentHover: Color(0xFF1D4ED8),
    accentLight: Color(0xFFEFF6FF),
    statusSuccess: Color(0xFF16A34A),
    statusWarning: Color(0xFFD97706),
    statusDanger: Color(0xFFDC2626),
    statusInfo: Color(0xFF0284C7),
  );

  static const dark = NexStockPalette(
    brightness: Brightness.dark,
    backgroundPrimary: Color(0xFF0B1120),
    surfaceCard: Color(0xFF111827),
    surfaceElevated: Color(0xFF1E293B),
    surfaceSubtle: Color(0xFF0F172A),
    hover: Color(0xFF1E293B),
    borderSubtle: Color(0xFF1E293B),
    textPrimary: Color(0xFFF8FAFC),
    textSecondary: Color(0xFF94A3B8),
    textMuted: Color(0xFF94A3B8),
    accentPrimary: Color(0xFF3B82F6),
    accentHover: Color(0xFF60A5FA),
    accentLight: Color(0xFF1E293B),
    statusSuccess: Color(0xFF16A34A),
    statusWarning: Color(0xFFD97706),
    statusDanger: Color(0xFFDC2626),
    statusInfo: Color(0xFF0284C7),
  );
}

class NexStockSpacing {
  static const double radiusSm = 6;
  static const double radiusMd = 8;
  static const double radiusLg = 12;
  static const double minTouchTarget = 44;
  static const double cardPadding = 16;
}

extension NexStockPaletteContext on BuildContext {
  NexStockPalette get nx =>
      Theme.of(this).brightness == Brightness.dark
          ? NexStockPalette.dark
          : NexStockPalette.light;
}
