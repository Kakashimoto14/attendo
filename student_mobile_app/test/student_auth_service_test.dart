import 'package:attendo_student/auth/student_auth_service.dart';
import 'package:attendo_student/models/class_record.dart';
import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:firebase_auth/firebase_auth.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:google_sign_in/google_sign_in.dart';

void main() {
  const email = 'jordan@school.edu';
  const uid = 'existing-student-uid';

  late _TestGoogleSignInClient googleSignIn;
  late _TestFirebaseAuth firebaseAuth;
  late _TestFirestore firestore;
  late FirebaseStudentAuthService authService;
  late _TestUser existingUser;
  late StudentProfile existingProfile;

  setUp(() {
    existingUser = _TestUser(uid: uid, email: email, emailVerified: true);
    googleSignIn = _TestGoogleSignInClient(
      const StudentGoogleIdentity(email: email, idToken: 'test-google-id'),
    );
    firebaseAuth = _TestFirebaseAuth(
      existingUser: existingUser,
      googleCredentialError: _TestFirebaseAuthException(
        code: 'account-exists-with-different-credential',
        email: email,
      ),
    );
    existingProfile = const StudentProfile(
      fullName: 'Jordan Rivera',
      studentNumber: '24-85964',
      course: 'BS Information Technology',
      section: 'BSIT 3-A',
      yearLevel: '2nd Year',
      email: email,
    );
    firestore = _TestFirestore();
    authService = FirebaseStudentAuthService(
      auth: firebaseAuth,
      firestore: firestore,
      googleSignInClient: googleSignIn,
      loadStudentDataForGoogleLink: (profileUid) async {
        firestore.lastDocumentId = profileUid;
        return {
          'role': 'student',
          'fullName': existingProfile.fullName,
          'studentNumber': existingProfile.studentNumber,
          'course': existingProfile.course,
          'section': existingProfile.section,
          'yearLevel': existingProfile.yearLevel,
          'email': existingProfile.email,
        };
      },
    );
  });

  test('provider conflict retains credential and links the existing UID',
      () async {
    await expectLater(
      authService.signInWithGoogle(),
      throwsA(
        isA<GoogleAccountLinkRequired>().having(
          (failure) => failure.email,
          'email',
          email,
        ),
      ),
    );

    final profile = await authService.completePendingGoogleLink('correct-pass');

    expect(googleSignIn.initialized, isTrue);
    expect(googleSignIn.authenticateCalls, 1);
    expect(
      firebaseAuth.googleSignInCredential,
      isA<OAuthCredential>().having(
        (credential) => credential.idToken,
        'idToken',
        'test-google-id',
      ),
    );
    expect(firebaseAuth.passwordSignInEmail, email);
    expect(
      existingUser.linkedCredential,
      isA<OAuthCredential>().having(
        (credential) => credential.idToken,
        'idToken',
        'test-google-id',
      ),
    );
    expect(existingUser.uid, uid);
    expect(firestore.lastDocumentId, uid);
    expect(profile.fullName, 'Jordan Rivera');
    expect(profile.studentNumber, '24-85964');
    expect(firebaseAuth.createdAccountCount, 0);
  });

  test('incorrect password does not link and pending Google credential can retry',
      () async {
    await expectLater(
      authService.signInWithGoogle(),
      throwsA(isA<GoogleAccountLinkRequired>()),
    );
    firebaseAuth.passwordError = _TestFirebaseAuthException(
      code: 'wrong-password',
      email: email,
    );

    await expectLater(
      authService.completePendingGoogleLink('wrong-pass'),
      throwsA(
        isA<StudentAuthFailure>().having(
          (failure) => failure.message,
          'message',
          'Email or password is incorrect.',
        ),
      ),
    );
    expect(existingUser.linkedCredential, isNull);
    expect(firebaseAuth.currentUser, isNull);

    firebaseAuth.passwordError = null;
    await authService.completePendingGoogleLink('correct-pass');
    expect(
      existingUser.linkedCredential,
      isA<OAuthCredential>().having(
        (credential) => credential.idToken,
        'idToken',
        'test-google-id',
      ),
    );
    expect(existingUser.uid, uid);
  });

  test('Google picker cancellation is silent and does not touch Firebase',
      () async {
    googleSignIn.error = const GoogleSignInException(
      code: GoogleSignInExceptionCode.canceled,
    );

    await expectLater(
      authService.signInWithGoogle(),
      throwsA(
        isA<StudentAuthFailure>().having(
          (failure) => failure.isCancelled,
          'isCancelled',
          isTrue,
        ),
      ),
    );

    expect(firebaseAuth.googleSignInCredential, isNull);
    expect(firebaseAuth.passwordSignInEmail, isNull);
    expect(firebaseAuth.signOutCalls, 0);
  });

  test('linking conflict is reported without changing the existing UID',
      () async {
    await expectLater(
      authService.signInWithGoogle(),
      throwsA(isA<GoogleAccountLinkRequired>()),
    );
    existingUser.linkError = _TestFirebaseAuthException(
      code: 'credential-already-in-use',
    );

    await expectLater(
      authService.completePendingGoogleLink('correct-pass'),
      throwsA(
        isA<StudentAuthFailure>().having(
          (failure) => failure.message,
          'message',
          'This Google account is already linked to another Attendo account.',
        ),
      ),
    );
    expect(existingUser.uid, uid);
    expect(firebaseAuth.currentUser, isNull);
    expect(firebaseAuth.createdAccountCount, 0);
  });

  test('unexpected Google errors become a safe authentication failure',
      () async {
    googleSignIn.error = StateError('sensitive credential details');

    await expectLater(
      authService.signInWithGoogle(),
      throwsA(
        isA<StudentAuthFailure>().having(
          (failure) => failure.message,
          'message',
          'Google sign-in could not be completed. Please try again.',
        ),
      ),
    );

    expect(firebaseAuth.signOutCalls, 1);
    expect(firebaseAuth.googleSignInCredential, isNull);
  });
}

