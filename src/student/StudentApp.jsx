import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  GoogleAuthProvider,
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updateProfile
} from 'firebase/auth';
import { doc, getDoc, runTransaction, serverTimestamp } from 'firebase/firestore';
import { auth, db } from '../../assets/js/firebase.js';
import logoUrl from '../../assets/images/attendo-logo.png';
import { PasswordField } from '../components/PasswordField.jsx';
import { passwordQualityRules, passwordRules } from '../auth/passwordValidation.js';
import { QrScanner } from './QrScanner.jsx';
import { studentApi } from './studentApi.js';
import {
  describeSchedule,
  extractClassCode,
  isAttendanceToken,
  normalizeFullName,
  summarizeAttendance,
  validateStudentProfile,
  yearLevels
} from './studentValidation.js';

const pendingJoinKey = 'attendo.student.pendingJoinCode';

// Set while sign-up creates the Firestore profile, so the auth listener does not
// briefly treat the new account as one without a profile.
let pendingSignup = null;

function authErrorMessage(error, action) {
  switch (error?.code) {
    case 'auth/email-already-in-use':
      return 'An account already exists for this email address. Sign in instead.';
    case 'auth/invalid-email':
      return 'Enter a valid email address.';
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
      return 'The email address or password is incorrect.';
    case 'auth/weak-password':
      return 'Choose a stronger password and try again.';
    case 'auth/operation-not-allowed':
      return 'This sign-in method is not enabled. Contact your instructor.';
    case 'auth/too-many-requests':
      return 'Too many attempts. Wait a little while and try again.';
    case 'auth/network-request-failed':
      return 'Unable to connect. Check your internet connection and try again.';
    case 'auth/popup-blocked':
      return 'Your browser blocked the Google sign-in window. Allow pop-ups and try again.';
    case 'auth/popup-closed-by-user':
    case 'auth/cancelled-popup-request':
      return 'Google sign-in was cancelled.';
    case 'auth/unauthorized-domain':
      return 'This website is not authorized for sign-in yet. Contact your instructor.';
    case 'permission-denied':
      return 'Your student profile could not be saved. Check your student number and try again.';
    default:
      return `Unable to ${action}. Please try again.`;
  }
}

function verificationSettings() {
  return { url: new URL('/student.html', window.location.origin).toString(), handleCodeInApp: false };
}

async function sendVerification(user) {
  try {
    await sendEmailVerification(user, verificationSettings());
  } catch (error) {
    // A domain that is not yet authorized for continue URLs still gets a plain link.
    if (error?.code === 'auth/unauthorized-continue-uri' || error?.code === 'auth/invalid-continue-uri') {
      await sendEmailVerification(user);
      return;
    }
    throw error;
  }
}

async function loadProfile(uid) {
  const snapshot = await getDoc(doc(db, 'users', uid));
  return snapshot.exists() ? snapshot.data() : null;
}

// Creates users/{uid} exactly once, as allowed by firestore.rules (role "student",
// student number XX-XXXXX). Later edits go through PUT /student/profile.
async function createStudentProfile(user, fields) {
  const reference = doc(db, 'users', user.uid);
  const profile = {
    fullName: normalizeFullName(fields.fullName),
    studentNumber: fields.studentNumber.trim(),
    course: fields.course.trim(),
    section: fields.section.trim(),
    yearLevel: fields.yearLevel,
    email: user.email || '',
    role: 'student',
    createdAt: serverTimestamp()
  };
  const created = await runTransaction(db, async transaction => {
    const existing = await transaction.get(reference);
    if (existing.exists()) return false;
    transaction.set(reference, profile);
    return true;
  });
  if (!created) throw new Error('A profile already exists for this account.');
  return profile;
}

function readHashRoute() {
  const parts = window.location.hash.replace(/^#\/?/, '').split('/').filter(Boolean).map(part => {
    try {
      return decodeURIComponent(part);
    } catch {
      return '';
    }
  });
  if (parts[0] === 'class' && parts[1]) return { name: parts[2] === 'scan' ? 'scan' : 'class', classId: parts[1] };
  if (parts[0] === 'profile') return { name: 'profile' };
  if (parts[0] === 'join') return { name: 'join' };
  return { name: 'home' };
}

function goTo(hash) {
  if (window.location.hash !== hash) window.location.hash = hash;
}

function Brand() {
  return (
    <div className="brand">
      <img className="brand-logo" src={logoUrl} alt="" />
      <div><strong>Attendo</strong><small>Student</small></div>
    </div>
  );
}

