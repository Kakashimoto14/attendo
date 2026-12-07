import 'package:flutter/material.dart';

import '../../auth/student_auth_service.dart';
import '../../models/class_record.dart';
import '../../widgets/app_widgets.dart';

class EmailVerificationScreen extends StatefulWidget {
  const EmailVerificationScreen({
    super.key,
    required this.authService,
    required this.email,
    required this.onAuthenticated,
    required this.onSignOut,
    this.initialErrorMessage,
  });

  final StudentAuthService authService;
  final String email;
  final ValueChanged<StudentProfile> onAuthenticated;
  final VoidCallback onSignOut;
  final String? initialErrorMessage;

  @override
  State<EmailVerificationScreen> createState() =>
      _EmailVerificationScreenState();
}

class _EmailVerificationScreenState extends State<EmailVerificationScreen> {
  bool _isChecking = false;
  bool _isResending = false;

  @override
  void initState() {
    super.initState();
    final message = widget.initialErrorMessage;
    if (message != null) {
      WidgetsBinding.instance.addPostFrameCallback((_) {
        if (mounted) _showMessage(message);
      });
    }
  }

  Future<void> _checkVerification() async {
    if (_isChecking || _isResending) return;
    setState(() => _isChecking = true);
    try {
      final profile = await widget.authService.checkEmailVerification();
      if (!mounted) return;
      if (profile == null) {
        _showMessage(
          'Your email is not verified yet. Check your inbox and try again.',
        );
      } else {
        widget.onAuthenticated(profile);
      }
    } on StudentAuthFailure catch (error) {
      if (mounted) _showMessage(error.message);
    } finally {
      if (mounted) setState(() => _isChecking = false);
    }
  }

  Future<void> _resendVerification() async {
    if (_isChecking || _isResending) return;
    setState(() => _isResending = true);
    try {
      await widget.authService.sendEmailVerification();
      if (mounted) _showMessage('Verification email sent. Check your inbox.');
    } on StudentAuthFailure catch (error) {
      if (mounted) _showMessage(error.message);
    } finally {
      if (mounted) setState(() => _isResending = false);
    }
  }

  void _showMessage(String message) {
    ScaffoldMessenger.of(context).showSnackBar(
      SnackBar(content: Text(message)),
    );
  }

  @override
  Widget build(BuildContext context) {
    final colors = Theme.of(context).colorScheme;
    return Scaffold(
      body: SafeArea(
        child: Center(
          child: SingleChildScrollView(
            padding: const EdgeInsets.fromLTRB(24, 28, 24, 24),
            child: ConstrainedBox(
              constraints: const BoxConstraints(maxWidth: 430),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  const Center(child: BrandLogo(size: 82)),
                  const SizedBox(height: 24),
                  Icon(
                    Icons.mark_email_unread_outlined,
                    size: 52,
                    color: colors.primary,
                  ),
                  const SizedBox(height: 16),
                  Text(
                    'Verify your email',
                    textAlign: TextAlign.center,
                    style: Theme.of(context).textTheme.headlineSmall,
                  ),
                  const SizedBox(height: 10),
                  Text(
                    'We sent a verification link to:',
                    textAlign: TextAlign.center,
                    style: Theme.of(context).textTheme.bodyMedium,
                  ),
                  const SizedBox(height: 5),
                  Text(
                    widget.email,
                    textAlign: TextAlign.center,
                    style: Theme.of(context).textTheme.titleMedium?.copyWith(
                          color: colors.primary,
                          fontWeight: FontWeight.w700,
                        ),
                  ),
                  const SizedBox(height: 12),
                  Text(
                    'Verify your email, then return here to continue to Attendo.',
                    textAlign: TextAlign.center,
                    style: Theme.of(context).textTheme.bodySmall,
                  ),
                  const SizedBox(height: 28),
                  ElevatedButton(
                    onPressed:
                        _isChecking || _isResending ? null : _checkVerification,
                    child: _isChecking
                        ? const SizedBox(
                            width: 21,
                            height: 21,
                            child: CircularProgressIndicator(
                              strokeWidth: 2,
                              color: Colors.white,
                            ),
                          )
                        : const Text("I've Verified My Email"),
                  ),
                  const SizedBox(height: 8),
                  TextButton(
                    onPressed: _isChecking || _isResending
                        ? null
                        : _resendVerification,
                    child: _isResending
                        ? const SizedBox(
                            width: 20,
                            height: 20,
                            child: CircularProgressIndicator(strokeWidth: 2),
                          )
                        : const Text('Resend Verification Email'),
                  ),
                  const SizedBox(height: 12),
                  OutlinedButton(
                    onPressed:
                        _isChecking || _isResending ? null : widget.onSignOut,
                    child: const Text('Log out'),
                  ),
                ],
              ),
            ),
          ),
        ),
      ),
    );
  }
}
