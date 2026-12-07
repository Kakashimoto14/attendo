import 'dart:convert';
import 'dart:io';

import 'package:attendo_student/models/attendance_check_in.dart';
import 'package:attendo_student/models/class_record.dart';
import 'package:attendo_student/services/student_class_api.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  late HttpServer server;
  late FastApiStudentClassApi api;
  late List<_CapturedRequest> requests;
  int? responseStatus;
  String? responseDetail;
  String? responseBody;
  var tokenRequestCount = 0;
  var forcedTokenRequestCount = 0;
  var unauthorizedResponsesRemaining = 0;

  setUp(() async {
    requests = [];
    responseStatus = null;
    responseDetail = null;
    responseBody = null;
    tokenRequestCount = 0;
    forcedTokenRequestCount = 0;
    unauthorizedResponsesRemaining = 0;
    server = await HttpServer.bind(InternetAddress.loopbackIPv4, 0);
    server.listen((request) async {
      final body = await utf8.decoder.bind(request).join();
      requests.add(_CapturedRequest(
        method: request.method,
        path: request.uri.path,
        authorization: request.headers.value(HttpHeaders.authorizationHeader),
        body: body,
      ));

      if (unauthorizedResponsesRemaining > 0) {
        unauthorizedResponsesRemaining--;
        request.response.statusCode = HttpStatus.unauthorized;
        request.response.write(jsonEncode({'detail': 'Invalid token'}));
      } else if (responseStatus != null) {
        final status = responseStatus!;
        request.response.statusCode = status;
        request.response.write(jsonEncode({'detail': responseDetail ?? ''}));
      } else if (responseBody != null) {
        request.response.write(responseBody!);
      } else if (request.uri.path == '/student/enrollments') {
        if (request.method == 'POST') {
          request.response.statusCode = HttpStatus.created;
          request.response.write(jsonEncode({
            'classId': 'class-1',
            'studentId': 'student-1',
          }));
        } else {
          request.response.write(jsonEncode([_classJson()]));
        }
      } else if (request.uri.path.endsWith('/classmates')) {
        request.response.write(jsonEncode(['Avery Student', 'Morgan Student']));
      } else if (request.method == 'DELETE' &&
          request.uri.path.endsWith('/enrollment')) {
        request.response.statusCode = HttpStatus.noContent;
      } else if (request.uri.path.startsWith('/student/classes/')) {
        request.response.write(jsonEncode([_attendanceJson()]));
      } else if (request.uri.path == '/student/attendance/check-in') {
        request.response.statusCode = HttpStatus.created;
        request.response.write(jsonEncode(_attendanceJson()));
      } else if (request.uri.path == '/student/profile') {
        request.response.write(jsonEncode({
          'fullName': 'Dela Cruz, Juan Carlos M.',
          'studentNumber': '24-67482',
          'course': 'BS Information Technology',
          'section': 'BSIT 3-A',
          'yearLevel': '3rd Year',
        }));
      } else {
        request.response.write(jsonEncode(_classJson()));
      }
      await request.response.close();
    });
    api = FastApiStudentClassApi(
      getIdToken: () async => 'fresh-firebase-token-${++tokenRequestCount}',
      forceRefreshIdToken: () async =>
          'forced-firebase-token-${++forcedTokenRequestCount}',
      baseUrl: 'http://${server.address.address}:${server.port}',
    );
  });

  tearDown(() async {
    api.close();
    await server.close(force: true);
  });

  test('previews use the authenticated backend request and class details',
      () async {
    final item = await api.previewClass(' abcd-efgh ');

    expect(requests.single.method, 'POST');
    expect(requests.single.path, '/student/enrollments/preview');
    expect(
      requests.single.authorization,
      'Bearer fresh-firebase-token-1',
    );
    expect(jsonDecode(requests.single.body), {'code': 'ABCD-EFGH'});
    expect(item, isA<ClassRecord>());
    expect(item.id, 'class-1');
    expect(item.name, 'Applied Mathematics');
    expect(item.scheduleLabel, 'Mon, Wed · 8:00 AM - 9:30 AM');
    expect(item.schedule, hasLength(2));
    expect(item.instructor, 'Dr. Sofia Lim');
    expect(item.color, const Color(0xFF433878));
  });

  test('profile updates send only approved fields with Firebase auth',
      () async {
    final saved = await api.updateProfile(const StudentProfile(
      fullName: 'Dela Cruz, Juan Carlos M.',
      email: 'student@example.test',
      studentNumber: '24-67482',
      course: 'BS Information Technology',
      section: 'BSIT 3-A',
      yearLevel: '3rd Year',
    ));

    expect(requests.single.method, 'PUT');
    expect(requests.single.path, '/student/profile');
    expect(requests.single.authorization, 'Bearer fresh-firebase-token-1');
    expect(jsonDecode(requests.single.body), {
      'fullName': 'Dela Cruz, Juan Carlos M.',
      'studentNumber': '24-67482',
      'course': 'BS Information Technology',
      'section': 'BSIT 3-A',
      'yearLevel': '3rd Year',
    });
    expect(saved.yearLevel, '3rd Year');
    expect(saved.email, 'student@example.test');
  });

  test('profile update refreshes Firebase token once after 401', () async {
    unauthorizedResponsesRemaining = 1;
    await api.updateProfile(const StudentProfile(
      fullName: 'Rivera, Jordan',
      email: 'student@example.test',
      studentNumber: '24-67482',
      course: 'BSIT',
      section: '3-A',
      yearLevel: '1st Year',
    ));
    expect(requests, hasLength(2));
    expect(requests[0].authorization, 'Bearer fresh-firebase-token-1');
    expect(requests[1].authorization, 'Bearer forced-firebase-token-1');
  });

  test('push preference and device requests use authenticated backend routes',
      () async {
    responseBody = jsonEncode({'enabled': true});
    expect(await api.getPushNotificationsEnabled(), isTrue);
    responseBody = jsonEncode({'enabled': true});
    await api.setPushNotificationsEnabled(true);
    responseBody = jsonEncode({'registered': true});
    await api.registerPushDevice(
      deviceId: 'test-device-id-123456',
      token: 'fcm-device-token-for-api-test-0123456789',
    );
    await api.unregisterPushDevice('test-device-id-123456');

    expect(requests.map((request) => (request.method, request.path)), [
      ('GET', '/student/push-notifications'),
      ('PUT', '/student/push-notifications'),
      ('PUT', '/student/push-notifications/device'),
      ('DELETE', '/student/push-notifications/device'),
    ]);
    expect(
        requests.every((request) =>
            request.authorization?.startsWith('Bearer fresh-firebase-token-') ??
            false),
        isTrue);
    expect(jsonDecode(requests[1].body), {'enabled': true});
    expect(jsonDecode(requests[2].body), {
      'deviceId': 'test-device-id-123456',
      'token': 'fcm-device-token-for-api-test-0123456789',
    });
    expect(jsonDecode(requests[3].body), {
      'deviceId': 'test-device-id-123456',
    });
  });

  test('profile update maps duplicate and invalid field responses', () async {
    responseStatus = HttpStatus.conflict;
    responseDetail = 'Student number is already in use';
    await expectLater(
      api.updateProfile(_profileForUpdate()),
      throwsA(isA<StudentClassApiException>().having(
        (error) => error.kind,
        'kind',
        StudentClassApiError.duplicateStudentNumber,
      )),
    );

    responseStatus = HttpStatus.unprocessableEntity;
    responseDetail = 'Invalid profile';
    await expectLater(
      api.updateProfile(_profileForUpdate()),
      throwsA(isA<StudentClassApiException>().having(
        (error) => error.kind,
        'kind',
        StudentClassApiError.profileValidation,
      )),
    );
  });

  test('enrolls with the backend request shape and lists backend classes',
      () async {
    await api.enroll('abcd-efgh');
    final classes = await api.listEnrolledClasses();

    expect(requests.map((request) => request.path), [
      '/student/enrollments',
      '/student/enrollments',
    ]);
    expect(requests.first.method, 'POST');
    expect(jsonDecode(requests.first.body), {'code': 'ABCD-EFGH'});
    expect(requests.first.authorization, 'Bearer fresh-firebase-token-1');
    expect(requests.last.method, 'GET');
    expect(requests.last.authorization, 'Bearer fresh-firebase-token-2');
    expect(classes.single.id, 'class-1');
  });

  test('does not expose archived classes returned by enrollment service',
      () async {
    responseBody = jsonEncode([
      _classJson(),
      {
        ..._classJson(),
        'id': 'archived-class',
        'classId': 'archived-class',
        'archived': true
      },
    ]);

    final classes = await api.listEnrolledClasses();

    expect(classes.map((item) => item.id), ['class-1']);
  });

  test('unenrolls the authenticated student from the selected class', () async {
    await api.unenroll('class-1');

    expect(requests.single.method, 'DELETE');
    expect(requests.single.path, '/student/classes/class-1/enrollment');
    expect(requests.single.authorization, 'Bearer fresh-firebase-token-1');
    expect(requests.single.body, isEmpty);
  });

  test('maps missing enrollment and active attendance errors', () async {
    responseStatus = HttpStatus.notFound;
    responseDetail = 'Student is not enrolled in this class';
    await _expectError(
        api.unenroll('class-1'), StudentClassApiError.notEnrolled);

    responseStatus = HttpStatus.conflict;
    responseDetail =
        'You cannot leave while attendance is active or being finalized';
    await _expectError(
      api.unenroll('class-1'),
      StudentClassApiError.attendanceInProgress,
    );
  });

  test('loads attendance history for the selected class', () async {
    final records = await api.listClassAttendance('class-1');

    expect(requests.single.method, 'GET');
    expect(requests.single.path, '/student/classes/class-1/attendance-records');
    expect(
      requests.single.authorization,
      'Bearer fresh-firebase-token-1',
    );
    expect(records.single.classId, 'class-1');
    expect(records.single.status, 'Present');
  });

  test('loads classmate names from the selected authenticated class', () async {
    final classmates = await api.listClassmates('class-1');

    expect(requests.single.method, 'GET');
    expect(requests.single.path, '/student/classes/class-1/classmates');
    expect(requests.single.authorization, 'Bearer fresh-firebase-token-1');
    expect(classmates, ['Avery Student', 'Morgan Student']);
  });

  test('rejects malformed classmates response data', () async {
    responseBody = jsonEncode(['Avery Student', 42]);

    await expectLater(
      api.listClassmates('class-1'),
      throwsA(isA<StudentClassApiException>().having(
        (error) => error.kind,
        'kind',
        StudentClassApiError.service,
      )),
    );
  });

  test('rejects attendance history returned for a different class', () async {
    responseBody = jsonEncode([
      {..._attendanceJson(), 'classId': 'another-class'},
    ]);

    await _expectError(
      api.listClassAttendance('class-1'),
      StudentClassApiError.service,
    );
  });

  test('maps invalid codes, archived classes, duplicate enrollment, and auth',
      () async {
    responseStatus = HttpStatus.notFound;
    await _expectError(
      api.previewClass('ABCD-EFGH'),
      StudentClassApiError.invalidCode,
    );

    responseStatus = HttpStatus.conflict;
    responseDetail = 'Class is archived';
    await _expectError(
      api.previewClass('ABCD-EFGH'),
      StudentClassApiError.archived,
    );

    responseDetail = 'Student is already enrolled';
    await _expectError(
      api.enroll('ABCD-EFGH'),
      StudentClassApiError.duplicate,
    );

    responseStatus = HttpStatus.forbidden;
    responseDetail = 'Student is not enrolled in this class';
    await _expectError(
      api.listEnrolledClasses(),
      StudentClassApiError.unauthorized,
    );
  });

  test('refreshes once and retries an idempotent GET after 401', () async {
    unauthorizedResponsesRemaining = 1;

    final classes = await api.listEnrolledClasses();

    expect(classes.single.id, 'class-1');
    expect(requests, hasLength(2));
    expect(requests.every((request) => request.method == 'GET'), isTrue);
    expect(requests[0].authorization, 'Bearer fresh-firebase-token-1');
    expect(requests[1].authorization, 'Bearer forced-firebase-token-1');
    expect(forcedTokenRequestCount, 1);
  });

  test('does not retry attendance check-in after 401', () async {
    unauthorizedResponsesRemaining = 1;

    await _expectError(
      api.checkIn('class-1', _validQrToken),
      StudentClassApiError.unauthorized,
    );

    expect(requests, hasLength(1));
    expect(forcedTokenRequestCount, 0);
  });

  test(
      'deletion uses a freshly refreshed token and is not automatically retried',
      () async {
    await api.deleteAccount();
    expect(requests.single.method, 'DELETE');
    expect(requests.single.path, '/account');
    expect(requests.single.authorization, 'Bearer forced-firebase-token-1');

    requests.clear();
    responseStatus = HttpStatus.unauthorized;
    await _expectError(
      api.deleteAccount(),
      StudentClassApiError.unauthorized,
    );
    expect(requests, hasLength(1));
  });

  test('maps network failures and rejects malformed codes before sending',
      () async {
    await _expectError(
      api.previewClass('ABCD-*FGH'),
      StudentClassApiError.invalidCode,
    );
    expect(requests, isEmpty);

    await server.close(force: true);
    await _expectError(
      api.listEnrolledClasses(),
      StudentClassApiError.network,
    );
    await _expectError(
      api.checkIn('class-1', _validQrToken),
      StudentClassApiError.network,
    );
  });

  test('check-in sends the selected class and QR token with Firebase auth',
      () async {
    final result = await api.checkIn('class-1', _validQrToken);

    expect(requests.single.method, 'POST');
    expect(requests.single.path, '/student/attendance/check-in');
    expect(
      requests.single.authorization,
      'Bearer fresh-firebase-token-1',
    );
    expect(jsonDecode(requests.single.body), {
      'token': _validQrToken,
      'classId': 'class-1',
    });
    expect(result, isA<AttendanceCheckInResponse>());
    expect(result.studentId, 'student-1');
    expect(result.status, 'Present');
    expect(result.recordedAt, DateTime.utc(2026, 11, 14, 12, 30));
  });

  test('check-in maps invalid, duplicate, enrollment, and auth responses',
      () async {
    responseStatus = HttpStatus.unauthorized;
    responseDetail = 'Invalid or expired attendance token';
    await _expectError(
      api.checkIn('class-1', _validQrToken),
      StudentClassApiError.invalidAttendanceToken,
    );

    responseStatus = HttpStatus.conflict;
    responseDetail = 'Attendance has already been recorded';
    await _expectError(
      api.checkIn('class-1', _validQrToken),
      StudentClassApiError.duplicateAttendance,
    );

    responseDetail = 'The attendance session is no longer active';
    await _expectError(
      api.checkIn('class-1', _validQrToken),
      StudentClassApiError.inactiveAttendanceSession,
    );

    responseStatus = HttpStatus.forbidden;
    responseDetail = 'Student is not enrolled in this class';
    await _expectError(
      api.checkIn('class-1', _validQrToken),
      StudentClassApiError.notEnrolled,
    );

    responseStatus = HttpStatus.unauthorized;
    responseDetail = 'Invalid or expired Firebase ID token';
    await _expectError(
      api.checkIn('class-1', _validQrToken),
      StudentClassApiError.unauthorized,
    );

    responseStatus = HttpStatus.conflict;
    responseDetail = 'The scanned QR code does not match the selected class';
    await _expectError(
      api.checkIn('class-1', _validQrToken),
      StudentClassApiError.classMismatch,
    );
  });

  test('check-in maps unexpected server errors and rejects malformed tokens',
      () async {
    await _expectError(
      api.checkIn(
        'class-1',
        'not-a-token',
      ),
      StudentClassApiError.invalidAttendanceToken,
    );
    expect(requests, isEmpty);

    responseStatus = HttpStatus.internalServerError;
    await _expectError(
      api.checkIn('class-1', _validQrToken),
      StudentClassApiError.service,
    );
  });
}