function Field({ id, label, error, children }) {
  return (
    <div className="floating-field-group">
      <div className="floating-field">
        {children}
        <label htmlFor={id}>{label}</label>
      </div>
      {error && <p className="field-error" id={`${id}-error`} role="alert">{error}</p>}
    </div>
  );
}

function ProfileFields({ values, errors, onChange, idPrefix }) {
  const input = (name, label, props = {}) => (
    <Field id={`${idPrefix}-${name}`} label={label} error={errors[name]}>
      <input
        id={`${idPrefix}-${name}`}
        placeholder=" "
        value={values[name]}
        onChange={event => onChange(name, event.target.value)}
        aria-invalid={errors[name] ? 'true' : undefined}
        aria-describedby={errors[name] ? `${idPrefix}-${name}-error` : undefined}
        required
        {...props}
      />
    </Field>
  );
  return (
    <>
      {input('fullName', 'Full name', { autoComplete: 'name', maxLength: 120 })}
      {input('studentNumber', 'Student number (e.g. 24-00001)', { inputMode: 'numeric', maxLength: 8, pattern: '\\d{2}-\\d{5}' })}
      {input('course', 'Course / program', { maxLength: 120 })}
      <div className="student-field-row">
        {input('section', 'Section', { maxLength: 80 })}
        <Field id={`${idPrefix}-yearLevel`} label="Year level" error={errors.yearLevel}>
          <select
            id={`${idPrefix}-yearLevel`}
            value={values.yearLevel}
            onChange={event => onChange('yearLevel', event.target.value)}
            aria-invalid={errors.yearLevel ? 'true' : undefined}
            required
          >
            <option value="" disabled>Select</option>
            {yearLevels.map(level => <option key={level} value={level}>{level}</option>)}
          </select>
        </Field>
      </div>
    </>
  );
}

const emptyProfile = { fullName: '', studentNumber: '', course: '', section: '', yearLevel: '' };

