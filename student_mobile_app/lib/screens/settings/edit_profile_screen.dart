import 'package:flutter/material.dart';

import '../../models/class_record.dart';
import '../../services/student_class_api.dart';
import '../../widgets/app_widgets.dart';

class EditProfileScreen extends StatefulWidget {
  const EditProfileScreen({
    super.key,
    required this.profile,
    required this.onSaved,
  });

  final StudentProfile profile;
  final Future<StudentProfile> Function(StudentProfile) onSaved;

  @override
  State<EditProfileScreen> createState() => _EditProfileScreenState();
}

class _EditProfileScreenState extends State<EditProfileScreen> {
  final _formKey = GlobalKey<FormState>();
  late final TextEditingController _name;
  late final TextEditingController _studentNumber;
  late final TextEditingController _course;
  late final TextEditingController _section;
  late String? _yearLevel;
  bool _isSaving = false;

  @override
  void initState() {
    super.initState();
    _name = TextEditingController(text: widget.profile.fullName);
    _studentNumber = TextEditingController(text: widget.profile.studentNumber);
    _course = TextEditingController(text: widget.profile.course);
    _section = TextEditingController(text: widget.profile.section);
    _yearLevel = const [
      '1st Year',
      '2nd Year',
      '3rd Year',
      '4th Year',
    ].contains(widget.profile.yearLevel)
        ? widget.profile.yearLevel
        : null;
  }

  @override
  void dispose() {
    _name.dispose();
    _studentNumber.dispose();
    _course.dispose();
    _section.dispose();
    super.dispose();
  }

  Future<void> _save() async {
    if (_isSaving || !_formKey.currentState!.validate()) return;
    setState(() => _isSaving = true);
    try {
      final updated = await widget.onSaved(
        widget.profile.copyWith(
          fullName: _name.text.trim(),
          studentNumber: _studentNumber.text.trim(),
          course: _course.text.trim(),
          section: _section.text.trim(),
          yearLevel: _yearLevel,
        ),
      );
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('Profile updated successfully.')),
      );
      Navigator.of(context).pop(updated);
    } on StudentClassApiException catch (error) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text(error.message)),
      );
    } catch (_) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('Profile could not be saved. Try again.')),
      );
    } finally {
      if (mounted) setState(() => _isSaving = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: const Text('Edit profile')),
      body: SafeArea(
        child: ListView(
          padding: const EdgeInsets.all(20),
          children: [
            Form(
              key: _formKey,
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  Center(
                    child: Column(
                      children: [
                        InitialAvatar(
                          name: _name.text,
                          size: 78,
                          pictureKey: widget.profile.profilePictureKey,
                        ),
                      ],
                    ),
                  ),
                  const SizedBox(height: 12),
                  TextFormField(
                    controller: _name,
                    textCapitalization: TextCapitalization.words,
                    decoration: const InputDecoration(
                      labelText: 'Full Name',
                    ),
                    validator: (value) => _required(value, 'Enter your name'),
                  ),
                  const SizedBox(height: 15),
                  TextFormField(
                    controller: _studentNumber,
                    decoration: const InputDecoration(
                      labelText: 'Student Number',
                    ),
                    validator: _studentNumberError,
                  ),
                  const SizedBox(height: 15),
                  TextFormField(
                    controller: _course,
                    textCapitalization: TextCapitalization.words,
                    decoration: const InputDecoration(labelText: 'Course'),
                    validator: (value) => _required(value, 'Enter your course'),
                  ),
                  const SizedBox(height: 15),
                  TextFormField(
                    controller: _section,
                    textCapitalization: TextCapitalization.characters,
                    decoration: const InputDecoration(labelText: 'Section'),
                    validator: (value) =>
                        _required(value, 'Enter your section'),
                  ),
                  const SizedBox(height: 23),
                  DropdownButtonFormField<String>(
                    initialValue: _yearLevel,
                    decoration: const InputDecoration(labelText: 'Year Level'),
                    items: const [
                      '1st Year',
                      '2nd Year',
                      '3rd Year',
                      '4th Year',
                    ]
                        .map((year) => DropdownMenuItem(
                              value: year,
                              child: Text(year),
                            ))
                        .toList(),
                    onChanged: _isSaving
                        ? null
                        : (value) => setState(() => _yearLevel = value),
                    validator: (value) =>
                        value == null ? 'Select your year level' : null,
                  ),
                  const SizedBox(height: 23),
                  ElevatedButton(
                    onPressed: _isSaving ? null : _save,
                    child: _isSaving
                        ? const SizedBox(
                            width: 20,
                            height: 20,
                            child: CircularProgressIndicator(strokeWidth: 2),
                          )
                        : const Text('Save changes'),
                  ),
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }
}

String? _required(String? value, String message) =>
    value == null || value.trim().isEmpty ? message : null;

String? _studentNumberError(String? value) {
  final number = value?.trim() ?? '';
  if (number.isEmpty) return 'Enter your student number';
  if (!RegExp(r'^\d{2}-\d{5}$').hasMatch(number)) {
    return 'Use YY-NNNNN format, for example 24-67482';
  }
  return null;
}
