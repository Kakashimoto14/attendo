import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:firebase_auth/firebase_auth.dart';
import 'package:google_sign_in/google_sign_in.dart';

import '../models/class_record.dart';
import 'student_verification.dart';

abstract interface class StudentAuthService {
  Future<String> getIdToken();
  Future<String> refreshIdToken();
  bool get supportsPasswordReauthentication;
  bool get supportsGoogleReauthentication;
  Future<void> reauthenticateWithPassword(String password);
  Future<void> reauthenticateWithGoogle();
  Future<void> signOutLocally();
  Future<StudentProfile?> restoreSession();
  Future<StudentProfile> signInWithEmail(String email, String password);
  Future<StudentProfile> createAccount({
    required String fullName,
    required String studentNumber,
    required String course,
    required String section,
    required String email,
    required String password,
  });
  Future<StudentProfile> signInWithGoogle();
  Future<StudentProfile> completePendingGoogleLink(String password);
  void cancelPendingGoogleLink();
  Future<StudentProfile?> checkEmailVerification();
  Future<void> sendEmailVerification();
  Future<void> sendPasswordResetEmail(String email);
  Future<void> signOut();
}

abstract interface class StudentGoogleSignInClient {
  Future<void> initialize();
  Future<StudentGoogleIdentity> authenticate();
  Future<void> signOut();
}

class StudentGoogleIdentity {
  const StudentGoogleIdentity({
    required this.email,
    required this.idToken,
  });

  final String email;
  final String? idToken;
}

class _GoogleSignInClientAdapter implements StudentGoogleSignInClient {
  const _GoogleSignInClientAdapter(this._googleSignIn);

  final GoogleSignIn _googleSignIn;

  @override
  Future<void> initialize() => _googleSignIn.initialize();

  @override
  Future<StudentGoogleIdentity> authenticate() async {
    final account = await _googleSignIn.authenticate();
    return StudentGoogleIdentity(
      email: account.email,
      idToken: account.authentication.idToken,
    );
  }

  @override
  Future<void> signOut() => _googleSignIn.signOut();
}

class FirebaseStudentAuthService implements StudentAuthService {
  FirebaseStudentAuthService({
    FirebaseAuth? auth,
    FirebaseFirestore? firestore,
    GoogleSignIn? googleSignIn,
    StudentGoogleSignInClient? googleSignInClient,
    Future<Map<String, dynamic>?> Function(String uid)?
        loadStudentDataForGoogleLink,
  })  : _auth = auth ?? FirebaseAuth.instance,
        _firestore = firestore ?? FirebaseFirestore.instance,
        _googleSignInClient = googleSignInClient ??
            _GoogleSignInClientAdapter(googleSignIn ?? GoogleSignIn.instance),
        _loadStudentDataForGoogleLink = loadStudentDataForGoogleLink;

  final FirebaseAuth _auth;
  final FirebaseFirestore _firestore;
  final StudentGoogleSignInClient _googleSignInClient;
  final Future<Map<String, dynamic>?> Function(String uid)?
      _loadStudentDataForGoogleLink;
  Future<void>? _googleInitialization;
  AuthCredential? _pendingGoogleCredential;
  String? _pendingGoogleEmail;

  @override
  Future<String> getIdToken() async {
    return _readIdToken(forceRefresh: false);
  }

  @override
  Future<String> refreshIdToken() async {
    return _readIdToken(forceRefresh: true);
  }

  Future<String> _readIdToken({required bool forceRefresh}) async {
    final user = _auth.currentUser;
    if (user == null) {
      throw const StudentAuthFailure('Sign in to access your classes.');
    }

    try {
      final token = await user.getIdToken(forceRefresh);
      if (token == null || token.isEmpty) {
        throw const StudentAuthFailure(
          'Your session could not be verified. Sign in again.',
        );
      }
      return token;
    } on FirebaseAuthException catch (error) {
      throw StudentAuthFailure(_authErrorMessage(error));
    }
  }

