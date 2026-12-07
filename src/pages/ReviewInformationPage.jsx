import React, { useContext, useEffect, useState } from 'react';
import { auth } from '../../assets/js/firebase.js';
import {
  InstructorProfileContext,
  normalizeInstructorProfile
} from '../components/AppShell.jsx';
import {
  completeInstructorProfile,
  requestInstructorProfile
} from '../services/api.js';
import logoUrl from '../../assets/images/attendo-logo.png';

export function ReviewInformationPage() {
  const { setProfile, navigateToPage } = useContext(InstructorProfileContext);
  const user = auth.currentUser;
  const [fullName, setFullName] = useState(user?.displayName || '');
  const [isChecking, setIsChecking] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [fieldErrors, setFieldErrors] = useState({});

  useEffect(() => {
    let active = true;
    if (!user) {
      setIsChecking(false);
      return undefined;
    }

    user.getIdToken()
      .then(requestInstructorProfile)
      .then(profile => {
        if (!active) return;
        if (profile) {
          setProfile(normalizeInstructorProfile(profile, user));
          navigateToPage('dashboard.html');
        } else {
          setFullName(user.displayName || '');
        }
      })
      .catch(requestError => {
        if (active) {
          setError(requestError instanceof Error
            ? requestError.message
            : 'Unable to check your instructor profile. Please try again.');
        }
      })
      .finally(() => {
        if (active) setIsChecking(false);
      });

    return () => {
      active = false;
    };
  }, [navigateToPage, setProfile, user]);

  async function submit(event) {
    event.preventDefault();
    setError('');
    const trimmedName = fullName.trim();
    const nextFieldErrors = {};
    if (!trimmedName) nextFieldErrors.fullName = 'Enter your full name.';
    else if (trimmedName.length > 120) {
      nextFieldErrors.fullName = 'Your full name must be 120 characters or fewer.';
    }
    setFieldErrors(nextFieldErrors);
    if (Object.keys(nextFieldErrors).length) return;
    if (!user) {
      setError('Sign in again to complete your instructor profile.');
      return;
    }

    setIsSubmitting(true);
    try {
      const profile = await completeInstructorProfile(await user.getIdToken(), {
        fullName: trimmedName
      });
      setProfile(normalizeInstructorProfile(profile, user));
      navigateToPage('dashboard.html');
    } catch (requestError) {
      setError(requestError instanceof Error
        ? requestError.message
        : 'Unable to save your instructor profile. Please try again.');
    } finally {
      setIsSubmitting(false);
    }
  }

  if (isChecking) {
    return (
      <div className="auth-page">
        <main className="auth-card" role="status" aria-live="polite">
          <section className="auth-form">
            <div className="brand"><img className="brand-logo" src={logoUrl} alt="" /><div><strong>Attendo</strong><small>Academic Monitor</small></div></div>
            <p className="muted">Checking your instructor profile...</p>
          </section>
        </main>
      </div>
    );
  }

  if (!user) {
    return (
      <div className="auth-page">
        <main className="auth-card">
          <section className="auth-form">
            <div className="brand"><img className="brand-logo" src={logoUrl} alt="" /><div><strong>Attendo</strong><small>Academic Monitor</small></div></div>
            <p className="form-note is-error" role="alert">Sign in to review your instructor information.</p>
            <a className="btn btn-primary" href="index.html">Return to Login</a>
          </section>
        </main>
      </div>
    );
  }

  return (
    <div className="auth-page">
      <a className="skip-link" href="#auth-main">Skip to review form</a>
      <main className="auth-card" id="auth-main" tabIndex="-1">
        <section className="auth-form">
          <div className="brand"><img className="brand-logo" src={logoUrl} alt="" /><div><strong>Attendo</strong><small>Academic Monitor</small></div></div>
          <p className="eyebrow">INSTRUCTOR PORTAL</p>
          <h1>Review Information</h1>
          <p className="muted">Confirm your details to finish setting up your instructor account.</p>
          <form className="form-stack" onSubmit={submit} noValidate>
            <div className="floating-field-group">
              <div className="floating-field">
                <input
                  id="review-full-name"
                  type="text"
                  autoComplete="name"
                  placeholder=" "
                  value={fullName}
                  onChange={event => {
                    setFullName(event.target.value);
                    setFieldErrors(fields => ({ ...fields, fullName: '' }));
                  }}
                  required
                  aria-describedby={fieldErrors.fullName ? 'review-full-name-error' : undefined}
                  aria-invalid={fieldErrors.fullName ? 'true' : undefined}
                />
                <label htmlFor="review-full-name">Full name</label>
              </div>
              {fieldErrors.fullName && <p className="field-error" id="review-full-name-error" role="alert">{fieldErrors.fullName}</p>}
            </div>
            <div className="floating-field-group">
              <div className="floating-field">
                <input id="review-email" type="email" value={user.email || ''} readOnly aria-readonly="true" />
                <label htmlFor="review-email">Email address</label>
              </div>
            </div>
            <button className="btn btn-primary" type="submit" disabled={isSubmitting}>
              {isSubmitting ? 'Saving...' : 'Continue'}
            </button>
            {error && <p className="form-note is-error" role="alert" aria-live="polite">{error}</p>}
          </form>
        </section>
        <aside className="auth-art">
          <div className="art-orbit" /><div className="art-orbit orbit-two" />
          <div className="art-content"><span className="art-icon">✓</span><h2>Attendance, organized.</h2><p>Manage class sections, start attendance sessions, and review saved records in one place.</p></div>
        </aside>
      </main>
    </div>
  );
}
