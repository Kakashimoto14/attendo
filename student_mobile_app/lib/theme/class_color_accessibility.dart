import 'dart:math' as math;

import 'package:flutter/material.dart';

/// Readable colors derived from the instructor-selected class color.
///
/// The supplied color remains the source of the class identity. Tints and
/// edge colors are only adjusted when needed for contrast against the current
/// theme surface.
class ClassColorAccessibility {
  const ClassColorAccessibility._();

  static Color onClassColor(Color classColor, Color surface) {
    final background = Color.alphaBlend(classColor, surface);
    final blackContrast = contrastRatio(Colors.black, background);
    final whiteContrast = contrastRatio(Colors.white, background);
    return blackContrast >= whiteContrast ? Colors.black : Colors.white;
  }

  static Color tintOnSurface({
    required Color classColor,
    required Color surface,
    required Color foreground,
    required Brightness brightness,
  }) {
    var alpha = brightness == Brightness.dark ? .24 : .12;
    while (alpha > .001) {
      final candidate = Color.alphaBlend(
        classColor.withValues(alpha: alpha),
        surface,
      );
      if (contrastRatio(foreground, candidate) >= 4.5) return candidate;
      alpha *= .75;
    }
    return surface;
  }

  /// Keeps the class hue while ensuring its accent edge is visible on a
  /// surface at the WCAG 3:1 non-text contrast threshold.
  static Color accentOnSurface(Color classColor, Color surface) {
    final opaqueClassColor = Color.alphaBlend(classColor, surface);
    if (contrastRatio(opaqueClassColor, surface) >= 3) {
      return opaqueClassColor;
    }

    final target = contrastRatio(Colors.black, surface) >=
            contrastRatio(Colors.white, surface)
        ? Colors.black
        : Colors.white;
    var low = 0.0;
    var high = 1.0;
    for (var iteration = 0; iteration < 24; iteration++) {
      final amount = (low + high) / 2;
      final candidate = Color.lerp(opaqueClassColor, target, amount)!;
      if (contrastRatio(candidate, surface) >= 3) {
        high = amount;
      } else {
        low = amount;
      }
    }
    return Color.lerp(opaqueClassColor, target, high)!;
  }

  /// Finds a class-derived edge color that separates a component from both
  /// its fill and the surface around it when both thresholds are achievable.
  /// If the two surfaces are too similar for that, the edge remains visible
  /// against the surrounding surface.
  static Color accentBetweenSurfaces(
    Color classColor,
    Color componentSurface,
    Color surroundingSurface,
  ) {
    final source = Color.alphaBlend(classColor, componentSurface);
    double minimumContrast(Color candidate) => math.min(
          contrastRatio(candidate, componentSurface),
          contrastRatio(candidate, surroundingSurface),
        );

    if (minimumContrast(source) >= 3) return source;
    Color? closestAccent;
    var closestAmount = double.infinity;
    for (final target in [Colors.black, Colors.white]) {
      for (var step = 1; step <= 256; step++) {
        final amount = step / 256;
        final candidate = Color.lerp(source, target, amount)!;
        if (minimumContrast(candidate) >= 3 && amount < closestAmount) {
          closestAccent = candidate;
          closestAmount = amount;
          break;
        }
      }
    }
    return closestAccent ?? accentOnSurface(classColor, surroundingSurface);
  }

  static double contrastRatio(Color foreground, Color background) {
    final foregroundLuminance = _luminance(foreground);
    final backgroundLuminance = _luminance(background);
    final lighter = foregroundLuminance > backgroundLuminance
        ? foregroundLuminance
        : backgroundLuminance;
    final darker = foregroundLuminance > backgroundLuminance
        ? backgroundLuminance
        : foregroundLuminance;
    return (lighter + .05) / (darker + .05);
  }

  static double _luminance(Color color) {
    double linearize(int channel) {
      final value = channel / 255;
      return value <= .04045
          ? value / 12.92
          : math.pow((value + .055) / 1.055, 2.4).toDouble();
    }

    return .2126 * linearize((color.r * 255.0).round().clamp(0, 255)) +
        .7152 * linearize((color.g * 255.0).round().clamp(0, 255)) +
        .0722 * linearize((color.b * 255.0).round().clamp(0, 255));
  }
}