  @override
  bool get supportsPasswordReauthentication =>
      _auth.currentUser?.providerData.any(
          (provider) => provider.providerId == EmailAuthProvider.PROVIDER_ID) ==
      true;

  @override
  bool get supportsGoogleReauthentication =>
      _auth.currentUser?.providerData.any((provider) =>
          provider.providerId == GoogleAuthProvider.PROVIDER_ID) ==
      true;

  @override
  Future<void> reauthenticateWithPassword(String password) async {
    final user = _auth.currentUser;
    final email = user?.email;
    if (user == null || email == null || password.isEmpty) {
      throw const StudentAuthFailure(
          'Enter your password to verify your identity.');
    }
    try {
      await user.reauthenticateWithCredential(
        EmailAuthProvider.credential(email: email, password: password),
      );
    } on FirebaseAuthException catch (error) {
      throw StudentAuthFailure(_authErrorMessage(error));
    }
  }

  @override
  Future<void> reauthenticateWithGoogle() async {
    final user = _auth.currentUser;
    if (user == null || !supportsGoogleReauthentication) {
      throw const StudentAuthFailure(
          'A Google account is required to verify your identity.');
    }
    try {
      await _ensureGoogleInitialized();
      final googleUser = await _googleSignInClient.authenticate();
      final idToken = googleUser.idToken;
      if (idToken == null) {
        throw const StudentAuthFailure(
            'Google could not verify your identity. Try again.');
      }
      await user.reauthenticateWithCredential(
        GoogleAuthProvider.credential(idToken: idToken),
      );
    } on StudentAuthFailure {
      rethrow;
    } on GoogleSignInException catch (error) {
      if (error.code == GoogleSignInExceptionCode.canceled) {
        throw const StudentAuthFailure('Google reauthentication was canceled.',
            isCancelled: true);
      }
      throw const StudentAuthFailure(
          'Google could not verify your identity. Try again.');
    } on FirebaseAuthException catch (error) {
      throw StudentAuthFailure(_authErrorMessage(error));
    }
  }

  @override
  Future<StudentProfile?> restoreSession() async {
    final user = _auth.currentUser;
    if (user == null) return null;
    if (_requiresEmailVerification(user)) {
      throw StudentEmailVerificationRequired(user.email ?? '');
    }
    return _loadProfileOrSignOut(user);
  }

  @override
  Future<StudentProfile> signInWithEmail(String email, String password) async {
    try {
      final credential = await _auth.signInWithEmailAndPassword(
        email: email,
        password: password,
      );
      final user = credential.user;
      if (user == null) {
        throw const StudentAuthFailure(
          'Could not sign in. Please try again.',
        );
      }
      if (_requiresEmailVerification(user)) {
        throw StudentEmailVerificationRequired(user.email ?? email);
      }
      return await _loadProfileOrSignOut(user);
    } on StudentAuthFailure {
      rethrow;
    } on FirebaseAuthException catch (error) {
      throw StudentAuthFailure(_authErrorMessage(error));
    } on FirebaseException catch (error) {
      throw StudentAuthFailure(_firestoreErrorMessage(error));
    }
  }

  @override
  Future<StudentProfile> createAccount({
    required String fullName,
    required String studentNumber,
    required String course,
    required String section,
    required String email,
    required String password,
  }) async {
    if (password.length < 12) {
      throw const StudentAuthFailure('Use at least 12 characters');
    }
    try {
      final credential = await _auth.createUserWithEmailAndPassword(
        email: email,
        password: password,
      );
      final user = credential.user;
      if (user == null) {
        throw const StudentAuthFailure(
          'Your account could not be created. Please try again.',
        );
      }
      final profileCreated = await _createProfileIfAbsent(
        _firestore.collection('users').doc(user.uid),
        {
          'fullName': fullName,
          'studentNumber': studentNumber,
          'course': course,
          'section': section,
          'yearLevel': '',
          'email': email,
          'role': 'student',
          'createdAt': FieldValue.serverTimestamp(),
        },
      );
      if (!profileCreated) {
        await _signOutAfterFailedProfileOperation();
        throw const StudentAuthFailure(
          'A student profile already exists for this account.',
        );
      }
      return StudentProfile(
        fullName: fullName,
        email: email,
        studentNumber: studentNumber,
        course: course,
        section: section,
      );
    } on StudentAuthFailure {
      rethrow;
    } on FirebaseAuthException catch (error) {
      throw StudentAuthFailure(_authErrorMessage(error));
    } on FirebaseException catch (error) {
      await _signOutAfterFailedProfileOperation();
      throw StudentAuthFailure(_firestoreErrorMessage(error));
    } on Exception {
      throw const StudentAuthFailure(
        'Google sign-in could not be completed. Please try again.',
      );
    }
  }

