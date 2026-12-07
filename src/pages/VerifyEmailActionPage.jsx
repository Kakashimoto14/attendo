import React, { useEffect, useRef, useState } from 'react';
import {
  ActionCodeOperation,
  applyActionCode,
  checkActionCode,
  reload,
  sendEmailVerification
} from 'firebase/auth';
import { auth } from '../../assets/js/firebase.js';
import logoUrl from '../../assets/images/attendo-logo.png';
import {
  isStudentVerificationContinueUrl,
  instructorVerificationActionCodeSettings,
  verificationSuccessPresentation
} from '../auth/verificationState.js';

const studentAppLink = 'attendo://verify-email';

function getAudience(continueUrl) {
  if (!continueUrl) return 'instructor';
  try {
    const url = new URL(continueUrl);
    if (isStudentVerificationContinueUrl(continueUrl, {
      websiteOrigin: window.location.origin,
      authDomain: auth.app.options.authDomain
    })) {
      return 'student';
    }

    const reviewUrl = new URL('review-information.html', window.location.href);
    if (
      url.origin === window.location.origin
      && (url.pathname === dashboardUrl.pathname || url.pathname === reviewUrl.pathname)
    ) {
      return 'instructor';
    }
  } catch {
    return 'unknown';
  }
  return 'unknown';
}

function getActionFailure(error) {
  switch (error.code) {
    case 'auth/expired-action-code':
      return {
        status: 'expired',
        title: 'Verification Link Expired',
        message: 'This verification link has expired. Request a new email to continue.'
      };
    case 'auth/invalid-action-code':
      return {
        status: 'invalid',
        title: 'Link Not Valid',
        message: 'This verification link is invalid or has already been used. Request a new email to continue.'
      };
    case 'auth/network-request-failed':
      return {
        status: 'error',
        title: 'Connection Problem',
        message: 'We could not verify this link. Check your connection and try again.'
      };
    case 'auth/operation-not-allowed':
      return {
        status: 'error',
        title: 'Verification Unavailable',
        message: 'Email verification is not enabled for this project. Contact your administrator.'
      };
    case 'auth/too-many-requests':
      return {
        status: 'error',
        title: 'Too Many Attempts',
        message: 'Wait a little while before requesting another verification email.'
      };
    default:
      return {
        status: 'error',
        title: 'Unable to Verify Email',
        message: 'We could not complete email verification. Request a new email or try again later.'
      };
  }
}

async function applyVerificationAction(params) {
  const audience = getAudience(params.get('continueUrl'));
  const oobCode = params.get('oobCode');
  if (
    params.get('mode') !== 'verifyEmail'
    || !oobCode
    || params.get('apiKey') !== auth.app.options.apiKey
  ) {
    return {
      status: 'invalid',
      audience,
      title: 'Link Not Valid',
      message: 'This verification link is incomplete or invalid. Request a new email to continue.'
    };
  }

  try {
    const action = await checkActionCode(auth, oobCode);
    if (action.operation !== ActionCodeOperation.VERIFY_EMAIL) {
      return {
        status: 'invalid',
        audience,
        title: 'Link Not Valid',
        message: 'This link is not an email verification link.'
      };
    }

    await applyActionCode(auth, oobCode);
    const email = action.data.email || '';
    let sessionRefreshFailed = false;
    const currentUser = auth.currentUser;
    if (
      currentUser
      && email
      && currentUser.email?.toLowerCase() === email.toLowerCase()
    ) {
      try {
        await reload(currentUser);
      } catch {
        sessionRefreshFailed = true;
      }
    }

    const reviewUrl = new URL('review-information.html', window.location.href);
    const successPresentation = verificationSuccessPresentation(audience, {
      sessionRefreshFailed
    });
    const signedInAsVerifiedUser = Boolean(
      !sessionRefreshFailed
      && audience === 'instructor'
      && auth.currentUser?.emailVerified === true
      && auth.currentUser?.email?.toLowerCase() === email.toLowerCase()
    );
    return {
      status: 'success',
      audience,
      email,
      sessionRefreshFailed,
      ...successPresentation,
      ...(audience === 'student' ? {} : {
        continueUrl: signedInAsVerifiedUser
          ? reviewUrl.toString()
          : new URL('index.html', window.location.href).toString()
      })
    };
  } catch (error) {
    return {
      ...getActionFailure(error),
      audience
    };
  }
}

