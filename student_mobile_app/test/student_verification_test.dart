import 'package:attendo_student/auth/student_verification.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  test('email verification continues to the deployed public success page', () {
    final uri = Uri.parse(studentEmailVerificationContinueUrl);

    expect(uri.scheme, 'https');
    expect(uri.host, 'cheery-zuccutto-0e60df.netlify.app');
    expect(uri.path, '/student-email-verified.html');
    expect(uri.hasQuery, isFalse);
  });
}
