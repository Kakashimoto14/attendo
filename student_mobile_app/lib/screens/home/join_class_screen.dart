import 'package:flutter/material.dart';

import '../../data/mock_student_store.dart';
import '../../models/class_code.dart';
import '../../models/class_record.dart';
import '../../services/student_class_api.dart';
import '../../theme/app_theme.dart';

class JoinClassScreen extends StatefulWidget {
  const JoinClassScreen({
    super.key,
    required this.store,
    required this.api,
    required this.onRefreshClasses,
    this.initialCode,
  });

  final MockStudentStore store;
  final StudentClassApi api;
  final Future<bool> Function() onRefreshClasses;
  final String? initialCode;

  @override
  State<JoinClassScreen> createState() => _JoinClassScreenState();
}

class _JoinClassScreenState extends State<JoinClassScreen> {
  final _formKey = GlobalKey<FormState>();
  final _code = TextEditingController();
  bool _joined = false;
  bool _isWorking = false;
  ClassRecord? _preview;
  String? _errorMessage;

  @override
  void initState() {
    super.initState();
    final initialCode = widget.initialCode;
    if (initialCode != null) {
      _code.text = initialCode;
      WidgetsBinding.instance.addPostFrameCallback((_) {
        if (mounted) _continue();
      });
    }
  }

  @override
  void dispose() {
    _code.dispose();
    super.dispose();
  }

  Future<void> _continue() async {
    if (!_formKey.currentState!.validate()) return;
    final normalizedCode = normalizeClassCode(_code.text)!;
    setState(() {
      _isWorking = true;
      _errorMessage = null;
      _preview = null;
    });
    _code.value = TextEditingValue(
      text: normalizedCode,
      selection: TextSelection.collapsed(offset: normalizedCode.length),
    );
    try {
      final preview = await widget.api.previewClass(normalizedCode);
      if (mounted) setState(() => _preview = preview);
    } catch (error) {
      if (mounted) setState(() => _errorMessage = _errorFor(error));
    } finally {
      if (mounted) setState(() => _isWorking = false);
    }
  }

  Future<void> _confirmJoin() async {
    final item = _preview;
    if (item == null || _isWorking) return;
    setState(() {
      _isWorking = true;
      _errorMessage = null;
    });
    try {
      await widget.api.enroll(item.code);
      widget.store.enroll(item);
      if (mounted) setState(() => _joined = true);
      final refreshed = await widget.onRefreshClasses();
      if (!refreshed) {
        if (mounted) {
          ScaffoldMessenger.of(context).showSnackBar(
            const SnackBar(
              content: Text(
                'You joined the class, but your class list could not refresh. Try again from Home.',
              ),
            ),
          );
        }
      }
    } catch (error) {
      if (mounted) setState(() => _errorMessage = _errorFor(error));
    } finally {
      if (mounted) setState(() => _isWorking = false);
    }
  }