function AuthScreen({ onSignedIn }) {
  const [mode, setMode] = useState('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [profile, setProfile] = useState(emptyProfile);
  const [errors, setErrors] = useState({});
  const [message, setMessage] = useState(null);
  const [busy, setBusy] = useState(false);

  const checks = passwordRules.map(rule => rule.check(password));
  const strongPassword = checks.every(Boolean) && passwordQualityRules.every(rule => rule(password));

  function switchMode(next) {
    setMode(next);
    setErrors({});
    setMessage(null);
  }

  async function submit(event) {
    event.preventDefault();
    setMessage(null);
    const normalizedEmail = email.trim();
    const emailError = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail) ? null : 'Enter a valid email address.';
    if (emailError && mode !== 'signup') {
      setErrors({ email: emailError });
      return;
    }
    if (mode === 'recovery') {
      setBusy(true);
      try {
        await sendPasswordResetEmail(auth, normalizedEmail, verificationSettings());
      } catch (error) {
        if (error?.code !== 'auth/user-not-found') {
          setMessage({ type: 'error', text: authErrorMessage(error, 'send recovery instructions') });
          setBusy(false);
          return;
        }
      }
      setMessage({ type: 'success', text: 'If an account exists for this address, recovery instructions will be sent.' });
      setBusy(false);
      return;
    }
    if (mode === 'signup') {
      const nextErrors = validateStudentProfile(profile);
      if (emailError) nextErrors.email = emailError;
      if (!strongPassword) {
        nextErrors.password = 'Use at least 12 characters with uppercase and lowercase letters, a number, and a symbol. Avoid common words and patterns.';
      }
      if (password !== confirmPassword) nextErrors.confirmPassword = 'Your passwords do not match.';
      setErrors(nextErrors);
      if (Object.keys(nextErrors).length) return;
    } else {
      setErrors({});
    }

    setBusy(true);
    try {
      if (mode === 'signup') {
        let finishSignup;
        pendingSignup = new Promise(resolve => { finishSignup = resolve; });
        try {
          const credential = await createUserWithEmailAndPassword(auth, normalizedEmail, password);
          await updateProfile(credential.user, { displayName: normalizeFullName(profile.fullName) });
          // If this fails, the account opens on the profile form so the student can retry.
          await createStudentProfile(credential.user, profile).catch(() => {});
          await sendVerification(credential.user).catch(() => {
            // The verification screen offers a resend button.
          });
        } finally {
          pendingSignup = null;
          finishSignup();
        }
      } else {
        await signInWithEmailAndPassword(auth, normalizedEmail, password);
      }
      onSignedIn();
    } catch (error) {
      setMessage({ type: 'error', text: authErrorMessage(error, mode === 'signup' ? 'create your account' : 'sign in') });
    } finally {
      setBusy(false);
    }
  }

  async function signInWithGoogle() {
    setMessage(null);
    setBusy(true);
    try {
      await signInWithPopup(auth, new GoogleAuthProvider());
      onSignedIn();
    } catch (error) {
      setMessage({ type: 'error', text: authErrorMessage(error, 'sign in with Google') });
    } finally {
      setBusy(false);
    }
  }

  const title = mode === 'signup' ? 'Create your student account' : mode === 'recovery' ? 'Reset your password' : 'Student sign in';
  const subtitle = mode === 'signup'
    ? 'Register once, then join your classes and check in by scanning your instructor’s QR code.'
    : mode === 'recovery'
      ? 'Enter your email address and we’ll send recovery instructions.'
      : 'Sign in to view your classes and record your attendance.';

  return (
    <div className="auth-page">
      <a className="skip-link" href="#student-auth">Skip to form</a>
      <main className="auth-card student-auth-card" id="student-auth" tabIndex="-1">
        <section className="auth-form">
          <Brand />
          <p className="eyebrow">STUDENT PORTAL</p>
          <h1>{title}</h1>
          <p className="muted">{subtitle}</p>
          <form className="form-stack" onSubmit={submit} noValidate>
            {mode === 'signup' && (
              <ProfileFields
                idPrefix="signup"
                values={profile}
                errors={errors}
                onChange={(name, value) => {
                  setProfile(current => ({ ...current, [name]: value }));
                  setErrors(current => ({ ...current, [name]: undefined }));
                }}
              />
            )}
            <Field id="student-email" label="Email address" error={errors.email}>
              <input
                id="student-email"
                type="email"
                autoComplete={mode === 'signup' ? 'email' : 'username'}
                placeholder=" "
                value={email}
                onChange={event => { setEmail(event.target.value); setErrors(current => ({ ...current, email: undefined })); }}
                aria-invalid={errors.email ? 'true' : undefined}
                required
              />
            </Field>
            {mode !== 'recovery' && (
              <PasswordField
                id="student-password"
                label="Password"
                value={password}
                onChange={event => { setPassword(event.target.value); setErrors(current => ({ ...current, password: undefined })); }}
                visible={showPassword}
                onToggle={() => setShowPassword(value => !value)}
                autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
                description={mode === 'signup' ? 'student-password-guidance' : undefined}
                error={errors.password}
              />
            )}
            {mode === 'signup' && (
              <>
                <p className="password-requirements" id="student-password-guidance">
                  At least 12 characters, with uppercase and lowercase letters, a number, and a special symbol.
                </p>
                <PasswordField
                  id="student-confirm-password"
                  label="Confirm password"
                  value={confirmPassword}
                  onChange={event => { setConfirmPassword(event.target.value); setErrors(current => ({ ...current, confirmPassword: undefined })); }}
                  visible={showPassword}
                  onToggle={() => setShowPassword(value => !value)}
                  autoComplete="new-password"
                  error={errors.confirmPassword}
                />
              </>
            )}
            {mode === 'signin' && <p className="auth-forgot"><button type="button" onClick={() => switchMode('recovery')}>Forgot password?</button></p>}
            <button className="btn btn-primary" type="submit" disabled={busy}>
              {busy ? 'Please wait…' : mode === 'signup' ? 'Create account' : mode === 'recovery' ? 'Send instructions' : 'Sign in'}
            </button>
            {mode === 'signin' && (
              <>
                <div className="auth-divider"><span>or continue with</span></div>
                <button className="btn btn-google" type="button" onClick={signInWithGoogle} disabled={busy}>Sign in with Google</button>
              </>
            )}
            {message && <p className={`form-note is-${message.type}`} role={message.type === 'error' ? 'alert' : 'status'}>{message.text}</p>}
            <p className="auth-switch">
              {mode === 'signin'
                ? <><span>New to Attendo?</span> <button type="button" onClick={() => switchMode('signup')}>Create a student account</button></>
                : <button type="button" onClick={() => switchMode('signin')}>Back to sign in</button>}
            </p>
            <p className="auth-switch"><a href="/index.html">Instructor? Go to the instructor portal</a></p>
          </form>
        </section>
        <aside className="auth-art">
          <div className="art-orbit" /><div className="art-orbit orbit-two" />
          <div className="art-content">
            <span className="art-icon">✓</span>
            <h2>Check in with one scan.</h2>
            <p>Join your classes with a code, scan the QR code shown by your instructor, and track your attendance record.</p>
          </div>
        </aside>
      </main>
    </div>
  );
}

