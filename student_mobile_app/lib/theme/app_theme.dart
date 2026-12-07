import 'package:flutter/material.dart';

enum AccentColor {
  blue,
  purple,
  teal,
  green;

  String get label => switch (this) {
        blue => 'Blue',
        purple => 'Purple',
        teal => 'Teal',
        green => 'Green',
      };

  Color get color => switch (this) {
        blue => const Color(0xFF0878D1),
        purple => const Color(0xFF7C3AED),
        teal => const Color(0xFF0F766E),
        green => const Color(0xFF15803D),
      };
}

class AppTheme {
  static const brand = Color(0xFF0878D1);
  static const brandDark = Color(0xFF0759A5);
  static const ink = Color(0xFF172033);
  static const muted = Color(0xFF697586);
  static const line = Color(0xFFE4E9F0);
  static const canvas = Color(0xFFF5F7FB);
  static const softBlue = Color(0xFFEAF4FC);
  static const green = Color(0xFF15803D);
  static const red = Color(0xFFBE123C);

  static ThemeData light({Color accent = brand}) {
    final scheme = ColorScheme.fromSeed(
      seedColor: accent,
      primary: accent,
      surface: Colors.white,
      error: red,
    ).copyWith(
      primary: accent,
      primaryContainer: accent.withValues(alpha: .12),
      onPrimaryContainer: accent,
    );
    return ThemeData(
      useMaterial3: true,
      colorScheme: scheme,
      scaffoldBackgroundColor: canvas,
      fontFamily: 'Inter',
      textTheme: const TextTheme(
        headlineSmall: TextStyle(
          color: ink,
          fontSize: 25,
          fontWeight: FontWeight.w800,
          letterSpacing: -0.7,
        ),
        titleLarge: TextStyle(
          color: ink,
          fontSize: 20,
          fontWeight: FontWeight.w700,
        ),
        titleMedium: TextStyle(
          color: ink,
          fontSize: 16,
          fontWeight: FontWeight.w700,
        ),
        bodyMedium: TextStyle(color: ink, fontSize: 14, height: 1.45),
        bodySmall: TextStyle(color: muted, fontSize: 12, height: 1.4),
      ),
      inputDecorationTheme: InputDecorationTheme(
        filled: true,
        fillColor: Colors.white,
        contentPadding: const EdgeInsets.symmetric(
          horizontal: 15,
          vertical: 15,
        ),
        border: OutlineInputBorder(
          borderRadius: BorderRadius.circular(13),
          borderSide: const BorderSide(color: line),
        ),
        enabledBorder: OutlineInputBorder(
          borderRadius: BorderRadius.circular(13),
          borderSide: const BorderSide(color: line),
        ),
        focusedBorder: OutlineInputBorder(
          borderRadius: BorderRadius.circular(13),
          borderSide: BorderSide(color: accent, width: 1.5),
        ),
        errorBorder: OutlineInputBorder(
          borderRadius: BorderRadius.circular(13),
          borderSide: const BorderSide(color: red),
        ),
      ),
      elevatedButtonTheme: ElevatedButtonThemeData(
        style: ElevatedButton.styleFrom(
          backgroundColor: accent,
          foregroundColor: Colors.white,
          minimumSize: const Size.fromHeight(52),
          shape: RoundedRectangleBorder(
            borderRadius: BorderRadius.circular(13),
          ),
          textStyle: const TextStyle(fontWeight: FontWeight.w700, fontSize: 15),
        ),
      ),
      outlinedButtonTheme: OutlinedButtonThemeData(
        style: OutlinedButton.styleFrom(
          foregroundColor: accent,
          minimumSize: const Size.fromHeight(50),
          side: const BorderSide(color: line),
          shape: RoundedRectangleBorder(
            borderRadius: BorderRadius.circular(13),
          ),
        ),
      ),
      cardTheme: CardThemeData(
        color: Colors.white,
        elevation: 0,
        margin: EdgeInsets.zero,
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(18),
          side: const BorderSide(color: line),
        ),
      ),
    );
  }

  static ThemeData dark({Color accent = brand}) {
    const surface = Color(0xFF172331);
    const raisedSurface = Color(0xFF202E3D);
    const darkInk = Color(0xFFE7EEF6);
    const darkMuted = Color(0xFFAFBAC8);
    const darkLine = Color(0xFF354454);
    final accentHighlight = Color.lerp(accent, Colors.white, .28)!;
    final scheme = ColorScheme.fromSeed(
      seedColor: accent,
      brightness: Brightness.dark,
    ).copyWith(
      primary: accent,
      primaryContainer: Color.alphaBlend(
        accent.withValues(alpha: .24),
        raisedSurface,
      ),
      onPrimaryContainer: accentHighlight,
      onPrimary: Colors.white,
      secondary: accent,
      onSecondary: Colors.white,
      surface: surface,
      onSurface: darkInk,
      surfaceContainerHighest: raisedSurface,
      onSurfaceVariant: darkMuted,
      outline: darkLine,
      outlineVariant: darkLine,
      error: const Color(0xFFFF8A9E),
    );

    return ThemeData(
      useMaterial3: true,
      colorScheme: scheme,
      scaffoldBackgroundColor: const Color(0xFF101923),
      fontFamily: 'Inter',
      dividerColor: darkLine,
      iconTheme: const IconThemeData(color: darkInk),
      textTheme: const TextTheme(
        headlineSmall: TextStyle(
          color: darkInk,
          fontSize: 25,
          fontWeight: FontWeight.w800,
          letterSpacing: -0.7,
        ),
        titleLarge: TextStyle(
          color: darkInk,
          fontSize: 20,
          fontWeight: FontWeight.w700,
        ),
        titleMedium: TextStyle(
          color: darkInk,
          fontSize: 16,
          fontWeight: FontWeight.w700,
        ),
        bodyMedium: TextStyle(color: darkInk, fontSize: 14, height: 1.45),
        bodySmall: TextStyle(color: darkMuted, fontSize: 12, height: 1.4),
      ),
      inputDecorationTheme: InputDecorationTheme(
        filled: true,
        fillColor: raisedSurface,
        labelStyle: const TextStyle(color: darkMuted),
        floatingLabelStyle: TextStyle(color: accentHighlight),
        hintStyle: const TextStyle(color: darkMuted),
        prefixIconColor: darkMuted,
        contentPadding: const EdgeInsets.symmetric(
          horizontal: 15,
          vertical: 15,
        ),
        border: OutlineInputBorder(
          borderRadius: BorderRadius.circular(13),
          borderSide: const BorderSide(color: darkLine),
        ),
        enabledBorder: OutlineInputBorder(
          borderRadius: BorderRadius.circular(13),
          borderSide: const BorderSide(color: darkLine),
        ),
        focusedBorder: OutlineInputBorder(
          borderRadius: BorderRadius.circular(13),
          borderSide: BorderSide(color: accent, width: 1.5),
        ),
        errorBorder: OutlineInputBorder(
          borderRadius: BorderRadius.circular(13),
          borderSide: const BorderSide(color: Color(0xFFFF8A9E)),
        ),
      ),
      elevatedButtonTheme: ElevatedButtonThemeData(
        style: ElevatedButton.styleFrom(
          backgroundColor: accent,
          foregroundColor: Colors.white,
          minimumSize: const Size.fromHeight(52),
          shape: RoundedRectangleBorder(
            borderRadius: BorderRadius.circular(13),
          ),
          textStyle: const TextStyle(fontWeight: FontWeight.w700, fontSize: 15),
        ),
      ),
      outlinedButtonTheme: OutlinedButtonThemeData(
        style: OutlinedButton.styleFrom(
          foregroundColor: accent,
          minimumSize: const Size.fromHeight(50),
          side: const BorderSide(color: darkLine),
          shape: RoundedRectangleBorder(
            borderRadius: BorderRadius.circular(13),
          ),
        ),
      ),
      cardTheme: CardThemeData(
        color: surface,
        elevation: 0,
        margin: EdgeInsets.zero,
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(18),
          side: const BorderSide(color: darkLine),
        ),
      ),
      listTileTheme: ListTileThemeData(iconColor: accent),
      textButtonTheme: TextButtonThemeData(
        style: TextButton.styleFrom(foregroundColor: accentHighlight),
      ),
      drawerTheme: const DrawerThemeData(backgroundColor: surface),
      dialogTheme: const DialogThemeData(
        backgroundColor: surface,
        surfaceTintColor: Colors.transparent,
      ),
      bottomSheetTheme: const BottomSheetThemeData(
        backgroundColor: surface,
        surfaceTintColor: Colors.transparent,
        modalBackgroundColor: surface,
      ),
      popupMenuTheme: const PopupMenuThemeData(
        color: raisedSurface,
        surfaceTintColor: Colors.transparent,
      ),
      snackBarTheme: SnackBarThemeData(
        backgroundColor: raisedSurface,
        contentTextStyle: const TextStyle(color: darkInk),
        actionTextColor: accentHighlight,
      ),
      textSelectionTheme: TextSelectionThemeData(
        cursorColor: accentHighlight,
        selectionColor: accent.withValues(alpha: .35),
        selectionHandleColor: accentHighlight,
      ),
    );
  }
}
