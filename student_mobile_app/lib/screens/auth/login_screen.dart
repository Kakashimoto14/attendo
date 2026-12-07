import 'package:flutter/material.dart';

import '../../auth/student_auth_service.dart';
import '../../models/class_record.dart';
import '../../widgets/app_widgets.dart';
import 'forgot_password_screen.dart';
import 'signup_screen.dart';

class LoginScreen extends StatefulWidget {
  const LoginScreen({
    super.key,
    required this.authService,
    required this.onAuthenticated,
    required this.onEmailVerificationRequired,
    this.initialErrorMessage,
  });

  final StudentAuthService authService;
  final ValueChanged<StudentProfile> onAuthenticated;
  final void Function(String email, String? initialErrorMessage)
      onEmailVerificationRequired;
  final String? initialErrorMessage;

  @override
  State<LoginScreen> createState() => _LoginScreenState();
}

class _LoginScreenState extends State<LoginScreen> {
  final _formKey = GlobalKey<FormState>();
  final _email = TextEditingController();
  final _password = TextEditingController();
  bool _obscurePassword = true;
  bool _isLoading = false;

  @override
  void initState() {
    super.initState();
    final message = widget.initialErrorMessage;
    if (message != null) {
      WidgetsBinding.instance.addPostFrameCallback((_) {
        if (mounted) _showError(message);
      });
    }
  }

  @override
  void dispose() {
    _email.dispose();
    _password.dispose();
    super.dispose();
  }

  Future<void> _login() async {
    if (_isLoading) return;
    if (!_formKey.currentState!.validate()) return;
    setState(() => _isLoading = true);
    try {
      final profile = await widget.authService.signInWithEmail(
        _email.text.trim(),
        _password.text,
      );
      if (mounted) widget.onAuthenticated(profile);
    } on StudentEmailVerificationRequired catch (error) {
      if (mounted) widget.onEmailVerificationRequired(error.email, null);
    } on StudentAuthFailure catch (error) {
      if (mounted && !error.isCancelled) _showError(error.message);
    } finally {
      if (mounted) setState(() => _isLoading = false);
    }
  }

  Future<bool> _continueWithGoogle() async {
    if (_isLoading) return false;
    setState(() => _isLoading = true);
    try {
      final profile = await widget.authService.signInWithGoogle();
      if (!mounted) return false;
      widget.onAuthenticated(profile);
      return true;
    } on GoogleAccountLinkRequired catch (conflict) {
      final password = await _requestGoogleLinkPassword(conflict.email);
      if (!mounted) return false;
      if (password == null) {
        widget.authService.cancelPendingGoogleLink();
        return false;
      }
      try {
        final profile =
            await widget.authService.completePendingGoogleLink(password);
        if (!mounted) return false;
        widget.onAuthenticated(profile);
        return true;
      } on StudentAuthFailure catch (error) {
        if (mounted && !error.isCancelled) _showError(error.message);
        return false;
      } on Object {
        if (mounted) {
          _showError('Google could not be linked. Please try again.');
        }
        return false;
      }
    } on StudentAuthFailure catch (error) {
      if (mounted && !error.isCancelled) _showError(error.message);
      return false;
    } on Object {
      if (mounted) {
        _showError('Google sign-in could not be completed. Please try again.');
      }
      return false;
    } finally {
      if (mounted) setState(() => _isLoading = false);
    }
  }

  Future<String?> _requestGoogleLinkPassword(String email) async {
    return showDialog<String>(
      context: context,
      barrierDismissible: false,
      builder: (_) => _GoogleAccountLinkPasswordDialog(email: email),
    );
  }

