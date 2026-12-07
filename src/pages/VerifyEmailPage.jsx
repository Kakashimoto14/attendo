import React, { useContext, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { onAuthStateChanged, reload, sendEmailVerification, signOut } from 'firebase/auth';
import { auth } from '../../assets/js/firebase.js';
import { requestInstructorProfile } from '../services/api.js';
import {
  InstructorProfileContext,
  normalizeInstructorProfile
} from '../components/AppShell.jsx';
import {
  instructorVerificationActionCodeSettings,
  verificationEmailKey,
  verificationErrorKey
} from '../auth/verificationState.js';
import logoUrl from '../../assets/images/attendo-logo.png';
import { VerifyEmailActionPage } from './VerifyEmailActionPage.jsx';

function getVerificationErrorMessage(error, action) {
  switch (error.code) {
    case 'auth/too-many-requests':
      return 'Too many attempts. Wait a little while before trying again.';
    case 'auth/network-request-failed':
      return 'Unable to connect. Check your internet connection and try again.';
    case 'auth/user-disabled':
      return 'This account has been disabled. Contact your administrator for help.';
    case 'auth/requires-recent-login':
      return 'Your session has expired. Return to login and sign in again.';
    default:
      return `Unable to ${action}. Please try again.`;
  }
}

function getVerificationFlowErrorMessage(error, action) {
  if (error?.code) return getVerificationErrorMessage(error, action);
  if (error instanceof Error) return error.message;
  return `Unable to ${action}. Please try again.`;
}

export function VerifyEmailPage() {
  if (new URLSearchParams(window.location.search).has('mode')) {
    return <VerifiedActionProfileGate />;
  }
  return <VerificationStatusPage />;
}

function VerifiedActionProfileGate() {
  const { setProfile, navigateToPage } = useContext(InstructorProfileContext);
  const [messageHost, setMessageHost] = useState(null);
  const [profileMessage, setProfileMessage] = useState(null);
  const requestInProgressRef = useRef(false);

  useEffect(() => {
    setMessageHost(document.querySelector('.auth-form'));
  }, []);

  async function handleContinueClick(event) {
    const anchor = event.target instanceof Element
      ? event.target.closest('a[href]')
      : null;
    if (!anchor || anchor.textContent.trim() !== 'Continue to Your Account') {
      return;
    }

    const destination = new URL(anchor.href, window.location.href);
    const dashboardUrl = new URL('dashboard.html', window.location.href);
    const reviewUrl = new URL('review-information.html', window.location.href);
    if (
      destination.origin !== dashboardUrl.origin
      || ![dashboardUrl.pathname, reviewUrl.pathname].includes(destination.pathname)
    ) {
      return;
    }

    event.preventDefault();
    if (requestInProgressRef.current) return;
    requestInProgressRef.current = true;
    setProfileMessage({
      type: 'status',
      text: 'Preparing your instructor profile...'
    });

    try {
      const user = auth.currentUser;
      if (!user) {
        throw new Error('Sign in again to continue to your instructor account.');
      }
      await reload(user);
      if (!user.emailVerified) {
        throw new Error('Verify your email before continuing.');
      }
      const profile = await requestInstructorProfile(await user.getIdToken());
      if (profile) {
        setProfile(normalizeInstructorProfile(profile, user));
        navigateToPage('dashboard.html');
      } else {
        navigateToPage('review-information.html');
      }
    } catch (error) {
      setProfileMessage({
        type: 'error',
        text: getVerificationFlowErrorMessage(
          error,
          'continue to your instructor account'
        )
      });
    } finally {
      requestInProgressRef.current = false;
    }
  }

  return (
    <div style={{ display: 'contents' }} onClickCapture={handleContinueClick}>
      <VerifyEmailActionPage />
      {messageHost && profileMessage && createPortal(
        <p
          className={`form-note ${profileMessage.type === 'error' ? 'is-error' : ''}`}
          role={profileMessage.type === 'error' ? 'alert' : 'status'}
          aria-live="polite"
        >
          {profileMessage.text}
        </p>,
        messageHost
      )}
    </div>
  );
}

function VerificationStatusPage() {
  const { setProfile } = useContext(InstructorProfileContext);
  const [user, setUser] = useState(null);
  const [email, setEmail] = useState(() => sessionStorage.getItem(verificationEmailKey) || '');
  const [isAuthReady, setIsAuthReady] = useState(false);
  const [isWorking, setIsWorking] = useState(false);
  const [isVerified, setIsVerified] = useState(false);
  const [message, setMessage] = useState(() => sessionStorage.getItem(verificationErrorKey) || '');
  const [notice, setNotice] = useState('');
  const profileRequestsRef = useRef(new Map());

  async function requestProfileOnce(currentUser) {
    let request = profileRequestsRef.current.get(currentUser.uid);
    if (!request) {
      request = Promise.resolve()
        .then(() => currentUser.getIdToken())
        .then(requestInstructorProfile)
        .then(profile => profile && normalizeInstructorProfile(profile, currentUser));
      profileRequestsRef.current.set(currentUser.uid, request);
    }
    try {
      return await request;
    } catch (error) {
      if (profileRequestsRef.current.get(currentUser.uid) === request) {
        profileRequestsRef.current.delete(currentUser.uid);
      }
      throw error;
    }
  }

  useEffect(() => {
    let active = true;
    const unsubscribe = onAuthStateChanged(auth, currentUser => {
      setUser(currentUser);
      setEmail(currentUser?.email || sessionStorage.getItem(verificationEmailKey) || '');
      setIsVerified(Boolean(currentUser?.emailVerified));
      setIsAuthReady(true);
      if (!currentUser?.emailVerified) return;

      setMessage('');
      setNotice('');
      setIsWorking(true);
      requestProfileOnce(currentUser)
        .then(profile => {
          if (!active) return;
          setProfile(profile);
          sessionStorage.removeItem(verificationErrorKey);
          setNotice('Your email is verified. You can now return to login.');
        })
        .catch(error => {
          if (active) {
            setMessage(
              getVerificationFlowErrorMessage(
                error,
                'prepare your instructor profile'
              )
            );
          }
        })
        .finally(() => {
          if (active) setIsWorking(false);
        });
    }, error => {
      console.error('Unable to load the current Firebase user.', error);
      setMessage('Unable to load your account. Return to login and try again.');
      setIsAuthReady(true);
    });

    return () => {
      active = false;
      unsubscribe();
    };
  }, []);

  async function resendVerificationEmail() {
    setMessage('');
    setNotice('');
    if (!user) {
      setMessage('Sign in with your email and password to resend the verification email.');
      return;
    }

    setIsWorking(true);
    try {
      await sendEmailVerification(
        user,
        instructorVerificationActionCodeSettings()
      );
      sessionStorage.removeItem(verificationErrorKey);
      setNotice(`A verification email has been sent to ${user.email || email}.`);
    } catch (error) {
      setMessage(getVerificationErrorMessage(error, 'send the verification email'));
    } finally {
      setIsWorking(false);
    }
  }

  async function checkVerificationStatus() {
    setMessage('');
    setNotice('');
    if (!user) {
      setMessage('Sign in with your email and password, then check your verification status again.');
      return;
    }

    setIsWorking(true);
    try {
      await reload(user);
      if (user.emailVerified) {
        const profile = await requestProfileOnce(user);
        setProfile(profile);
        setIsVerified(true);
        sessionStorage.removeItem(verificationErrorKey);
        setNotice('Your email is verified. You can now return to login.');
      } else {
        setNotice('Your email is not verified yet. Check your inbox, then try again.');
      }
    } catch (error) {
      setMessage(
        getVerificationFlowErrorMessage(error, 'check your verification status')
      );
    } finally {
      setIsWorking(false);
    }
  }

  async function returnToLogin() {
    setIsWorking(true);
    setMessage('');
    try {
      await signOut(auth);
      sessionStorage.removeItem(verificationEmailKey);
      sessionStorage.removeItem(verificationErrorKey);
      window.location.assign('index.html');
    } catch (error) {
      setMessage(getVerificationErrorMessage(error, 'return to login'));
      setIsWorking(false);
    }
  }

  return (
    <div className="auth-page">
      <a className="skip-link" href="#auth-main">Skip to email verification</a>
      <main className="auth-card" id="auth-main" tabIndex="-1">
        <section className="auth-form">
          <div className="brand"><img className="brand-logo" src={logoUrl} alt="" /><div><strong>Attendo</strong><small>Academic Monitor</small></div></div>
          <p className="eyebrow">INSTRUCTOR PORTAL</p>
          <h1>Verify Your Email</h1>
          <p className="muted">
            {isVerified
              ? 'Your email address has been verified.'
              : 'Please verify your email address to secure your Attendo account and continue.'}
          </p>
          {email && <p className="verification-email">{email}</p>}

          {!isAuthReady ? (
            <p className="form-note" role="status">Loading your account...</p>
          ) : (
            <div className="form-stack">
              {message && <p className="form-note is-error" role="alert">{message}</p>}
              {notice && <p className={`form-note ${isVerified ? 'is-success' : ''}`} role="status" aria-live="polite">{notice}</p>}
              {!isVerified && (
                <>
                  <button className="btn btn-primary" type="button" onClick={resendVerificationEmail} disabled={isWorking || !user}>
                    {isWorking ? 'Please wait...' : 'Resend Email'}
                  </button>
                  <button className="btn btn-outline" type="button" onClick={checkVerificationStatus} disabled={isWorking || !user}>
                    Check Verification Status
                  </button>
                </>
              )}
              <button className="btn btn-outline" type="button" onClick={returnToLogin} disabled={isWorking}>
                Back to Login
              </button>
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
