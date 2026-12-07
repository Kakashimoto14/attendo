import 'dart:async';
import 'dart:convert';
import 'dart:math';

import 'package:firebase_messaging/firebase_messaging.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter_local_notifications/flutter_local_notifications.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'student_class_api.dart';

const studentPushChannelId = 'attendo_student_alerts';
const _deviceIdPreferenceKey = 'student_push_device_id';

abstract interface class StudentPushNotifications {
  Stream<String> get openedClassIds;
  Future<void> initialize();
  Future<bool> synchronize();
  Future<bool> enable();
  Future<void> disable();
  Future<void> signOut();
  Future<void> dispose();
}

class FirebaseStudentPushNotifications implements StudentPushNotifications {
  FirebaseStudentPushNotifications({
    required StudentClassApi api,
    FirebaseMessaging? messaging,
    FlutterLocalNotificationsPlugin? localNotifications,
  })  : _api = api,
        _messaging = messaging,
        _localNotifications =
            localNotifications ?? FlutterLocalNotificationsPlugin();

  final StudentClassApi _api;
  final FirebaseMessaging? _messaging;
  final FlutterLocalNotificationsPlugin _localNotifications;
  final StreamController<String> _openedClassController =
      StreamController<String>.broadcast();
  StreamSubscription<String>? _tokenRefreshSubscription;
  StreamSubscription<RemoteMessage>? _foregroundSubscription;
  StreamSubscription<RemoteMessage>? _openedMessageSubscription;
  bool _initialized = false;
  bool _enabled = false;
  bool _localNotificationsReady = false;

  FirebaseMessaging get _firebaseMessaging =>
      _messaging ?? FirebaseMessaging.instance;

  @override
  Stream<String> get openedClassIds => _openedClassController.stream;

  @override
  Future<void> initialize() async {
    if (_initialized) return;
    _initialized = true;
    try {
      const androidSettings =
          AndroidInitializationSettings('@mipmap/ic_launcher');
      const initializationSettings = InitializationSettings(
        android: androidSettings,
      );
      await _localNotifications.initialize(
        settings: initializationSettings,
        onDidReceiveNotificationResponse: (response) {
          _publishPayload(response.payload);
        },
      );
      final androidPlugin =
          _localNotifications.resolvePlatformSpecificImplementation<
              AndroidFlutterLocalNotificationsPlugin>();
      await androidPlugin?.createNotificationChannel(
        const AndroidNotificationChannel(
          studentPushChannelId,
          'Student class notifications',
          description: 'QR attendance session alerts',
          importance: Importance.high,
        ),
      );
      _localNotificationsReady = true;

      _foregroundSubscription = FirebaseMessaging.onMessage.listen(
        (message) => unawaited(_showForegroundMessage(message)),
      );
      _openedMessageSubscription = FirebaseMessaging.onMessageOpenedApp.listen(
        _publishMessage,
      );
      final initialMessage = await _firebaseMessaging.getInitialMessage();
      if (initialMessage != null) _publishMessage(initialMessage);
    } on Exception catch (error, stackTrace) {
      // Widget tests and unsupported platforms may not have Firebase plugins.
      // Keep the app usable; an explicit attempt to enable reports failure.
      if (kDebugMode) {
        debugPrint(
            'Push notifications could not initialize: $error\n$stackTrace');
      }
    }
  }

  @override
  Future<bool> synchronize() async {
    final enabled = await _api.getPushNotificationsEnabled();
    _enabled = enabled;
    if (!enabled) return false;
    final settings = await _firebaseMessaging.getNotificationSettings();
    if (!_permissionGranted(settings.authorizationStatus)) {
      await _api.setPushNotificationsEnabled(false);
      _enabled = false;
      return false;
    }
    await _registerCurrentToken();
    _listenForTokenRefresh();
    return true;
  }

  @override
  Future<bool> enable() async {
    final settings = await _firebaseMessaging.requestPermission(
      alert: true,
      badge: true,
      sound: true,
      provisional: false,
    );
    if (!_permissionGranted(settings.authorizationStatus)) return false;

    await _api.setPushNotificationsEnabled(true);
    _enabled = true;
    try {
      await _registerCurrentToken();
      _listenForTokenRefresh();
      return true;
    } on Exception {
      _enabled = false;
      await _api.setPushNotificationsEnabled(false);
      rethrow;
    }
  }

