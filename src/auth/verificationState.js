export const verificationEmailKey = 'attendo.verification.email';
export const verificationErrorKey = 'attendo.verification.error';

export function isStudentVerificationContinueUrl(
  continueUrl,
  { websiteOrigin, authDomain }
) {
  if (!continueUrl) return false;
  try {
    const url = new URL(continueUrl);
    return (
      (
        url.protocol === 'https:'
        && url.hostname === authDomain
        && url.pathname === '/student-verification'
        && url.searchParams.get('app') === 'student'
      )
      || (
        url.origin === websiteOrigin
        && url.pathname === '/student-email-verified.html'
      )
    );
  } catch {
    return false;
  }
}

export function verificationSuccessPresentation(
  audience,
  { sessionRefreshFailed = false } = {}
) {
  if (audience === 'student') {
    return {
      title: 'Email Verified Successfully!',
      message: 'Your email has been verified. You can now sign in with your account.',
      showContinue: false
    };
  }

  return {
    title: 'Account Verified!',
    message: sessionRefreshFailed
      ? 'Your email is verified, but your sign-in session could not be refreshed. Sign in again to continue.'
      : 'Your email address has been verified.',
    showContinue: true
  };
}

export function instructorVerificationActionCodeSettings() {
  return {
    url: new URL('review-information.html', window.location.href).toString(),
    handleCodeInApp: false
  };
}