function CenteredCard({ children, labelledBy }) {
  return (
    <main className="public-invitation-page">
      <section className="public-invitation-card student-center-card" aria-labelledby={labelledBy}>
        <div className="brand public-invitation-brand"><img className="brand-logo" src={logoUrl} alt="" /><div><strong>Attendo</strong><small>Student</small></div></div>
        {children}
      </section>
    </main>
  );
}

function VerifyEmailScreen({ user, onVerified }) {
  const [message, setMessage] = useState(null);
  const [busy, setBusy] = useState(false);

  async function checkAgain() {
    setBusy(true);
    setMessage(null);
    try {
      await user.reload();
      if (auth.currentUser?.emailVerified) {
        await auth.currentUser.getIdToken(true);
        onVerified();
        return;
      }
      setMessage({ type: 'error', text: 'Your email is not verified yet. Open the link in the email we sent, then try again.' });
    } catch (error) {
      setMessage({ type: 'error', text: authErrorMessage(error, 'check your verification status') });
    } finally {
      setBusy(false);
    }
  }

  async function resend() {
    setBusy(true);
    setMessage(null);
    try {
      await sendVerification(user);
      setMessage({ type: 'success', text: 'A new verification email was sent. Check your inbox and spam folder.' });
    } catch (error) {
      setMessage({ type: 'error', text: authErrorMessage(error, 'send the verification email') });
    } finally {
      setBusy(false);
    }
  }

  return (
    <CenteredCard labelledBy="verify-title">
      <h1 id="verify-title">Verify your email</h1>
      <p>We sent a verification link to <strong>{user.email}</strong>. Open it, then return here.</p>
      <div className="student-actions">
        <button className="btn btn-primary" type="button" onClick={checkAgain} disabled={busy}>I’ve verified my email</button>
        <button className="btn btn-outline" type="button" onClick={resend} disabled={busy}>Resend email</button>
        <button className="btn btn-outline" type="button" onClick={() => signOut(auth)}>Sign out</button>
      </div>
      {message && <p className={`form-note is-${message.type}`} role={message.type === 'error' ? 'alert' : 'status'}>{message.text}</p>}
    </CenteredCard>
  );
}