  void _showError(String message) {
    ScaffoldMessenger.of(context).showSnackBar(
      SnackBar(content: Text(message)),
    );
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      body: SafeArea(
        child: Center(
          child: SingleChildScrollView(
            padding: const EdgeInsets.fromLTRB(24, 28, 24, 24),
            child: ConstrainedBox(
              constraints: const BoxConstraints(maxWidth: 430),
              child: Form(
                key: _formKey,
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    const Center(child: BrandLogo(size: 82)),
                    const SizedBox(height: 8),
                    Text(
                      'Welcome to Attendo',
                      textAlign: TextAlign.center,
                      style: Theme.of(context).textTheme.headlineSmall,
                    ),
                    const SizedBox(height: 6),
                    Text(
                      'Sign in to stay on top of your classes.',
                      textAlign: TextAlign.center,
                      style: Theme.of(context).textTheme.bodySmall,
                    ),
                    const SizedBox(height: 32),
                    Text('Email address', style: _labelStyle(context)),
                    const SizedBox(height: 7),
                    TextFormField(
                      controller: _email,
                      keyboardType: TextInputType.emailAddress,
                      textInputAction: TextInputAction.next,
                      autofillHints: const [AutofillHints.email],
                      decoration: const InputDecoration(
                        hintText: 'you@school.edu',
                        prefixIcon: Icon(Icons.mail_outline_rounded),
                      ),
                      validator: _emailValidator,
                    ),
                    const SizedBox(height: 17),
                    Text('Password', style: _labelStyle(context)),
                    const SizedBox(height: 7),
                    TextFormField(
                      controller: _password,
                      obscureText: _obscurePassword,
                      textInputAction: TextInputAction.done,
                      onFieldSubmitted: (_) => _login(),
                      autofillHints: const [AutofillHints.password],
                      decoration: InputDecoration(
                        hintText: 'Enter your password',
                        prefixIcon: const Icon(Icons.lock_outline_rounded),
                        suffixIcon: IconButton(
                          tooltip: _obscurePassword
                              ? 'Show password'
                              : 'Hide password',
                          onPressed: () => setState(
                            () => _obscurePassword = !_obscurePassword,
                          ),
                          icon: Icon(
                            _obscurePassword
                                ? Icons.visibility_outlined
                                : Icons.visibility_off_outlined,
                          ),
                        ),
                      ),
                      validator: (value) => value == null || value.isEmpty
                          ? 'Enter your password'
                          : null,
                    ),
                    Align(
                      alignment: Alignment.centerRight,
                      child: TextButton(
                        onPressed: () => Navigator.of(context).push(
                          MaterialPageRoute<void>(
                            builder: (_) => ForgotPasswordScreen(
                              authService: widget.authService,
                            ),
                          ),
                        ),
                        child: const Text('Forgot password?'),
                      ),
                    ),
                    const SizedBox(height: 8),
                    ElevatedButton(
                      onPressed: _isLoading ? null : _login,
                      child: _isLoading
                          ? const SizedBox(
                              width: 21,
                              height: 21,
                              child: CircularProgressIndicator(
                                strokeWidth: 2,
                                color: Colors.white,
                              ),
                            )
                          : const Text('Sign in'),
                    ),
                    const SizedBox(height: 19),
                    Row(
                      mainAxisAlignment: MainAxisAlignment.center,
                      children: [
                        Flexible(
                          child: Text(
                            "Don't have an account? ",
                            style:
                                Theme.of(context).textTheme.bodySmall?.copyWith(
                                      fontSize: 13,
                                    ),
                          ),
                        ),
                        TextButton(
                          onPressed: () => Navigator.of(context).push(
                            MaterialPageRoute<void>(
                              builder: (_) => SignUpScreen(
                                authService: widget.authService,
                                onAuthenticated: widget.onAuthenticated,
                                onEmailVerificationRequired:
                                    widget.onEmailVerificationRequired,
                                onContinueWithGoogle: _continueWithGoogle,
                              ),
                            ),
                          ),
                          child: const Text('Sign up'),
                        ),
                      ],
                    ),
                    const SizedBox(height: 10),
                    Text(
                      'Sign in with your student account.',
                      textAlign: TextAlign.center,
                      style: Theme.of(context).textTheme.bodySmall?.copyWith(
                            fontSize: 11,
                          ),
                    ),
                    const SizedBox(height: 8),
                    GoogleSignInButton(
                      onPressed: _isLoading ? null : _continueWithGoogle,
                      isLoading: _isLoading,
                    ),
                  ],
                ),
              ),
            ),
          ),
        ),
      ),
    );
  }

  TextStyle _labelStyle(BuildContext context) => TextStyle(
        color: Theme.of(context).colorScheme.onSurface,
        fontWeight: FontWeight.w600,
        fontSize: 13,
      );
}

class _GoogleAccountLinkPasswordDialog extends StatefulWidget {
  const _GoogleAccountLinkPasswordDialog({required this.email});

  final String email;

  @override
  State<_GoogleAccountLinkPasswordDialog> createState() =>
      _GoogleAccountLinkPasswordDialogState();
}

class _GoogleAccountLinkPasswordDialogState
    extends State<_GoogleAccountLinkPasswordDialog> {
  final _passwordController = TextEditingController();

  @override
  void dispose() {
    _passwordController.dispose();
    super.dispose();
  }

  void _submit() {
    final password = _passwordController.text;
    if (password.isNotEmpty) Navigator.of(context).pop(password);
  }

  @override
  Widget build(BuildContext context) => AlertDialog(
        title: const Text('Link your Google account'),
        content: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text('An Attendo account already exists for ${widget.email}.'),
            const SizedBox(height: 12),
            const Text('Enter its password to securely link Google sign-in.'),
            const SizedBox(height: 16),
            TextField(
              controller: _passwordController,
              autofocus: true,
              obscureText: true,
              autocorrect: false,
              enableSuggestions: false,
              textInputAction: TextInputAction.done,
              onSubmitted: (_) => _submit(),
              decoration: const InputDecoration(
                labelText: 'Password',
                border: OutlineInputBorder(),
              ),
            ),
          ],
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.of(context).pop(),
            child: const Text('Cancel'),
          ),
          FilledButton(
            onPressed: _submit,
            child: const Text('Continue'),
          ),
        ],
      );
}

String? _emailValidator(String? value) {
  if (value == null || value.trim().isEmpty) return 'Enter your email address';
  if (!RegExp(r'^[^@]+@[^@]+\.[^@]+$').hasMatch(value.trim())) {
    return 'Enter a valid email address';
  }
  return null;
}
