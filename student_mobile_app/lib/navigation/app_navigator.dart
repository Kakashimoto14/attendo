import 'package:flutter/foundation.dart';
import 'dart:async';
import 'dart:io' show Platform;

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

import '../auth/student_auth_service.dart';
import '../data/mock_student_store.dart';
import '../models/class_record.dart';
import '../screens/auth/email_verification_screen.dart';
import '../screens/auth/login_screen.dart';
import '../screens/calendar/calendar_screen.dart';
import '../screens/home/class_details_screen.dart';
import '../screens/home/home_screen.dart';
import '../screens/home/join_class_screen.dart';
import '../screens/settings/edit_profile_screen.dart';
import '../screens/settings/settings_screen.dart';
import '../services/student_class_api.dart';
import '../services/student_push_notifications.dart';
import '../theme/app_theme.dart';
import 'class_join_link.dart';

class AppNavigator extends StatefulWidget {
  const AppNavigator({
    super.key,
    required this.themeMode,
    required this.onThemeModeChanged,
    required this.accentColor,
    required this.onAccentColorChanged,
    this.authService,
    this.classApi,
    this.pushNotifications,
    this.enableAndroidDeepLinks,
    this.inviteHost = const String.fromEnvironment('ATTENDO_INVITE_HOST'),
  });

  final ThemeMode themeMode;
  final Future<bool> Function(ThemeMode) onThemeModeChanged;
  final AccentColor accentColor;
  final Future<bool> Function(AccentColor) onAccentColorChanged;
  final StudentAuthService? authService;
  final StudentClassApi? classApi;
  final StudentPushNotifications? pushNotifications;
  final bool? enableAndroidDeepLinks;
  final String inviteHost;

  @override
  State<AppNavigator> createState() => AppNavigatorState();
}