  @override
  Future<StudentProfile> signInWithGoogle() async {
    _clearPendingGoogleLink();
    String? selectedGoogleEmail;
    AuthCredential? submittedGoogleCredential;
    try {
      await _ensureGoogleInitialized();
      final googleUser = await _googleSignInClient.authenticate();
      selectedGoogleEmail = googleUser.email.trim();
      final idToken = googleUser.idToken;
      if (idToken == null) {
        throw const StudentAuthFailure(
          'Google sign-in could not be completed. Please try again.',
        );
      }
      final googleCredential = GoogleAuthProvider.credential(idToken: idToken);
      submittedGoogleCredential = googleCredential;
      final credential = await _auth.signInWithCredential(
        googleCredential,
      );
      final user = credential.user;
      if (user == null) {
        throw const StudentAuthFailure(
          'Google sign-in could not be completed. Please try again.',
        );
      }

      final document = await _firestore.collection('users').doc(user.uid).get();
      if (!document.exists &&
          credential.additionalUserInfo?.isNewUser == true) {
        final email = user.email ?? googleUser.email;
        final fullName = user.displayName?.trim().isNotEmpty == true
            ? user.displayName!.trim()
            : email.split('@').first;
        final profile = StudentProfile(
          fullName: fullName,
          email: email,
          studentNumber: '',
          course: '',
          section: '',
        );
        final profileCreated = await _createProfileIfAbsent(
          _firestore.collection('users').doc(user.uid),
          {
            'fullName': profile.fullName,
            'studentNumber': profile.studentNumber,
            'course': profile.course,
            'section': profile.section,
            'yearLevel': '',
            'email': profile.email,
            'role': 'student',
            'createdAt': FieldValue.serverTimestamp(),
          },
        );
        if (profileCreated) return profile;
        final existingDocument =
            await _firestore.collection('users').doc(user.uid).get();
        return _profileFromDocument(existingDocument, user);
      }
      return _profileFromDocument(document, user);
    } on StudentAuthFailure {
      await _signOutAfterFailedProfileOperation();
      rethrow;
    } on GoogleSignInException catch (error) {
      if (error.code == GoogleSignInExceptionCode.canceled) {
        throw const StudentAuthFailure(
          'Google sign-in was canceled.',
          isCancelled: true,
        );
      }
      throw const StudentAuthFailure(
        'Google sign-in could not be completed. Please try again.',
      );
    } on FirebaseAuthException catch (error) {
      final pendingCredential = error.credential ?? submittedGoogleCredential;
      if (error.code == 'account-exists-with-different-credential' &&
          pendingCredential?.providerId == GoogleAuthProvider.PROVIDER_ID &&
          selectedGoogleEmail != null &&
          selectedGoogleEmail.isNotEmpty &&
          (error.email == null ||
              _normalizeEmail(error.email) ==
                  _normalizeEmail(selectedGoogleEmail))) {
        _pendingGoogleCredential = pendingCredential;
        _pendingGoogleEmail = selectedGoogleEmail;
        throw GoogleAccountLinkRequired(selectedGoogleEmail);
      }
      throw StudentAuthFailure(_authErrorMessage(error));
    } on FirebaseException catch (error) {
      await _signOutAfterFailedProfileOperation();
      throw StudentAuthFailure(_firestoreErrorMessage(error));
    } on Object {
      await _signOutAfterFailedProfileOperation();
      throw const StudentAuthFailure(
        'Google sign-in could not be completed. Please try again.',
      );
    }
  }