StudentProfile _profileForUpdate() => const StudentProfile(
      fullName: 'Rivera, Jordan',
      email: 'student@example.test',
      studentNumber: '24-67482',
      course: 'BSIT',
      section: '3-A',
      yearLevel: '1st Year',
    );

const _validQrToken = 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa';

Map<String, Object?> _attendanceJson() => {
      'id': 'student-1',
      'classId': 'class-1',
      'sessionId': 'session-1',
      'studentId': 'student-1',
      'status': 'Present',
      'recordedAt': '2026-11-14T12:30:00Z',
    };

Future<void> _expectError(
  Future<Object?> request,
  StudentClassApiError expected,
) async {
  try {
    await request;
    fail('Expected a StudentClassApiException.');
  } on StudentClassApiException catch (error) {
    expect(error.kind, expected);
    expect(error.message, isNotEmpty);
  }
}

Map<String, Object?> _classJson() => {
      'classId': 'class-1',
      'id': 'class-1',
      'name': 'Applied Mathematics',
      'section': 'MATH 3C',
      'code': 'ABCD-EFGH',
      'room': 'Room 101',
      'color': 'rgba(67, 56, 120, 1)',
      'instructor': 'Dr. Sofia Lim',
      'schedule': [
        {'day': 'Monday', 'start': '08:00', 'end': '09:30'},
        {'day': 'Wednesday', 'start': '08:00', 'end': '09:30'},
      ],
      'archived': false,
    };

class _CapturedRequest {
  const _CapturedRequest({
    required this.method,
    required this.path,
    required this.authorization,
    required this.body,
  });

  final String method;
  final String path;
  final String? authorization;
  final String body;
}
