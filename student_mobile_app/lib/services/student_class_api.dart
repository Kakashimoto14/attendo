import 'dart:async';
import 'dart:convert';
import 'dart:io';

import '../auth/student_auth_service.dart';
import '../models/attendance_check_in.dart';
import '../models/class_code.dart';
import '../models/class_record.dart';

const _defaultApiBaseUrl = String.fromEnvironment(
  'ATTENDO_API_BASE_URL',
  defaultValue: 'http://10.0.2.2:8000',
);

enum StudentClassApiError {
  invalidCode,
  archived,
  duplicate,
  attendanceInProgress,
  invalidAttendanceToken,
  duplicateAttendance,
  notEnrolled,
  inactiveAttendanceSession,
  classMismatch,
  duplicateStudentNumber,
  profileValidation,
  unauthorized,
  network,
  service,
}

class StudentClassApiException implements Exception {
  const StudentClassApiException(this.kind, this.message);

  final StudentClassApiError kind;
  final String message;

  @override
  String toString() => message;
}

abstract interface class StudentClassApi {
  Future<ClassRecord> previewClass(String code);
  Future<void> enroll(String code);
  Future<void> unenroll(String classId);
  Future<List<ClassRecord>> listEnrolledClasses();
  Future<List<String>> listClassmates(String classId);
  Future<List<AttendanceCheckInResponse>> listClassAttendance(String classId);
  Future<AttendanceCheckInResponse> checkIn(String classId, String token);
  Future<StudentProfile> updateProfile(StudentProfile profile);
  Future<bool> getPushNotificationsEnabled();
  Future<void> setPushNotificationsEnabled(bool enabled);
  Future<void> registerPushDevice({
    required String deviceId,
    required String token,
  });
  Future<void> unregisterPushDevice(String deviceId);
  Future<void> deleteAccount();
  void close();
}

class FastApiStudentClassApi implements StudentClassApi {
  FastApiStudentClassApi({
    required Future<String> Function() getIdToken,
    Future<String> Function()? forceRefreshIdToken,
    String baseUrl = _defaultApiBaseUrl,
    HttpClient? client,
  })  : _getIdToken = getIdToken,
        _forceRefreshIdToken = forceRefreshIdToken,
        _baseUrl = baseUrl.replaceFirst(RegExp(r'/+$'), ''),
        _client = client ?? HttpClient() {
    final uri = Uri.tryParse(_baseUrl);
    if (uri == null ||
        !{'http', 'https'}.contains(uri.scheme) ||
        uri.host.isEmpty) {
      throw ArgumentError.value(baseUrl, 'baseUrl', 'Must be an HTTP(S) URL.');
    }
    _client.connectionTimeout = const Duration(seconds: 10);
  }

  final Future<String> Function() _getIdToken;
  final Future<String> Function()? _forceRefreshIdToken;
  final String _baseUrl;
  final HttpClient _client;

  @override
  Future<ClassRecord> previewClass(String code) async {
    final normalizedCode = _requireNormalizedCode(code);
    final data = await _request(
      'POST',
      '/student/enrollments/preview',
      body: {'code': normalizedCode},
    );
    if (data is! Map<String, dynamic>) {
      throw const StudentClassApiException(
        StudentClassApiError.service,
        'The class service returned invalid class information.',
      );
    }
    try {
      return ClassRecord.fromJson(data);
    } on FormatException catch (error) {
      throw StudentClassApiException(
        StudentClassApiError.service,
        error.message,
      );
    }
  }

  @override
  Future<void> enroll(String code) async {
    final normalizedCode = _requireNormalizedCode(code);
    final data = await _request(
      'POST',
      '/student/enrollments',
      body: {'code': normalizedCode},
    );
    if (data is! Map<String, dynamic> ||
        data['classId'] is! String ||
        data['studentId'] is! String) {
      throw const StudentClassApiException(
        StudentClassApiError.service,
        'The class service returned an invalid enrollment response.',
      );
    }
  }

