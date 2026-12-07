import React, { useEffect, useMemo, useState } from 'react';
import { confirmPasswordReset, verifyPasswordResetCode } from 'firebase/auth';
import { PasswordField } from '../components/PasswordField.jsx';
import { passwordQualityRules, passwordRules } from '../auth/passwordValidation.js';
import { auth } from '../../assets/js/firebase.js';
import logoUrl from '../../assets/images/attendo-logo.png';

function getResetErrorMessage(error) {
  switch (error.code) {
    case 'auth/expired-action-code':
    case 'auth/invalid-action-code':
      return 'This password reset link is invalid or has expired. Request a new reset email and try again.';
    case 'auth/user-disabled':
      return 'This account has been disabled. Contact your administrator for help.';
    case 'auth/weak-password':
      return 'Choose a stronger password and try again.';
    case 'auth/network-request-failed':
      return 'Unable to connect. Check your internet connection and try again.';
    default:
      return 'We could not verify this reset link. Request a new reset email and try again.';
  }
}

export function ResetPasswordPage() {
  const { mode, oobCode } = useMemo(() => {
    const parameters = new URLSearchParams(window.location.search);
    return {
      mode: parameters.get('mode'),
      oobCode: parameters.get('oobCode')
    };
  }, []);
  const [status, setStatus] = useState('checking');
  const [email, setEmail] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [passwordError, setPasswordError] = useState('');
  const [confirmPasswordError, setConfirmPasswordError] = useState('');
  const [errorMessage, setErrorMessage] = useState('');

  const passwordChecks = passwordRules.map(rule => ({ ...rule, passed: rule.check(newPassword) }));
  const qualityChecks = passwordQualityRules.map(rule => rule(newPassword));
  const meetsRequirements = passwordChecks.every(rule => rule.passed) && qualityChecks.every(Boolean);

  useEffect(() => {
    if (mode !== 'resetPassword' || !oobCode) {
      setErrorMessage('This password reset link is missing required information. Request a new reset email and try again.');
      setStatus('error');
      return undefined;
    }

    let active = true;
    verifyPasswordResetCode(auth, oobCode)
      .then(verifiedEmail => {
        if (!active) return;
        setEmail(verifiedEmail);
        setStatus('ready');
      })
      .catch(error => {
        if (!active) return;
        setErrorMessage(getResetErrorMessage(error));
        setStatus('error');
      });

    return () => {
      active = false;
    };
  }, [mode, oobCode]);

  async function submitReset(event) {
    event.preventDefault();
    setPasswordError('');
    setConfirmPasswordError('');
    setErrorMessage('');

    if (!meetsRequirements) {
      setPasswordError('Meet all password requirements before continuing.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setConfirmPasswordError('Your passwords do not match.');
      return;
    }

    setStatus('submitting');
    try {
      await confirmPasswordReset(auth, oobCode, newPassword);
      setStatus('success');
    } catch (error) {
      setErrorMessage(getResetErrorMessage(error));
      setStatus(error.code === 'auth/expired-action-code' || error.code === 'auth/invalid-action-code' ? 'error' : 'ready');
    }
  }

  return (
    <div className="auth-page">
      <a className="skip-link" href="#auth-main">Skip to password reset form</a>
      <main className="auth-card" id="auth-main" tabIndex="-1">
        <section className="auth-form">
          <div className="brand"><img className="brand-logo" src={logoUrl} alt="" /><div><strong>Attendo</strong><small>Academic Monitor</small></div></div>
          <p className="eyebrow">INSTRUCTOR PORTAL</p>
          <h1>Reset your password</h1>
          <p className="muted">{status === 'success' ? 'Your password has been updated. You can now sign in with your new password.' : 'Choose a new password for your Attendo account.'}</p>

          {status === 'checking' && <p className="form-note" role="status" aria-live="polite">Verifying your password reset link...</p>}

          {status === 'ready' || status === 'submitting' ? (
            <form className="form-stack" onSubmit={submitReset} noValidate>
              {email && <p className="muted">Resetting password for {email}</p>}
              <PasswordField
                id="new-password"
                label="New Password"
                value={newPassword}
                onChange={event => { setNewPassword(event.target.value); setPasswordError(''); }}
                visible={showNewPassword}
                onToggle={() => setShowNewPassword(value => !value)}
                autoComplete="new-password"
                error={passwordError}
              />
              <ul className="password-requirement-list" aria-label="Password requirements">
                {passwordChecks.map(rule => (
                  <li key={rule.key} className={rule.passed ? 'is-met' : ''}>
                    <span aria-hidden="true">{rule.passed ? '✓' : '•'}</span> {rule.label}
                  </li>
                ))}
                <li className={qualityChecks.every(Boolean) ? 'is-met' : ''}>
                  <span aria-hidden="true">{qualityChecks.every(Boolean) ? '✓' : '•'}</span> Avoid common passwords, repeated characters, and obvious patterns
                </li>
              </ul>
              <PasswordField
                id="confirm-new-password"
                label="Confirm Password"
                value={confirmPassword}
                onChange={event => { setConfirmPassword(event.target.value); setConfirmPasswordError(''); }}
                visible={showConfirmPassword}
                onToggle={() => setShowConfirmPassword(value => !value)}
                autoComplete="new-password"
                error={confirmPasswordError}
              />
              {errorMessage && <p className="form-note is-error" role="alert">{errorMessage}</p>}
              <button className="btn btn-primary" type="submit" disabled={status === 'submitting'}>
                {status === 'submitting' ? 'Updating password...' : 'Reset Password'}
              </button>
            </form>
          ) : null}

          {status === 'success' && (
            <div className="form-stack">
              <p className="form-note is-success" role="status">Password updated successfully.</p>
              <a className="btn btn-primary" href="index.html">Return to Login</a>
            </div>
          )}

          {status === 'error' && (
            <div className="form-stack">
              <p className="form-note is-error" role="alert">{errorMessage}</p>
              <a className="btn btn-primary" href="index.html">Return to Login</a>
            </div>
          )}
        </section>
        <aside className="auth-art">
          <div className="art-orbit" /><div className="art-orbit orbit-two" />
          <div className="art-content"><span className="art-icon">✓</span><h2>Attendance, organized.</h2><p>Manage class sections, start attendance sessions, and review saved records in one place.</p></div>
        </aside>
      </main>
    </div>
  );
}
