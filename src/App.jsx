import '../assets/css/styles.css';
import '../assets/css/dashboard.css';
import '../assets/css/auth.css';
import './styles/app.css';
import './styles/polish.css';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { onAuthStateChanged } from 'firebase/auth';
import { auth } from '../assets/js/firebase.js';
import { requestInstructorProfile } from './services/api.js';
import { applySettings, readSettings } from './data/settings.js';
import {
  AppShell,
  InstructorProfileContext,
  normalizeInstructorProfile
} from './components/AppShell.jsx';
import { PageSkeleton } from './components/PageSkeleton.jsx';
import logoUrl from '../assets/images/attendo-logo.png';
import { AuthPage } from './pages/AuthPage.jsx';
import { DashboardPage } from './pages/DashboardPage.jsx';
import { ArchivedPage } from './pages/ArchivedPage.jsx';
import { ClassDetailPage } from './pages/ClassDetailPage.jsx';
import { AttendanceSheetPage } from './pages/AttendanceSheetPage.jsx';
import { AttendanceLogPage } from './pages/AttendanceLogPage.jsx';
import { SettingsPage } from './pages/SettingsPage.jsx';
import { ResetPasswordPage } from './pages/ResetPasswordPage.jsx';
import { VerifyEmailPage } from './pages/VerifyEmailPage.jsx';
import { ReviewInformationPage } from './pages/ReviewInformationPage.jsx';
import { PublicInvitationPage } from './pages/PublicInvitationPage.jsx';
import { StudentEmailVerifiedPage } from './pages/StudentEmailVerifiedPage.jsx';
import { getInvitationCodeFromPath, isInvitationPath } from './data/invitation.js';
import { verificationEmailKey } from './auth/verificationState.js';
import { DEMO_HOME, isDemoMode, isDemoPath } from './demo/demoMode.js';
import { DemoBar } from './demo/DemoBar.jsx';

const protectedPages = new Set([
  'dashboard.html',
  'archived.html',
  'class-detail.html',
  'attendance-sheet.html',
  'attendance-log.html',
  'settings.html'
]);

const pages = {
  'dashboard.html': DashboardPage,
  'archived.html': ArchivedPage,
  'class-detail.html': ClassDetailPage,
  'attendance-sheet.html': AttendanceSheetPage,
  'attendance-log.html': AttendanceLogPage,
  'settings.html': SettingsPage,
  'reset-password.html': ResetPasswordPage,
  'verify-email.html': VerifyEmailPage,
  'student-email-verified.html': StudentEmailVerifiedPage,
  'review-information.html': ReviewInformationPage
};

const pageTitles = {
  'index.html': 'Instructor Login',
  'dashboard.html': 'My Classes',
  'archived.html': 'Archived Classes',
  'class-detail.html': 'Class Details',
  'attendance-sheet.html': 'Live Attendance Sheet',
  'attendance-log.html': 'Attendance Log',
  'settings.html': 'Settings',
  'reset-password.html': 'Reset Password',
  'verify-email.html': 'Verify Your Email',
  'student-email-verified.html': 'Email Verified',
  'review-information.html': 'Review Information',
  'join.html': 'Class Invitation'
};

function getPageName(url) {
  return new URL(url).pathname.split('/').pop() || 'index.html';
}