  @override
  Future<void> unenroll(String classId) async {
    if (classId.trim().isEmpty || classId.contains('/')) {
      throw const StudentClassApiException(
        StudentClassApiError.service,
        'The class could not be identified. Refresh your class list and try again.',
      );
    }

    await _request(
      'DELETE',
      '/student/classes/${Uri.encodeComponent(classId)}/enrollment',
      responseErrorBuilder: _unenrollmentError,
    );
  }

  @override
  Future<List<ClassRecord>> listEnrolledClasses() async {
    final data = await _request('GET', '/student/enrollments');
    if (data is! List) {
      throw const StudentClassApiException(
        StudentClassApiError.service,
        'The class service returned an invalid enrollment list.',
      );
    }
    try {
      return data
          .map((item) {
            if (item is! Map<String, dynamic>) {
              throw const FormatException('Enrollment data is invalid.');
            }
            return ClassRecord.fromJson(item);
          })
          .where((item) => !item.archived)
          .toList();
    } on FormatException catch (error) {
      throw StudentClassApiException(
        StudentClassApiError.service,
        error.message,
      );
    }
  }

  @override
  Future<List<String>> listClassmates(String classId) async {
    if (classId.trim().isEmpty || classId.contains('/')) {
      throw const StudentClassApiException(
        StudentClassApiError.service,
        'The class could not be identified. Refresh your class list and try again.',
      );
    }

    final data = await _request(
      'GET',
      '/student/classes/${Uri.encodeComponent(classId)}/classmates',
    );
    if (data is! List || data.any((item) => item is! String)) {
      throw const StudentClassApiException(
        StudentClassApiError.service,
        'The class service returned invalid classmate information.',
      );
    }
    return data.cast<String>();
  }

  @override
  Future<List<AttendanceCheckInResponse>> listClassAttendance(
    String classId,
  ) async {
    final data = await _request(
      'GET',
      '/student/classes/${Uri.encodeComponent(classId)}/attendance-records',
      responseErrorBuilder: _classAttendanceError,
    );
    if (data is! List) {
      throw const StudentClassApiException(
        StudentClassApiError.service,
        'The attendance service returned an invalid history list.',
      );
    }
    try {
      return data.map((item) {
        if (item is! Map<String, dynamic>) {
          throw const FormatException('Attendance history data is invalid.');
        }
        final record = AttendanceCheckInResponse.fromJson(item);
        if (record.classId != classId) {
          throw const FormatException(
            'Attendance history contained a record for a different class.',
          );
        }
        return record;
      }).toList();
    } on FormatException catch (error) {
      throw StudentClassApiException(
        StudentClassApiError.service,
        error.message,
      );
    }
  }

  @override
  Future<AttendanceCheckInResponse> checkIn(
    String classId,
    String token,
  ) async {
    if (!RegExp(r'^[A-Za-z0-9_-]{43}$').hasMatch(token)) {
      throw const StudentClassApiException(
        StudentClassApiError.invalidAttendanceToken,
        'This QR code is invalid or has expired. Ask the instructor for the current code.',
      );
    }

    final data = await _request(
      'POST',
      '/student/attendance/check-in',
      body: {
        'token': token,
        'classId': classId,
      },
      responseErrorBuilder: _attendanceCheckInError,
    );
    if (data is! Map<String, dynamic>) {
      throw const StudentClassApiException(
        StudentClassApiError.service,
        'The attendance service returned an invalid check-in response.',
      );
    }
    try {
      return AttendanceCheckInResponse.fromJson(data);
    } on FormatException catch (error) {
      throw StudentClassApiException(
        StudentClassApiError.service,
        error.message,
      );
    }
  }

  @override
  Future<void> deleteAccount() async {
    await _request(
      'DELETE',
      '/account',
      forceRefreshToken: true,
      responseErrorBuilder: _accountDeletionError,
    );
  }