export function VerifyEmailActionPage() {
  const operationRef = useRef(null);
  const [isResending, setIsResending] = useState(false);
  const [resendMessage, setResendMessage] = useState('');
  const [result, setResult] = useState({
    status: 'checking',
    audience: 'instructor',
    title: 'Checking Verification Link',
    message: 'Please wait while we validate your email verification link.'
  });

  useEffect(() => {
    let active = true;
    if (!operationRef.current) {
      const params = new URLSearchParams(window.location.search);
      window.history.replaceState(
        window.history.state,
        '',
        `${window.location.pathname}${window.location.hash}`
      );
      operationRef.current = applyVerificationAction(params);
    }
    operationRef.current.then(actionResult => {
      if (active) setResult(actionResult);
    });
    return () => {
      active = false;
    };
  }, []);

  const isStudent = result.audience === 'student';
  const currentUser = auth.currentUser;
  const canResendForCurrentUser = Boolean(
    !isStudent && currentUser && !currentUser.emailVerified
  );
  const showSuccessContinue = result.status === 'success' && result.showContinue;

  async function requestNewVerificationEmail() {
    setResendMessage('');
    if (isStudent) {
      window.location.assign(studentAppLink);
      return;
    }
    if (!canResendForCurrentUser || !currentUser) {
      window.location.assign('index.html');
      return;
    }

    setIsResending(true);
    try {
      await sendEmailVerification(
        currentUser,
        instructorVerificationActionCodeSettings()
      );
      setResendMessage(
        `A new verification email was sent to ${currentUser.email}.`
      );
    } catch (error) {
      setResendMessage(getActionFailure(error).message);
    } finally {
      setIsResending(false);
    }
  }

  return (
    <div className="auth-page">
      <a className="skip-link" href="#auth-main">Skip to verification status</a>
      <main className="auth-card" id="auth-main" tabIndex="-1">
        <section className="auth-form">
          <div className="brand"><img className="brand-logo" src={logoUrl} alt="" /><div><strong>Attendo</strong><small>Academic Monitor</small></div></div>
          <p className="eyebrow">{isStudent ? 'STUDENT APP' : 'INSTRUCTOR PORTAL'}</p>
          <h1>{result.title}</h1>
          <p
            className={result.status === 'success' ? 'form-note is-success' : 'muted'}
            role={result.status === 'error' || result.status === 'expired' || result.status === 'invalid' ? 'alert' : 'status'}
            aria-live="polite"
          >
            {result.message}
          </p>
          {showSuccessContinue ? (
            <a className="btn btn-primary" href={result.continueUrl}>
              Continue to Your Account
            </a>
          ) : result.status === 'checking' ? (
            <p className="form-note" role="status">Validating link...</p>
          ) : result.status !== 'success' ? (
            <div className="form-stack">
              {isStudent || canResendForCurrentUser ? (
                <button
                  className="btn btn-primary"
                  type="button"
                  onClick={requestNewVerificationEmail}
                  disabled={isResending}
                >
                  {isResending
                    ? 'Please wait...'
                    : 'Request a new verification email'}
                </button>
              ) : (
                <a className="btn btn-primary" href="index.html">
                  Request a new verification email
                </a>
              )}
              {resendMessage && (
                <p
                  className={`form-note ${resendMessage.startsWith('A new verification email was sent') ? 'is-success' : 'is-error'}`}
                  role={resendMessage.startsWith('A new verification email was sent') ? 'status' : 'alert'}
                >
                  {resendMessage}
                </p>
              )}
              {!isStudent && !canResendForCurrentUser && (
                <p className="muted">
                  Sign in to your account to send a new verification email.
                </p>
              )}
              <a className="btn btn-outline" href={isStudent ? studentAppLink : 'index.html'}>
                {isStudent ? 'Return to Attendo Student' : 'Back to Login'}
              </a>
            </div>
          ) : null}
        </section>
        <aside className="auth-art">
          <div className="art-orbit" /><div className="art-orbit orbit-two" />
          <div className="art-content"><span className="art-icon">✓</span><h2>Attendance, organized.</h2><p>Manage class sections, start attendance sessions, and review saved records in one place.</p></div>
        </aside>
      </main>
    </div>
  );
}
