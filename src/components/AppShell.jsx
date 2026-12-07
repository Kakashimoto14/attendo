import React, { createContext, useContext, useEffect, useState } from 'react';
import { Icon } from './Icon.jsx';
import { auth } from '../../assets/js/firebase.js';
import logoUrl from '../../assets/images/attendo-logo.png';

export const InstructorProfileContext = createContext({
  profile: null,
  setProfile: () => {},
  navigateToPage: null
});

export function normalizeInstructorProfile(profile, user) {
  return {
    uid: user.uid,
    role: profile?.role || '',
    fullName: profile?.fullName || user.displayName || '',
    email: profile?.email || user.email || '',
    photoURL: profile?.photoURL || user.photoURL || null
  };
}

export function ProfileAvatar({ name, photoURL, className }) {
  if (photoURL) {
    return (
      <img
        className={className}
        src={photoURL}
        alt=""
        aria-hidden="true"
        style={{ objectFit: 'cover' }}
      />
    );
  }

  const nameParts = name.trim().split(/\s+/).filter(Boolean);
  const initials = nameParts.length > 1
    ? `${nameParts[0][0]}${nameParts[nameParts.length - 1][0]}`
    : nameParts[0]?.slice(0, 2) || 'I';

  return <span className={className} aria-hidden="true">{initials.toUpperCase()}</span>;
}

const navigation = [
  { href: 'dashboard.html', key: 'dashboard', icon: 'classes', label: 'My Classes' },
  { href: 'archived.html', key: 'archived', icon: 'archiveBox', label: 'Archived Classes' },
  { href: 'attendance-log.html', key: 'attendance-log', icon: 'attendance', label: 'Attendance Log' },
  { href: 'settings.html', key: 'settings', icon: 'settings', label: 'Settings' }
];

export function AppShell({ activePage, children }) {
  const [mobileOpen, setMobileOpen] = useState(false);
  const { profile } = useContext(InstructorProfileContext);
  const user = auth.currentUser;
  const fullName = profile?.fullName || user?.displayName || 'Instructor';
  const email = profile?.email || user?.email || '';
  const photoURL = profile?.photoURL || user?.photoURL || null;
  useEffect(() => {
    if (!mobileOpen) return undefined;
    function closeOnEscape(event) {
      if (event.key === 'Escape') setMobileOpen(false);
    }
    window.addEventListener('keydown', closeOnEscape);
    return () => window.removeEventListener('keydown', closeOnEscape);
  }, [mobileOpen]);
  const today = new Intl.DateTimeFormat(undefined, {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    year: 'numeric'
  }).format(new Date());

  return (
    <div className="app-shell">
      <a className="skip-link" href="#main-content">Skip to main content</a>
      <aside className={`sidebar${mobileOpen ? ' mobile-open' : ''}`} id="sidebar">
        <a className="brand" href="dashboard.html">
          <img className="brand-logo" src={logoUrl} alt="" />
          <div><strong>Attendo</strong><small>Academic Monitor</small></div>
        </a>
        <p className="nav-label">WORKSPACE</p>
        <nav className="side-nav" aria-label="Main navigation">
          {navigation.map(item => (
            <a key={item.key} href={item.href} className={activePage === item.key ? 'active' : ''} aria-current={activePage === item.key ? 'page' : undefined} onClick={() => setMobileOpen(false)}>
              <span className="nav-icon"><Icon name={item.icon} size={18} /></span>
              <span>{item.label}</span>
            </a>
          ))}
        </nav>
        <div className="sidebar-bottom">
          <ProfileAvatar name={fullName} photoURL={photoURL} className="avatar" />
          <div><strong>{fullName}</strong><small>Instructor account</small></div>
        </div>
      </aside>
      <div className="main-column">
        <header className="topbar">
          <button className="menu-toggle" type="button" aria-label={mobileOpen ? 'Close navigation' : 'Open navigation'} aria-controls="sidebar" aria-expanded={mobileOpen} onClick={() => setMobileOpen(open => !open)}>☰</button>
          <div className="topbar-spacer" />
          <span className="top-date">{today}</span>
          <div className="profile-chip">
            <ProfileAvatar name={fullName} photoURL={photoURL} className="avatar" />
            <span>{fullName}</span>
          </div>
        </header>
        <main className="page-content" id="main-content" tabIndex="-1">{children}</main>
      </div>
    </div>
  );
}

export function PageHeading({ eyebrow, title, description, children }) {
  return (
    <div className="page-heading">
      <div><p className="eyebrow">{eyebrow}</p><h1>{title}</h1><p className="muted">{description}</p></div>
      {children}
    </div>
  );
}

export function Notice({ children }) {
  return children ? <p className="class-action-message" role="status" aria-live="polite">{children}</p> : null;
}

export function ErrorPanel({ children, onRetry }) {
  return children ? (
    <div className="error-panel" role="alert">
      <span>{children}</span>
      {onRetry && <button className="btn btn-outline" type="button" onClick={onRetry}>Try again</button>}
    </div>
  ) : null;
}

export function DialogCloseButton({ onClick, label = 'Close dialog' }) {
  return <button className="icon-button" type="button" aria-label={label} onClick={onClick}>✕</button>;
}
