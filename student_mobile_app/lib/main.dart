import 'package:flutter/material.dart';
import 'package:firebase_core/firebase_core.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'auth/student_auth_service.dart';
import 'firebase_options.dart';
import 'navigation/app_navigator.dart';
import 'services/student_class_api.dart';
import 'services/student_push_notifications.dart';
import 'theme/app_theme.dart';

Future<void> main() async {
  WidgetsFlutterBinding.ensureInitialized();
  await Firebase.initializeApp(
    options: DefaultFirebaseOptions.currentPlatform,
  );
  runApp(const AttendoStudentApp());
}

class AttendoStudentApp extends StatefulWidget {
  const AttendoStudentApp({
    super.key,
    this.authService,
    this.classApi,
    this.pushNotifications,
  });

  final StudentAuthService? authService;
  final StudentClassApi? classApi;
  final StudentPushNotifications? pushNotifications;

  @override
  State<AttendoStudentApp> createState() => _AttendoStudentAppState();
}

class _AttendoStudentAppState extends State<AttendoStudentApp> {
  static const _darkModePreferenceKey = 'student_dark_mode';
  static const _accentColorPreferenceKey = 'student_accent_color';
  ThemeMode _themeMode = ThemeMode.light;
  AccentColor _accentColor = AccentColor.blue;

  @override
  void initState() {
    super.initState();
    _loadThemePreference();
  }

  Future<void> _loadThemePreference() async {
    try {
      final preferences = await SharedPreferences.getInstance();
      if (!mounted) return;
      setState(() {
        _themeMode = preferences.getBool(_darkModePreferenceKey) == true
            ? ThemeMode.dark
            : ThemeMode.light;
        _accentColor = AccentColor.values.firstWhere(
          (color) =>
              color.name == preferences.getString(_accentColorPreferenceKey),
          orElse: () => AccentColor.blue,
        );
      });
    } on Exception catch (error, stackTrace) {
      FlutterError.reportError(
        FlutterErrorDetails(
          exception: error,
          stack: stackTrace,
          library: 'Attendo Student theme preferences',
          context: ErrorDescription('while loading the saved theme'),
        ),
      );
    }
  }

  Future<bool> _setThemeMode(ThemeMode mode) async {
    setState(() => _themeMode = mode);
    try {
      final preferences = await SharedPreferences.getInstance();
      return await preferences.setBool(
        _darkModePreferenceKey,
        mode == ThemeMode.dark,
      );
    } on Exception catch (error, stackTrace) {
      FlutterError.reportError(
        FlutterErrorDetails(
          exception: error,
          stack: stackTrace,
          library: 'Attendo Student theme preferences',
          context: ErrorDescription('while saving the selected theme'),
        ),
      );
      return false;
    }
  }

  Future<bool> _setAccentColor(AccentColor color) async {
    setState(() => _accentColor = color);
    try {
      final preferences = await SharedPreferences.getInstance();
      return await preferences.setString(_accentColorPreferenceKey, color.name);
    } on Exception catch (error, stackTrace) {
      FlutterError.reportError(
        FlutterErrorDetails(
          exception: error,
          stack: stackTrace,
          library: 'Attendo Student appearance preferences',
          context: ErrorDescription('while saving the selected accent color'),
        ),
      );
      return false;
    }
  }

  @override
  Widget build(BuildContext context) {
    final accent = _accentColor.color;
    return MaterialApp(
      title: 'Attendo Student',
      debugShowCheckedModeBanner: false,
      theme: AppTheme.light(accent: accent),
      darkTheme: AppTheme.dark(accent: accent),
      themeMode: _themeMode,
      home: AppNavigator(
        themeMode: _themeMode,
        onThemeModeChanged: _setThemeMode,
        accentColor: _accentColor,
        onAccentColorChanged: _setAccentColor,
        authService: widget.authService,
        classApi: widget.classApi,
        pushNotifications: widget.pushNotifications,
      ),
    );
  }
}