class AppNavigatorState extends State<AppNavigator>
    with WidgetsBindingObserver {
  static const _deepLinkChannel =
      MethodChannel('edu.attendo.student/deep_links');

  late final StudentAuthService _authService;
  late final StudentClassApi _classApi;
  late final StudentPushNotifications _pushNotifications;
  StreamSubscription<String>? _pushOpenSubscription;
  final _store = MockStudentStore();
  int _tabIndex = 0;
  bool _signedIn = false;
  bool _profileCompletionRequired = false;
  bool _profilePromptOpen = false;
  bool _isLoadingSession = true;
  bool _isLoadingClasses = false;
  bool _isDeletingAccount = false;
  Future<bool>? _classLoadFuture;
  bool _pushNotificationsEnabled = false;
  bool _isPushNotificationSettingBusy = false;
  String? _pendingNotificationClassId;
  String? _pendingClassCode;
  String? _authErrorMessage;
  String? _classLoadError;
  String? _verificationEmail;
  String? _verificationErrorMessage;
  String? _accountDeletionError;
  bool _pendingEmailVerificationLink = false;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    _authService = widget.authService ?? FirebaseStudentAuthService();
    _classApi = widget.classApi ??
        FastApiStudentClassApi(
          getIdToken: _authService.getIdToken,
          forceRefreshIdToken: _authService.refreshIdToken,
        );
    _pushNotifications = widget.pushNotifications ??
        FirebaseStudentPushNotifications(api: _classApi);
    _pushOpenSubscription = _pushNotifications.openedClassIds.listen(
      _handleNotificationClassTap,
    );
    unawaited(_pushNotifications.initialize());
    _restoreSession();
    if (Platform.isAndroid || widget.enableAndroidDeepLinks == true) {
      _deepLinkChannel.setMethodCallHandler(_handlePlatformCall);
      _readInitialLink();
    }
  }

  Future<void> _restoreSession() async {
    try {
      final profile = await _authService.restoreSession();
      if (profile != null) {
        _store.updateProfile(profile);
        _store.replaceClasses([], clearAttendance: true);
        if (_isProfileComplete(profile)) await _loadEnrolledClasses();
      }
      if (!mounted) return;
      setState(() {
        _signedIn = profile != null;
        _profileCompletionRequired =
            profile != null && !_isProfileComplete(profile);
        _authErrorMessage = null;
        if (profile != null) {
          _verificationEmail = null;
          _verificationErrorMessage = null;
        }
      });
      if (profile != null && !_profileCompletionRequired) {
        _openPendingClass();
      } else if (profile != null) {
        _showProfileCompletionPrompt();
      }
      if (profile != null) unawaited(_synchronizePushNotifications());
    } on StudentEmailVerificationRequired catch (error) {
      if (!mounted) return;
      setState(() {
        _signedIn = false;
        _verificationEmail = error.email;
        _verificationErrorMessage = null;
        _authErrorMessage = null;
      });
    } on StudentAuthFailure catch (error) {
      if (!mounted) return;
      setState(() {
        _signedIn = false;
        _authErrorMessage = error.message;
      });
    } finally {
      if (mounted) {
        setState(() => _isLoadingSession = false);
        if (_pendingEmailVerificationLink) {
          _pendingEmailVerificationLink = false;
          await _completeEmailVerificationFromDeepLink();
        }
      }
    }
  }

  Future<Object?> _handlePlatformCall(MethodCall call) async {
    final link = call.arguments;
    if (call.method != 'onDeepLink' || link is! String) {
      throw MissingPluginException(
          'Unsupported deep-link method: ${call.method}');
    }
    unawaited(_handleDeepLink(link));
    return null;
  }

  Future<void> _readInitialLink() async {
    final link = await _deepLinkChannel.invokeMethod<String>('getInitialLink');
    if (link != null) await _handleDeepLink(link);
  }

  Future<void> _handleDeepLink(String link) async {
    if (isStudentEmailVerificationLink(link)) {
      if (_isLoadingSession) {
        _pendingEmailVerificationLink = true;
        return;
      }
      await _completeEmailVerificationFromDeepLink();
      return;
    }

    final code = classCodeFromLink(link, allowedHttpsHost: widget.inviteHost);
    if (code == null) return;

    _pendingClassCode = code;
    if (_signedIn) _openPendingClass();
  }

  Future<void> _completeEmailVerificationFromDeepLink() async {
    try {
      final profile = await _authService.checkEmailVerification();
      if (profile != null && mounted) _signIn(profile);
    } on StudentAuthFailure catch (error) {
      if (!mounted) return;
      setState(() {
        _signedIn = false;
        _authErrorMessage = error.message;
      });
    }
  }

  void _openPendingClass() {
    final code = _pendingClassCode;
    if (code == null || _profileCompletionRequired) return;

    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (!mounted || !_signedIn) return;
      _pendingClassCode = null;
      _openJoinClass(initialCode: code);
    });
  }

  void _handleNotificationClassTap(String classId) {
    _pendingNotificationClassId = classId;
    _openPendingNotificationClass();
  }

  void _openPendingNotificationClass() {
    final classId = _pendingNotificationClassId;
    if (classId == null ||
        !_signedIn ||
        _profileCompletionRequired ||
        _isLoadingClasses) {
      return;
    }
    ClassRecord? item;
    for (final enrolledClass in _store.classes) {
      if (enrolledClass.id == classId) {
        item = enrolledClass;
        break;
      }
    }
    if (item == null) {
      if (_classLoadError == null) _pendingNotificationClassId = null;
      return;
    }
    _pendingNotificationClassId = null;
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (!mounted || !_signedIn) return;
      setState(() => _tabIndex = 0);
      unawaited(_openClass(item!));
    });
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    unawaited(_pushOpenSubscription?.cancel());
    unawaited(_pushNotifications.dispose());
    _store.dispose();
    _classApi.close();
    super.dispose();
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (state == AppLifecycleState.resumed && _signedIn) {
      if (_tabIndex == 0) unawaited(_loadEnrolledClasses());
      unawaited(_synchronizePushNotifications());
    }
  }

  void _signIn(StudentProfile profile) {
    final profileComplete = _isProfileComplete(profile);
    _store.updateProfile(profile);
    _store.replaceClasses([], clearAttendance: true);
    setState(() {
      _signedIn = true;
      _tabIndex = 0;
      _profileCompletionRequired = !profileComplete;
      _isLoadingClasses = profileComplete;
      _classLoadError = null;
      _authErrorMessage = null;
      _verificationEmail = null;
      _verificationErrorMessage = null;
    });
    if (profileComplete) {
      unawaited(_loadEnrolledClasses().then<void>((_) {}));
      _openPendingClass();
    } else {
      _showProfileCompletionPrompt();
    }
    unawaited(_synchronizePushNotifications());
  }

  bool _isProfileComplete(StudentProfile profile) =>
      profile.fullName.trim().isNotEmpty &&
      RegExp(r'^\d{2}-\d{5}$').hasMatch(profile.studentNumber.trim()) &&
      profile.course.trim().isNotEmpty &&
      profile.section.trim().isNotEmpty &&
      const {
        '1st Year',
        '2nd Year',
        '3rd Year',
        '4th Year',
        '5th Year',
      }.contains(profile.yearLevel.trim());

  void _showProfileCompletionPrompt() {
    if (!mounted ||
        !_signedIn ||
        !_profileCompletionRequired ||
        _profilePromptOpen) {
      return;
    }
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (!mounted ||
          !_signedIn ||
          !_profileCompletionRequired ||
          _profilePromptOpen) {
        return;
      }
      _profilePromptOpen = true;
      showDialog<bool>(
        context: context,
        barrierDismissible: false,
        builder: (dialogContext) => PopScope(
          canPop: false,
          child: AlertDialog(
            title: const Text('Complete your student profile'),
            content: const Text(
              'Please complete your required profile information to continue.',
            ),
            actions: [
              TextButton(
                onPressed: () => Navigator.of(dialogContext).pop(false),
                child: const Text('Sign Out'),
              ),
              FilledButton(
                onPressed: () => Navigator.of(dialogContext).pop(true),
                child: const Text('Set Up Profile'),
              ),
            ],
          ),
        ),
      ).then((openSetup) async {
        _profilePromptOpen = false;
        if (!mounted) return;
        if (openSetup == true) {
          setState(() => _tabIndex = 2);
          await Navigator.of(context).push<void>(
            MaterialPageRoute<void>(
              builder: (_) => EditProfileScreen(
                profile: _store.profile,
                onSaved: _saveStudentProfile,
              ),
            ),
          );
          if (mounted && _profileCompletionRequired) {
            _showProfileCompletionPrompt();
          }
        } else if (openSetup == false) {
          await _signOut();
          if (mounted && _signedIn && _profileCompletionRequired) {
            _showProfileCompletionPrompt();
          }
        } else {
          _showProfileCompletionPrompt();
        }
      });
    });
  }

  Future<bool> _loadEnrolledClasses() {
    if (!mounted) return Future<bool>.value(false);
    final pending = _classLoadFuture;
    if (pending != null) return pending;

    late final Future<bool> request;
    request = _fetchEnrolledClasses().whenComplete(() {
      if (identical(_classLoadFuture, request)) _classLoadFuture = null;
    });
    _classLoadFuture = request;
    return request;
  }

  Future<bool> _fetchEnrolledClasses() async {
    setState(() {
      _isLoadingClasses = true;
      _classLoadError = null;
    });
    try {
      final classes = await _classApi.listEnrolledClasses();
      if (!mounted) return false;
      _store.replaceEnrolledClasses(classes);
      setState(() => _classLoadError = null);
      return true;
    } on StudentClassApiException catch (error) {
      if (!mounted) return false;
      setState(() => _classLoadError = error.message);
      return false;
    } catch (error, stackTrace) {
      if (kDebugMode) {
        debugPrint('Unable to load enrolled classes: $error\n$stackTrace');
      }
      if (!mounted) return false;
      setState(() {
        _classLoadError = 'Unable to load your classes. Try again later.';
      });
      return false;
    } finally {
      if (mounted) {
        setState(() => _isLoadingClasses = false);
        _openPendingNotificationClass();
      }
    }
  }

  void _requireEmailVerification(String email, String? initialErrorMessage) {
    setState(() {
      _signedIn = false;
      _verificationEmail = email;
      _verificationErrorMessage = initialErrorMessage;
      _authErrorMessage = null;
    });
  }

  Future<void> _signOut() async {
    if (_isLoadingSession) return;
    setState(() => _isLoadingSession = true);
    try {
      try {
        await _pushNotifications.signOut();
      } on Exception catch (error) {
        if (kDebugMode)
          debugPrint('Push device sign-out cleanup failed: $error');
      }
      await _authService.signOut();
      if (!mounted) return;
      setState(() {
        _signedIn = false;
        _profileCompletionRequired = false;
        _tabIndex = 0;
        _verificationEmail = null;
        _verificationErrorMessage = null;
      });
    } on StudentAuthFailure catch (error) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text(error.message)),
        );
      }
    } finally {
      if (mounted) setState(() => _isLoadingSession = false);
    }
  }

  Future<void> _deleteAccount({String? password}) async {
    if (_isDeletingAccount) return;
    setState(() {
      _isDeletingAccount = true;
      _accountDeletionError = null;
    });
    try {
      if (password != null) {
        await _authService.reauthenticateWithPassword(password);
      } else if (_authService.supportsGoogleReauthentication) {
        await _authService.reauthenticateWithGoogle();
      } else {
        throw const StudentAuthFailure(
          'This sign-in method cannot reauthenticate for account deletion. Contact support.',
        );
      }
      try {
        await _pushNotifications.signOut();
      } on Exception catch (error) {
        if (kDebugMode)
          debugPrint(
              'Push device cleanup before account deletion failed: $error');
      }
      await _classApi.deleteAccount();
      try {
        await _authService.signOutLocally();
      } on Exception {
        // The backend has completed deletion; still clear local account state.
      }
      _store.clearDeletedAccount();
      if (!mounted) return;
      setState(() {
        _signedIn = false;
        _tabIndex = 0;
        _pendingClassCode = null;
        _pendingNotificationClassId = null;
        _pushNotificationsEnabled = false;
      });
    } on StudentAuthFailure catch (error) {
      if (mounted && !error.isCancelled) {
        setState(() => _accountDeletionError = error.message);
      }
    } on StudentClassApiException catch (error) {
      if (mounted) setState(() => _accountDeletionError = error.message);
    } on Exception {
      if (mounted) {
        setState(() => _accountDeletionError =
            'Account deletion could not be fully completed. Retry to finish it; contact support if the problem continues.');
      }
    } finally {
      if (mounted) setState(() => _isDeletingAccount = false);
    }
  }

  void _openJoinClass({String? initialCode}) => Navigator.of(context).push(
        MaterialPageRoute<void>(
          builder: (_) => JoinClassScreen(
            store: _store,
            api: _classApi,
            onRefreshClasses: _loadEnrolledClasses,
            initialCode: initialCode,
          ),
        ),
      );

  Future<void> _openClass(ClassRecord item) async {
    await Navigator.of(context).push<void>(MaterialPageRoute<void>(
      builder: (_) => ClassDetailsScreen(
        store: _store,
        api: _classApi,
        classId: item.id,
      ),
    ));
    if (mounted && _tabIndex == 0) await _loadEnrolledClasses();
  }

  Future<void> _removeClass(ClassRecord item) async {
    await _classApi.unenroll(item.id);
    _store.removeClass(item.id);

    if (!mounted) return;
    final refreshed = await _loadEnrolledClasses();
    if (!refreshed && mounted) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(
          content: Text(
            'You left the class, but your class list could not refresh. Try again from Home.',
          ),
        ),
      );
    }
  }

  void _selectTab(int index) {
    setState(() => _tabIndex = index);
    if (index == 0) unawaited(_loadEnrolledClasses());
  }

  Future<StudentProfile> _saveStudentProfile(StudentProfile profile) async {
    final saved = await _classApi.updateProfile(profile);
    _store.updateProfile(saved);
    if (_profileCompletionRequired && _isProfileComplete(saved)) {
      setState(() => _profileCompletionRequired = false);
      unawaited(_loadEnrolledClasses().then<void>((_) {}));
      _openPendingClass();
    }
    return saved;
  }

  Widget _settingsScreen() => SettingsScreen(
        store: _store,
        pushNotificationsEnabled: _pushNotificationsEnabled,
        isPushNotificationSettingBusy: _isPushNotificationSettingBusy,
        onPushNotificationsChanged: _changePushNotifications,
        onProfileSaved: _saveStudentProfile,
        themeMode: widget.themeMode,
        onThemeModeChanged: _changeThemeMode,
        accentColor: widget.accentColor,
        onAccentColorChanged: _changeAccentColor,
        onSignOut: _signOut,
        onDeleteAccount: _deleteAccount,
        supportsPasswordReauthentication:
            _authService.supportsPasswordReauthentication,
        supportsGoogleReauthentication:
            _authService.supportsGoogleReauthentication,
        isDeletingAccount: _isDeletingAccount,
        accountDeletionError: _accountDeletionError,
      );

  Future<void> _synchronizePushNotifications() async {
    try {
      final enabled = await _pushNotifications.synchronize();
      if (mounted) setState(() => _pushNotificationsEnabled = enabled);
    } on Exception catch (error) {
      if (kDebugMode) debugPrint('Unable to synchronize push settings: $error');
    }
  }

  Future<void> _changePushNotifications(bool enabled) async {
    if (_isPushNotificationSettingBusy) return;
    setState(() => _isPushNotificationSettingBusy = true);
    try {
      if (enabled) {
        final permissionGranted = await _pushNotifications.enable();
        if (!permissionGranted) {
          if (!mounted) return;
          ScaffoldMessenger.of(context).showSnackBar(
            const SnackBar(
              content: Text(
                'Notifications are blocked. Allow them in Android settings to turn this on.',
              ),
            ),
          );
          return;
        }
      } else {
        await _pushNotifications.disable();
      }
      if (mounted) setState(() => _pushNotificationsEnabled = enabled);
    } on Exception catch (error) {
      if (kDebugMode) debugPrint('Unable to update push preference: $error');
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(
            content: Text(
              enabled
                  ? 'Push notifications could not be enabled. Try again.'
                  : 'Push notifications could not be turned off. Try again.',
            ),
          ),
        );
      }
    } finally {
      if (mounted) setState(() => _isPushNotificationSettingBusy = false);
    }
  }

  Future<void> _changeThemeMode(ThemeMode mode) async {
    final saved = await widget.onThemeModeChanged(mode);
    if (!saved && mounted) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('Theme changed, but could not be saved.')),
      );
    }
  }

  Future<void> _changeAccentColor(AccentColor color) async {
    final saved = await widget.onAccentColorChanged(color);
    if (!saved && mounted) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(
          content: Text('Accent color changed, but could not be saved.'),
        ),
      );
    }
  }

  Widget _homeScreen() => HomeScreen(
        studentProfile: _store.profile,
        classes: _store.classes.where((item) => !item.archived).toList(),
        isLoadingClasses: _isLoadingClasses,
        classLoadError: _classLoadError,
        onRefreshClasses: () async {
          await _loadEnrolledClasses();
        },
        onRetryClasses: () =>
            unawaited(_loadEnrolledClasses().then<void>((_) {})),
        onJoinClass: _openJoinClass,
        onOpenClass: _openClass,
        onOpenSettings: () => setState(() => _tabIndex = 2),
        onRemoveClass: _removeClass,
      );

  Widget _calendarScreen() => CalendarScreen(
        classes: _store.classes.where((item) => !item.archived).toList(),
      );

  @override
  Widget build(BuildContext context) {
    if (_isLoadingSession) {
      return const Scaffold(
        body: Center(child: CircularProgressIndicator()),
      );
    }
    if (_verificationEmail != null) {
      return EmailVerificationScreen(
        authService: _authService,
        email: _verificationEmail!,
        initialErrorMessage: _verificationErrorMessage,
        onAuthenticated: _signIn,
        onSignOut: _signOut,
      );
    }
    if (!_signedIn) {
      return LoginScreen(
        authService: _authService,
        initialErrorMessage: _authErrorMessage,
        onAuthenticated: _signIn,
        onEmailVerificationRequired: _requireEmailVerification,
      );
    }

    return AnimatedBuilder(
      animation: _store,
      builder: (context, _) => Scaffold(
        body: IndexedStack(
          index: _tabIndex,
          children: [
            _homeScreen(),
            _calendarScreen(),
            _settingsScreen(),
          ],
        ),
        bottomNavigationBar: _buildBottomNavigationBar(context),
        floatingActionButton: _tabIndex == 0
            ? FloatingActionButton(
                onPressed: _openJoinClass,
                tooltip: 'Join a class',
                backgroundColor: Theme.of(context).colorScheme.primary,
                foregroundColor: Colors.white,
                child: const Icon(Icons.add_rounded),
              )
            : null,
      ),
    );
  }

  Widget _buildBottomNavigationBar(BuildContext context) {
    const destinations = [
      (
        label: 'Home',
        icon: Icons.home_outlined,
        selectedIcon: Icons.home_rounded
      ),
      (
        label: 'Calendar',
        icon: Icons.calendar_month_outlined,
        selectedIcon: Icons.calendar_month_rounded,
      ),
      (
        label: 'Profile',
        icon: Icons.person_outline_rounded,
        selectedIcon: Icons.person_rounded,
      ),
    ];
    final colors = Theme.of(context).colorScheme;

    return SafeArea(
      top: false,
      child: Container(
        decoration: BoxDecoration(
          color: colors.surface,
          border: Border(top: BorderSide(color: colors.outlineVariant)),
        ),
        child: SizedBox(
          height: 68,
          child: Row(
            children: [
              for (var index = 0; index < destinations.length; index++)
                Expanded(
                  child: _BottomNavigationItem(
                    key: ValueKey(
                        'student-navigation-${destinations[index].label.toLowerCase()}'),
                    label: destinations[index].label,
                    icon: destinations[index].icon,
                    selectedIcon: destinations[index].selectedIcon,
                    selected: _tabIndex == index,
                    onTap: () => _selectTab(index),
                  ),
                ),
            ],
          ),
        ),
      ),
    );
  }
}

