import 'package:attendo_student/theme/app_theme.dart';
import 'package:attendo_student/theme/class_color_accessibility.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';

const _instructorClassColors = <Color>[
  Color(0xFF433878),
  Color(0xFF2A405C),
  Color(0xFF2E4D60),
  Color(0xFF234E52),
  Color(0xFF264D44),
  Color(0xFF2F4A38),
  Color(0xFF4F5330),
  Color(0xFF694C29),
  Color(0xFF703D2A),
  Color(0xFF70303E),
  Color(0xFF66334E),
  Color(0xFF4E3767),
];

void main() {
  test(
    'class color text, tint, and indicator contrast hold in light and dark themes',
    () {
      final themes = [AppTheme.light(), AppTheme.dark()];

      for (final theme in themes) {
        final surface = theme.colorScheme.surface;
        final onSurface = theme.colorScheme.onSurface;
        final actualBrightness = theme.brightness;
        for (final classColor in _instructorClassColors) {
          final classBackground = Color.alphaBlend(classColor, surface);
          final classForeground =
              ClassColorAccessibility.onClassColor(classColor, surface);
          final tint = ClassColorAccessibility.tintOnSurface(
            classColor: classColor,
            surface: surface,
            foreground: onSurface,
            brightness: actualBrightness,
          );
          final accent = ClassColorAccessibility.accentBetweenSurfaces(
            classColor,
            classBackground,
            surface,
          );

          expect(
            ClassColorAccessibility.contrastRatio(
              classForeground,
              classBackground,
            ),
            greaterThanOrEqualTo(4.5),
          );
          expect(
            ClassColorAccessibility.contrastRatio(onSurface, tint),
            greaterThanOrEqualTo(4.5),
          );
          final fillContrast =
              ClassColorAccessibility.contrastRatio(accent, classBackground);
          final surfaceContrast =
              ClassColorAccessibility.contrastRatio(accent, surface);
          expect(surfaceContrast, greaterThanOrEqualTo(3));
          if (ClassColorAccessibility.contrastRatio(
                classBackground,
                surface,
              ) >=
              9) {
            expect(fillContrast, greaterThanOrEqualTo(3));
          }
        }
      }
    },
  );
}
