import React, { useContext, useEffect, useState } from 'react';
import {
  EmailAuthProvider,
  GoogleAuthProvider,
  reauthenticateWithCredential,
  reauthenticateWithPopup,
  signOut
} from 'firebase/auth';
import {
  AppShell,
  InstructorProfileContext,
  PageHeading,
  ProfileAvatar
} from '../components/AppShell.jsx';
import { applySettings, readSettings, SETTINGS_KEY } from '../data/settings.js';
import { auth } from '../../assets/js/firebase.js';
import { isDemoMode } from '../demo/demoMode.js';
import { ModalDialog } from '../components/ModalDialog.jsx';
import {
  deleteAccount as deleteAccountRequest,
  updateInstructorProfile
} from '../services/api.js';

export function SettingsPage() {
  const { profile, setProfile } = useContext(InstructorProfileContext);
  const user = auth.currentUser;
  const [initial] = useState(readSettings);
  const [settings, setSettings] = useState(initial.settings);
  const [error, setError] = useState(initial.error);
  const [accountError, setAccountError] = useState('');
  const [displayName, setDisplayName] = useState(
    () => profile?.fullName || user?.displayName || ''
  );
  const [profileError, setProfileError] = useState('');
  const [profileMessage, setProfileMessage] = useState('');
  const [isSavingProfile, setIsSavingProfile] = useState(false);
  const [isSigningOut, setIsSigningOut] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deletePassword, setDeletePassword] = useState('');
  const [deleteError, setDeleteError] = useState('');
  const [isDeleting, setIsDeleting] = useState(false);
  const hasEmailPasswordProvider = user?.providerData.some(
    provider => provider.providerId === EmailAuthProvider.PROVIDER_ID
  ) ?? false;
  const fullName = profile?.fullName || user?.displayName || 'Instructor';
  const email = profile?.email || user?.email || '';
  const photoURL = profile?.photoURL || user?.photoURL || null;

  useEffect(() => {
    setDisplayName(profile?.fullName || user?.displayName || '');
  }, [profile?.fullName, user?.displayName, user?.uid]);

  useEffect(() => {
    const cleanupTheme = applySettings(settings);

    try {
      localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
      setError('');
    } catch (saveError) {
      console.error('Unable to save settings.', saveError);
      setError('Settings could not be saved. Check browser storage settings.');
    }

    return cleanupTheme;
  }, [settings]);

  function updateSetting(field, value) {
    setSettings(current => ({ ...current, [field]: value }));
  }

  async function handleSaveProfile(event) {
    event.preventDefault();
    if (isSavingProfile) return;
    const fullName = displayName.trim();
    setProfileError('');
    setProfileMessage('');
    if (!fullName) {
      setProfileError('Display name cannot be empty.');
      return;
    }
    if (!user) {
      setProfileError('Your sign-in session is unavailable. Sign in again and try again.');
      return;
    }

    setIsSavingProfile(true);
    try {
      const savedProfile = await updateInstructorProfile(
        await user.getIdToken(),
        fullName
      );
      setProfile(current => ({ ...current, ...savedProfile }));
      setDisplayName(savedProfile.fullName);
      setProfileMessage('Display name updated successfully.');
      try {
        await user.reload();
      } catch (reloadError) {
        console.warn('Unable to refresh the Firebase user profile.', reloadError);
      }
    } catch (saveError) {
      console.error('Unable to update the instructor display name.', saveError);
      setProfileError(saveError instanceof Error
        ? saveError.message
        : 'Display name could not be saved. Please try again.');
    } finally {
      setIsSavingProfile(false);
    }
  }

  async function handleSignOut() {
    setAccountError('');
    setIsSigningOut(true);
    try {
      await signOut(auth);
      window.location.assign('index.html');
    } catch (signOutError) {
      console.error('Unable to sign out.', signOutError);
      setAccountError('Unable to sign out. Please try again.');
      setIsSigningOut(false);
    }
  }

  async function handleDeleteAccount(event) {
    event.preventDefault();
    const currentUser = auth.currentUser;
    if (!currentUser || isDeleting) return;
    setDeleteError('');
    setIsDeleting(true);
    try {
      const providers = currentUser.providerData.map(provider => provider.providerId);
      if (providers.includes(EmailAuthProvider.PROVIDER_ID)) {
        if (!deletePassword) throw new Error('Enter your password to confirm your identity.');
        await reauthenticateWithCredential(
          currentUser,
          EmailAuthProvider.credential(currentUser.email || '', deletePassword)
        );
      } else if (providers.includes(GoogleAuthProvider.PROVIDER_ID)) {
        await reauthenticateWithPopup(currentUser, new GoogleAuthProvider());
      } else {
        throw new Error('This sign-in method cannot reauthenticate for account deletion. Contact support.');
      }
      await deleteAccountRequest(currentUser);
      try {
        await signOut(auth);
      } catch {
        // The backend has deleted the account; still leave the protected page.
      }
      window.location.assign('index.html');
    } catch (deleteFailure) {
      setDeleteError(deleteFailure instanceof Error
        ? deleteFailure.message
        : 'Account deletion could not be completed. You can safely try again.');
    } finally {
      setIsDeleting(false);
    }
  }

  return (
    <AppShell activePage="settings">
      <PageHeading eyebrow="PREFERENCES" title="Settings" description="Manage your instructor account and interface preferences." />
      {error && <p className="settings-error" role="alert">{error}</p>}
      <div className="settings-content">
        <section className="panel settings-panel settings-section" id="appearance">
            <div className="settings-section-heading">
              <h2>Appearance</h2>
              <p className="muted">Choose how Attendo is displayed.</p>
            </div>
            <div className="settings-fields">
              <label>Theme
                <select value={settings.theme} onChange={event => updateSetting('theme', event.target.value)}>
                  <option>Light mode</option><option>Dark mode</option><option>System default</option>
                </select>
              </label>
              <label>Font size
                <select value={settings.fontSize} onChange={event => updateSetting('fontSize', event.target.value)}>
                  <option>Small</option><option>Medium</option><option>Large</option>
                </select>
              </label>
            </div>
        </section>
        <section className="panel settings-panel settings-section account-settings" id="account">
            <div className="settings-section-heading">
              <h2>Account Management</h2>
              <p className="muted">Manage your instructor profile and account.</p>
            </div>
            <div className="account-profile">
              <ProfileAvatar
                name={fullName}
                photoURL={photoURL}
                className="account-avatar"
              />
              <div className="account-profile-details">
                <strong>{fullName}</strong>
                <p className="muted">{email}</p>
              </div>
            </div>
            <form className="account-profile-form" onSubmit={handleSaveProfile}>
              <label className="account-name-field" htmlFor="instructor-display-name">Display name
                <input
                  id="instructor-display-name"
                  type="text"
                  value={displayName}
                  onChange={event => {
                    setDisplayName(event.target.value);
                    setProfileError('');
                    setProfileMessage('');
                  }}
                  maxLength={120}
                  autoComplete="name"
                  required
                  disabled={isSavingProfile}
                  aria-invalid={Boolean(profileError)}
                  aria-describedby={profileError ? 'display-name-error' : undefined}
                />
              </label>
              {profileError && <p className="settings-error" id="display-name-error" role="alert">{profileError}</p>}
              {profileMessage && <p className="settings-success" role="status" aria-live="polite">{profileMessage}</p>}
              <div className="account-actions">
                <button className="btn btn-primary account-action-save" type="submit" disabled={isSavingProfile} aria-busy={isSavingProfile}>
                  {isSavingProfile ? 'Saving...' : 'Save changes'}
                </button>
              </div>
            </form>
            <p className="account-unavailable" role="status">{profile?.role === 'instructor'
              ? 'Deleting your account also permanently deletes every class you own and its enrollments, attendance sessions, and records.'
              : 'Deleting your account removes your profile and class enrollments. Historical attendance records are retained with your name and student number.'}</p>
            {accountError && <p className="settings-error" role="alert">{accountError}</p>}
            <div className="account-actions">
              <button className="btn btn-outline account-action-signout" type="button" onClick={handleSignOut} disabled={isSigningOut} aria-busy={isSigningOut}>{isSigningOut ? 'Signing out...' : 'Sign out'}</button>
              <button className="btn btn-danger account-action-delete" type="button" onClick={() => { setDeleteError(''); setDeletePassword(''); setDeleteOpen(true); }} disabled={isDeleting || isDemoMode} title={isDemoMode ? 'Turned off in the demo' : undefined}>Delete account</button>
            </div>
        </section>
      </div>
      <ModalDialog open={deleteOpen} onClose={() => !isDeleting && setDeleteOpen(false)} className="dialog delete-account-dialog" labelledBy="delete-account-title" describedBy={hasEmailPasswordProvider ? 'delete-account-description' : undefined}>
        <form className="dialog-form" onSubmit={handleDeleteAccount}>
          <div className="dialog-head"><div><h2 id="delete-account-title">Delete your account?</h2>{hasEmailPasswordProvider && <p className="muted" id="delete-account-description">Please enter your password.</p>}</div></div>
          {hasEmailPasswordProvider && <label>Password<input type="password" autoComplete="current-password" value={deletePassword} onChange={event => setDeletePassword(event.target.value)} required disabled={isDeleting} /></label>}
          {deleteError && <p className="form-error" role="alert">{deleteError}</p>}
          <div className="dialog-actions"><button className="btn btn-outline" type="button" onClick={() => setDeleteOpen(false)} disabled={isDeleting}>Cancel</button><button className="btn btn-danger" type="submit" disabled={isDeleting} aria-busy={isDeleting}>{isDeleting ? 'Deleting account...' : 'Delete account'}</button></div>
        </form>
      </ModalDialog>
    </AppShell>
  );
}
