import 'package:attendo_student/models/class_record.dart';
import 'package:attendo_student/screens/settings/edit_profile_screen.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  testWidgets('edit profile offers year levels through fourth year',
      (tester) async {
    const profile = StudentProfile(
      fullName: 'Jordan Rivera',
      email: 'jordan@example.test',
      studentNumber: '24-67482',
      course: 'BSIT',
      section: '3-A',
      yearLevel: '3rd Year',
    );

    await tester.pumpWidget(MaterialApp(
      home: EditProfileScreen(profile: profile, onSaved: (value) async => value),
    ));

    await tester.tap(find.byType(DropdownButtonFormField<String>));
    await tester.pumpAndSettle();
    expect(find.text('1st Year'), findsOneWidget);
    expect(find.text('2nd Year'), findsOneWidget);
    expect(find.text('3rd Year'), findsWidgets);
    expect(find.text('4th Year'), findsOneWidget);
    expect(find.text('5th Year'), findsNothing);
  });
}
