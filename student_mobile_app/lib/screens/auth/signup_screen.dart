import 'package:flutter/material.dart';

import '../../auth/student_auth_service.dart';
import '../../models/class_record.dart';
import '../../widgets/app_widgets.dart';

class SignUpScreen extends StatefulWidget {
  const SignUpScreen({
    super.key,
    required this.authService,
    required this.onAuthenticated,
    required this.onEmailVerificationRequired,
    required this.onContinueWithGoogle,
  });

  final StudentAuthService authService;
  final ValueChanged<StudentProfile> onAuthenticated;
  final void Function(String email, String? initialErrorMessage)
      onEmailVerificationRequired;
  final Future<bool> Function() onContinueWithGoogle;

  @override
  State<SignUpScreen> createState() => _SignUpScreenState();
}

class _SignUpScreenState extends State<SignUpScreen> {
  final _formKey = GlobalKey<FormState>();
  final _name = TextEditingController();
  final _email = TextEditingController();
  final _password = TextEditingController();
  final _studentNumber = TextEditingController();
  final _course = TextEditingController();
  final _section = TextEditingController();
  bool _showPassword = false;
  bool _isLoading = false;

  _PasswordStrength? get _passwordStrength =>
      _getPasswordStrength(_password.text);

  @override
  void dispose() {
    _name.dispose();
    _email.dispose();
    _password.dispose();
    _studentNumber.dispose();
    _course.dispose();
    _section.dispose();
    super.dispose();
  }

  Future<void> _submit() async {
    if (_isLoading) return;
    if (!_formKey.currentState!.validate()) return;
    setState(() => _isLoading = true);
    final fullName = _name.text.trim();
    final studentNumber = _studentNumber.text.trim();
    final course = _course.text.trim();
    final section = _section.text.trim();
    final email = _email.text.trim();

    try {
      final profile = await widget.authService.createAccount(
        fullName: fullName,
        studentNumber: studentNumber,
        course: course,
        section: section,
        email: email,
        password: _password.text,
      );
      if (!mounted) return;
      String? verificationError;
      try {
        await widget.authService.sendEmailVerification();
      } on StudentAuthFailure catch (error) {
        verificationError = error.message;
      }
      if (!mounted) return;
      widget.onEmailVerificationRequired(profile.email, verificationError);
      Navigator.of(context).popUntil((route) => route.isFirst);
    } on StudentAuthFailure catch (error) {
      if (mounted && !error.isCancelled) _showError(error.message);
    } finally {
      if (mounted) setState(() => _isLoading = false);
    }
  }

  Future<void> _googleSignUp() async {
    if (_isLoading) return;
    setState(() => _isLoading = true);
    try {
      final succeeded = await widget.onContinueWithGoogle();
      if (mounted && succeeded) {
        Navigator.of(context).popUntil((route) => route.isFirst);
      }
    } finally {
      if (mounted) setState(() => _isLoading = false);
    }
  }

