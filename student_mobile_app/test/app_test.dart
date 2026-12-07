import 'dart:async';

import 'package:attendo_student/auth/student_auth_service.dart';
import 'package:attendo_student/main.dart';
import 'package:attendo_student/data/mock_student_store.dart';
import 'package:attendo_student/data/sample_data.dart';
import 'package:attendo_student/models/attendance_check_in.dart';
import 'package:attendo_student/models/class_code.dart';
import 'package:attendo_student/models/class_record.dart';
import 'package:attendo_student/navigation/class_join_link.dart';
import 'package:attendo_student/navigation/app_navigator.dart';
import 'package:attendo_student/screens/home/class_details_screen.dart';
import 'package:attendo_student/screens/home/join_class_screen.dart';
import 'package:attendo_student/services/student_class_api.dart';
import 'package:attendo_student/services/student_push_notifications.dart';
import 'package:attendo_student/theme/app_theme.dart';
import 'package:attendo_student/widgets/app_widgets.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_svg/flutter_svg.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shared_preferences/shared_preferences.dart';

Future<void> signIn(
  WidgetTester tester, {
  String email = 'jordan@school.edu',
  StudentClassApi? classApi,
  StudentAuthService? authService,
  StudentPushNotifications? pushNotifications,
}) async {
  await tester.pumpWidget(
    _testApp(
      classApi: classApi,
      authService: authService,
      pushNotifications: pushNotifications,
    ),
  );
  await tester.pumpAndSettle();
  await tester.enterText(find.byType(TextFormField).at(0), email);
  await tester.enterText(find.byType(TextFormField).at(1), 'Password123!');
  await tester.tap(find.text('Sign in'));
  await tester.pump(const Duration(milliseconds: 400));
  await tester.pumpAndSettle();
}

Widget _testApp({
  StudentAuthService? authService,
  StudentClassApi? classApi,
  StudentPushNotifications? pushNotifications,
}) =>
    AttendoStudentApp(
      authService: authService ?? _TestStudentAuthService(),
      classApi: classApi ?? _TestStudentClassApi(),
      pushNotifications: pushNotifications ?? _TestStudentPushNotifications(),
    );

Future<void> selectTab(WidgetTester tester, String label) async {
  await tester.tap(
    find.byKey(ValueKey('student-navigation-${label.toLowerCase()}')),
  );
  await tester.pumpAndSettle();
}

Future<void> _tapGoogleAndWaitForLinkDialog(WidgetTester tester) async {
  final button = find.text('Continue with Google');
  await tester.ensureVisible(button);
  await tester.tap(button);
  // The auth callback keeps its loading spinner active while the dialog is
  // open, and the focused password field also blinks. Pump only the transition.
  await tester.pump();
  await tester.pump(const Duration(milliseconds: 300));
}

class _TestStudentPushNotifications implements StudentPushNotifications {
  final _openedClassIds = StreamController<String>.broadcast();
  bool enabled = false;
  bool permissionGranted = true;
  int enableCount = 0;
  int disableCount = 0;
  int signOutCount = 0;

  @override
  Stream<String> get openedClassIds => _openedClassIds.stream;

  @override
  Future<void> initialize() async {}

  @override
  Future<bool> synchronize() async => enabled;

  @override
  Future<bool> enable() async {
    enableCount++;
    if (!permissionGranted) return false;
    enabled = true;
    return true;
  }

  @override
  Future<void> disable() async {
    disableCount++;
    enabled = false;
  }

  @override
  Future<void> signOut() async {
    signOutCount++;
  }

  @override
  Future<void> dispose() => _openedClassIds.close();
}