  @override
  Future<StudentProfile> completePendingGoogleLink(String password) async {
    final email = _pendingGoogleEmail;
    final googleCredential = _pendingGoogleCredential;
    if (email == null || googleCredential == null) {
      throw const StudentAuthFailure(
        'The Google sign-in session expired. Please try again.',
      );
    }
    if (password.isEmpty) {
      throw const StudentAuthFailure('Enter your account password.');
    }

    User? signedInUser;
    try {
      final passwordCredential = await _auth.signInWithEmailAndPassword(
        email: email,
        password: password,
      );
      final user = passwordCredential.user;
      if (user == null) {
        throw const StudentAuthFailure(
          'Could not verify your account. Please try again.',
        );
      }
      signedInUser = user;

      if (_normalizeEmail(user.email) != _normalizeEmail(email)) {
        throw const StudentAuthFailure(
          'The signed-in account does not match the selected Google account.',
        );
      }
      if (!user.emailVerified) {
        throw StudentEmailVerificationRequired(user.email ?? email);
      }

      final profileLoader = _loadStudentDataForGoogleLink;
      final Map<String, dynamic>? profileData;
      if (profileLoader != null) {
        profileData = await profileLoader(user.uid);
      } else {
        final document =
            await _firestore.collection('users').doc(user.uid).get();
        profileData = document.exists ? document.data() : null;
      }
      if (profileData == null || profileData['role'] != 'student') {
        throw const StudentAuthFailure(
          'No student profile is linked to this account. Contact support.',
        );
      }

      final linkedCredential = await user.linkWithCredential(googleCredential);
      final linkedUser = linkedCredential.user;
      if (linkedUser == null || linkedUser.uid != user.uid) {
        throw const StudentAuthFailure(
          'Google could not be linked to this account. Please try again.',
        );
      }

      _clearPendingGoogleLink();
      return _profileFromData(profileData, linkedUser);
    } on StudentAuthFailure {
      if (signedInUser != null) {
        await _signOutAfterFailedProfileOperation();
        _clearPendingGoogleLink();
      }
      rethrow;
    } on FirebaseAuthException catch (error) {
      if (signedInUser != null) await _signOutAfterFailedProfileOperation();
      if (signedInUser != null ||
          (error.code != 'wrong-password' &&
              error.code != 'invalid-credential')) {
        _clearPendingGoogleLink();
      }
      throw StudentAuthFailure(_authErrorMessage(error));
    } on FirebaseException catch (error) {
      if (signedInUser != null) await _signOutAfterFailedProfileOperation();
      _clearPendingGoogleLink();
      throw StudentAuthFailure(_firestoreErrorMessage(error));
    } on Object {
      if (signedInUser != null) await _signOutAfterFailedProfileOperation();
      _clearPendingGoogleLink();
      throw const StudentAuthFailure(
        'Google could not be linked to your account. Please try again.',
      );
    }
  }

  @override
  void cancelPendingGoogleLink() => _clearPendingGoogleLink();

  void _clearPendingGoogleLink() {
    _pendingGoogleCredential = null;
    _pendingGoogleEmail = null;
  }

  String _normalizeEmail(String? email) => email?.trim().toLowerCase() ?? '';

  @override
  Future<StudentProfile?> checkEmailVerification() async {
    final user = _auth.currentUser;
    if (user == null) {
      throw const StudentAuthFailure(
        'Your session has ended. Please sign in again.',
      );
    }
    try {
      await user.reload();
      final refreshedUser = _auth.currentUser;
      if (refreshedUser == null) {
        throw const StudentAuthFailure(
          'Your session has ended. Please sign in again.',
        );
      }
      if (_requiresEmailVerification(refreshedUser)) return null;
      return await _loadProfileOrSignOut(refreshedUser);
    } on StudentAuthFailure {
      rethrow;
    } on FirebaseAuthException catch (error) {
      throw StudentAuthFailure(_verificationErrorMessage(error));
    } on FirebaseException catch (error) {
      throw StudentAuthFailure(_firestoreErrorMessage(error));
    }
  }