class _BottomNavigationItem extends StatelessWidget {
  const _BottomNavigationItem({
    super.key,
    required this.label,
    required this.icon,
    required this.selectedIcon,
    required this.selected,
    required this.onTap,
  });

  final String label;
  final IconData icon;
  final IconData selectedIcon;
  final bool selected;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final colors = Theme.of(context).colorScheme;
    return Semantics(
      button: true,
      selected: selected,
      label: label,
      child: InkWell(
        onTap: onTap,
        child: SizedBox(
          height: 68,
          child: Column(
            mainAxisAlignment: MainAxisAlignment.center,
            children: [
              AnimatedContainer(
                duration: const Duration(milliseconds: 220),
                curve: Curves.easeOutCubic,
                width: 42,
                height: 38,
                decoration: BoxDecoration(
                  color: selected
                      ? colors.primary.withValues(alpha: .13)
                      : Colors.transparent,
                  shape: BoxShape.circle,
                ),
                child: Center(
                  child: AnimatedScale(
                    duration: const Duration(milliseconds: 180),
                    curve: Curves.easeOut,
                    scale: selected ? 1 : .92,
                    child: AnimatedOpacity(
                      duration: const Duration(milliseconds: 180),
                      opacity: selected ? 1 : .78,
                      child: Icon(
                        selected ? selectedIcon : icon,
                        color:
                            selected ? colors.primary : colors.onSurfaceVariant,
                      ),
                    ),
                  ),
                ),
              ),
              const SizedBox(height: 2),
              AnimatedDefaultTextStyle(
                duration: const Duration(milliseconds: 180),
                curve: Curves.easeOut,
                style: TextStyle(
                  color: selected ? colors.primary : colors.onSurfaceVariant,
                  fontSize: 11,
                  fontWeight: selected ? FontWeight.w700 : FontWeight.w500,
                ),
                child: Text(label),
              ),
            ],
          ),
        ),
      ),
    );
  }
}
