import React, { useContext, useEffect, useRef, useState } from 'react';
import {
  createUserWithEmailAndPassword,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  updateProfile,
  GoogleAuthProvider
} from 'firebase/auth';
import {
  InstructorProfileContext,
  normalizeInstructorProfile
} from '../components/AppShell.jsx';
import { PasswordField } from '../components/PasswordField.jsx';
import { passwordQualityRules, passwordRules } from '../auth/passwordValidation.js';
import { auth } from '../../assets/js/firebase.js';
import { requestInstructorProfile } from '../services/api.js';
import {
  instructorVerificationActionCodeSettings,
  verificationEmailKey,
  verificationErrorKey
} from '../auth/verificationState.js';
import { createGoogleSignInFlow } from '../auth/googleSignInFlow.js';
import {
  collectGoogleSignInDiagnostics,
  createAuthDiagnosticRequestId
} from '../auth/googleSignInDiagnostics.js';
import logoUrl from '../../assets/images/attendo-logo.png';

function getAuthErrorMessage(error, action) {
  switch (error.code) {
    case 'auth/email-already-in-use':
      return 'An account already exists for this email address. Sign in instead.';
    case 'auth/invalid-email':
      return 'Enter a valid email address.';
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
      return 'The email address or password is incorrect.';
    case 'auth/user-not-found':
      return action === 'send password recovery instructions'
        ? 'If an account exists for this address, recovery instructions will be sent.'
        : 'The email address or password is incorrect.';
    case 'auth/weak-password':
      return 'Choose a stronger password and try again.';
    case 'auth/operation-not-allowed':
      return 'This sign-in method is not enabled. Contact your administrator.';
    case 'auth/too-many-requests':
      return 'Too many attempts. Wait a little while and try again.';
    case 'auth/network-request-failed':
      return 'Unable to connect. Check your internet connection and try again.';
    case 'auth/popup-blocked':
      return 'Your browser blocked the Google sign-in window. Allow pop-ups and try again.';
    case 'auth/unauthorized-domain':
      return 'This website is not authorized for sign-in. Contact your administrator.';
    default:
      return `Unable to ${action}. Please try again.`;
  }
}

class InstructorProfileRequestError extends Error {}

function localGoogleAuthDiagnosticsEnabled() {
  if (!import.meta.env.DEV || import.meta.env.VITE_AUTH_DIAGNOSTICS !== '1') return false;
  try {
    return ['localhost', '127.0.0.1', '::1'].includes(
      new URL(import.meta.env.VITE_API_BASE_URL).hostname
    );
  } catch {
    return false;
  }
}

async function requestProfileForUser(user, { googleSignIn = false } = {}) {
  const requestId = googleSignIn && localGoogleAuthDiagnosticsEnabled()
    ? createAuthDiagnosticRequestId()
    : null;
  const idToken = await user.getIdToken();
  if (requestId) {
    try {
      const diagnostic = await collectGoogleSignInDiagnostics({
        requestId,
        user,
        currentUser: auth.currentUser,
        idToken
      });
      console.info('[Attendo dev auth diagnostic]', diagnostic);
    } catch {
      // Diagnostic collection must not change the authentication request.
    }
  }
  try {
    const profile = await requestInstructorProfile(idToken, {
      diagnosticRequestId: requestId
    });
    return profile ? normalizeInstructorProfile(profile, user) : null;
  } catch (error) {
    if (error?.code) throw error;
    throw new InstructorProfileRequestError(
      error instanceof Error
        ? error.message
        : 'Unable to create your instructor profile. Please try again.'
    );
  }
}

function getAuthFlowErrorMessage(error, action) {
  return error instanceof InstructorProfileRequestError
    ? error.message
    : getAuthErrorMessage(error, action);
}