class _TestGoogleSignInClient implements StudentGoogleSignInClient {
  _TestGoogleSignInClient(this.identity);

  final StudentGoogleIdentity identity;
  Object? error;
  bool initialized = false;
  int authenticateCalls = 0;

  @override
  Future<void> initialize() async {
    initialized = true;
  }

  @override
  Future<StudentGoogleIdentity> authenticate() async {
    authenticateCalls++;
    final failure = error;
    if (failure != null) throw failure;
    return identity;
  }

  @override
  Future<void> signOut() async {}
}

class _TestFirebaseAuth implements FirebaseAuth {
  _TestFirebaseAuth({
    required this.existingUser,
    required this.googleCredentialError,
  });

  final _TestUser existingUser;
  final FirebaseAuthException googleCredentialError;
  FirebaseAuthException? passwordError;
  User? _currentUser;
  AuthCredential? googleSignInCredential;
  String? passwordSignInEmail;
  int signOutCalls = 0;
  int createdAccountCount = 0;

  @override
  User? get currentUser => _currentUser;

  @override
  Future<UserCredential> signInWithCredential(AuthCredential credential) async {
    googleSignInCredential = credential;
    throw googleCredentialError;
  }

  @override
  Future<UserCredential> signInWithEmailAndPassword({
    required String email,
    required String password,
  }) async {
    passwordSignInEmail = email;
    final failure = passwordError;
    if (failure != null) throw failure;
    _currentUser = existingUser;
    return _TestUserCredential(existingUser);
  }

  @override
  Future<void> signOut() async {
    signOutCalls++;
    _currentUser = null;
  }

  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

class _TestFirebaseAuthException extends FirebaseAuthException {
  _TestFirebaseAuthException({
    required super.code,
    super.email,
  });
}

class _TestUser implements User {
  _TestUser({
    required this.uid,
    required this.email,
    required this.emailVerified,
  });

  @override
  final String uid;
  @override
  final String email;
  @override
  final bool emailVerified;
  @override
  String? displayName = 'Jordan Rivera';
  AuthCredential? linkedCredential;
  Object? linkError;

  @override
  Future<UserCredential> linkWithCredential(AuthCredential credential) async {
    final failure = linkError;
    if (failure != null) throw failure;
    linkedCredential = credential;
    return _TestUserCredential(this);
  }

  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

class _TestUserCredential implements UserCredential {
  _TestUserCredential(this.user);

  @override
  final User user;
  @override
  AuthCredential? get credential => null;
  @override
  AdditionalUserInfo? get additionalUserInfo => null;

  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

class _TestFirestore implements FirebaseFirestore {
  String? lastDocumentId;

  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}
