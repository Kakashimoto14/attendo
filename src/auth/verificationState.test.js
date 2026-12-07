import assert from 'node:assert/strict';
import test from 'node:test';
import {
  isStudentVerificationContinueUrl,
  verificationSuccessPresentation
} from './verificationState.js';

test('student verification accepts the production success URL and legacy Firebase continuation', () => {
  const options = {
    websiteOrigin: 'https://cheery-zuccutto-0e60df.netlify.app',
    authDomain: 'attendo-e237f.firebaseapp.com'
  };

  assert.equal(
    isStudentVerificationContinueUrl(
      'https://cheery-zuccutto-0e60df.netlify.app/student-email-verified.html',
      options
    ),
    true
  );
  assert.equal(
    isStudentVerificationContinueUrl(
      'https://attendo-e237f.firebaseapp.com/student-verification?app=student',
      options
    ),
    true
  );
  assert.equal(
    isStudentVerificationContinueUrl(
      'https://attendo-e237f.firebaseapp.com/other?app=student',
      options
    ),
    false
  );
});

test('student verification success shows the sign-in message without a continue action', () => {
  assert.deepEqual(verificationSuccessPresentation('student'), {
    title: 'Email Verified Successfully!',
    message: 'Your email has been verified. You can now sign in with your account.',
    showContinue: false
  });
});

test('instructor verification keeps its existing completion guidance', () => {
  assert.deepEqual(verificationSuccessPresentation('instructor'), {
    title: 'Account Verified!',
    message: 'Your email address has been verified.',
    showContinue: true
  });
  assert.equal(
    verificationSuccessPresentation('instructor', { sessionRefreshFailed: true }).message,
    'Your email is verified, but your sign-in session could not be refreshed. Sign in again to continue.'
  );
});