  @override
  Future<StudentProfile> updateProfile(StudentProfile profile) async {
    final data = await _request(
      'PUT',
      '/student/profile',
      body: {
        'fullName': profile.fullName.trim(),
        'studentNumber': profile.studentNumber.trim(),
        'course': profile.course.trim(),
        'section': profile.section.trim(),
        'yearLevel': profile.yearLevel,
      },
      responseErrorBuilder: _profileUpdateError,
      retryUnauthorized: true,
    );
    if (data is! Map<String, dynamic>) {
      throw const StudentClassApiException(
        StudentClassApiError.service,
        'The profile service returned invalid profile information.',
      );
    }
    try {
      return StudentProfile(
        fullName: _requiredProfileString(data, 'fullName'),
        email: profile.email,
        studentNumber: _requiredProfileString(data, 'studentNumber'),
        course: _requiredProfileString(data, 'course'),
        section: _requiredProfileString(data, 'section'),
        yearLevel: _requiredProfileString(data, 'yearLevel'),
        profilePictureKey: profile.profilePictureKey,
      );
    } on FormatException catch (error) {
      throw StudentClassApiException(
        StudentClassApiError.service,
        error.message,
      );
    }
  }

  @override
  Future<bool> getPushNotificationsEnabled() async {
    final data = await _request('GET', '/student/push-notifications');
    if (data is! Map<String, dynamic> || data['enabled'] is! bool) {
      throw const StudentClassApiException(
        StudentClassApiError.service,
        'Push notification settings could not be read.',
      );
    }
    return data['enabled'] as bool;
  }

  @override
  Future<void> setPushNotificationsEnabled(bool enabled) async {
    await _request(
      'PUT',
      '/student/push-notifications',
      body: {'enabled': enabled},
      retryUnauthorized: true,
    );
  }

  @override
  Future<void> registerPushDevice({
    required String deviceId,
    required String token,
  }) async {
    await _request(
      'PUT',
      '/student/push-notifications/device',
      body: {'deviceId': deviceId, 'token': token},
      retryUnauthorized: true,
    );
  }

  @override
  Future<void> unregisterPushDevice(String deviceId) async {
    await _request(
      'DELETE',
      '/student/push-notifications/device',
      body: {'deviceId': deviceId},
      retryUnauthorized: true,
    );
  }

  String _requiredProfileString(Map<String, dynamic> data, String field) {
    final value = data[field];
    if (value is! String || value.isEmpty) {
      throw FormatException('The profile service returned invalid $field.');
    }
    return value;
  }

  String _requireNormalizedCode(String code) {
    final normalized = normalizeClassCode(code);
    if (normalized == null) {
      throw const StudentClassApiException(
        StudentClassApiError.invalidCode,
        'Enter a valid class code.',
      );
    }
    return normalized;
  }