  String _errorFor(Object error) => error is StudentClassApiException
      ? error.message
      : 'Unable to reach the class service. Try again.';

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: const Text('Join a class')),
      body: SafeArea(
        child: ListView(
          padding: const EdgeInsets.fromLTRB(20, 14, 20, 28),
          children: [
            if (_joined)
              _JoinConfirmation(
                item: _preview!,
                onDone: () => Navigator.of(context).pop(),
                onJoinAnother: () => setState(() {
                  _joined = false;
                  _preview = null;
                  _errorMessage = null;
                  _code.clear();
                }),
              )
            else ...[
              Text(
                'Join your class',
                style: Theme.of(context).textTheme.headlineSmall,
              ),
              const SizedBox(height: 6),
              Text(
                'Enter your class code, or open a class invite shared by your instructor.',
                style: Theme.of(context).textTheme.bodySmall,
              ),
              const SizedBox(height: 23),
              Card(
                child: Padding(
                  padding: const EdgeInsets.all(18),
                  child: Form(
                    key: _formKey,
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.stretch,
                      children: [
                        TextFormField(
                          controller: _code,
                          textCapitalization: TextCapitalization.characters,
                          textInputAction: TextInputAction.done,
                          onFieldSubmitted: (_) => _continue(),
                          decoration: const InputDecoration(
                            labelText: 'Class code',
                            hintText: 'e.g. ABCD-EFGH',
                            prefixIcon: Icon(Icons.key_rounded),
                          ),
                          validator: (value) {
                            final text = value?.trim() ?? '';
                            if (text.isEmpty) return 'Enter your class code';
                            if (normalizeClassCode(text) == null) {
                              return 'Enter a valid class code';
                            }
                            return null;
                          },
                          onChanged: (_) {
                            if (_preview != null) {
                              setState(() => _preview = null);
                            }
                          },
                        ),
                        if (_preview != null) ...[
                          const SizedBox(height: 17),
                          Text(
                            _preview!.name,
                            style: Theme.of(context).textTheme.titleMedium,
                          ),
                          const SizedBox(height: 6),
                          Text(
                            _preview!.subject.isEmpty
                                ? _preview!.section
                                : '${_preview!.section}  ·  ${_preview!.subject}',
                            style: Theme.of(context).textTheme.bodySmall,
                          ),
                          const SizedBox(height: 6),
                          Text(
                            'Instructor: ${_preview!.instructor}',
                            style: Theme.of(context).textTheme.bodyMedium,
                          ),
                        ],
                        const SizedBox(height: 19),
                        ElevatedButton(
                          style: _preview == null
                              ? null
                              : ElevatedButton.styleFrom(
                                  backgroundColor:
                                      Theme.of(context).colorScheme.primary,
                                  foregroundColor: Colors.white,
                                ),
                          onPressed: _isWorking
                              ? null
                              : _preview == null
                                  ? _continue
                                  : _confirmJoin,
                          child: Text(_isWorking
                              ? 'Please wait...'
                              : _preview == null
                                  ? 'Continue'
                                  : 'Join Class'),
                        ),
                      ],
                    ),
                  ),
                ),
              ),
              if (_errorMessage != null) ...[
                const SizedBox(height: 10),
                Text(
                  _errorMessage!,
                  style: TextStyle(
                    color: Theme.of(context).colorScheme.error,
                    fontSize: 12,
                    fontWeight: FontWeight.w600,
                  ),
                  textAlign: TextAlign.center,
                  key: const ValueKey('join-error'),
                ),
              ],
              const SizedBox(height: 14),
              Container(
                padding: const EdgeInsets.all(15),
                decoration: BoxDecoration(
                  color: Theme.of(context).colorScheme.primaryContainer,
                  borderRadius: BorderRadius.circular(14),
                ),
                child: Row(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Icon(
                      Icons.info_outline_rounded,
                      color: Theme.of(context).colorScheme.primary,
                      size: 19,
                    ),
                    SizedBox(width: 10),
                    Expanded(
                      child: Text(
                        'Class codes and invitations are checked securely with Attendo.',
                        style: TextStyle(
                          color: Theme.of(context).colorScheme.primary,
                          fontSize: 12,
                          height: 1.4,
                        ),
                      ),
                    ),
                  ],
                ),
              ),
            ],
          ],
        ),
      ),
    );
  }
}

class _JoinConfirmation extends StatelessWidget {
  const _JoinConfirmation({
    required this.item,
    required this.onDone,
    required this.onJoinAnother,
  });

  final ClassRecord item;
  final VoidCallback onDone;
  final VoidCallback onJoinAnother;

  @override
  Widget build(BuildContext context) {
    return Column(
      children: [
        const SizedBox(height: 54),
        Container(
          width: 74,
          height: 74,
          decoration: BoxDecoration(
            color: Theme.of(context).brightness == Brightness.dark
                ? const Color(0xFF203F35)
                : const Color(0xFFE7F7ED),
            shape: BoxShape.circle,
          ),
          child: Icon(
            Icons.check_rounded,
            color: Theme.of(context).brightness == Brightness.dark
                ? const Color(0xFF6AC294)
                : AppTheme.green,
            size: 38,
          ),
        ),
        const SizedBox(height: 20),
        Text('Looks good!', style: Theme.of(context).textTheme.headlineSmall),
        const SizedBox(height: 8),
        Text(
          '${item.name} · ${item.section} is now in Enrolled Classes.',
          textAlign: TextAlign.center,
          style: Theme.of(context).textTheme.bodySmall,
        ),
        const SizedBox(height: 27),
        ElevatedButton(
          onPressed: onDone,
          child: const Text('Back to my classes'),
        ),
        const SizedBox(height: 8),
        TextButton(
          onPressed: onJoinAnother,
          child: const Text('Join another class'),
        ),
      ],
    );
  }
}