export function AuthPage() {
  const { setProfile, navigateToPage } = useContext(InstructorProfileContext);
  const [registerMode, setRegisterMode] = useState(
    () => window.history.state?.attendoAuthView === 'signup'
  );
  const [recoveryMode, setRecoveryMode] = useState(
    () => window.history.state?.attendoAuthView === 'recovery'
  );
  const [fullName, setFullName] = useState('');
  const [fullNameError, setFullNameError] = useState('');
  const [email, setEmail] = useState('');
  const [recoveryStatus, setRecoveryStatus] = useState(null);
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [message, setMessage] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isGooglePopupPending, setIsGooglePopupPending] = useState(false);
  const [isGoogleSignInPending, setIsGoogleSignInPending] = useState(false);
  const [passwordError, setPasswordError] = useState('');
  const [confirmPasswordError, setConfirmPasswordError] = useState('');
  const checks = passwordRules.map(rule => ({ ...rule, passed: rule.check(password) }));
  const qualityChecks = passwordQualityRules.map(rule => rule(password));
  const passedRequirements = checks.filter(rule => rule.passed).length;
  const meetsPasswordRequirements = checks.every(rule => rule.passed);
  const avoidsWeakPatterns = qualityChecks.every(Boolean);

  useEffect(() => {
    function restoreAuthView() {
      const authView = window.history.state?.attendoAuthView;
      setRegisterMode(authView === 'signup');
      setRecoveryMode(authView === 'recovery');
      setMessage('');
      setRecoveryStatus(null);
      setPasswordError('');
      setConfirmPasswordError('');
      setFullNameError('');
    }

    window.addEventListener('popstate', restoreAuthView);
    return () => window.removeEventListener('popstate', restoreAuthView);
  }, []);

  function pushAuthView(authView) {
    const currentState = window.history.state;
    const state = currentState && typeof currentState === 'object'
      ? currentState
      : {};
    window.history.pushState(
      { ...state, attendoAuthView: authView },
      '',
      window.location.href
    );
  }
  const strength = password.length === 0
    ? { label: 'Not entered', level: 0, className: 'empty' }
    : meetsPasswordRequirements && avoidsWeakPatterns
      ? { label: 'Strong', level: 4, className: 'strong' }
      : passedRequirements >= 4
        ? { label: 'Good', level: 3, className: 'good' }
        : passedRequirements >= 2
          ? { label: 'Fair', level: 2, className: 'fair' }
          : { label: 'Weak', level: 1, className: 'weak' };
  const googleSignInFlowRef = useRef(null);
  if (!googleSignInFlowRef.current) {
    googleSignInFlowRef.current = createGoogleSignInFlow({
      signIn: () => signInWithPopup(auth, new GoogleAuthProvider()),
      onSuccess: async credential => {
        const profile = await requestProfileForUser(credential.user, {
          googleSignIn: true
        });
        setProfile(profile);
        sessionStorage.removeItem(verificationEmailKey);
        sessionStorage.removeItem(verificationErrorKey);
        navigateToPage(profile ? 'dashboard.html' : 'review-information.html');
      },
      onError: error => {
        setMessage({
          type: 'error',
          text: getAuthFlowErrorMessage(error, 'sign in with Google')
        });
      },
      onPendingChange: pending => {
        setIsSubmitting(pending);
        setIsGoogleSignInPending(pending);
      },
      onPopupPendingChange: setIsGooglePopupPending
    });
  }

  function toggleMode() {
    const nextMode = !registerMode;
    pushAuthView(nextMode ? 'signup' : 'login');
    setRegisterMode(nextMode);
    setRecoveryMode(false);
    setMessage('');
    setRecoveryStatus(null);
    setPasswordError('');
    setConfirmPasswordError('');
    setFullNameError('');
  }

  function showRecovery() {
    pushAuthView('recovery');
    setRecoveryMode(true);
    setMessage('');
    setRecoveryStatus(null);
  }

  function backToLogin() {
    if (window.history.state?.attendoAuthView === 'recovery') {
      window.history.back();
      return;
    }
    setRecoveryMode(false);
    setRegisterMode(false);
    setRecoveryStatus(null);
    setMessage('');
  }

  function submitRecovery(event) {
    event.preventDefault();
    const normalizedEmail = email.trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) {
      setRecoveryStatus({ type: 'error', text: 'Enter a valid email address to continue.' });
      return;
    }
    setIsSubmitting(true);
    setRecoveryStatus(null);
    const actionCodeSettings = {
      url: new URL('index.html', window.location.href).toString()
    };
    sendPasswordResetEmail(auth, normalizedEmail, actionCodeSettings)
      .then(() => {
        setRecoveryStatus({ type: 'success', text: 'If an account exists for this address, recovery instructions will be sent.' });
      })
      .catch(error => {
        setRecoveryStatus({ type: 'error', text: getAuthErrorMessage(error, 'send password recovery instructions') });
      })
      .finally(() => setIsSubmitting(false));
  }

  async function submit(event) {
    event.preventDefault();
    setMessage('');
    setPasswordError('');
    setConfirmPasswordError('');
    if (registerMode) {
      if (!fullName.trim()) {
        setFullNameError('Enter your full name.');
        return;
      }
      if (!meetsPasswordRequirements || !avoidsWeakPatterns) {
        setPasswordError('Meet the listed requirements and avoid common passwords, repeated characters, and obvious patterns.');
        return;
      }
      if (password !== confirmPassword) {
        setConfirmPasswordError('Your passwords do not match.');
        return;
      }
    }
    setIsSubmitting(true);
    try {
      const normalizedEmail = email.trim();
      if (registerMode) {
        const credential = await createUserWithEmailAndPassword(auth, normalizedEmail, password);
        await updateProfile(credential.user, { displayName: fullName.trim() });
        sessionStorage.setItem(verificationEmailKey, credential.user.email || normalizedEmail);
        sessionStorage.removeItem(verificationErrorKey);
        try {
          await sendEmailVerification(
            credential.user,
            instructorVerificationActionCodeSettings()
          );
        } catch (verificationError) {
          sessionStorage.setItem(
            verificationErrorKey,
            getAuthErrorMessage(verificationError, 'send the verification email')
          );
        }
        window.location.assign('verify-email.html');
        return;
      } else {
        const credential = await signInWithEmailAndPassword(auth, normalizedEmail, password);
        if (!credential.user.emailVerified) {
          sessionStorage.setItem(verificationEmailKey, credential.user.email || normalizedEmail);
          sessionStorage.removeItem(verificationErrorKey);
          window.location.assign('verify-email.html');
          return;
        }
        const profile = await requestProfileForUser(credential.user);
        setProfile(profile);
        sessionStorage.removeItem(verificationEmailKey);
        sessionStorage.removeItem(verificationErrorKey);
        navigateToPage(profile ? 'dashboard.html' : 'review-information.html');
        return;
      }
      sessionStorage.removeItem(verificationEmailKey);
      sessionStorage.removeItem(verificationErrorKey);
      navigateToPage('dashboard.html');
    } catch (error) {
      setMessage({
        type: 'error',
        text: getAuthFlowErrorMessage(
          error,
          registerMode ? 'create your account' : 'sign in'
        )
      });
    } finally {
      setIsSubmitting(false);
    }
  }

  function signInWithGoogle() {
    setMessage('');
    return googleSignInFlowRef.current.start();
  }

  return (
    <div className="auth-page">
      <a className="skip-link" href="#auth-main">Skip to sign in form</a>
      <main className="auth-card" id="auth-main" tabIndex="-1">
        <section className="auth-form">
          <a className="brand" href="/" aria-label="Attendo home"><img className="brand-logo" src={logoUrl} alt="" /><div><strong>Attendo</strong><small>Academic Monitor</small></div></a>
          <p className="eyebrow">INSTRUCTOR PORTAL</p>
          <h1>{recoveryMode ? 'Reset your password' : registerMode ? 'Create your account' : 'Welcome back'}</h1>
          <p className="muted">{recoveryMode ? 'Enter your email address and we’ll help you get back into your account.' : registerMode ? 'Create an account to manage your classes and monitor attendance.' : 'Sign in to manage your classes and monitor attendance.'}</p>
          {recoveryMode ? (
            <form className="form-stack" onSubmit={submitRecovery} noValidate>
              <div className="floating-field-group">
                <div className="floating-field">
                  <input id="recovery-email" type="email" autoComplete="email" placeholder=" " value={email} onChange={event => { setEmail(event.target.value); setRecoveryStatus(null); }} required aria-describedby={recoveryStatus ? 'recovery-status' : undefined} aria-invalid={recoveryStatus?.type === 'error' ? 'true' : undefined} />
                  <label htmlFor="recovery-email">Email address</label>
                </div>
              </div>
              <button className="btn btn-primary" type="submit" disabled={isSubmitting}>Send reset link</button>
              {recoveryStatus && <p className={`form-note is-${recoveryStatus.type}`} id="recovery-status" role={recoveryStatus.type === 'error' ? 'alert' : 'status'}>{recoveryStatus.text}</p>}
              <p className="auth-switch"><button type="button" onClick={backToLogin}>Back to Login</button></p>
            </form>
          ) : <form className="form-stack" onSubmit={submit}>
            {registerMode && (
              <div className="floating-field-group">
                <div className="floating-field">
                  <input id="full-name" type="text" autoComplete="name" placeholder=" " value={fullName} onChange={event => { setFullName(event.target.value); setFullNameError(''); }} required aria-describedby={fullNameError ? 'full-name-error' : undefined} aria-invalid={fullNameError ? 'true' : undefined} />
                  <label htmlFor="full-name">Full name</label>
                </div>
                {fullNameError && <p className="field-error" id="full-name-error" role="alert">{fullNameError}</p>}
              </div>
            )}
            <div className="floating-field-group">
              <div className="floating-field">
                <input id="email" type="email" autoComplete={registerMode ? 'email' : 'username'} placeholder=" " value={email} onChange={event => setEmail(event.target.value)} required />
                <label htmlFor="email">Email address</label>
              </div>
            </div>
            <PasswordField id="password" label="Password" value={password} onChange={event => { setPassword(event.target.value); setPasswordError(''); }} visible={showPassword} onToggle={() => setShowPassword(value => !value)} autoComplete={registerMode ? 'new-password' : 'current-password'} description={registerMode ? 'password-guidance' : undefined} error={passwordError} />
            {!registerMode && <p className="auth-forgot"><button type="button" onClick={showRecovery}>Forgot password?</button></p>}
            {registerMode && (
              <>
                <div className={`password-strength is-${strength.className}`} role="progressbar" aria-label="Password strength" aria-valuemin="0" aria-valuemax="4" aria-valuenow={strength.level} aria-valuetext={strength.label}>
                  <div className="password-strength-bars" aria-hidden="true">
                    {[1, 2, 3, 4].map(level => <span key={level} className={strength.level >= level ? 'is-filled' : ''} />)}
                  </div>
                  <span className="password-strength-label">{strength.label}</span>
                </div>
                <p className="password-requirements" id="password-guidance">At least 12 characters, with uppercase and lowercase letters, a number, and a special symbol. Avoid common passwords, repeated characters, and obvious patterns.</p>
                <PasswordField id="confirm-password" label="Confirm password" value={confirmPassword} onChange={event => { setConfirmPassword(event.target.value); setConfirmPasswordError(''); }} visible={showConfirmPassword} onToggle={() => setShowConfirmPassword(value => !value)} autoComplete="new-password" error={confirmPasswordError} />
              </>
            )}
            <button className="btn btn-primary" type="submit" disabled={isSubmitting}>{registerMode ? 'Create account' : 'Sign in'}</button>
            <div className="auth-divider"><span>or continue with</span></div>
            <button className="btn btn-google" type="button" onClick={signInWithGoogle} disabled={isSubmitting}>
              <svg aria-hidden="true" viewBox="0 0 48 48" focusable="false"><path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" /><path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.73 7.18l7.65 5.93c4.47-4.13 7.12-10.2 7.12-17.58z" /><path fill="#FBBC05" d="M10.53 28.59A14.4 14.4 0 0 1 9.75 24c0-1.59.27-3.13.76-4.59l-7.98-6.2A23.9 23.9 0 0 0 0 24c0 3.87.93 7.52 2.56 10.78l7.97-6.19z" /><path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.9-5.87l-7.65-5.93c-2.12 1.43-4.84 2.3-8.25 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" /></svg>
              Sign in with Google
            </button>
            {isGoogleSignInPending && !isGooglePopupPending && <p className="form-note" role="status" aria-live="polite">Signing you in...</p>}
            <p className="auth-switch"><span>{registerMode ? 'Already have an account?' : 'New to Attendo?'}</span> <button type="button" onClick={toggleMode}>{registerMode ? 'Sign in' : 'Create an account'}</button></p>
            {message && <p className={`form-note is-${message.type}`} role={message.type === 'error' ? 'alert' : 'status'} aria-live="polite">{message.text}</p>}
            <p className="auth-switch"><a href="/student.html">Student? Go to the student portal</a></p>
          </form>}
        </section>
        <aside className="auth-art">
          <div className="art-orbit" /><div className="art-orbit orbit-two" />
          <div className="art-content"><span className="art-icon">✓</span><h2>Attendance, organized.</h2><p>Manage class sections, start attendance sessions, and review saved records in one place.</p><a className="btn auth-demo-link" href="/demo/dashboard.html">Try the demo without an account</a></div>
        </aside>
      </main>
    </div>
  );
}