  Future<Object?> _request(
    String method,
    String path, {
    Map<String, Object?>? body,
    StudentClassApiException Function(int, Object?)? responseErrorBuilder,
    bool forceRefreshToken = false,
    bool retryUnauthorized = false,
  }) async {
    var token = await _idToken(forceRefresh: forceRefreshToken);
    try {
      for (var attempt = 0;; attempt++) {
        final request = await _client
            .openUrl(method, Uri.parse('$_baseUrl$path'))
            .timeout(const Duration(seconds: 15));
        request.headers
          ..set(HttpHeaders.acceptHeader, 'application/json')
          ..set(HttpHeaders.authorizationHeader, 'Bearer $token');
        if (body != null) {
          request.headers.contentType = ContentType.json;
          request.write(jsonEncode(body));
        }

        final response = await request.close().timeout(
              const Duration(seconds: 15),
            );
        if (response.statusCode == HttpStatus.unauthorized &&
            (method == 'GET' || retryUnauthorized) &&
            attempt == 0 &&
            _forceRefreshIdToken != null) {
          await response.drain<void>();
          token = await _idToken(forceRefresh: true);
          continue;
        }

        final responseText = await utf8.decoder
            .bind(response)
            .join()
            .timeout(const Duration(seconds: 15));
        final responseData =
            responseText.isEmpty ? null : jsonDecode(responseText);
        if (response.statusCode < 200 || response.statusCode >= 300) {
          throw (responseErrorBuilder ?? _responseError)(
            response.statusCode,
            responseData,
          );
        }
        return responseData;
      }
    } on StudentClassApiException {
      rethrow;
    } on SocketException {
      throw const StudentClassApiException(
        StudentClassApiError.network,
        'Unable to reach the class service. Check your connection and try again.',
      );
    } on TimeoutException {
      throw const StudentClassApiException(
        StudentClassApiError.network,
        'The class service took too long to respond. Try again.',
      );
    } on HttpException {
      throw const StudentClassApiException(
        StudentClassApiError.network,
        'Unable to reach the class service. Check your connection and try again.',
      );
    } on IOException {
      throw const StudentClassApiException(
        StudentClassApiError.network,
        'Unable to reach the class service. Check your connection and try again.',
      );
    } on FormatException {
      throw const StudentClassApiException(
        StudentClassApiError.service,
        'The class service returned an invalid response.',
      );
    }
  }

  StudentClassApiException _profileUpdateError(int statusCode, Object? body) {
    final detail = body is Map<String, dynamic> && body['detail'] is String
        ? (body['detail'] as String).toLowerCase()
        : '';
    if (statusCode == 409 && detail.contains('student number')) {
      return const StudentClassApiException(
        StudentClassApiError.duplicateStudentNumber,
        'That student number is already in use. Check the number and try again.',
      );
    }
    if (statusCode == 422) {
      return const StudentClassApiException(
        StudentClassApiError.profileValidation,
        'Check your name, student number, and year level, then try again.',
      );
    }
    return _responseError(statusCode, body);
  }

  Future<String> _idToken({bool forceRefresh = false}) async {
    try {
      final token = forceRefresh && _forceRefreshIdToken != null
          ? await _forceRefreshIdToken()
          : await _getIdToken();
      if (token.isEmpty) {
        throw const StudentClassApiException(
          StudentClassApiError.unauthorized,
          'Sign in again to continue.',
        );
      }
      return token;
    } on StudentAuthFailure catch (error) {
      throw StudentClassApiException(
        StudentClassApiError.unauthorized,
        error.message,
      );
    }
  }

  StudentClassApiException _responseError(int statusCode, Object? body) {
    final detail = body is Map<String, dynamic> && body['detail'] is String
        ? (body['detail'] as String).toLowerCase()
        : '';
    if (statusCode == 401 || statusCode == 403) {
      return const StudentClassApiException(
        StudentClassApiError.unauthorized,
        'Your student session is not authorized. Sign in again.',
      );
    }
    if (statusCode == 404 || statusCode == 422) {
      return const StudentClassApiException(
        StudentClassApiError.invalidCode,
        'That class code or invitation was not found.',
      );
    }
    if (statusCode == 409 && detail.contains('archived')) {
      return const StudentClassApiException(
        StudentClassApiError.archived,
        'This class is archived and cannot be joined.',
      );
    }
    if (statusCode == 409 && detail.contains('already enrolled')) {
      return const StudentClassApiException(
        StudentClassApiError.duplicate,
        'You are already enrolled in this class.',
      );
    }
    if (statusCode == 409) {
      return const StudentClassApiException(
        StudentClassApiError.invalidCode,
        'This class invitation is invalid or has been replaced.',
      );
    }
    return const StudentClassApiException(
      StudentClassApiError.service,
      'The class service could not complete the request. Try again.',
    );
  }

