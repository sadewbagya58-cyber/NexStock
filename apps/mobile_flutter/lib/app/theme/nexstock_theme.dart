import 'package:flutter/material.dart';

import 'nexstock_tokens.dart';

ThemeData buildNexStockTheme(NexStockPalette palette) {
  final isDark = palette.brightness == Brightness.dark;
  final scheme = ColorScheme(
    brightness: palette.brightness,
    primary: palette.accentPrimary,
    onPrimary: Colors.white,
    secondary: palette.statusInfo,
    onSecondary: Colors.white,
    error: palette.statusDanger,
    onError: Colors.white,
    surface: palette.surfaceCard,
    onSurface: palette.textPrimary,
    outline: palette.borderSubtle,
    surfaceContainerHighest: palette.surfaceElevated,
  );

  return ThemeData(
    useMaterial3: true,
    brightness: palette.brightness,
    colorScheme: scheme,
    scaffoldBackgroundColor: palette.backgroundPrimary,
    dividerColor: palette.borderSubtle,
    appBarTheme: AppBarTheme(
      backgroundColor: palette.surfaceCard,
      foregroundColor: palette.textPrimary,
      elevation: 0,
      scrolledUnderElevation: 1,
      surfaceTintColor: Colors.transparent,
      titleTextStyle: TextStyle(
        color: palette.textPrimary,
        fontSize: 17,
        fontWeight: FontWeight.w700,
        letterSpacing: -0.2,
      ),
      shape: Border(bottom: BorderSide(color: palette.borderSubtle)),
    ),
    cardTheme: CardThemeData(
      color: palette.surfaceCard,
      elevation: 0,
      margin: EdgeInsets.zero,
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(NexStockSpacing.radiusLg),
        side: BorderSide(color: palette.borderSubtle),
      ),
    ),
    inputDecorationTheme: InputDecorationTheme(
      filled: true,
      fillColor: palette.surfaceCard,
      contentPadding: const EdgeInsets.symmetric(horizontal: 14, vertical: 12),
      border: OutlineInputBorder(
        borderRadius: BorderRadius.circular(NexStockSpacing.radiusMd),
        borderSide: BorderSide(color: palette.borderSubtle),
      ),
      enabledBorder: OutlineInputBorder(
        borderRadius: BorderRadius.circular(NexStockSpacing.radiusMd),
        borderSide: BorderSide(color: palette.borderSubtle),
      ),
      focusedBorder: OutlineInputBorder(
        borderRadius: BorderRadius.circular(NexStockSpacing.radiusMd),
        borderSide: BorderSide(color: palette.accentPrimary, width: 1.6),
      ),
      labelStyle: TextStyle(color: palette.textSecondary, fontSize: 13),
      hintStyle: TextStyle(color: palette.textMuted, fontSize: 14),
    ),
    elevatedButtonTheme: ElevatedButtonThemeData(
      style: ElevatedButton.styleFrom(
        backgroundColor: palette.accentPrimary,
        foregroundColor: Colors.white,
        minimumSize: const Size(NexStockSpacing.minTouchTarget, NexStockSpacing.minTouchTarget),
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(NexStockSpacing.radiusMd),
        ),
        elevation: 0,
        textStyle: const TextStyle(fontWeight: FontWeight.w600, fontSize: 14),
      ),
    ),
    outlinedButtonTheme: OutlinedButtonThemeData(
      style: OutlinedButton.styleFrom(
        foregroundColor: palette.textPrimary,
        backgroundColor: isDark ? palette.surfaceElevated : palette.surfaceCard,
        side: BorderSide(color: palette.borderSubtle),
        minimumSize: const Size(NexStockSpacing.minTouchTarget, NexStockSpacing.minTouchTarget),
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(NexStockSpacing.radiusMd),
        ),
        textStyle: const TextStyle(fontWeight: FontWeight.w600, fontSize: 14),
      ),
    ),
    navigationBarTheme: NavigationBarThemeData(
      backgroundColor: palette.surfaceCard,
      indicatorColor: palette.accentLight,
      labelTextStyle: WidgetStateProperty.resolveWith((states) {
        final selected = states.contains(WidgetState.selected);
        return TextStyle(
          fontSize: 11,
          fontWeight: selected ? FontWeight.w700 : FontWeight.w500,
          color: selected ? palette.accentPrimary : palette.textSecondary,
        );
      }),
      iconTheme: WidgetStateProperty.resolveWith((states) {
        final selected = states.contains(WidgetState.selected);
        return IconThemeData(
          color: selected ? palette.accentPrimary : palette.textSecondary,
        );
      }),
    ),
  );
}

/// Isometric NexStock brand logo (SVG path faithful vector painter paired with bold brand title).
class NexStockBrandLogo extends StatelessWidget {
  const NexStockBrandLogo({
    super.key,
    this.iconSize = 26,
    this.showLabel = true,
    this.fontSize = 19,
  });

  final double iconSize;
  final bool showLabel;
  final double fontSize;

  @override
  Widget build(BuildContext context) {
    final accent = Theme.of(context).colorScheme.primary;
    return Row(
      mainAxisSize: MainAxisSize.min,
      children: [
        CustomPaint(
          size: Size.square(iconSize),
          painter: _NexStockCubePainter(color: accent),
        ),
        if (showLabel) ...[
          const SizedBox(width: 8),
          Text(
            'NexStock',
            style: TextStyle(
              color: accent,
              fontSize: fontSize,
              fontWeight: FontWeight.w800,
              letterSpacing: -0.4,
            ),
          ),
        ],
      ],
    );
  }
}

class _NexStockCubePainter extends CustomPainter {
  const _NexStockCubePainter({required this.color});
  final Color color;

  @override
  void paint(Canvas canvas, Size size) {
    final sx = size.width / 24.0;
    final sy = size.height / 24.0;
    final paint = Paint()
      ..color = color
      ..style = PaintingStyle.stroke
      ..strokeWidth = 2.0 * sx
      ..strokeCap = StrokeCap.round
      ..strokeJoin = StrokeJoin.round;

    final hex = Path()
      ..moveTo(12 * sx, 2 * sy)
      ..lineTo(20.66 * sx, 7 * sy)
      ..lineTo(20.66 * sx, 17 * sy)
      ..lineTo(12 * sx, 22 * sy)
      ..lineTo(3.34 * sx, 17 * sy)
      ..lineTo(3.34 * sx, 7 * sy)
      ..close();
    canvas.drawPath(hex, paint);

    final yTop = Path()
      ..moveTo(3.34 * sx, 7 * sy)
      ..lineTo(12 * sx, 12 * sy)
      ..lineTo(20.66 * sx, 7 * sy);
    canvas.drawPath(yTop, paint);
    canvas.drawLine(Offset(12 * sx, 22 * sy), Offset(12 * sx, 12 * sy), paint);
  }

  @override
  bool shouldRepaint(covariant _NexStockCubePainter oldDelegate) =>
      oldDelegate.color != color;
}
