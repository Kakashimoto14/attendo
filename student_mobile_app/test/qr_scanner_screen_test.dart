import 'dart:async';

import 'package:attendo_student/models/attendance_check_in.dart';
import 'package:attendo_student/screens/qr/qr_scanner_screen.dart';
import 'package:attendo_student/services/student_class_api.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile_scanner/mobile_scanner.dart';

void main() {
  const token = 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa';

  testWidgets('a repeated QR detection submits only one check-in', (
    tester,
  ) async {
    final response = Completer<AttendanceCheckInResponse>();
    var requestCount = 0;
    await tester.pumpWidget(
      MaterialApp(
        home: QrScannerScreen(
          className: 'Information Management',
          classId: 'class-1',
          onCheckIn: (_, __) {
            requestCount++;
            return response.future;
          },
          scannerBuilder: (onTokenDetected) => Center(
            child: ElevatedButton(
              key: const ValueKey('emit-duplicate-qr'),
              onPressed: () {
                onTokenDetected(token);
                onTokenDetected(token);
              },
              child: const Text('Emit QR'),
            ),
          ),
        ),
      ),
    );

    await tester.tap(find.byKey(const ValueKey('emit-duplicate-qr')));
    await tester.pump();

    expect(requestCount, 1);
    expect(find.textContaining('Checking attendance'), findsOneWidget);

    response.complete(
      AttendanceCheckInResponse(
        id: 'student-uid',
        classId: 'class-1',
        sessionId: 'session-1',
        studentId: 'student-uid',
        status: 'Present',
        recordedAt: DateTime.utc(2026, 11, 14, 12, 30),
      ),
    );
    await tester.pumpAndSettle();

    expect(find.text('You’re checked in!'), findsOneWidget);
    expect(find.text('Attendance status: Present'), findsOneWidget);
  });

  testWidgets('a malformed QR value is rejected without a backend request', (
    tester,
  ) async {
    var requestCount = 0;
    await tester.pumpWidget(
      MaterialApp(
        home: QrScannerScreen(
          className: 'Information Management',
          classId: 'class-1',
          onCheckIn: (_, __) async {
            requestCount++;
            throw const StudentClassApiException(
              StudentClassApiError.service,
              'Unexpected request.',
            );
          },
          scannerBuilder: (onTokenDetected) => Center(
            child: ElevatedButton(
              key: const ValueKey('emit-invalid-qr'),
              onPressed: () => onTokenDetected('plain text'),
              child: const Text('Emit invalid QR'),
            ),
          ),
        ),
      ),
    );

    await tester.tap(find.byKey(const ValueKey('emit-invalid-qr')));
    await tester.pumpAndSettle();

    expect(requestCount, 0);
    expect(find.text('Unable to check in'), findsOneWidget);
    expect(find.textContaining('not an attendance code'), findsOneWidget);
    expect(find.text('Scan again'), findsOneWidget);
  });

  testWidgets('check-in errors are shown and can be retried', (tester) async {
    var checkInCount = 0;
    await tester.pumpWidget(MaterialApp(
      home: QrScannerScreen(
        className: 'Information Management',
        classId: 'class-1',
        onCheckIn: (_, __) async {
          checkInCount++;
          throw const StudentClassApiException(
            StudentClassApiError.inactiveAttendanceSession,
            'This attendance session has ended. Ask your instructor for assistance.',
          );
        },
        scannerBuilder: (onTokenDetected) => ElevatedButton(
          key: const ValueKey('emit-inactive-session-qr'),
          onPressed: () => onTokenDetected(token),
          child: const Text('Emit QR'),
        ),
      ),
    ));

    await tester.tap(find.byKey(const ValueKey('emit-inactive-session-qr')));
    await tester.pumpAndSettle();

    expect(checkInCount, 1);
    expect(find.textContaining('session has ended'), findsOneWidget);
    expect(find.text('Scan again'), findsOneWidget);
  });

  testWidgets('a failed check-in can retry scanning', (tester) async {
    var requestCount = 0;
    await tester.pumpWidget(
      MaterialApp(
        home: QrScannerScreen(
          className: 'Information Management',
          classId: 'class-1',
          onCheckIn: (_, __) async {
            requestCount++;
            if (requestCount == 1) {
              throw const StudentClassApiException(
                StudentClassApiError.invalidAttendanceToken,
                'This QR code is invalid or has expired.',
              );
            }
            return AttendanceCheckInResponse(
              id: 'student-uid',
              classId: 'class-1',
              sessionId: 'session-1',
              studentId: 'student-uid',
              status: 'Present',
              recordedAt: DateTime.utc(2026, 11, 14, 12, 30),
            );
          },
          scannerBuilder: (onTokenDetected) => Center(
            child: ElevatedButton(
              key: const ValueKey('emit-qr'),
              onPressed: () => onTokenDetected(token),
              child: const Text('Emit QR'),
            ),
          ),
        ),
      ),
    );

    await tester.tap(find.byKey(const ValueKey('emit-qr')));
    await tester.pumpAndSettle();
    expect(find.text('Scan again'), findsOneWidget);

    await tester.tap(find.text('Scan again'));
    await tester.pumpAndSettle();
    await tester.tap(find.byKey(const ValueKey('emit-qr')));
    await tester.pumpAndSettle();

    expect(requestCount, 2);
    expect(find.text('You’re checked in!'), findsOneWidget);
  });
  testWidgets('Scan Again restarts the owned camera controller',
      (tester) async {
    final controller = _FakeMobileScannerController();
    var requestCount = 0;
    await tester.pumpWidget(MaterialApp(
      home: QrScannerScreen(
        className: 'Information Management',
        classId: 'class-1',
        scannerController: controller,
        onCheckIn: (_, __) async {
          requestCount++;
          throw const StudentClassApiException(
            StudentClassApiError.duplicateAttendance,
            'Attendance is already recorded.',
          );
        },
        scannerBuilder: (onTokenDetected) => Center(
          child: ElevatedButton(
            key: const ValueKey('emit-camera-test-qr'),
            onPressed: () => onTokenDetected(token),
            child: const Text('Emit QR'),
          ),
        ),
      ),
    ));
    await tester.pumpAndSettle();
    expect(controller.startCount, 1);

    await tester.tap(find.byKey(const ValueKey('emit-camera-test-qr')));
    await tester.pumpAndSettle();
    expect(requestCount, 1);
    expect(find.text('Scan again'), findsOneWidget);
    expect(controller.stopCount, 1);

    await tester.tap(find.text('Scan again'));
    await tester.pumpAndSettle();
    expect(controller.startCount, 2);
    expect(controller.value.isRunning, isTrue);
  });

  testWidgets('granting camera permission continues after app resumes',
      (tester) async {
    final controller = _FakeMobileScannerController()
      ..startCompleter = Completer<void>();
    await tester.pumpWidget(MaterialApp(
      home: QrScannerScreen(
        className: 'Information Management',
        classId: 'class-1',
        scannerController: controller,
        scannerBuilder: (_) => const SizedBox.expand(),
        onCheckIn: (_, __) async => throw StateError('No scan expected.'),
      ),
    ));
    await tester.pump();
    expect(controller.startCount, 1);
    expect(find.text('Opening camera...'), findsOneWidget);

    tester.binding.handleAppLifecycleStateChanged(AppLifecycleState.inactive);
    tester.binding.handleAppLifecycleStateChanged(AppLifecycleState.resumed);
    await tester.pump();

    controller.startCompleter!.complete();
    await tester.pumpAndSettle();

    expect(controller.startCount, 1);
    expect(controller.stopCount, 0);
    expect(controller.value.isRunning, isTrue);
  });

  testWidgets('leaving while permission is pending disposes the controller',
      (tester) async {
    final controller = _FakeMobileScannerController()
      ..startCompleter = Completer<void>();
    await tester.pumpWidget(MaterialApp(
      home: QrScannerScreen(
        className: 'Information Management',
        classId: 'class-1',
        scannerController: controller,
        scannerBuilder: (_) => const SizedBox.expand(),
        onCheckIn: (_, __) async => throw StateError('No scan expected.'),
      ),
    ));
    await tester.pump();
    expect(controller.startCount, 1);

    await tester.pumpWidget(const MaterialApp(home: SizedBox.shrink()));
    controller.startCompleter!.complete();
    await tester.pumpAndSettle();

    expect(controller.disposeCount, 1);
  });

  testWidgets('a denied camera request can be retried', (tester) async {
    final controller = _FakeMobileScannerController()..denyNextStart = true;
    await tester.pumpWidget(MaterialApp(
      home: QrScannerScreen(
        className: 'Information Management',
        classId: 'class-1',
        scannerController: controller,
        scannerBuilder: (_) => const SizedBox.expand(),
        onCheckIn: (_, __) async => throw StateError('No scan expected.'),
      ),
    ));
    await tester.pumpAndSettle();

    expect(controller.startCount, 1);
    expect(find.text('Unable to check in'), findsOneWidget);
    expect(find.textContaining('Allow camera access'), findsOneWidget);

    controller.denyNextStart = false;
    await tester.tap(find.text('Scan again'));
    await tester.pumpAndSettle();

    expect(controller.startCount, 2);
    expect(controller.value.isRunning, isTrue);
    expect(find.text('Unable to check in'), findsNothing);
  });
}

class _FakeMobileScannerController extends MobileScannerController {
  _FakeMobileScannerController() : super(autoStart: false) {
    value = value.copyWith(isInitialized: true);
  }

  int startCount = 0;
  int stopCount = 0;
  int disposeCount = 0;
  Completer<void>? startCompleter;
  bool denyNextStart = false;

  @override
  Future<void> start({
    CameraFacing? cameraDirection,
    CameraLensType? cameraLensType,
  }) async {
    startCount++;
    value = value.copyWith(isStarting: true);
    await startCompleter?.future;
    if (denyNextStart) {
      value = value.copyWith(
        isInitialized: true,
        isStarting: false,
        isRunning: false,
        error: const MobileScannerException(
          errorCode: MobileScannerErrorCode.permissionDenied,
        ),
      );
    } else {
      value = value.copyWith(
        isInitialized: true,
        isStarting: false,
        isRunning: true,
      );
    }
  }

  @override
  Future<void> stop() async {
    stopCount++;
    value = value.copyWith(isRunning: false, isStarting: false);
  }

  @override
  Future<void> dispose() async {
    disposeCount++;
    await super.dispose();
  }
}