void main() {
  setUp(() => SharedPreferences.setMockInitialValues({}));

  test('successful class refresh replaces classes and preserves attendance',
      () {
    final store = MockStudentStore()
      ..replaceEnrolledClasses([sampleClasses.first]);
    final attendanceBeforeRefresh = List.of(store.attendance);

    store.replaceEnrolledClasses([]);
    expect(store.classes, isEmpty);
    expect(store.attendance, attendanceBeforeRefresh);

    store.replaceEnrolledClasses([sampleClasses.first]);
    expect(store.classes.map((item) => item.id), [sampleClasses.first.id]);
    expect(store.attendance, attendanceBeforeRefresh);
    store.dispose();
  });

  test('removing a class locally preserves its attendance history', () {
    final store = MockStudentStore()..replaceClasses([sampleClasses.first]);
    final history = store.attendance
        .where((record) => record.classId == sampleClasses.first.id)
        .toList();
    expect(history, isNotEmpty);

    store.removeClass(sampleClasses.first.id);

    expect(store.classById(sampleClasses.first.id), isNull);
    expect(
      store.attendance
          .where((record) => record.classId == sampleClasses.first.id),
      history,
    );
    store.dispose();
  });

  testWidgets('initial class load shows skeleton cards before results arrive',
      (tester) async {
    final api = _TestStudentClassApi()
      ..pendingClassList = Completer<List<ClassRecord>>();
    await tester.pumpWidget(_testApp(classApi: api));
    await tester.pumpAndSettle();
    await tester.enterText(
        find.byType(TextFormField).at(0), 'jordan@school.edu');
    await tester.enterText(find.byType(TextFormField).at(1), 'Password123!');
    await tester.tap(find.text('Sign in'));
    await tester.pump();

    expect(find.byKey(const ValueKey('class-list-skeleton')), findsOneWidget);
    expect(find.byType(CircularProgressIndicator), findsNothing);
    tester.binding.handleAppLifecycleStateChanged(AppLifecycleState.paused);
    tester.binding.handleAppLifecycleStateChanged(AppLifecycleState.resumed);
    await tester.pump();
    expect(api.enrollmentListRequests, 1);

    api.pendingClassList!.complete([sampleClasses.first]);
    await tester.pumpAndSettle();
    expect(find.byKey(const ValueKey('class-list-skeleton')), findsNothing);
    expect(find.text('Information Management'), findsOneWidget);
  });

  testWidgets('Home tab and returning from class details refresh classes',
      (tester) async {
    final api = _TestStudentClassApi();
    await signIn(tester, classApi: api);
    expect(api.enrollmentListRequests, 1);

    await selectTab(tester, 'Calendar');
    await selectTab(tester, 'Home');
    expect(api.enrollmentListRequests, 2);

    await tester.tap(find.text('Information Management').first);
    await tester.pumpAndSettle();
    await tester.pageBack();
    await tester.pumpAndSettle();
    expect(api.enrollmentListRequests, 3);
  });

  testWidgets('resuming the app refreshes the active class list',
      (tester) async {
    final api = _TestStudentClassApi();
    await signIn(tester, classApi: api);
    expect(api.enrollmentListRequests, 1);

    tester.binding.handleAppLifecycleStateChanged(AppLifecycleState.paused);
    tester.binding.handleAppLifecycleStateChanged(AppLifecycleState.resumed);
    await tester.pumpAndSettle();
    expect(api.enrollmentListRequests, 2);
  });

  testWidgets('pull to refresh removes classes archived by the backend',
      (tester) async {
    final api = _TestStudentClassApi();
    await signIn(tester, classApi: api);
    expect(find.text('Information Management'), findsOneWidget);

    api.enrollmentListResponse = [sampleClasses[2]];
    await tester.drag(
        find.byType(CustomScrollView).first, const Offset(0, 380));
    await tester.pumpAndSettle();

    expect(api.enrollmentListRequests, 2);
    expect(find.text('No classes here yet'), findsOneWidget);
    expect(find.text('Information Management'), findsNothing);
  });

  testWidgets('a failed background refresh preserves classes and offers retry',
      (tester) async {
    final api = _TestStudentClassApi();
    await signIn(tester, classApi: api);
    api.failEnrollmentList = true;

    await tester.drag(
        find.byType(CustomScrollView).first, const Offset(0, 380));
    await tester.pumpAndSettle();

    expect(find.text('Could not refresh classes'), findsOneWidget);
    expect(find.text('Try again'), findsOneWidget);
    await tester.scrollUntilVisible(
      find.text('Information Management'),
      200,
      scrollable: find.byType(Scrollable).first,
    );
    expect(find.text('Information Management'), findsOneWidget);
  });

  test('deep links resolve valid class codes', () {
    expect(classCodeFromLink('attendo://join/abcd-efgh'), 'ABCD-EFGH');
    expect(classCodeFromLink('attendo://join/MATH3C-2026'), 'MATH3C-2026');
    expect(
      classCodeFromLink(
        'https://classes.example/join/im3a-2026',
        allowedHttpsHost: 'classes.example',
      ),
      'IM3A-2026',
    );
    expect(
      classCodeFromLink(
        'https://classes.example/join/%6dath3c-2026',
        allowedHttpsHost: 'CLASSES.EXAMPLE',
      ),
      'MATH3C-2026',
    );
    expect(
      classCodeFromLink(
        'https://untrusted.example/join/ABCD-EFGH',
        allowedHttpsHost: 'classes.example',
      ),
      isNull,
    );
    expect(
      classCodeFromLink(
        'https://classes.example/join/ABCD-EFGH',
        allowedHttpsHost: '',
      ),
      isNull,
    );
    expect(classCodeFromLink('http://classes.example/join/ABCD-EFGH'), isNull);
    expect(classCodeFromLink('attendo://join/invalid/code'), isNull);
    expect(classCodeFromLink('attendo://other/MATH3C-2026'), isNull);
    expect(
      isStudentEmailVerificationLink('attendo://verify-email'),
      isTrue,
    );
    expect(
      isStudentEmailVerificationLink('attendo://verify-email/extra'),
      isFalse,
    );
    expect(normalizeClassCode(' abcd-efgh '), 'ABCD-EFGH');
    expect(normalizeClassCode('ABCD-*FGH'), isNull);
  });

  testWidgets('a deep link opens the class join preview', (tester) async {
    final store = MockStudentStore();
    final api = _TestStudentClassApi();
    await tester.pumpWidget(
      MaterialApp(
        home: JoinClassScreen(
          store: store,
          api: api,
          onRefreshClasses: () async {
            store.replaceEnrolledClasses(await api.listEnrolledClasses());
            return true;
          },
          initialCode: classCodeFromLink('attendo://join/MATH3C-2026'),
        ),
      ),
    );
    await tester.pumpAndSettle();
    expect(find.text('Applied Mathematics'), findsOneWidget);
    expect(find.text('Instructor: Dr. Sofia Lim'), findsOneWidget);
    store.dispose();
    api.close();
  });

  testWidgets('an HTTPS invitation survives sign-up and email verification',
      (tester) async {
    const linkChannel = MethodChannel('edu.attendo.student/deep_links');
    final messenger =
        TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger;
    messenger.setMockMethodCallHandler(linkChannel, (call) async {
      if (call.method == 'getInitialLink') {
        return 'https://classes.example/join/MATH3C-2026';
      }
      return null;
    });

    final authService = _TestStudentAuthService();
    final api = _TestStudentClassApi();
    final pushNotifications = _TestStudentPushNotifications();
    await tester.pumpWidget(MaterialApp(
      home: AppNavigator(
        themeMode: ThemeMode.light,
        onThemeModeChanged: (_) async => true,
        accentColor: AccentColor.blue,
        onAccentColorChanged: (_) async => true,
        authService: authService,
        classApi: api,
        pushNotifications: pushNotifications,
        enableAndroidDeepLinks: true,
        inviteHost: 'classes.example',
      ),
    ));
    await tester.pumpAndSettle();
    expect(find.text('Sign in'), findsOneWidget);

    await tester.tap(find.text('Sign up'));
    await tester.pumpAndSettle();
    await tester.enterText(find.byType(TextFormField).at(0), 'Jordan Rivera');
    await tester.enterText(find.byType(TextFormField).at(1), '24-85964');
    await tester.enterText(
        find.byType(TextFormField).at(2), 'BS Information Technology');
    await tester.enterText(find.byType(TextFormField).at(3), 'BSIT 3-A');
    await tester.enterText(
        find.byType(TextFormField).at(4), 'jordan@school.edu');
    await tester.enterText(find.byType(TextFormField).at(5), 'Password123!');
    await tester.ensureVisible(find.text('Create account'));
    await tester.tap(find.text('Create account'));
    await tester.pumpAndSettle();
    expect(find.text('Verify your email'), findsOneWidget);

    authService.isEmailVerified = true;
    await tester.tap(find.text("I've Verified My Email"));
    await tester.pumpAndSettle();

    expect(find.text('Applied Mathematics'), findsOneWidget);
    await messenger.handlePlatformMessage(
      linkChannel.name,
      const StandardMethodCodec().encodeMethodCall(
        const MethodCall('onDeepLink', 'attendo://join/MATH3C-2026'),
      ),
      null,
    );
    await tester.pumpAndSettle();
    expect(find.text('Applied Mathematics'), findsOneWidget);
    messenger.setMockMethodCallHandler(linkChannel, null);
    await tester.pumpWidget(const SizedBox.shrink());
  });

  testWidgets('class details display the structured weekly schedule',
      (tester) async {
    final store = MockStudentStore()..replaceClasses([sampleClasses.first]);
    await tester.pumpWidget(
      MaterialApp(
        home: ClassDetailsScreen(
          store: store,
          api: _TestStudentClassApi(),
          classId: sampleClasses.first.id,
        ),
      ),
    );

    expect(find.text('Schedule: Mon, Wed · 8:00 AM - 9:30 AM'), findsOneWidget);
    expect(find.text('Scan QR code for attendance'), findsOneWidget);
    store.dispose();
  });

  testWidgets('People tab loads classmates for the selected class',
      (tester) async {
    final store = MockStudentStore()..replaceClasses([sampleClasses.first]);
    final api = _TestStudentClassApi()
      ..pendingClassmateList = Completer<List<String>>();
    await tester.pumpWidget(MaterialApp(
      home: ClassDetailsScreen(
        store: store,
        api: api,
        classId: sampleClasses.first.id,
      ),
    ));
    await tester.pump();

    expect(api.classmateClassIds, [sampleClasses.first.id]);
    expect(find.byKey(const ValueKey('classmates-loading')), findsOneWidget);

    api.pendingClassmateList!.complete(['Avery Student']);
    await tester.pumpAndSettle();
    expect(find.text('Avery Student'), findsOneWidget);
    expect(find.text('Classmate information is not available.'), findsNothing);
    store.dispose();
    api.close();
  });

  testWidgets('People tab shows empty state when the roster is empty',
      (tester) async {
    final store = MockStudentStore()..replaceClasses([sampleClasses.first]);
    final api = _TestStudentClassApi()..classmateListResponse = [];
    await tester.pumpWidget(MaterialApp(
      home: ClassDetailsScreen(
        store: store,
        api: api,
        classId: sampleClasses.first.id,
      ),
    ));
    await tester.pumpAndSettle();

    expect(
        find.text('Classmate information is not available.'), findsOneWidget);
    store.dispose();
    api.close();
  });

  testWidgets('People tab shows a retryable error and then renders classmates',
      (tester) async {
    final store = MockStudentStore()..replaceClasses([sampleClasses.first]);
    final api = _TestStudentClassApi()..failClassmateList = true;
    await tester.pumpWidget(MaterialApp(
      home: ClassDetailsScreen(
        store: store,
        api: api,
        classId: sampleClasses.first.id,
      ),
    ));
    await tester.pumpAndSettle();

    expect(find.text('Classmates could not be loaded.'), findsOneWidget);
    expect(find.byKey(const ValueKey('classmates-retry')), findsOneWidget);
    api
      ..failClassmateList = false
      ..classmateListResponse = ['Avery Student'];
    await tester.tap(find.byKey(const ValueKey('classmates-retry')));
    await tester.pumpAndSettle();

    expect(find.text('Avery Student'), findsOneWidget);
    expect(find.text('Classmates could not be loaded.'), findsNothing);
    store.dispose();
    api.close();
  });

  testWidgets('class attendance tab loads and refreshes backend history',
      (tester) async {
    final store = MockStudentStore()..replaceClasses([sampleClasses.first]);
    final api = _TestStudentClassApi();
    api.attendanceRecords = [
      AttendanceCheckInResponse(
        id: 'student-1',
        classId: sampleClasses.first.id,
        sessionId: 'session-1',
        studentId: 'student-1',
        status: 'Present',
        recordedAt: DateTime(2026, 11, 14, 12),
      ),
    ];
    await tester.pumpWidget(MaterialApp(
      home: ClassDetailsScreen(
        store: store,
        api: api,
        classId: sampleClasses.first.id,
      ),
    ));
    await tester.tap(find.text('Attendance'));
    await tester.pumpAndSettle();
    expect(find.text('Present'), findsOneWidget);
    expect(find.textContaining('Information Management'), findsNWidgets(2));

    api.attendanceRecords = [
      AttendanceCheckInResponse(
        id: 'student-1',
        classId: sampleClasses.first.id,
        sessionId: 'session-2',
        studentId: 'student-1',
        status: 'Absent',
        recordedAt: DateTime(2026, 11, 15, 12),
      ),
    ];
    await tester.tap(find.byTooltip('Refresh attendance history'));
    await tester.pumpAndSettle();
    expect(find.text('Absent'), findsOneWidget);
    expect(find.text('Present'), findsNothing);
    store.dispose();
    api.close();
  });

  testWidgets('Google sign-in uses a white button with the Google G',
      (tester) async {
    await tester.pumpWidget(_testApp());
    await tester.pumpAndSettle();
    final button = tester.widget<OutlinedButton>(
      find.descendant(
        of: find.byType(GoogleSignInButton),
        matching: find.byType(OutlinedButton),
      ),
    );
    expect(
      button.style?.backgroundColor?.resolve(<WidgetState>{}),
      Colors.white,
    );
    expect(find.text('Continue with Google'), findsOneWidget);
    expect(
      find.descendant(
        of: find.byType(GoogleSignInButton),
        matching: find.byType(SvgPicture),
      ),
      findsOneWidget,
    );
    await tester.tap(find.text('Sign up'));
    await tester.pumpAndSettle();
    expect(find.byType(GoogleSignInButton), findsOneWidget);
    expect(
      find.descendant(
        of: find.byType(GoogleSignInButton),
        matching: find.byType(SvgPicture),
      ),
      findsOneWidget,
    );
    expect(find.text('Join with an invitation link'), findsNothing);
  });

  testWidgets('Google sign-in requires an incomplete profile to be completed',
      (tester) async {
    final authService = _TestStudentAuthService(
      googleProfile: const StudentProfile(
        fullName: 'Google Student',
        email: 'google@school.edu',
        studentNumber: '',
        course: '',
        section: '',
      ),
    );
    final api = _TestStudentClassApi();
    await tester.pumpWidget(_testApp(authService: authService, classApi: api));
    await tester.pumpAndSettle();

    await tester.ensureVisible(find.text('Continue with Google'));
    await tester.tap(find.text('Continue with Google'));
    await tester.pumpAndSettle();
    expect(find.text('Complete your student profile'), findsOneWidget);
    expect(find.text('Set Up Profile'), findsOneWidget);
    expect(find.text('Sign Out'), findsOneWidget);
    expect(find.text('Information Management'), findsNothing);
    expect(api.enrollmentListRequests, 0);

    await tester.tap(find.text('Set Up Profile'));
    await tester.pumpAndSettle();
    expect(find.text('Edit profile'), findsOneWidget);
    final fields = find.byType(TextFormField);
    await tester.enterText(fields.at(1), '24-85964');
    await tester.enterText(fields.at(2), 'Information Technology');
    await tester.enterText(fields.at(3), 'BSIT 3-A');
    await tester.ensureVisible(find.byType(DropdownButtonFormField<String>));
    await tester.tap(find.byType(DropdownButtonFormField<String>));
    await tester.pumpAndSettle();
    await tester.tap(find.text('1st Year').last);
    await tester.pumpAndSettle();
    await tester.ensureVisible(find.text('Save changes'));
    await tester.tap(find.text('Save changes'));
    await tester.pumpAndSettle();

    expect(api.profileUpdateCount, 1);
    expect(find.text('Complete your student profile'), findsNothing);
    await tester.tap(
      find.byKey(const ValueKey('student-navigation-home')),
    );
    await tester.pumpAndSettle();
    expect(api.enrollmentListRequests, greaterThanOrEqualTo(1));
    expect(find.text('Information Management'), findsOneWidget);
  });

  testWidgets('Google sign-in does not prompt for a complete profile',
      (tester) async {
    await tester.pumpWidget(
      _testApp(authService: _TestStudentAuthService(googleOnly: true)),
    );
    await tester.pumpAndSettle();
    await tester.ensureVisible(find.text('Continue with Google'));
    await tester.tap(find.text('Continue with Google'));
    await tester.pumpAndSettle();

    expect(find.text('Complete your student profile'), findsNothing);
    expect(find.text('Information Management'), findsOneWidget);
  });

  testWidgets(
      'Google provider conflict authenticates then links existing account',
      (tester) async {
    final authService = _TestStudentAuthService(googleAccountConflict: true);
    await tester.pumpWidget(_testApp(authService: authService));
    await tester.pumpAndSettle();

    await _tapGoogleAndWaitForLinkDialog(tester);
    expect(find.byType(AlertDialog), findsOneWidget);
    expect(find.text('Link your Google account'), findsOneWidget);
    expect(
        find.text('An Attendo account already exists for '
            'jordan.rivera@cm.edu.ph.'),
        findsOneWidget);

    await tester.ensureVisible(find.byType(TextField).last);
    await tester.enterText(find.byType(TextField).last, 'correct-password');
    await tester.ensureVisible(find.text('Continue').last);
    await tester.tap(find.text('Continue').last);
    await tester.pumpAndSettle();

    expect(authService.googleLinkCount, 1);
    expect(authService.cancelGoogleLinkCount, 0);
    expect(authService.linkedFirebaseUid, 'existing-student-uid');
    expect(authService.createAccountCount, 0);
    expect(find.text('Information Management'), findsOneWidget);
  });

  testWidgets('Google account linking reports incorrect password',
      (tester) async {
    final authService = _TestStudentAuthService(
      googleAccountConflict: true,
      googleLinkFails: true,
    );
    await tester.pumpWidget(_testApp(authService: authService));
    await tester.pumpAndSettle();
    await _tapGoogleAndWaitForLinkDialog(tester);
    expect(find.byType(AlertDialog), findsOneWidget);
    expect(find.text('Link your Google account'), findsOneWidget);
    await tester.ensureVisible(find.byType(TextField).last);
    await tester.enterText(find.byType(TextField).last, 'wrong-password');
    await tester.ensureVisible(find.text('Continue').last);
    await tester.tap(find.text('Continue').last);
    await tester.pumpAndSettle();

    expect(
      find.text('The password is incorrect. Please try again.'),
      findsOneWidget,
    );
    expect(authService.linkedFirebaseUid, 'existing-student-uid');
    expect(find.text('Welcome to Attendo'), findsOneWidget);
  });

  testWidgets('Google account linking conflicts show safe feedback',
      (tester) async {
    final authService = _TestStudentAuthService(
      googleAccountConflict: true,
      googleLinkError: const StudentAuthFailure(
        'This Google account is already linked to another Attendo account.',
      ),
    );
    await tester.pumpWidget(_testApp(authService: authService));
    await tester.pumpAndSettle();
    await _tapGoogleAndWaitForLinkDialog(tester);
    expect(find.byType(AlertDialog), findsOneWidget);
    await tester.ensureVisible(find.byType(TextField).last);
    await tester.enterText(find.byType(TextField).last, 'correct-password');
    await tester.ensureVisible(find.text('Continue').last);
    await tester.tap(find.text('Continue').last);
    await tester.pumpAndSettle();

    expect(
      find.text(
        'This Google account is already linked to another Attendo account.',
      ),
      findsOneWidget,
    );
    expect(find.text('Welcome to Attendo'), findsOneWidget);
  });

  testWidgets('cancelling Google account linking leaves the account unchanged',
      (tester) async {
    final authService = _TestStudentAuthService(googleAccountConflict: true);
    await tester.pumpWidget(_testApp(authService: authService));
    await tester.pumpAndSettle();
    await _tapGoogleAndWaitForLinkDialog(tester);
    expect(find.byType(AlertDialog), findsOneWidget);
    await tester.ensureVisible(find.text('Cancel'));
    await tester.tap(find.text('Cancel'));
    await tester.pumpAndSettle();

    expect(authService.googleLinkCount, 0);
    expect(authService.cancelGoogleLinkCount, 1);
    expect(authService.linkedFirebaseUid, 'existing-student-uid');
    expect(find.text('Welcome to Attendo'), findsOneWidget);
  });

  testWidgets('unexpected Google sign-in errors show safe feedback',
      (tester) async {
    final authService = _TestStudentAuthService(
      googleSignInError: StateError('sensitive implementation detail'),
    );
    await tester.pumpWidget(_testApp(authService: authService));
    await tester.pumpAndSettle();
    await tester.ensureVisible(find.text('Continue with Google'));
    await tester.tap(find.text('Continue with Google'));
    await tester.pumpAndSettle();

    expect(
      find.text('Google sign-in could not be completed. Please try again.'),
      findsOneWidget,
    );
    expect(
        find.textContaining('sensitive implementation detail'), findsNothing);
  });

  testWidgets('unexpected Google link errors show safe feedback',
      (tester) async {
    final authService = _TestStudentAuthService(
      googleAccountConflict: true,
      googleLinkError: StateError('sensitive linking detail'),
    );
    await tester.pumpWidget(_testApp(authService: authService));
    await tester.pumpAndSettle();
    await _tapGoogleAndWaitForLinkDialog(tester);
    expect(find.byType(AlertDialog), findsOneWidget);
    await tester.ensureVisible(find.byType(TextField).last);
    await tester.enterText(find.byType(TextField).last, 'correct-password');
    await tester.ensureVisible(find.text('Continue').last);
    await tester.tap(find.text('Continue').last);
    await tester.pumpAndSettle();

    expect(
      find.text('Google could not be linked. Please try again.'),
      findsOneWidget,
    );
    expect(find.textContaining('sensitive linking detail'), findsNothing);
  });

  testWidgets('incomplete Google profile prompt allows signing out',
      (tester) async {
    final authService = _TestStudentAuthService(
      googleProfile: const StudentProfile(
        fullName: 'Google Student',
        email: 'google@school.edu',
        studentNumber: '',
        course: '',
        section: '',
      ),
    );
    await tester.pumpWidget(_testApp(authService: authService));
    await tester.pumpAndSettle();
    await tester.ensureVisible(find.text('Continue with Google'));
    await tester.tap(find.text('Continue with Google'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Sign Out'));
    await tester.pumpAndSettle();

    expect(authService.signOutCount, 1);
    expect(find.text('Welcome to Attendo'), findsOneWidget);
    expect(find.text('Complete your student profile'), findsNothing);
  });

  testWidgets('forgot password validates email and sends reset request',
      (tester) async {
    await tester.pumpWidget(_testApp());
    await tester.pumpAndSettle();
    await tester.tap(find.text('Forgot password?'));
    await tester.pumpAndSettle();

    expect(find.text('Forgot your password?'), findsOneWidget);
    await tester.tap(find.text('Submit'));
    await tester.pumpAndSettle();
    expect(find.text('Enter your email address'), findsOneWidget);

    await tester.enterText(find.byType(TextFormField), 'student@school.edu');
    await tester.tap(find.text('Submit'));
    await tester.pumpAndSettle();
    expect(find.text('Check your inbox'), findsOneWidget);
    expect(
      find.textContaining('a password reset email has been sent'),
      findsOneWidget,
    );

    await tester.tap(find.text('Back to Login'));
    await tester.pumpAndSettle();
    expect(find.text('Welcome to Attendo'), findsOneWidget);
  });

  testWidgets('login allows existing passwords shorter than 12 characters',
      (tester) async {
    final authService = _TestStudentAuthService();
    await tester.pumpWidget(_testApp(authService: authService));
    await tester.pumpAndSettle();
    await tester.enterText(
        find.byType(TextFormField).at(0), 'student@school.edu');
    await tester.enterText(find.byType(TextFormField).at(1), 'password123');
    await tester.tap(find.text('Sign in'));
    await tester.pumpAndSettle();

    expect(find.text('Information Management'), findsOneWidget);
    expect(find.text('Welcome to Attendo'), findsNothing);
  });

  testWidgets('signup password meter updates and visibility toggle works',
      (tester) async {
    await tester.pumpWidget(_testApp());
    await tester.pumpAndSettle();
    await tester.tap(find.text('Sign up'));
    await tester.pumpAndSettle();

    final passwordField = find.byKey(const ValueKey('signup-password-field'));
    expect(
      tester
          .widget<TextField>(
            find.descendant(
                of: passwordField, matching: find.byType(TextField)),
          )
          .decoration
          ?.hintText,
      'At least 12 characters',
    );
    await tester.ensureVisible(passwordField);
    await tester.pumpAndSettle();
    final editablePassword = find.descendant(
      of: passwordField,
      matching: find.byType(EditableText),
    );
    final isPasswordObscured =
        () => tester.widget<EditableText>(editablePassword).obscureText;

    expect(isPasswordObscured(), isTrue);
    await tester.enterText(passwordField, 'abc');
    await tester.pumpAndSettle();
    expect(
      tester
          .widget<Text>(find.byKey(const ValueKey('password-strength-label')))
          .data,
      'Weak',
    );

    await tester.enterText(passwordField, 'Abcdef1!');
    await tester.pumpAndSettle();
    expect(
      tester
          .widget<Text>(find.byKey(const ValueKey('password-strength-label')))
          .data,
      'Fair',
    );

    await tester.enterText(passwordField, 'Abcdefghi1!');
    await tester.pumpAndSettle();
    expect(
      tester
          .widget<Text>(find.byKey(const ValueKey('password-strength-label')))
          .data,
      'Good',
    );

    await tester.enterText(passwordField, 'Abcdefghij1!K');
    await tester.pumpAndSettle();
    expect(
      tester
          .widget<Text>(find.byKey(const ValueKey('password-strength-label')))
          .data,
      'Strong',
    );
    expect(find.byKey(const ValueKey('password-strength-3')), findsOneWidget);

    await tester.tap(find.byTooltip('Show password'));
    await tester.pumpAndSettle();
    expect(isPasswordObscured(), isFalse);

    await tester.enterText(passwordField, 'Abcdefghi1!');
    await tester.ensureVisible(find.text('Create account'));
    await tester.tap(find.text('Create account'));
    await tester.pumpAndSettle();
    expect(find.text('Use at least 12 characters'), findsOneWidget);
    await tester.enterText(passwordField, 'Abcdefghij1!');
    await tester.ensureVisible(find.text('Create account'));
    await tester.tap(find.text('Create account'));
    await tester.pumpAndSettle();
    expect(find.text('Use at least 12 characters'), findsNothing);
  });

  testWidgets('email signup requires verification before opening the app',
      (tester) async {
    final authService = _TestStudentAuthService();
    await tester.pumpWidget(_testApp(authService: authService));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Sign up'));
    await tester.pumpAndSettle();

    final fields = find.byType(TextFormField);
    await tester.enterText(fields.at(0), 'Taylor Student');
    await tester.enterText(fields.at(1), '2026-00999');
    await tester.enterText(fields.at(2), 'Information Technology');
    await tester.enterText(fields.at(3), 'BSIT 3-A');
    await tester.enterText(fields.at(4), 'taylor@school.edu');
    await tester.enterText(fields.at(5), 'Abcdefghi1!');
    await tester.ensureVisible(find.text('Create account'));
    await tester.tap(find.text('Create account'));
    await tester.pumpAndSettle();
    expect(
      find.text('Use the format XX-XXXXX (for example, 24-85964)'),
      findsOneWidget,
    );
    expect(authService.createAccountCount, 0);

    await tester.enterText(fields.at(1), '24-85964');
    expect(find.text('Use at least 12 characters'), findsOneWidget);
    await tester.enterText(fields.at(5), 'Abcdefghij1!K');
    await tester.ensureVisible(find.text('Create account'));
    await tester.tap(find.text('Create account'));
    await tester.pumpAndSettle();

    expect(authService.createAccountCount, 1);
    expect(authService.verificationEmailCount, 1);
    expect(find.text('Verify your email'), findsOneWidget);
    expect(find.text('taylor@school.edu'), findsOneWidget);
    expect(find.text('Information Management'), findsNothing);

    await tester.tap(find.text('Resend Verification Email'));
    await tester.pumpAndSettle();
    expect(authService.verificationEmailCount, 2);

    await tester.tap(find.text("I've Verified My Email"));
    await tester.pumpAndSettle();
    expect(find.text('Verify your email'), findsOneWidget);
    expect(find.text('Information Management'), findsNothing);

    authService.isEmailVerified = true;
    await tester.tap(find.text("I've Verified My Email"));
    await tester.pumpAndSettle();
    expect(find.text('Information Management'), findsOneWidget);
  });

  testWidgets('email login sends unverified accounts to verification screen',
      (tester) async {
    final authService = _TestStudentAuthService(verificationRequired: true);
    await tester.pumpWidget(_testApp(authService: authService));
    await tester.pumpAndSettle();
    await tester.enterText(
        find.byType(TextFormField).at(0), 'student@school.edu');
    final loginPasswordField = find.byType(TextFormField).at(1);
    await tester.enterText(find.byType(TextFormField).at(1), 'Password123!');
    expect(
      tester
          .widget<TextField>(
            find.descendant(
              of: loginPasswordField,
              matching: find.byType(TextField),
            ),
          )
          .decoration
          ?.hintText,
      'Enter your password',
    );
    await tester.tap(find.text('Sign in'));
    await tester.pumpAndSettle();

    expect(find.text('Verify your email'), findsOneWidget);
    expect(find.text('student@school.edu'), findsOneWidget);
    expect(find.text('Information Management'), findsNothing);

    await tester.tap(find.text('Log out'));
    await tester.pumpAndSettle();
    expect(find.text('Welcome to Attendo'), findsOneWidget);
  });

  testWidgets(
      'class cards show class details and remove only after confirmation',
      (tester) async {
    final api = _TestStudentClassApi();
    await signIn(tester, classApi: api);

    expect(find.text('Information Management'), findsOneWidget);
    expect(find.text('Prof. Maria Santos'), findsOneWidget);
    expect(find.text('Mon, Wed · 8:00 AM - 9:30 AM'), findsOneWidget);
    expect(find.text('Archived'), findsNothing);
    expect(find.text('Database Systems'), findsNothing);

    await tester.tap(find.byTooltip('Class options').first);
    await tester.pumpAndSettle();
    expect(find.text('Remove yourself from this class'), findsOneWidget);
    await tester.tap(find.text('Remove yourself from this class'));
    await tester.pumpAndSettle();
    expect(find.text('Remove yourself from this class?'), findsOneWidget);
    expect(
      find.text(
        'Are you sure you want to leave this class? You will no longer have access to its class details and attendance records.',
      ),
      findsOneWidget,
    );
    await tester.tap(find.text('Cancel'));
    await tester.pumpAndSettle();
    expect(find.text('Information Management'), findsOneWidget);

    await tester.tap(find.byTooltip('Class options').first);
    await tester.pumpAndSettle();
    await tester.tap(find.text('Remove yourself from this class'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Leave Class'));
    await tester.pumpAndSettle();
    expect(find.text('Information Management'), findsNothing);
    expect(api.unenrollmentRequests, 1);
  });

  testWidgets('failed class removal stays visible and can be retried',
      (tester) async {
    final api = _TestStudentClassApi()..failUnenrollment = true;
    await signIn(tester, classApi: api);
    await tester.tap(find.byTooltip('Class options').first);
    await tester.pumpAndSettle();
    await tester.tap(find.text('Remove yourself from this class'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Leave Class'));
    await tester.pumpAndSettle();

    expect(find.text('Information Management'), findsOneWidget);
    expect(find.text('Unable to leave this class. Try again.'), findsOneWidget);
    expect(find.text('Leave Class'), findsOneWidget);
    expect(api.unenrollmentRequests, 1);

    api.failUnenrollment = false;
    await tester.tap(find.text('Leave Class'));
    await tester.pumpAndSettle();
    expect(find.text('Information Management'), findsNothing);
    expect(api.unenrollmentRequests, 2);
  });

  testWidgets('class removal shows pending state and blocks duplicate requests',
      (tester) async {
    final api = _TestStudentClassApi()..pendingUnenrollment = Completer<void>();
    await signIn(tester, classApi: api);
    await tester.tap(find.byTooltip('Class options').first);
    await tester.pumpAndSettle();
    await tester.tap(find.text('Remove yourself from this class'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Leave Class'));
    await tester.pump();

    expect(find.text('Removing...'), findsOneWidget);
    expect(
      tester
          .widget<FilledButton>(
            find.widgetWithText(FilledButton, 'Removing...'),
          )
          .onPressed,
      isNull,
    );
    expect(api.unenrollmentRequests, 1);

    api.pendingUnenrollment!.complete();
    await tester.pumpAndSettle();
    expect(find.text('Information Management'), findsNothing);
  });

  testWidgets('floating join shortcut and bottom navigation work',
      (tester) async {
    await signIn(tester);

    expect(find.byType(FloatingActionButton), findsOneWidget);
    await tester.tap(find.byTooltip('Join a class'));
    await tester.pumpAndSettle();
    expect(find.text('Join your class'), findsOneWidget);
    await tester.pageBack();
    await tester.pumpAndSettle();

    expect(
        find.byKey(const ValueKey('student-navigation-home')), findsOneWidget);
    expect(
      find.byKey(const ValueKey('student-navigation-calendar')),
      findsOneWidget,
    );
    expect(
      find.byKey(const ValueKey('student-navigation-profile')),
      findsOneWidget,
    );
    expect(find.text('Attendance'), findsNothing);
    expect(find.text('Archived'), findsNothing);
    await selectTab(tester, 'Profile');
    expect(find.text('Profile'), findsWidgets);
    expect(find.text('Manage your student account'), findsOneWidget);
    expect(find.byType(FloatingActionButton), findsNothing);
    await selectTab(tester, 'Calendar');
    expect(find.text('Week'), findsOneWidget);
    await selectTab(tester, 'Home');
    expect(find.text('Information Management'), findsOneWidget);
  });

  testWidgets('bottom navigation and calendar fit compact Android widths',
      (tester) async {
    addTearDown(tester.view.resetPhysicalSize);
    addTearDown(tester.view.resetDevicePixelRatio);

    for (final viewport in [const Size(360, 800), const Size(320, 640)]) {
      tester.view.physicalSize = viewport;
      tester.view.devicePixelRatio = 1;
      await tester.pumpWidget(const SizedBox.shrink());
      await signIn(tester);

      for (final label in ['Home', 'Calendar', 'Profile']) {
        final destination = find.byKey(
          ValueKey('student-navigation-${label.toLowerCase()}'),
        );
        final rect = tester.getRect(destination);
        expect(rect.left, greaterThanOrEqualTo(0));
        expect(rect.right, lessThanOrEqualTo(viewport.width));
      }

      await selectTab(tester, 'Calendar');
      await tester.tap(find.text('Month'));
      await tester.pumpAndSettle();
      final monthScrollView = tester.widget<SingleChildScrollView>(
        find.byKey(const ValueKey('calendar-month-view')),
      );
      expect(monthScrollView.padding, const EdgeInsets.fromLTRB(16, 0, 16, 24));
      expect(find.byKey(const ValueKey('calendar-month-view')), findsOneWidget);
      expect(tester.takeException(), isNull);

      await selectTab(tester, 'Profile');
      expect(
          find.byKey(const ValueKey('profile-settings-list')), findsOneWidget);
      expect(tester.takeException(), isNull);
    }
  });

  testWidgets(
      'student account deletion uses one confirmation and reauthentication',
      (tester) async {
    final authService = _TestStudentAuthService();
    final api = _TestStudentClassApi();
    await tester.pumpWidget(_testApp(authService: authService, classApi: api));
    await tester.pumpAndSettle();
    await tester.enterText(
        find.byType(TextFormField).at(0), 'jordan@school.edu');
    await tester.enterText(find.byType(TextFormField).at(1), 'Password123!');
    await tester.tap(find.text('Sign in'));
    await tester.pumpAndSettle();
    await selectTab(tester, 'Profile');
    await tester.scrollUntilVisible(
      find.text('Delete account'),
      240,
      scrollable: find.descendant(
        of: find.byKey(const ValueKey('profile-settings-list')),
        matching: find.byType(Scrollable),
      ),
    );
    await tester.tap(find.text('Delete account').last);
    await tester.pumpAndSettle();
    expect(find.text('Delete Account?'), findsOneWidget);
    expect(find.text('Are you sure you want to delete your account?'),
        findsOneWidget);
    await tester.enterText(find.byType(TextField).last, 'password123');
    await tester.tap(find.widgetWithText(FilledButton, 'Delete Account'));
    await tester.pumpAndSettle();

    expect(find.text('Final confirmation'), findsNothing);
    expect(find.text('Verify your identity'), findsNothing);
    expect(authService.passwordReauthenticationCount, 1);
    expect(api.deleteAccountCount, 1);
    expect(find.text('Welcome to Attendo'), findsOneWidget);
  });

  testWidgets('Settings removes help section and keeps required controls',
      (tester) async {
    final authService = _TestStudentAuthService();
    await tester.pumpWidget(_testApp(authService: authService));
    await tester.pumpAndSettle();
    await signIn(tester, authService: authService);
    await selectTab(tester, 'Profile');
    await tester.scrollUntilVisible(
      find.text('Delete account'),
      240,
      scrollable: find.descendant(
        of: find.byKey(const ValueKey('profile-settings-list')),
        matching: find.byType(Scrollable),
      ),
    );

    expect(find.textContaining('Deleting your account removes your profile'),
        findsNothing);
    expect(find.textContaining('UI preview'), findsNothing);
    expect(find.text('Help and support'), findsNothing);
    expect(find.text('Information for students'), findsNothing);
    expect(find.text('Support'), findsNothing);
    expect(find.text('Delete account'), findsOneWidget);
    expect(find.text('Log out'), findsOneWidget);
    expect(
      find.byKey(const ValueKey('push-notifications-toggle')),
      findsOneWidget,
    );
  });

  testWidgets('Google student deletion has no password field or extra dialog',
      (tester) async {
    final authService = _TestStudentAuthService(googleOnly: true);
    final api = _TestStudentClassApi();
    await tester.pumpWidget(_testApp(authService: authService, classApi: api));
    await tester.pumpAndSettle();
    await signIn(tester, authService: authService);
    await selectTab(tester, 'Profile');
    await tester.scrollUntilVisible(
      find.text('Delete account'),
      240,
      scrollable: find.descendant(
        of: find.byKey(const ValueKey('profile-settings-list')),
        matching: find.byType(Scrollable),
      ),
    );
    await tester.tap(find.text('Delete account').last);
    await tester.pumpAndSettle();
    expect(find.text('Delete Account?'), findsOneWidget);
    expect(find.text('Are you sure you want to delete your account?'),
        findsOneWidget);
    expect(find.byType(TextField), findsNothing);
    await tester.tap(find.widgetWithText(FilledButton, 'Delete Account'));
    await tester.pumpAndSettle();
    expect(find.text('Final confirmation'), findsNothing);
    expect(authService.googleReauthenticationCount, 1);
    expect(api.deleteAccountCount, 1);
    expect(find.text('Welcome to Attendo'), findsOneWidget);
  });

  testWidgets('incorrect deletion password prevents the backend request',
      (tester) async {
    final authService = _TestStudentAuthService(
      passwordReauthenticationFails: true,
    );
    final api = _TestStudentClassApi();
    await tester.pumpWidget(_testApp(authService: authService, classApi: api));
    await tester.pumpAndSettle();
    await signIn(tester, authService: authService);
    await selectTab(tester, 'Profile');
    await tester.scrollUntilVisible(
      find.text('Delete account'),
      240,
      scrollable: find.descendant(
        of: find.byKey(const ValueKey('profile-settings-list')),
        matching: find.byType(Scrollable),
      ),
    );
    await tester.tap(find.text('Delete account').last);
    await tester.pumpAndSettle();
    await tester.enterText(find.byType(TextField).last, 'wrong-password');
    await tester.tap(find.widgetWithText(FilledButton, 'Delete Account'));
    await tester.pumpAndSettle();

    expect(api.deleteAccountCount, 0);
    expect(find.text('Incorrect password. Try again.'), findsOneWidget);
    expect(find.text('Welcome to Attendo'), findsNothing);
  });

  testWidgets('edit profile validates and saves all profile fields',
      (tester) async {
    final api = _TestStudentClassApi();
    await tester.pumpWidget(_testApp(classApi: api));
    await tester.pumpAndSettle();
    await signIn(tester);
    await selectTab(tester, 'Profile');
    await tester.tap(find.text('Edit profile'));
    await tester.pumpAndSettle();

    expect(find.text('Full Name'), findsOneWidget);
    expect(find.text('Change profile picture'), findsNothing);
    expect(
      find.textContaining('Enter your last name first'),
      findsNothing,
    );
    for (var index = 0; index < 2; index++) {
      final field = find.byType(TextFormField).at(index);
      final decoration = tester
          .widget<TextField>(
            find.descendant(of: field, matching: find.byType(TextField)),
          )
          .decoration;
      expect(decoration?.hintText, isNull);
      expect(decoration?.helperText, isNull);
    }
    await tester.ensureVisible(find.text('Save changes'));
    await tester.enterText(find.byType(TextFormField).at(0), 'Jordan Rivera');
    await tester.enterText(find.byType(TextFormField).at(1), '2600123');
    await tester.enterText(
        find.byType(TextFormField).at(2), 'BS Information Technology');
    await tester.enterText(find.byType(TextFormField).at(3), 'BSIT 3-A');
    await tester.ensureVisible(find.byType(DropdownButtonFormField<String>));
    await tester.pumpAndSettle();
    await tester.tap(find.byType(DropdownButtonFormField<String>));
    await tester.pumpAndSettle();
    await tester.tap(find.text('3rd Year').last);
    await tester.pumpAndSettle();
    await tester.ensureVisible(find.text('Save changes'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Save changes'));
    await tester.pumpAndSettle();
    expect(find.textContaining('YY-NNNNN'), findsOneWidget);
    expect(api.profileUpdateCount, 0);

    await tester.enterText(find.byType(TextFormField).at(1), '24-85964');
    await tester.ensureVisible(find.text('Save changes'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Save changes'));
    await tester.pumpAndSettle();

    expect(api.profileUpdateCount, 1);
    expect(find.text('Profile updated successfully.'), findsOneWidget);
    expect(find.text('Jordan Rivera'), findsOneWidget);
    expect(find.textContaining('24-85964'), findsOneWidget);
  });

  testWidgets('failed profile save keeps entered values and displayed profile',
      (tester) async {
    final api = _TestStudentClassApi()..failProfileUpdate = true;
    await tester.pumpWidget(_testApp(classApi: api));
    await tester.pumpAndSettle();
    await signIn(tester);
    await selectTab(tester, 'Profile');
    await tester.tap(find.text('Edit profile'));
    await tester.pumpAndSettle();
    await tester.enterText(
        find.byType(TextFormField).at(0), 'Rivera, Jordan M.');
    await tester.enterText(find.byType(TextFormField).at(1), '26-00123');
    await tester.enterText(
        find.byType(TextFormField).at(2), 'BS Information Technology');
    await tester.enterText(find.byType(TextFormField).at(3), 'BSIT 3-A');
    await tester.ensureVisible(find.byType(DropdownButtonFormField<String>));
    await tester.pumpAndSettle();
    await tester.tap(find.byType(DropdownButtonFormField<String>));
    await tester.pumpAndSettle();
    await tester.tap(find.text('2nd Year').last);
    await tester.pumpAndSettle();
    await tester.ensureVisible(find.text('Save changes'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Save changes'));
    await tester.pumpAndSettle();

    expect(api.profileUpdateCount, 1);
    expect(find.text('Profile could not be saved. Try again.'), findsOneWidget);
    expect(find.text('Save changes'), findsOneWidget);
    expect(
      tester
          .widget<TextFormField>(find.byType(TextFormField).at(0))
          .controller!
          .text,
      'Rivera, Jordan M.',
    );
    expect(
      tester
          .widget<TextFormField>(find.byType(TextFormField).at(1))
          .controller!
          .text,
      '26-00123',
    );
    expect(
      tester
          .widget<TextFormField>(find.byType(TextFormField).at(2))
          .controller!
          .text,
      'BS Information Technology',
    );
    expect(
      tester
          .widget<TextFormField>(find.byType(TextFormField).at(3))
          .controller!
          .text,
      'BSIT 3-A',
    );
    expect(find.text('2nd Year'), findsOneWidget);
    expect(tester.takeException(), isNull);
    await tester.pageBack();
    await tester.pumpAndSettle();
    expect(find.text('Jordan Rivera'), findsOneWidget);
    expect(find.textContaining('24-85964'), findsOneWidget);
  });

  testWidgets('calendar navigates weeks and months and selects scheduled dates',
      (tester) async {
    await signIn(tester);
    await selectTab(tester, 'Calendar');

    final header = tester.widget<Container>(
      find.byKey(const ValueKey('calendar-header')),
    );
    expect(header.color, const Color(0xFF0878D1));
    expect(header.padding, const EdgeInsets.fromLTRB(16, 8, 16, 10));
    expect(find.text('Week'), findsOneWidget);
    expect(find.text('Month'), findsOneWidget);
    expect(find.text('IM 301'), findsWidgets);
    expect(find.text('Room 204'), findsWidgets);
    expect(find.byKey(const ValueKey('calendar-week-horizontal-scroll')),
        findsOneWidget);
    expect(find.byKey(const ValueKey('calendar-week-vertical-scroll')),
        findsOneWidget);
    expect(find.text('DB 303'), findsNothing);
    expect(find.byTooltip('Open navigation menu'), findsNothing);

    final today = DateTime.now();
    final weekMonday = today.subtract(Duration(days: today.weekday - 1));
    final mondayClass = find.byKey(
      ValueKey(
        'calendar-class-${weekMonday.year}-${weekMonday.month}-${weekMonday.day}-im3a-0',
      ),
    );
    expect(tester.widget<Positioned>(mondayClass).height, 108);
    final mondayCard = tester.widget<Container>(
      find.descendant(of: mondayClass, matching: find.byType(Container)).first,
    );
    final mondayDecoration = mondayCard.decoration! as BoxDecoration;
    expect(
      (mondayDecoration.border! as Border).left.color,
      const Color(0xFF433878),
    );
    expect(
      mondayDecoration.color,
      Color.alphaBlend(
        const Color(0xFF433878).withValues(alpha: .12),
        Colors.white,
      ),
    );

    final nextWeekDate = today.add(const Duration(days: 7));
    await tester.tap(find.byTooltip('Next week'));
    await tester.pumpAndSettle();
    expect(
      find.byKey(
        ValueKey(
          'calendar-week-date-${nextWeekDate.year}-${nextWeekDate.month}-${nextWeekDate.day}',
        ),
      ),
      findsOneWidget,
    );
    await tester.tap(find.text('Today'));
    await tester.pumpAndSettle();
    expect(
      find.byKey(
        ValueKey(
          'calendar-week-date-${today.year}-${today.month}-${today.day}',
        ),
      ),
      findsOneWidget,
    );
    await tester.tap(find.byTooltip('Previous week'));
    await tester.pumpAndSettle();
    final previousWeekDate = today.subtract(const Duration(days: 7));
    expect(
      find.byKey(
        ValueKey(
          'calendar-week-date-${today.year}-${today.month}-${today.day}',
        ),
      ),
      findsNothing,
    );
    expect(
      find.byKey(
        ValueKey(
          'calendar-week-date-${previousWeekDate.year}-${previousWeekDate.month}-${previousWeekDate.day}',
        ),
      ),
      findsOneWidget,
    );
    await tester.tap(find.byTooltip('Next week'));
    await tester.pumpAndSettle();

    await tester.tap(find.text('Month'));
    await tester.pumpAndSettle();
    final monthHeader = tester.widget<Container>(
      find.byKey(const ValueKey('calendar-header')),
    );
    expect(monthHeader.padding, const EdgeInsets.fromLTRB(16, 8, 16, 3));
    final monthTitle = _monthTitle(today);
    expect(find.text(monthTitle), findsOneWidget);

    final otherDay = today.day == 1 ? 2 : 1;
    final otherDayCell = find.byKey(ValueKey('calendar-date-$otherDay'));
    await tester.ensureVisible(otherDayCell);
    await tester.tap(otherDayCell);
    await tester.pumpAndSettle();
    final selectedDayIndicator = tester.widget<Container>(
      find.byKey(
        ValueKey(
            'calendar-date-indicator-${today.year}-${today.month}-$otherDay'),
      ),
    );
    expect(selectedDayIndicator.decoration, isA<BoxDecoration>());
    expect(
      (selectedDayIndicator.decoration! as BoxDecoration).color,
      AppTheme.brand,
    );
    final selectedDayRect = tester.getRect(otherDayCell);
    final selectedIndicatorRect = tester.getRect(
      find.byKey(
        ValueKey(
            'calendar-date-indicator-${today.year}-${today.month}-$otherDay'),
      ),
    );
    expect(selectedIndicatorRect.center, selectedDayRect.center);

    final todayIndicatorFinder = find.byKey(
      ValueKey(
          'calendar-date-indicator-${today.year}-${today.month}-${today.day}'),
    );
    final todayIndicator = tester.widget<Container>(todayIndicatorFinder);
    final todayDecoration = todayIndicator.decoration! as BoxDecoration;
    expect(
      todayDecoration.color,
      Theme.of(tester.element(todayIndicatorFinder))
          .colorScheme
          .primaryContainer,
    );
    expect(todayDecoration.border, isNotNull);
    final todayCell = find.byKey(ValueKey('calendar-date-${today.day}'));
    final todayIndicatorCenter = tester.getRect(todayIndicatorFinder).center;
    final todayCellCenter = tester.getRect(todayCell).center;
    expect(todayIndicatorCenter.dx, closeTo(todayCellCenter.dx, .01));
    expect(todayIndicatorCenter.dy, closeTo(todayCellCenter.dy, .01));

    final firstMonday = _firstWeekdayInCurrentMonth(DateTime.monday);
    final mondayCell = find.byKey(ValueKey('calendar-date-$firstMonday'));
    await tester.ensureVisible(mondayCell);
    await tester.tap(mondayCell);
    await tester.pumpAndSettle();
    expect(find.text('Information Management'), findsOneWidget);
    final mondayDot = tester.widget<Container>(
      find.byKey(
        ValueKey(
          'calendar-date-class-${today.year}-${today.month}-$firstMonday-im3a-0',
        ),
      ),
    );
    expect(
      (mondayDot.decoration! as BoxDecoration).color,
      const Color(0xFF433878),
    );
    final mondayCircle = find.byKey(
      ValueKey(
        'calendar-date-indicator-${today.year}-${today.month}-$firstMonday',
      ),
    );
    final mondayCircleRect = tester.getRect(mondayCircle);
    final mondayDotRect = tester.getRect(
      find.byKey(
        ValueKey(
          'calendar-date-class-${today.year}-${today.month}-$firstMonday-im3a-0',
        ),
      ),
    );
    expect(mondayDotRect.center.dx, mondayCircleRect.center.dx);
    expect(mondayDotRect.top, greaterThan(mondayCircleRect.top));
    expect(mondayDotRect.bottom, lessThan(mondayCircleRect.bottom));
    expect(find.text('IM 301'), findsWidgets);
    expect(find.text('Room 204 · 8:00 AM - 9:30 AM'), findsOneWidget);
    expect(find.text('Prof. Maria Santos'), findsOneWidget);

    final firstSunday = _firstWeekdayInCurrentMonth(DateTime.sunday);
    final sundayCell = find.byKey(ValueKey('calendar-date-$firstSunday'));
    await tester.ensureVisible(sundayCell);
    await tester.tap(sundayCell);
    await tester.pumpAndSettle();
    expect(find.text('No classes scheduled'), findsOneWidget);
    expect(
      find.byKey(
        ValueKey(
          'calendar-date-class-${today.year}-${today.month}-$firstSunday-im3a-0',
        ),
      ),
      findsNothing,
    );

    await tester.tap(find.byTooltip('Next month'));
    await tester.pumpAndSettle();
    expect(find.text(_monthTitle(DateTime(today.year, today.month + 1))),
        findsOneWidget);
    await tester.tap(find.byTooltip('Previous month'));
    await tester.pumpAndSettle();
    expect(find.text(monthTitle), findsOneWidget);
    await tester.tap(find.byTooltip('Next month'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Today'));
    await tester.pumpAndSettle();
    expect(find.text(monthTitle), findsOneWidget);
  });

  testWidgets('a successful empty class-list refresh clears stale classes',
      (tester) async {
    final api = _TestStudentClassApi();
    await signIn(tester, classApi: api);

    await tester.tap(find.byTooltip('Join a class'));
    await tester.pumpAndSettle();
    await tester.enterText(find.byType(TextFormField).first, 'MATH3C-2026');
    await tester.tap(find.text('Continue'));
    await tester.pumpAndSettle();
    expect(find.text('Applied Mathematics'), findsOneWidget);
    expect(find.text('Instructor: Dr. Sofia Lim'), findsOneWidget);
    final joinClassButton = tester.widget<ElevatedButton>(
      find.widgetWithText(ElevatedButton, 'Join Class'),
    );
    expect(
      joinClassButton.style?.backgroundColor?.resolve(const <WidgetState>{}),
      AppTheme.brand,
    );
    expect(
      joinClassButton.style?.foregroundColor?.resolve(const <WidgetState>{}),
      Colors.white,
    );

    api.returnEmptyEnrollmentList = true;
    await tester.tap(find.text('Join Class'));
    await tester.pumpAndSettle();
    expect(find.text('Looks good!'), findsOneWidget);
    await tester.tap(find.text('Back to my classes'));
    await tester.pumpAndSettle();
    expect(find.text('No classes here yet'), findsOneWidget);
    expect(find.text('Applied Mathematics'), findsNothing);
  });

  testWidgets('enrollment stays visible when class-list refresh fails',
      (tester) async {
    final api = _TestStudentClassApi()..failEnrollmentList = true;
    await signIn(tester, classApi: api);

    await tester.tap(find.byTooltip('Join a class'));
    await tester.pumpAndSettle();
    await tester.enterText(find.byType(TextFormField).first, 'MATH3C-2026');
    await tester.tap(find.text('Continue'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Join Class'));
    await tester.pumpAndSettle();
    expect(find.text('Looks good!'), findsOneWidget);

    await tester.tap(find.text('Back to my classes'));
    await tester.pumpAndSettle();
    expect(find.text('Could not refresh classes'), findsOneWidget);
    await tester.scrollUntilVisible(
      find.text('Applied Mathematics'),
      200,
      scrollable: find.byType(Scrollable).first,
    );
    expect(find.text('Applied Mathematics'), findsOneWidget);
  });

  testWidgets('QR scan entry remains available from class details', (
    tester,
  ) async {
    await signIn(tester);
    await tester.tap(find.text('Information Management'));
    await tester.pumpAndSettle();
    expect(find.text('Scan QR code for attendance'), findsOneWidget);
  });

  testWidgets('push toggle controls QR attendance session alerts',
      (tester) async {
    final authService = _TestStudentAuthService();
    final pushNotifications = _TestStudentPushNotifications();
    await signIn(
      tester,
      authService: authService,
      pushNotifications: pushNotifications,
    );
    await selectTab(tester, 'Profile');
    expect(find.text('jordan@school.edu'), findsOneWidget);
    expect(find.text('Change email address'), findsNothing);
    await tester.scrollUntilVisible(
      find.text('Push notifications'),
      200,
    );
    await tester.pumpAndSettle();
    final pushSwitch = find.byKey(const ValueKey('push-notifications-toggle'));
    expect(find.text('Email notifications'), findsNothing);
    expect(find.text('Attendance Confirmation'), findsNothing);
    expect(find.text('Class Updates'), findsNothing);
    expect(tester.widget<SwitchListTile>(pushSwitch).value, isFalse);
    expect(
      find.text('QR attendance session alerts'),
      findsOneWidget,
    );

    await tester.tap(pushSwitch);
    await tester.pumpAndSettle();
    expect(tester.widget<SwitchListTile>(pushSwitch).value, isTrue);
    expect(pushNotifications.enableCount, 1);

    await tester.tap(pushSwitch);
    await tester.pumpAndSettle();
    expect(tester.widget<SwitchListTile>(pushSwitch).value, isFalse);
    expect(pushNotifications.disableCount, 1);
  });

  testWidgets('denied push permission leaves the preference off',
      (tester) async {
    final pushNotifications = _TestStudentPushNotifications()
      ..permissionGranted = false;
    await signIn(tester, pushNotifications: pushNotifications);
    await selectTab(tester, 'Profile');
    await tester.scrollUntilVisible(find.text('Push notifications'), 200);
    final pushSwitch = find.byKey(const ValueKey('push-notifications-toggle'));

    await tester.tap(pushSwitch);
    await tester.pumpAndSettle();

    expect(tester.widget<SwitchListTile>(pushSwitch).value, isFalse);
    expect(pushNotifications.enableCount, 1);
    expect(find.textContaining('Notifications are blocked'), findsOneWidget);
  });

  testWidgets('Settings logs out immediately without a confirmation dialog',
      (tester) async {
    final authService = _TestStudentAuthService();
    await signIn(tester, authService: authService);
    await selectTab(tester, 'Profile');
    await tester.scrollUntilVisible(
      find.text('Delete account'),
      220,
      scrollable: find.descendant(
        of: find.byKey(const ValueKey('profile-settings-list')),
        matching: find.byType(Scrollable),
      ),
    );
    await tester.pumpAndSettle();
    await tester.tap(find.text('Log out'));
    await tester.pumpAndSettle();

    expect(authService.signOutCount, 1);
    expect(find.text('Log out?'), findsNothing);
    expect(find.text('Welcome to Attendo'), findsOneWidget);
  });

  testWidgets('appearance selection updates and persists the app theme',
      (tester) async {
    await signIn(tester);
    await selectTab(tester, 'Profile');

    final purpleChip = find.byKey(const ValueKey('accent-color-purple'));
    await tester.drag(
      find.byKey(const ValueKey('profile-settings-list')),
      const Offset(0, -240),
    );
    await tester.pumpAndSettle();
    await tester.tap(purpleChip);
    await tester.pumpAndSettle();
    expect(
      tester
          .widget<MaterialApp>(find.byType(MaterialApp).first)
          .theme!
          .colorScheme
          .primary,
      AccentColor.purple.color,
    );
    expect(
      (await SharedPreferences.getInstance()).getString('student_accent_color'),
      'purple',
    );
    await selectTab(tester, 'Home');
    expect(
      tester
          .widget<FloatingActionButton>(find.byType(FloatingActionButton))
          .backgroundColor,
      AccentColor.purple.color,
    );

    await tester.pumpWidget(const SizedBox.shrink());
    await tester.pumpWidget(_testApp());
    await tester.pumpAndSettle();
    await tester.pumpAndSettle();
    expect(
      tester
          .widget<MaterialApp>(find.byType(MaterialApp).first)
          .theme!
          .colorScheme
          .primary,
      AccentColor.purple.color,
    );
    await signIn(tester);
    await selectTab(tester, 'Profile');

    await tester.tap(find.text('Dark Mode'));
    await tester.pumpAndSettle();

    final app = tester.widget<MaterialApp>(find.byType(MaterialApp).first);
    expect(app.themeMode, ThemeMode.dark);
    expect(
      Theme.of(tester.element(find.text('Manage your student account')))
          .brightness,
      Brightness.dark,
    );
    final preferences = await SharedPreferences.getInstance();
    expect(preferences.getBool('student_dark_mode'), isTrue);

    await tester.pumpWidget(const SizedBox.shrink());
    await tester.pumpWidget(_testApp());
    await tester.pumpAndSettle();
    await tester.pumpAndSettle();
    expect(
      tester.widget<MaterialApp>(find.byType(MaterialApp).first).themeMode,
      ThemeMode.dark,
    );

    await signIn(tester);
    await selectTab(tester, 'Profile');
    await tester.tap(find.text('Dark Mode'));
    await tester.pumpAndSettle();
    expect(
      (await SharedPreferences.getInstance()).getBool('student_dark_mode'),
      isFalse,
    );
  });
}

class _TestStudentAuthService implements StudentAuthService {
  _TestStudentAuthService({
    this.verificationRequired = false,
    this.googleOnly = false,
    this.passwordReauthenticationFails = false,
    this.googleProfile,
    this.googleAccountConflict = false,
    this.googleLinkFails = false,
    this.googleLinkError,
    this.googleSignInError,
  });

  final bool verificationRequired;
  final bool googleOnly;
  final bool passwordReauthenticationFails;
  final StudentProfile? googleProfile;
  final bool googleAccountConflict;
  final bool googleLinkFails;
  final Object? googleLinkError;
  final Object? googleSignInError;
  bool isEmailVerified = false;
  int verificationEmailCount = 0;
  int passwordReauthenticationCount = 0;
  int googleReauthenticationCount = 0;
  int signOutCount = 0;
  int createAccountCount = 0;
  int googleLinkCount = 0;
  int cancelGoogleLinkCount = 0;
  String linkedFirebaseUid = 'existing-student-uid';
  StudentProfile? restoredProfile;

  static const _profile = StudentProfile(
    fullName: 'Jordan Rivera',
    email: 'jordan.rivera@cm.edu.ph',
    studentNumber: '24-85964',
    course: 'BS Information Technology',
    section: 'BSIT 3-A',
    yearLevel: '2nd Year',
  );

  @override
  Future<String> getIdToken() async => 'test-id-token';

  @override
  Future<String> refreshIdToken() async => 'refreshed-test-id-token';

  @override
  bool get supportsPasswordReauthentication => !googleOnly;

  @override
  bool get supportsGoogleReauthentication => googleOnly;

  @override
  Future<void> reauthenticateWithPassword(String password) async {
    passwordReauthenticationCount++;
    if (passwordReauthenticationFails) {
      throw const StudentAuthFailure('Incorrect password. Try again.');
    }
  }

  @override
  Future<void> reauthenticateWithGoogle() async {
    googleReauthenticationCount++;
  }

  @override
  Future<void> signOutLocally() async {}

  @override
  Future<StudentProfile?> restoreSession() async => restoredProfile;

  @override
  Future<StudentProfile> signInWithEmail(String email, String password) async {
    if (verificationRequired && !isEmailVerified) {
      throw StudentEmailVerificationRequired(email);
    }
    return _profile.copyWith(email: email);
  }

  @override
  Future<StudentProfile> createAccount({
    required String fullName,
    required String studentNumber,
    required String course,
    required String section,
    required String email,
    required String password,
  }) async =>
      _createProfile(
        fullName: fullName,
        studentNumber: studentNumber,
        course: course,
        section: section,
        email: email,
      );

  StudentProfile _createProfile({
    required String fullName,
    required String studentNumber,
    required String course,
    required String section,
    required String email,
  }) {
    createAccountCount++;
    return StudentProfile(
      fullName: fullName,
      studentNumber: studentNumber,
      course: course,
      section: section,
      email: email,
    );
  }

  @override
  Future<StudentProfile> signInWithGoogle() async {
    final error = googleSignInError;
    if (error != null) throw error;
    if (googleAccountConflict) {
      throw GoogleAccountLinkRequired(_profile.email);
    }
    return googleProfile ?? _profile;
  }

  @override
  Future<StudentProfile> completePendingGoogleLink(String password) async {
    googleLinkCount++;
    final error = googleLinkError;
    if (error != null) throw error;
    if (googleLinkFails || password == 'wrong-password') {
      throw const StudentAuthFailure(
        'The password is incorrect. Please try again.',
      );
    }
    return _profile;
  }

  @override
  void cancelPendingGoogleLink() {
    cancelGoogleLinkCount++;
  }

  @override
  Future<StudentProfile?> checkEmailVerification() async =>
      isEmailVerified ? _profile : null;

  @override
  Future<void> sendEmailVerification() async {
    verificationEmailCount++;
  }

  @override
  Future<void> sendPasswordResetEmail(String email) async {}

  @override
  Future<void> signOut() async {
    signOutCount++;
  }
}

class _TestStudentClassApi implements StudentClassApi {
  _TestStudentClassApi()
      : _classes = sampleClasses.where((item) => !item.archived).toList();

  final List<ClassRecord> _classes;
  final _previewClasses = sampleJoinableClasses;
  bool returnEmptyEnrollmentList = false;
  bool failEnrollmentList = false;
  bool failUnenrollment = false;
  int unenrollmentRequests = 0;
  Completer<void>? pendingUnenrollment;
  int enrollmentListRequests = 0;
  List<ClassRecord>? enrollmentListResponse;
  Completer<List<ClassRecord>>? pendingClassList;
  int deleteAccountCount = 0;
  int profileUpdateCount = 0;
  bool pushNotificationsEnabled = false;
  final List<(String, String)> registeredPushDevices = [];
  final List<String> unregisteredPushDevices = [];
  bool failProfileUpdate = false;
  List<AttendanceCheckInResponse> attendanceRecords = [];
  bool failClassmateList = false;
  List<String> classmateListResponse = [];
  Completer<List<String>>? pendingClassmateList;
  final List<String> classmateClassIds = [];

  @override
  Future<ClassRecord> previewClass(String code) async {
    final normalized = normalizeClassCode(code);
    final item = _previewClasses.where((entry) => entry.code == normalized);
    if (item.isEmpty) {
      throw const StudentClassApiException(
        StudentClassApiError.invalidCode,
        'That class code or invitation was not found.',
      );
    }
    final preview = item.first;
    if (_classes.any((entry) => entry.id == preview.id)) {
      throw const StudentClassApiException(
        StudentClassApiError.duplicate,
        'You are already enrolled in this class.',
      );
    }
    return preview;
  }

  @override
  Future<void> enroll(String code) async {
    final item = await previewClass(code);
    _classes.add(item);
  }

  @override
  Future<void> unenroll(String classId) async {
    unenrollmentRequests++;
    if (failUnenrollment) {
      throw const StudentClassApiException(
        StudentClassApiError.service,
        'Unable to leave this class. Try again.',
      );
    }
    final pending = pendingUnenrollment;
    if (pending != null) await pending.future;
    _classes.removeWhere((item) => item.id == classId);
  }

  @override
  Future<List<ClassRecord>> listEnrolledClasses() async {
    enrollmentListRequests++;
    final pending = pendingClassList;
    if (pending != null) return pending.future;
    if (failEnrollmentList) {
      throw const StudentClassApiException(
        StudentClassApiError.service,
        'The class list is unavailable.',
      );
    }
    if (returnEmptyEnrollmentList) return [];
    return List<ClassRecord>.of(enrollmentListResponse ?? _classes)
        .where((item) => !item.archived)
        .toList();
  }

  @override
  Future<List<AttendanceCheckInResponse>> listClassAttendance(
    String classId,
  ) async =>
      attendanceRecords.where((record) => record.classId == classId).toList();

  @override
  Future<List<String>> listClassmates(String classId) async {
    classmateClassIds.add(classId);
    final pending = pendingClassmateList;
    if (pending != null) return pending.future;
    if (failClassmateList) {
      throw const StudentClassApiException(
        StudentClassApiError.service,
        'Classmates could not be loaded.',
      );
    }
    return List<String>.of(classmateListResponse);
  }

  @override
  Future<AttendanceCheckInResponse> checkIn(
    String classId,
    String token,
  ) async {
    return AttendanceCheckInResponse(
      id: 'student-1',
      classId: classId,
      sessionId: 'session-1',
      studentId: 'student-1',
      status: 'Present',
      recordedAt: DateTime.utc(2026, 11, 14),
    );
  }

  @override
  Future<void> deleteAccount() async {
    deleteAccountCount++;
  }

  @override
  Future<StudentProfile> updateProfile(StudentProfile profile) async {
    profileUpdateCount++;
    if (failProfileUpdate) {
      throw const StudentClassApiException(
        StudentClassApiError.service,
        'Profile could not be saved. Try again.',
      );
    }
    return profile;
  }

  @override
  Future<bool> getPushNotificationsEnabled() async => pushNotificationsEnabled;

  @override
  Future<void> setPushNotificationsEnabled(bool enabled) async {
    pushNotificationsEnabled = enabled;
  }

  @override
  Future<void> registerPushDevice({
    required String deviceId,
    required String token,
  }) async {
    registeredPushDevices.add((deviceId, token));
  }

  @override
  Future<void> unregisterPushDevice(String deviceId) async {
    unregisteredPushDevices.add(deviceId);
  }

  @override
  void close() {}
}

String _monthTitle(DateTime date) => '${_monthName(date.month)} ${date.year}';

int _firstWeekdayInCurrentMonth(int weekday) {
  final now = DateTime.now();
  for (var day = 1; day <= DateTime(now.year, now.month + 1, 0).day; day++) {
    if (DateTime(now.year, now.month, day).weekday == weekday) return day;
  }
  throw StateError('The current month has no matching weekday.');
}

String _monthName(int month) => const [
      'January',
      'February',
      'March',
      'April',
      'May',
      'June',
      'July',
      'August',
      'September',
      'October',
      'November',
      'December',
    ][month - 1];