  @override
  Future<void> sendEmailVerification() async {
    final user = _auth.currentUser;
    if (user == null) {
      throw const StudentAuthFailure(
        'Your session has ended. Please sign in again.',
      );
    }
    try {
      await user.sendEmailVerification(
        ActionCodeSettings(
          url: studentEmailVerificationContinueUrl,
          handleCodeInApp: false,
        ),
      );
    } on StudentAuthFailure {
      rethrow;
    } on FirebaseAuthException catch (error) {
      throw StudentAuthFailure(_verificationErrorMessage(error));
    }
  }

  @override
  Future<void> sendPasswordResetEmail(String email) async {
    try {
      await _auth.sendPasswordResetEmail(email: email);
    } on FirebaseAuthException catch (error) {
      throw StudentAuthFailure(_resetErrorMessage(error));
    }
  }

  @override
  Future<void> signOut() async {
    try {
      final isGoogleUser = _auth.currentUser?.providerData.any(
            (provider) => provider.providerId == GoogleAuthProvider.PROVIDER_ID,
          ) ??
          false;
      if (isGoogleUser) {
        await _ensureGoogleInitialized();
        await _googleSignInClient.signOut();
      }
      await _auth.signOut();
    } on FirebaseAuthException catch (error) {
      throw StudentAuthFailure(_authErrorMessage(error));
    } on GoogleSignInException {
      throw const StudentAuthFailure(
        'Could not log out from Google. Please try again.',
      );
    } on Exception {
      throw const StudentAuthFailure('Could not log out. Please try again.');
    }
  }

  @override
  Future<void> signOutLocally() async {
    await _auth.signOut();
  }

  Future<void> _ensureGoogleInitialized() async {
    final initialization =
        _googleInitialization ??= _googleSignInClient.initialize();
    try {
      await initialization;
    } on Exception {
      _googleInitialization = null;
      rethrow;
    }
  }

  bool _requiresEmailVerification(User user) {
    final hasEmailPasswordProvider = user.providerData.any(
      (provider) => provider.providerId == EmailAuthProvider.PROVIDER_ID,
    );
    return hasEmailPasswordProvider && !user.emailVerified;
  }

  Future<bool> _createProfileIfAbsent(
    DocumentReference<Map<String, dynamic>> reference,
    Map<String, dynamic> profile,
  ) =>
      _firestore.runTransaction((transaction) async {
        final document = await transaction.get(reference);
        if (document.exists) return false;
        transaction.set(reference, profile);
        return true;
      });

  Future<StudentProfile> _loadProfileOrSignOut(User user) async {
    try {
      final document = await _firestore.collection('users').doc(user.uid).get();
      return _profileFromDocument(document, user);
    } on StudentAuthFailure {
      await _signOutAfterFailedProfileOperation();
      rethrow;
    } on FirebaseException catch (error) {
      throw StudentAuthFailure(_firestoreErrorMessage(error));
    }
  }

  StudentProfile _profileFromDocument(
    DocumentSnapshot<Map<String, dynamic>> document,
    User user,
  ) {
    if (!document.exists) {
      throw const StudentAuthFailure(
        'No student profile is linked to this account. Contact support.',
      );
    }
    final data = document.data();
    if (data == null) {
      throw const StudentAuthFailure(
        'This account is not registered as a student.',
      );
    }
    return _profileFromData(data, user);
  }