function CompleteProfileScreen({ user, onCreated }) {
  const [values, setValues] = useState({ ...emptyProfile, fullName: user.displayName || '' });
  const [errors, setErrors] = useState({});
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(event) {
    event.preventDefault();
    const nextErrors = validateStudentProfile(values);
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length) return;
    setBusy(true);
    setMessage('');
    try {
      onCreated(await createStudentProfile(user, values));
    } catch (error) {
      setMessage(error?.code ? authErrorMessage(error, 'save your profile') : error.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <CenteredCard labelledBy="complete-title">
      <h1 id="complete-title">Complete your student profile</h1>
      <p className="muted">Your instructor sees these details on the attendance sheet.</p>
      <form className="form-stack" onSubmit={submit} noValidate>
        <ProfileFields
          idPrefix="complete"
          values={values}
          errors={errors}
          onChange={(name, value) => {
            setValues(current => ({ ...current, [name]: value }));
            setErrors(current => ({ ...current, [name]: undefined }));
          }}
        />
        <button className="btn btn-primary" type="submit" disabled={busy}>{busy ? 'Saving…' : 'Save profile'}</button>
        <button className="btn btn-outline" type="button" onClick={() => signOut(auth)}>Sign out</button>
        {message && <p className="form-note is-error" role="alert">{message}</p>}
      </form>
    </CenteredCard>
  );
}

function ClassCardLink({ item }) {
  return (
    <a className="student-class-card" href={`#/class/${encodeURIComponent(item.id)}`}>
      <span className={`student-class-color class-color-${item.color || 'blue'}`} aria-hidden="true" />
      <span className="student-class-body">
        <strong>{item.name}</strong>
        <span>{item.section}{item.room ? ` · Room ${item.room}` : ''}</span>
        <small>{describeSchedule(item.schedule)}</small>
        {item.instructor && <small>Instructor: {item.instructor}</small>}
      </span>
    </a>
  );
}

function JoinClassPanel({ initialCode = '', onJoined }) {
  const [code, setCode] = useState(initialCode);
  const [preview, setPreview] = useState(null);
  const [message, setMessage] = useState(null);
  const [busy, setBusy] = useState(false);
  const autoPreviewed = useRef(false);

  const runPreview = useCallback(async rawCode => {
    const normalized = extractClassCode(rawCode);
    setPreview(null);
    if (!normalized) {
      setMessage({ type: 'error', text: 'Enter the class code from your instructor, for example ABCD-2345, or paste the invitation link.' });
      return;
    }
    setBusy(true);
    setMessage(null);
    try {
      setPreview({ ...(await studentApi.previewClass(normalized)), code: normalized });
    } catch (error) {
      setMessage({ type: 'error', text: error.message });
    } finally {
      setBusy(false);
    }
  }, []);

  useEffect(() => {
    if (initialCode && !autoPreviewed.current) {
      autoPreviewed.current = true;
      runPreview(initialCode);
    }
  }, [initialCode, runPreview]);

  async function join() {
    setBusy(true);
    setMessage(null);
    try {
      await studentApi.joinClass(preview.code);
      sessionStorage.removeItem(pendingJoinKey);
      onJoined(preview);
    } catch (error) {
      setMessage({ type: 'error', text: error.status === 409 && /already/i.test(error.message) ? 'You are already enrolled in this class.' : error.message });
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="panel student-join" aria-labelledby="join-title">
      <h2 id="join-title">Join a class</h2>
      <p className="muted small">Ask your instructor for the class code or invitation link.</p>
      <form className="student-join-form" onSubmit={event => { event.preventDefault(); runPreview(code); }} noValidate>
        <label className="sr-only" htmlFor="join-code">Class code or invitation link</label>
        <input id="join-code" value={code} onChange={event => { setCode(event.target.value); setPreview(null); setMessage(null); }} placeholder="Class code, e.g. ABCD-2345" autoCapitalize="characters" autoComplete="off" />
        <button className="btn btn-outline" type="submit" disabled={busy}>Find class</button>
      </form>
      {preview && (
        <div className="student-join-preview" role="status">
          <p><strong>{preview.name}</strong> · {preview.section}</p>
          <p className="muted small">{describeSchedule(preview.schedule)}{preview.instructor ? ` · ${preview.instructor}` : ''}</p>
          <div className="student-actions">
            <button className="btn btn-primary" type="button" onClick={join} disabled={busy}>Join this class</button>
            <button className="btn btn-outline" type="button" onClick={() => setPreview(null)} disabled={busy}>Cancel</button>
          </div>
        </div>
      )}
      {message && <p className={`form-note is-${message.type}`} role={message.type === 'error' ? 'alert' : 'status'}>{message.text}</p>}
    </section>
  );
}

function HomeView({ classes, loadState, onReload, pendingJoinCode, onJoined, notice }) {
  return (
    <>
      <div className="page-heading">
        <div><p className="eyebrow">MY CLASSES</p><h1>Your classes</h1><p className="muted">Open a class to scan the attendance QR code or review your record.</p></div>
      </div>
      {notice && <p className="form-note is-success student-notice" role="status">{notice}</p>}
      <JoinClassPanel initialCode={pendingJoinCode} onJoined={onJoined} />
      {loadState.loading ? (
        <p className="muted" role="status">Loading your classes…</p>
      ) : loadState.error ? (
        <div className="panel" role="alert">
          <p>{loadState.error}</p>
          <button className="btn btn-outline" type="button" onClick={onReload}>Try again</button>
        </div>
      ) : classes.length === 0 ? (
        <div className="empty-state"><h2>No classes yet</h2><p>Join your first class with the code from your instructor.</p></div>
      ) : (
        <div className="student-class-list">{classes.map(item => <ClassCardLink key={item.id} item={item} />)}</div>
      )}
    </>
  );
}

function formatDateTime(value) {
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? '—'
    : date.toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
}

function ClassView({ item, onLeft }) {
  const [state, setState] = useState({ loading: true, error: '', records: [] });
  const [confirmLeave, setConfirmLeave] = useState(false);
  const [leaveError, setLeaveError] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => {
    setState(current => ({ ...current, loading: true, error: '' }));
    studentApi.attendanceRecords(item.id)
      .then(records => setState({ loading: false, error: '', records: Array.isArray(records) ? records : [] }))
      .catch(error => setState({ loading: false, error: error.message, records: [] }));
  }, [item.id]);

  useEffect(load, [load]);

  async function leave() {
    setBusy(true);
    setLeaveError('');
    try {
      await studentApi.leaveClass(item.id);
      onLeft(item);
    } catch (error) {
      setLeaveError(error.message);
      setBusy(false);
    }
  }

  const summary = summarizeAttendance(state.records);
  return (
    <>
      <p className="back-row"><a className="text-link" href="#/">← All classes</a></p>
      <div className={`student-class-banner class-color-${item.color || 'blue'}`}>
        <p className="eyebrow">{item.section}</p>
        <h1>{item.name}</h1>
        <p>{describeSchedule(item.schedule)}{item.room ? ` · Room ${item.room}` : ''}</p>
        {item.instructor && <p>Instructor: {item.instructor}</p>}
      </div>
      <a className="btn btn-primary student-scan-button" href={`#/class/${encodeURIComponent(item.id)}/scan`}>Scan attendance QR code</a>
      <section className="panel" aria-labelledby="record-title">
        <div className="panel-heading">
          <div><h2 id="record-title">My attendance</h2><p className="muted">Recorded by the Attendo server for this class.</p></div>
          <button className="btn btn-outline btn-small" type="button" onClick={load} disabled={state.loading}>Refresh</button>
        </div>
        {!state.loading && !state.error && (
          <div className="student-stats">
            <div className="stat-card"><span>Present</span><strong>{summary.present}</strong></div>
            <div className="stat-card"><span>Absent</span><strong>{summary.absent}</strong></div>
            <div className="stat-card"><span>Attendance rate</span><strong>{summary.rate === null ? '—' : `${summary.rate}%`}</strong></div>
          </div>
        )}
        {state.loading ? <p className="muted" role="status">Loading attendance…</p>
          : state.error ? <p className="form-note is-error" role="alert">{state.error}</p>
            : state.records.length === 0 ? <p className="muted">No attendance has been recorded for you in this class yet.</p>
              : (
                <div className="table-wrap">
                  <table>
                    <caption className="sr-only">Attendance records for {item.name}</caption>
                    <thead><tr><th scope="col">Date and time</th><th scope="col">Status</th></tr></thead>
                    <tbody>
                      {[...state.records].sort((a, b) => String(b.recordedAt).localeCompare(String(a.recordedAt))).map(record => (
                        <tr key={record.id}>
                          <td>{formatDateTime(record.recordedAt)}</td>
                          <td><span className={`status status-${record.status === 'Present' ? 'present' : 'absent'}`}>{record.status}</span>{record.correctedAt && <span className="muted small"> (corrected by instructor)</span>}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
      </section>
      <section className="panel" aria-labelledby="leave-title">
        <h2 id="leave-title">Leave class</h2>
        {confirmLeave ? (
          <>
            <p>Leave <strong>{item.name}</strong>? You will need the class code to join again.</p>
            <div className="student-actions">
              <button className="btn btn-danger" type="button" onClick={leave} disabled={busy}>Yes, leave class</button>
              <button className="btn btn-outline" type="button" onClick={() => setConfirmLeave(false)} disabled={busy}>Cancel</button>
            </div>
          </>
        ) : (
          <button className="btn btn-outline" type="button" onClick={() => setConfirmLeave(true)}>Leave this class</button>
        )}
        {leaveError && <p className="form-note is-error" role="alert">{leaveError}</p>}
      </section>
    </>
  );
}

function ScanView({ item }) {
  const [result, setResult] = useState(null);
  const [busy, setBusy] = useState(false);
  const lastTokenRef = useRef('');

  async function handleDetected(value) {
    if (busy || result?.type === 'success' || value === lastTokenRef.current) return;
    lastTokenRef.current = value;
    if (!isAttendanceToken(value)) {
      setResult({ type: 'error', text: 'This is not an Attendo attendance QR code. Scan the code on your instructor’s screen.' });
      return;
    }
    setBusy(true);
    setResult({ type: 'pending', text: 'Recording your attendance…' });
    try {
      const record = await studentApi.checkIn(item.id, value);
      setResult({ type: 'success', text: `Attendance recorded: ${record.status} at ${formatDateTime(record.recordedAt)}.` });
    } catch (error) {
      setResult({ type: 'error', text: error.status === 409 && /already/i.test(error.message) ? 'Your attendance for this session is already recorded.' : error.message });
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <p className="back-row"><a className="text-link" href={`#/class/${encodeURIComponent(item.id)}`}>← Back to {item.name}</a></p>
      <div className="page-heading">
        <div><p className="eyebrow">CHECK IN</p><h1>Scan attendance QR code</h1><p className="muted">Point your camera at the QR code on your instructor’s screen. The code changes every 30 seconds.</p></div>
      </div>
      <section className="panel student-scan-panel">
        {result?.type !== 'success' && <QrScanner onDetected={handleDetected} paused={busy} />}
        {result && (
          <p className={`form-note is-${result.type === 'pending' ? 'info' : result.type} student-scan-result`} role={result.type === 'error' ? 'alert' : 'status'} aria-live="polite">{result.text}</p>
        )}
        <div className="student-actions">
          {result?.type === 'error' && <button className="btn btn-outline" type="button" onClick={() => { lastTokenRef.current = ''; setResult(null); }}>Scan again</button>}
          {result?.type === 'success' && <a className="btn btn-primary" href={`#/class/${encodeURIComponent(item.id)}`}>View my attendance</a>}
        </div>
      </section>
    </>
  );
}

function ProfileView({ user, profile, onProfileChange }) {
  const [values, setValues] = useState({ ...emptyProfile, ...profile });
  const [errors, setErrors] = useState({});
  const [message, setMessage] = useState(null);
  const [busy, setBusy] = useState(false);

  async function save(event) {
    event.preventDefault();
    const nextErrors = validateStudentProfile(values);
    setErrors(nextErrors);
    setMessage(null);
    if (Object.keys(nextErrors).length) return;
    setBusy(true);
    try {
      const saved = await studentApi.updateProfile({
        fullName: normalizeFullName(values.fullName),
        studentNumber: values.studentNumber.trim(),
        course: values.course.trim(),
        section: values.section.trim(),
        yearLevel: values.yearLevel
      });
      onProfileChange({ ...profile, ...saved });
      setMessage({ type: 'success', text: 'Your profile was saved.' });
    } catch (error) {
      setMessage({ type: 'error', text: error.message });
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <div className="page-heading"><div><p className="eyebrow">ACCOUNT</p><h1>My profile</h1><p className="muted">Signed in as {user.email}</p></div></div>
      <section className="panel student-profile-panel">
        <form className="form-stack" onSubmit={save} noValidate>
          <ProfileFields
            idPrefix="profile"
            values={values}
            errors={errors}
            onChange={(name, value) => {
              setValues(current => ({ ...current, [name]: value }));
              setErrors(current => ({ ...current, [name]: undefined }));
              setMessage(null);
            }}
          />
          <button className="btn btn-primary" type="submit" disabled={busy}>{busy ? 'Saving…' : 'Save changes'}</button>
          {message && <p className={`form-note is-${message.type}`} role={message.type === 'error' ? 'alert' : 'status'}>{message.text}</p>}
        </form>
      </section>
      <section className="panel">
        <h2>Sign out</h2>
        <p className="muted small">On a shared computer, always sign out when you are done.</p>
        <button className="btn btn-outline" type="button" onClick={() => signOut(auth)}>Sign out</button>
      </section>
    </>
  );
}

function Portal({ user, profile, onProfileChange }) {
  const [route, setRoute] = useState(readHashRoute);
  const [classes, setClasses] = useState([]);
  const [loadState, setLoadState] = useState({ loading: true, error: '' });
  const [notice, setNotice] = useState('');
  const [pendingJoinCode] = useState(() => sessionStorage.getItem(pendingJoinKey) || '');

  const loadClasses = useCallback(() => {
    setLoadState({ loading: true, error: '' });
    return studentApi.listClasses()
      .then(list => {
        setClasses(Array.isArray(list) ? list : []);
        setLoadState({ loading: false, error: '' });
      })
      .catch(error => setLoadState({ loading: false, error: error.message }));
  }, []);

  useEffect(() => {
    loadClasses();
  }, [loadClasses]);

  useEffect(() => {
    const onHashChange = () => {
      setRoute(readHashRoute());
      window.scrollTo(0, 0);
    };
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  useEffect(() => {
    const titles = { home: 'My Classes', class: 'Class', scan: 'Scan QR Code', profile: 'My Profile', join: 'Join a Class' };
    document.title = `${titles[route.name] || 'Student'} | Attendo Student`;
  }, [route.name]);

  const activeClass = route.classId ? classes.find(item => item.id === route.classId) : null;

  let content;
  if (route.name === 'profile') {
    content = <ProfileView user={user} profile={profile} onProfileChange={onProfileChange} />;
  } else if ((route.name === 'class' || route.name === 'scan') && loadState.loading) {
    content = <p className="muted" role="status">Loading class…</p>;
  } else if ((route.name === 'class' || route.name === 'scan') && !activeClass) {
    content = (
      <div className="empty-state" role="alert">
        <h2>Class not found</h2>
        <p>You are not enrolled in this class, or it has been archived.</p>
        <a className="btn btn-outline" href="#/">Back to my classes</a>
      </div>
    );
  } else if (route.name === 'class') {
    content = (
      <ClassView
        key={activeClass.id}
        item={activeClass}
        onLeft={item => {
          setNotice(`You left ${item.name}.`);
          loadClasses();
          goTo('#/');
        }}
      />
    );
  } else if (route.name === 'scan') {
    content = <ScanView key={activeClass.id} item={activeClass} />;
  } else {
    content = (
      <HomeView
        classes={classes}
        loadState={loadState}
        onReload={loadClasses}
        pendingJoinCode={pendingJoinCode}
        notice={notice}
        onJoined={item => {
          setNotice(`You joined ${item.name}.`);
          loadClasses();
        }}
      />
    );
  }

  const initials = normalizeFullName(profile.fullName).split(' ').map(part => part[0]).slice(0, 2).join('').toUpperCase() || 'S';
  return (
    <div className="student-shell">
      <a className="skip-link" href="#student-main">Skip to content</a>
      <header className="student-topbar">
        <a className="brand student-brand" href="#/" aria-label="Attendo Student home">
          <img className="brand-logo" src={logoUrl} alt="" />
          <span><strong>Attendo</strong><small>Student</small></span>
        </a>
        <nav className="student-nav" aria-label="Student navigation">
          <a href="#/" aria-current={route.name === 'home' || route.name === 'class' || route.name === 'scan' ? 'page' : undefined}>Classes</a>
          <a href="#/profile" aria-label="Profile" aria-current={route.name === 'profile' ? 'page' : undefined}>
            <span className="avatar" aria-hidden="true">{initials}</span><span>Profile</span>
          </a>
        </nav>
      </header>
      <main className="page-content student-main" id="student-main" tabIndex="-1">{content}</main>
    </div>
  );
}

export default function StudentApp() {
  const [state, setState] = useState({ phase: 'loading', user: null, profile: null, error: '' });
  const checkRef = useRef(0);

  const evaluate = useCallback(async user => {
    const checkId = ++checkRef.current;
    if (!user) {
      setState({ phase: 'signedOut', user: null, profile: null, error: '' });
      return;
    }
    setState(current => ({ ...current, phase: 'loading' }));
    if (pendingSignup) await pendingSignup;
    try {
      await user.reload();
      if (checkId !== checkRef.current) return;
      const current = auth.currentUser;
      const profile = await loadProfile(current.uid);
      if (checkId !== checkRef.current) return;
      if (profile && profile.role !== 'student') {
        setState({ phase: 'wrongRole', user: current, profile, error: '' });
      } else if (!profile) {
        setState({ phase: 'needsProfile', user: current, profile: null, error: '' });
      } else if (!current.emailVerified) {
        setState({ phase: 'verify', user: current, profile, error: '' });
      } else {
        setState({ phase: 'ready', user: current, profile, error: '' });
      }
    } catch (error) {
      if (checkId !== checkRef.current) return;
      setState({ phase: 'error', user, profile: null, error: authErrorMessage(error, 'load your account') });
    }
  }, []);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const joinCode = extractClassCode(params.get('join') || '');
    if (joinCode) sessionStorage.setItem(pendingJoinKey, joinCode);
    return onAuthStateChanged(auth, evaluate);
  }, [evaluate]);

  const refresh = useCallback(() => evaluate(auth.currentUser), [evaluate]);

  switch (state.phase) {
    case 'loading':
      return <CenteredCard labelledBy="loading-title"><p id="loading-title" className="muted" role="status">Checking your account…</p></CenteredCard>;
    case 'signedOut':
      return <AuthScreen onSignedIn={refresh} />;
    case 'verify':
      return <VerifyEmailScreen user={state.user} onVerified={refresh} />;
    case 'needsProfile':
      return <CompleteProfileScreen user={state.user} onCreated={refresh} />;
    case 'wrongRole':
      return (
        <CenteredCard labelledBy="role-title">
          <h1 id="role-title">This is an instructor account</h1>
          <p>Students and instructors use separate accounts. Open the instructor portal, or sign out and use your student account.</p>
          <div className="student-actions">
            <a className="btn btn-primary" href="/dashboard.html">Open instructor portal</a>
            <button className="btn btn-outline" type="button" onClick={() => signOut(auth)}>Sign out</button>
          </div>
        </CenteredCard>
      );
    case 'error':
      return (
        <CenteredCard labelledBy="error-title">
          <h1 id="error-title">Something went wrong</h1>
          <p role="alert">{state.error}</p>
          <div className="student-actions">
            <button className="btn btn-primary" type="button" onClick={refresh}>Try again</button>
            <button className="btn btn-outline" type="button" onClick={() => signOut(auth)}>Sign out</button>
          </div>
        </CenteredCard>
      );
    default:
      return (
        <Portal
          user={state.user}
          profile={state.profile}
          onProfileChange={profile => setState(current => ({ ...current, profile }))}
        />
      );
  }
}