  StudentClassApiException _accountDeletionError(int statusCode, Object? body) {
    final detail = body is Map<String, dynamic> && body['detail'] is String
        ? body['detail'] as String
        : '';
    if (statusCode == 409 && detail.isNotEmpty) {
      return StudentClassApiException(StudentClassApiError.service, detail);
    }
    if (statusCode == 403) {
      return const StudentClassApiException(
        StudentClassApiError.unauthorized,
        'Reauthenticate with your current sign-in method, then try again.',
      );
    }
    if (statusCode == 401) {
      return const StudentClassApiException(
        StudentClassApiError.unauthorized,
        'Your session has ended. Sign in again before deleting your account.',
      );
    }
    return const StudentClassApiException(
      StudentClassApiError.service,
      'Account deletion could not be fully completed. Retry to finish it; contact support if the problem continues.',
    );
  }

  StudentClassApiException _attendanceCheckInError(
    int statusCode,
    Object? body,
  ) {
    final detail = body is Map<String, dynamic> && body['detail'] is String
        ? (body['detail'] as String).toLowerCase()
        : '';
    if ((statusCode == 401 || statusCode == 422) &&
        (statusCode == 422 || detail.contains('attendance token'))) {
      return const StudentClassApiException(
        StudentClassApiError.invalidAttendanceToken,
        'This QR code is invalid or has expired. Ask the instructor for the current code.',
      );
    }
    if (statusCode == 403 && detail.contains('not enrolled')) {
      return const StudentClassApiException(
        StudentClassApiError.notEnrolled,
        'You are not enrolled in this class.',
      );
    }
    if (statusCode == 409 && detail.contains('already been recorded')) {
      return const StudentClassApiException(
        StudentClassApiError.duplicateAttendance,
        'Your attendance has already been recorded for this session.',
      );
    }
    if (statusCode == 409 && detail.contains('selected class')) {
      return const StudentClassApiException(
        StudentClassApiError.classMismatch,
        'This QR code belongs to a different class. Scan the code for this class.',
      );
    }
    if (statusCode == 409 && detail.contains('no longer active')) {
      return const StudentClassApiException(
        StudentClassApiError.inactiveAttendanceSession,
        'This attendance session has ended. Ask your instructor for assistance.',
      );
    }
    if (statusCode == 401 || statusCode == 403) {
      return const StudentClassApiException(
        StudentClassApiError.unauthorized,
        'Your student session is not authorized. Sign in again.',
      );
    }
    return const StudentClassApiException(
      StudentClassApiError.service,
      'The attendance service could not complete the check-in. Try again.',
    );
  }

  StudentClassApiException _classAttendanceError(int statusCode, Object? body) {
    final detail = body is Map<String, dynamic> && body['detail'] is String
        ? (body['detail'] as String).toLowerCase()
        : '';
    if (statusCode == 403 && detail.contains('not enrolled')) {
      return const StudentClassApiException(
        StudentClassApiError.notEnrolled,
        'You are not enrolled in this class.',
      );
    }
    return _responseError(statusCode, body);
  }

  StudentClassApiException _unenrollmentError(int statusCode, Object? body) {
    final detail = body is Map<String, dynamic> && body['detail'] is String
        ? (body['detail'] as String).toLowerCase()
        : '';
    if (statusCode == 404 && detail.contains('not enrolled')) {
      return const StudentClassApiException(
        StudentClassApiError.notEnrolled,
        'You are no longer enrolled in this class. Refresh your class list.',
      );
    }
    if (statusCode == 404) {
      return const StudentClassApiException(
        StudentClassApiError.service,
        'This class is no longer available. Refresh your class list and try again.',
      );
    }
    if (statusCode == 409 && detail.contains('attendance is active')) {
      return const StudentClassApiException(
        StudentClassApiError.attendanceInProgress,
        'You cannot leave while attendance is active. Try again after the session ends.',
      );
    }
    return _responseError(statusCode, body);
  }

  @override
  void close() {
    _client.close(force: true);
  }
}