  StudentProfile _profileFromData(Map<String, dynamic> data, User user) {
    if (data['role'] != 'student') {
      throw const StudentAuthFailure(
        'This account is not registered as a student.',
      );
    }
    final email = _stringField(data, 'email');
    return StudentProfile(
      fullName: _stringField(data, 'fullName'),
      studentNumber: _stringField(data, 'studentNumber'),
      course: _stringField(data, 'course'),
      section: _stringField(data, 'section'),
      yearLevel: _stringField(data, 'yearLevel'),
      email: email.isNotEmpty ? email : user.email ?? '',
    );
  }

  String _stringField(Map<String, dynamic> data, String field) =>
      data[field] is String ? data[field] as String : '';

  Future<void> _signOutAfterFailedProfileOperation() async {
    await _auth.signOut();
  }

  String _authErrorMessage(FirebaseAuthException error) {
    switch (error.code) {
      case 'invalid-credential':
      case 'wrong-password':
      case 'user-not-found':
        return 'Email or password is incorrect.';
      case 'email-already-in-use':
        return 'An account already exists for this email address.';
      case 'invalid-email':
        return 'Enter a valid email address.';
      case 'weak-password':
        return 'Choose a stronger password.';
      case 'operation-not-allowed':
        return 'This sign-in method is currently unavailable.';
      case 'network-request-failed':
        return 'Could not connect. Check your internet connection and try again.';
      case 'too-many-requests':
        return 'Too many attempts. Please wait a moment and try again.';
      case 'requires-recent-login':
        return 'Your session is too old. Sign in again, then retry.';
      case 'user-token-expired':
      case 'invalid-user-token':
        return 'Your session has ended. Sign in again, then retry.';
      case 'account-exists-with-different-credential':
        return 'This Google account is linked to a different Attendo account. '
            'Sign in to that account instead.';
      case 'credential-already-in-use':
        return 'This Google account is already linked to another Attendo account.';
      case 'provider-already-linked':
        return 'A Google account is already linked to this Attendo account.';
      default:
        return 'Authentication failed. Please try again.';
    }
  }

  String _firestoreErrorMessage(FirebaseException error) {
    if (error.code == 'permission-denied') {
      return 'Your student profile could not be accessed. Contact support.';
    }
    if (error.code == 'unavailable') {
      return 'The student profile service is unavailable. Check your connection and try again.';
    }
    return 'The student profile could not be loaded. Please try again.';
  }

  String _resetErrorMessage(FirebaseAuthException error) {
    switch (error.code) {
      case 'invalid-email':
        return 'Enter a valid email address.';
      case 'user-not-found':
        return 'No account was found for this email address.';
      case 'network-request-failed':
        return 'Could not connect. Check your internet connection and try again.';
      case 'too-many-requests':
        return 'Too many attempts. Please wait a moment and try again.';
      default:
        return 'Could not send the password reset email. Please try again.';
    }
  }

  String _verificationErrorMessage(FirebaseAuthException error) {
    switch (error.code) {
      case 'invalid-email':
        return 'Enter a valid email address.';
      case 'email-already-in-use':
      case 'account-exists-with-different-credential':
        return 'An account already exists for this email address.';
      case 'requires-recent-login':
        return 'Your session is too old. Sign in again, then retry the email change.';
      case 'network-request-failed':
        return 'Could not connect. Check your internet connection and try again.';
      case 'too-many-requests':
        return 'Too many attempts. Please wait a moment and try again.';
      case 'user-token-expired':
      case 'user-not-found':
      case 'invalid-user-token':
        return 'Your session has ended. Please sign in again.';
      default:
        return 'Could not complete email verification. Please try again.';
    }
  }
}

class StudentAuthFailure implements Exception {
  const StudentAuthFailure(this.message, {this.isCancelled = false});

  final String message;
  final bool isCancelled;
}

class GoogleAccountLinkRequired extends StudentAuthFailure {
  const GoogleAccountLinkRequired(this.email)
      : super('Sign in with your existing account to link Google.');

  final String email;
}

class StudentEmailVerificationRequired extends StudentAuthFailure {
  const StudentEmailVerificationRequired(this.email)
      : super('Please verify your email address to continue.');

  final String email;
}