  @override
  Future<void> disable() async {
    await _api.setPushNotificationsEnabled(false);
    _enabled = false;
    await _tokenRefreshSubscription?.cancel();
    _tokenRefreshSubscription = null;
  }

  @override
  Future<void> signOut() async {
    _enabled = false;
    await _tokenRefreshSubscription?.cancel();
    _tokenRefreshSubscription = null;
    final deviceId = await _getDeviceId();
    try {
      await _api.unregisterPushDevice(deviceId);
    } finally {
      // Delete the local token even when the backend is unreachable, so a
      // stale account token cannot continue receiving notifications.
      try {
        await _firebaseMessaging.deleteToken();
      } on Exception catch (error) {
        if (kDebugMode)
          debugPrint('Unable to clear the signed-out FCM token: $error');
      }
    }
  }

  @override
  Future<void> dispose() async {
    await _tokenRefreshSubscription?.cancel();
    await _foregroundSubscription?.cancel();
    await _openedMessageSubscription?.cancel();
    await _openedClassController.close();
  }

  bool _permissionGranted(AuthorizationStatus status) =>
      status == AuthorizationStatus.authorized ||
      status == AuthorizationStatus.provisional;

  Future<void> _registerCurrentToken() async {
    final token = await _firebaseMessaging.getToken();
    if (token == null || token.isEmpty) {
      throw StateError('Firebase did not provide a device token.');
    }
    await _api.registerPushDevice(
      deviceId: await _getDeviceId(),
      token: token,
    );
  }

  void _listenForTokenRefresh() {
    if (_tokenRefreshSubscription != null) return;
    _tokenRefreshSubscription = _firebaseMessaging.onTokenRefresh.listen(
      (token) async {
        if (!_enabled || token.isEmpty) return;
        try {
          await _api.registerPushDevice(
            deviceId: await _getDeviceId(),
            token: token,
          );
        } on Exception catch (error) {
          if (kDebugMode)
            debugPrint(
                'Unable to refresh the push device registration: $error');
        }
      },
    );
  }

  Future<String> _getDeviceId() async {
    final preferences = await SharedPreferences.getInstance();
    final existing = preferences.getString(_deviceIdPreferenceKey);
    if (existing != null && existing.length >= 16) return existing;
    final random = Random.secure();
    final deviceId = List<int>.generate(32, (_) => random.nextInt(16))
        .map((digit) => digit.toRadixString(16))
        .join();
    await preferences.setString(_deviceIdPreferenceKey, deviceId);
    return deviceId;
  }

  Future<void> _showForegroundMessage(RemoteMessage message) async {
    if (!_localNotificationsReady || message.notification == null) return;
    final classId = message.data['classId'];
    final payload = classId is String ? jsonEncode({'classId': classId}) : null;
    try {
      await _localNotifications.show(
        id: message.hashCode,
        title: message.notification!.title,
        body: message.notification!.body,
        notificationDetails: const NotificationDetails(
          android: AndroidNotificationDetails(
            studentPushChannelId,
            'Student class notifications',
            channelDescription: 'QR attendance session alerts',
            importance: Importance.high,
            priority: Priority.high,
          ),
        ),
        payload: payload,
      );
    } on Exception catch (error) {
      if (kDebugMode)
        debugPrint('Unable to show a foreground push alert: $error');
    }
  }

  void _publishMessage(RemoteMessage message) {
    final classId = message.data['classId'];
    if (classId is String && classId.isNotEmpty) {
      _openedClassController.add(classId);
    }
  }

  void _publishPayload(String? payload) {
    if (payload == null || payload.isEmpty) return;
    try {
      final data = jsonDecode(payload);
      if (data is Map<String, dynamic> && data['classId'] is String) {
        final classId = data['classId'] as String;
        if (classId.isNotEmpty) _openedClassController.add(classId);
      }
    } on FormatException {
      // Ignore a stale or malformed local notification payload.
    }
  }
}