export default function App() {
  const [currentUrl, setCurrentUrl] = useState(() => location.href);
  const [authCheck, setAuthCheck] = useState({ ready: false, requiresVerification: false, error: '' });
  const [authUserUid, setAuthUserUid] = useState(null);
  const [instructorProfile, setInstructorProfile] = useState(null);
  const [isProfileLoading, setIsProfileLoading] = useState(false);
  const [profileLoadError, setProfileLoadError] = useState('');
  const profileRequestsRef = useRef(new Map());
  const pathname = new URL(currentUrl).pathname;
  const isPublicInvitationPage = isInvitationPath(pathname);
  const invitationCode = getInvitationCodeFromPath(pathname);
  const pageName = isPublicInvitationPage ? 'join.html' : getPageName(currentUrl);
  const Page = pages[pageName] || AuthPage;
  const isProtectedPage = protectedPages.has(pageName);

  useEffect(() => {
    let checkId = 0;
    const unsubscribe = onAuthStateChanged(auth, async user => {
      const currentCheck = ++checkId;
      if (!user) {
        profileRequestsRef.current.clear();
        setAuthUserUid(null);
        setInstructorProfile(null);
        setProfileLoadError('');
        setIsProfileLoading(false);
        setAuthCheck({ ready: true, requiresVerification: false, error: '' });
        return;
      }

      try {
        await user.reload();
        if (currentCheck !== checkId) return;

        setAuthUserUid(user.uid);
        const requiresVerification = !user.emailVerified;
        if (requiresVerification) {
          setInstructorProfile(null);
          setProfileLoadError('');
          setIsProfileLoading(false);
        } else {
          setInstructorProfile(profile => (
            profile && profile.uid !== user.uid ? null : profile
          ));
        }
        if (requiresVerification && user.email) {
          sessionStorage.setItem(verificationEmailKey, user.email);
        }
        setAuthCheck({ ready: true, requiresVerification, error: '' });
      } catch (error) {
        if (currentCheck !== checkId) return;
        console.error('Unable to verify the current account status.', error);
        setAuthCheck({
          ready: true,
          requiresVerification: false,
          error: 'Unable to verify your account status. Please try again or return to login.'
        });
      }
    }, error => {
      console.error('Unable to load the current Firebase user.', error);
      setAuthCheck({
        ready: true,
        requiresVerification: false,
        error: 'Unable to verify your account status. Please try again or return to login.'
      });
    });

    return () => {
      checkId += 1;
      unsubscribe();
    };
  }, []);

  useEffect(() => {
    if (
      !isProtectedPage
      || !authCheck.ready
      || authCheck.error
      || authCheck.requiresVerification
    ) {
      return undefined;
    }

    const user = auth.currentUser;
    if (!user) return undefined;
    if (instructorProfile?.uid === user.uid && instructorProfile.role === 'instructor') {
      setProfileLoadError('');
      setIsProfileLoading(false);
      return undefined;
    }
    if (authUserUid !== user.uid) return undefined;

    let active = true;
    setProfileLoadError('');
    setIsProfileLoading(true);

    let request = profileRequestsRef.current.get(user.uid);
    if (!request) {
      request = Promise.resolve()
        .then(() => user.getIdToken())
        .then(requestInstructorProfile)
        .then(profile => profile && normalizeInstructorProfile(profile, user));
      profileRequestsRef.current.set(user.uid, request);
    }

    request
      .then(profile => {
        if (!active || auth.currentUser?.uid !== user.uid) return;
        if (!profile) {
          navigateToPage('review-information.html');
          return;
        }
        setInstructorProfile(profile);
        setProfileLoadError('');
      })
      .catch(error => {
        if (profileRequestsRef.current.get(user.uid) === request) {
          profileRequestsRef.current.delete(user.uid);
        }
        if (!active || auth.currentUser?.uid !== user.uid) return;
        setInstructorProfile(null);
        setProfileLoadError(
          error instanceof Error
            ? error.message
            : 'Unable to load your instructor profile. Please try again.'
        );
      })
      .finally(() => {
        if (active && auth.currentUser?.uid === user.uid) {
          setIsProfileLoading(false);
        }
      });

    return () => {
      active = false;
    };
  }, [
    isProtectedPage,
    authUserUid,
    authCheck.ready,
    authCheck.error,
    authCheck.requiresVerification,
    instructorProfile
  ]);

  const navigateToPage = useCallback(path => {
    const destination = new URL(path, window.location.href);
    if (destination.origin !== window.location.origin) return;
    if (destination.href === window.location.href) return;
    if (isDemoPath(destination.pathname) !== isDemoMode) {
      window.location.assign(destination.href);
      return;
    }
    window.history.pushState(null, '', destination.href);
    setCurrentUrl(destination.href);
    window.scrollTo(0, 0);
  }, []);

  useEffect(() => {
    if (isDemoMode) {
      // Signing out of the demo returns to the front page; other pages open the demo home.
      if (!isProtectedPage) window.location.replace(pageName === 'index.html' && location.pathname.endsWith('index.html') ? '/' : DEMO_HOME);
      return;
    }
    if ((!isProtectedPage && pageName !== 'review-information.html') || !authCheck.ready) return;
    if (!auth.currentUser) {
      window.location.replace('index.html');
    } else if (authCheck.requiresVerification) {
      window.location.replace('verify-email.html');
    }
  }, [authCheck, isProtectedPage, pageName]);

  useEffect(() => {
    document.title = `${pageTitles[pageName] || 'Instructor Login'} | Attendo`;
  }, [pageName]);

  useEffect(() => {
    function handleClick(event) {
      if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      if (!(event.target instanceof Element)) return;

      const link = event.target.closest('a[href]');
      if (!link || link.hasAttribute('download') || (link.target && link.target !== '_self')) return;

      const destination = new URL(link.href, location.href);
      if (destination.origin !== location.origin || !destination.pathname.endsWith('.html')) return;
      if (isDemoPath(destination.pathname) !== isDemoMode) return;
      if (destination.pathname === '/student.html') return;
      if (link.closest('.side-nav a[aria-current="page"]')
        && destination.pathname === location.pathname) {
        event.preventDefault();
        return;
      }
      if (destination.pathname === location.pathname
        && destination.search === location.search
        && destination.hash) return;
      if (destination.href === location.href) return;

      event.preventDefault();
      window.history.pushState(null, '', destination.href);
      setCurrentUrl(location.href);
      window.scrollTo(0, 0);
    }

    function handlePopState() {
      flushSync(() => setCurrentUrl(window.location.href));
    }

    document.addEventListener('click', handleClick);
    window.addEventListener('popstate', handlePopState);
    return () => {
      document.removeEventListener('click', handleClick);
      window.removeEventListener('popstate', handlePopState);
    };
  }, []);

  useEffect(() => {
    const { settings } = readSettings();
    return applySettings(settings);
  }, []);

  const profileNeedsLoading = Boolean(
    isProtectedPage
    && authCheck.ready
    && !authCheck.error
    && !authCheck.requiresVerification
    && auth.currentUser
    && (
      instructorProfile?.uid !== auth.currentUser.uid
      || instructorProfile?.role !== 'instructor'
    )
    && !profileLoadError
  );

  const isRedirectingUnauthenticatedUser = Boolean(
    isProtectedPage
    && authCheck.ready
    && !authCheck.error
    && !auth.currentUser
  );
  const isCheckingRouteAccess = Boolean(
    (isProtectedPage || pageName === 'review-information.html')
    && (!authCheck.ready || isRedirectingUnauthenticatedUser)
  );
  const isLoadingAuthenticatedPage = Boolean(
    isProtectedPage
    && authCheck.ready
    && !authCheck.error
    && !authCheck.requiresVerification
    && auth.currentUser
    && (isProfileLoading || profileNeedsLoading)
  );

  if (isDemoMode && !isProtectedPage) return null;

  if (isCheckingRouteAccess || isLoadingAuthenticatedPage) {
    if (isLoadingAuthenticatedPage) {
      const activePage = pageName === 'archived.html' ? 'archived'
        : pageName === 'attendance-log.html' ? 'attendance-log'
          : pageName === 'settings.html' ? 'settings' : 'dashboard';
      return (
        <InstructorProfileContext.Provider value={{ profile: instructorProfile, setProfile: setInstructorProfile, navigateToPage }}>
          <AppShell activePage={activePage}>
            <PageSkeleton page={pageName} />
          </AppShell>
        </InstructorProfileContext.Provider>
      );
    }
    return (
      <div className="auth-page">
        <main className="auth-card" role="status" aria-live="polite">
          <section className="auth-form">
            <div className="brand"><img className="brand-logo" src={logoUrl} alt="" /><div><strong>Attendo</strong><small>Academic Monitor</small></div></div>
            <p className="muted">
              {isRedirectingUnauthenticatedUser
                ? 'Returning to sign in...'
                : 'Checking your account...'}
            </p>
          </section>
        </main>
      </div>
    );
  }

  if ((isProtectedPage || pageName === 'review-information.html') && (authCheck.error || (isProtectedPage && profileLoadError))) {
    return (
      <div className="auth-page">
        <main className="auth-card">
          <section className="auth-form">
            <div className="brand"><img className="brand-logo" src={logoUrl} alt="" /><div><strong>Attendo</strong><small>Academic Monitor</small></div></div>
            <p className="form-note is-error" role="alert">{authCheck.error || profileLoadError}</p>
            <a className="btn btn-primary" href="index.html">Return to Login</a>
          </section>
        </main>
      </div>
    );
  }

  if ((isProtectedPage || pageName === 'review-information.html') && authCheck.requiresVerification) {
    return (
      <div className="auth-page">
        <main className="auth-card" role="status" aria-live="polite">
          <section className="auth-form">
            <div className="brand"><img className="brand-logo" src={logoUrl} alt="" /><div><strong>Attendo</strong><small>Academic Monitor</small></div></div>
            <p className="muted">Opening email verification...</p>
          </section>
        </main>
      </div>
    );
  }

  return (
    <InstructorProfileContext.Provider
      value={{
        profile: instructorProfile,
        setProfile: setInstructorProfile,
        navigateToPage
      }}
    >
      {isDemoMode && <DemoBar />}
      {isPublicInvitationPage ? <PublicInvitationPage code={invitationCode} /> : <Page />}
    </InstructorProfileContext.Provider>
  );
}