  void _showError(String message) {
    ScaffoldMessenger.of(context).showSnackBar(
      SnackBar(content: Text(message)),
    );
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: const Text('Create student account')),
      body: SafeArea(
        child: SingleChildScrollView(
          padding: const EdgeInsets.fromLTRB(24, 12, 24, 28),
          child: Center(
            child: ConstrainedBox(
              constraints: const BoxConstraints(maxWidth: 430),
              child: Form(
                key: _formKey,
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    const BrandLogo(size: 65),
                    const SizedBox(height: 15),
                    Text('Create your account',
                        style: Theme.of(context).textTheme.headlineSmall),
                    const SizedBox(height: 6),
                    Text(
                      'Use your school email to get started.',
                      style: Theme.of(context).textTheme.bodySmall,
                    ),
                    const SizedBox(height: 26),
                    TextFormField(
                      controller: _name,
                      textCapitalization: TextCapitalization.words,
                      decoration: const InputDecoration(
                        labelText: 'Full name',
                        prefixIcon: Icon(Icons.person_outline_rounded),
                      ),
                      validator: (value) =>
                          value == null || value.trim().isEmpty
                              ? 'Enter your name'
                              : null,
                    ),
                    const SizedBox(height: 16),
                    TextFormField(
                      controller: _studentNumber,
                      keyboardType: TextInputType.number,
                      textInputAction: TextInputAction.next,
                      decoration: const InputDecoration(
                        labelText: 'Student number',
                        hintText: '24-85964',
                        prefixIcon: Icon(Icons.badge_outlined),
                      ),
                      validator: _validateStudentNumber,
                    ),
                    const SizedBox(height: 16),
                    TextFormField(
                      controller: _course,
                      textCapitalization: TextCapitalization.words,
                      textInputAction: TextInputAction.next,
                      decoration: const InputDecoration(
                        labelText: 'Course',
                        prefixIcon: Icon(Icons.school_outlined),
                      ),
                      validator: _requiredValidator('Enter your course'),
                    ),
                    const SizedBox(height: 16),
                    TextFormField(
                      controller: _section,
                      textCapitalization: TextCapitalization.characters,
                      textInputAction: TextInputAction.next,
                      decoration: const InputDecoration(
                        labelText: 'Section',
                        prefixIcon: Icon(Icons.groups_outlined),
                      ),
                      validator: _requiredValidator('Enter your section'),
                    ),
                    const SizedBox(height: 16),
                    TextFormField(
                      controller: _email,
                      keyboardType: TextInputType.emailAddress,
                      decoration: const InputDecoration(
                        labelText: 'Email address',
                        hintText: 'you@school.edu',
                        prefixIcon: Icon(Icons.mail_outline_rounded),
                      ),
                      validator: _validateEmail,
                    ),
                    const SizedBox(height: 16),
                    TextFormField(
                      key: const ValueKey('signup-password-field'),
                      controller: _password,
                      obscureText: !_showPassword,
                      onChanged: (_) => setState(() {}),
                      decoration: InputDecoration(
                        labelText: 'Password',
                        hintText: 'At least 12 characters',
                        prefixIcon: const Icon(Icons.lock_outline_rounded),
                        suffixIcon: IconButton(
                          onPressed: () =>
                              setState(() => _showPassword = !_showPassword),
                          tooltip:
                              _showPassword ? 'Hide password' : 'Show password',
                          icon: Icon(
                            _showPassword
                                ? Icons.visibility_off_outlined
                                : Icons.visibility_outlined,
                          ),
                        ),
                      ),
                      validator: (value) {
                        if (value == null || value.isEmpty)
                          return 'Create a password';
                        if (value.length < 12)
                          return 'Use at least 12 characters';
                        return null;
                      },
                    ),
                    if (_passwordStrength case final strength?) ...[
                      const SizedBox(height: 8),
                      Row(
                        children: [
                          Text(
                            'Password strength',
                            style: Theme.of(context).textTheme.bodySmall,
                          ),
                          const Spacer(),
                          Text(
                            strength.label,
                            key: const ValueKey('password-strength-label'),
                            style:
                                Theme.of(context).textTheme.bodySmall?.copyWith(
                                      color: strength.color,
                                      fontWeight: FontWeight.w700,
                                    ),
                          ),
                        ],
                      ),
                      const SizedBox(height: 6),
                      Semantics(
                        label: 'Password strength: ${strength.label}',
                        child: Row(
                          children: [
                            for (var index = 0; index < 4; index++)
                              Expanded(
                                child: Container(
                                  key: ValueKey('password-strength-$index'),
                                  height: 4,
                                  margin: EdgeInsets.only(
                                    right: index == 3 ? 0 : 4,
                                  ),
                                  decoration: BoxDecoration(
                                    color: index < strength.level
                                        ? strength.color
                                        : Theme.of(context)
                                            .colorScheme
                                            .outlineVariant,
                                    borderRadius: BorderRadius.circular(4),
                                  ),
                                ),
                              ),
                          ],
                        ),
                      ),
                    ],
                    const SizedBox(height: 25),
                    ElevatedButton(
                      onPressed: _isLoading ? null : _submit,
                      child: _isLoading
                          ? const SizedBox(
                              width: 21,
                              height: 21,
                              child: CircularProgressIndicator(
                                strokeWidth: 2,
                                color: Colors.white,
                              ),
                            )
                          : const Text('Create account'),
                    ),
                    const SizedBox(height: 15),
                    Text(
                      'Your student profile will be saved securely with your account.',
                      textAlign: TextAlign.center,
                      style: Theme.of(context).textTheme.bodySmall?.copyWith(
                            fontSize: 11,
                          ),
                    ),
                    const SizedBox(height: 8),
                    GoogleSignInButton(
                      onPressed: _isLoading ? null : _googleSignUp,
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

  _PasswordStrength? _getPasswordStrength(String password) {
    if (password.isEmpty) return null;

    final characterTypes = [
      RegExp(r'[a-z]').hasMatch(password),
      RegExp(r'[A-Z]').hasMatch(password),
      RegExp(r'\d').hasMatch(password),
      RegExp(r'[^A-Za-z0-9]').hasMatch(password),
    ].where((present) => present).length;

    if (password.length >= 12 && characterTypes == 4) {
      return const _PasswordStrength('Strong', 4, Color(0xFF15803D));
    }
    if (password.length >= 10 && characterTypes >= 3) {
      return const _PasswordStrength('Good', 3, Color(0xFF0878D1));
    }
    if (password.length >= 8 || characterTypes >= 2) {
      return const _PasswordStrength('Fair', 2, Color(0xFFB7791F));
    }
    return const _PasswordStrength('Weak', 1, Color(0xFFBE123C));
  }

  String? _validateEmail(String? value) {
    if (value == null || value.trim().isEmpty)
      return 'Enter your email address';
    if (!RegExp(r'^[^@]+@[^@]+\.[^@]+$').hasMatch(value.trim())) {
      return 'Enter a valid email address';
    }
    return null;
  }

  String? _validateStudentNumber(String? value) {
    if (value == null || value.trim().isEmpty) {
      return 'Enter your student number';
    }
    if (!RegExp(r'^\d{2}-\d{5}$').hasMatch(value.trim())) {
      return 'Use the format XX-XXXXX (for example, 24-85964)';
    }
    return null;
  }

  FormFieldValidator<String> _requiredValidator(String message) =>
      (value) => value == null || value.trim().isEmpty ? message : null;
}

class _PasswordStrength {
  const _PasswordStrength(this.label, this.level, this.color);

  final String label;
  final int level;
  final Color color;
}
