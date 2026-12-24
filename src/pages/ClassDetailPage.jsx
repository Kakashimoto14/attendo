import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { QRCodeSVG } from 'qrcode.react';
import { auth } from '../../assets/js/firebase.js';
import { AppShell, ErrorPanel, Notice } from '../components/AppShell.jsx';
import { ModalDialog } from '../components/ModalDialog.jsx';
import { PageSkeleton, TableSkeleton } from '../components/PageSkeleton.jsx';
import { classColorName, formatSchedule } from '../data/classes.js';
import { createClassInvitationUrl } from '../data/invitation.js';
import {
  ATTENDANCE_QR_REFRESH_INTERVAL_MS,
  ATTENDANCE_QR_TOKEN_TTL_SECONDS
} from '../data/attendance.js';
import { Icon } from '../components/Icon.jsx';
import { useClasses } from '../hooks/useClasses.jsx';
import { LiveCount } from '../components/LiveCount.jsx';
import { useLiveAttendance } from '../hooks/useLiveAttendance.jsx';
import { useNotice } from '../hooks/useNotice.jsx';
import {
  endAttendanceSession,
  requestActiveAttendanceSession,
  requestAttendanceQrToken,
  requestAttendanceRecords,
  requestInstructorClassEnrollments,
  startAttendanceSession
} from '../services/api.js';

async function getInstructorIdToken() {
  const user = auth.currentUser;
  if (!user) throw new Error('Sign in to manage attendance.');
  return user.getIdToken();
}

function getErrorMessage(error, fallback) {
  return error instanceof Error ? error.message : fallback;
}

export function ClassDetailPage() {
  const { classes, isLoading, error, resetClassCode } = useClasses();
  const id = new URLSearchParams(location.search).get('id');
  const classInfo = classes.find(item => item.id === id) || classes[0];
  const classId = classInfo?.id;
  const [notice, setNotice] = useNotice();
  const [qrOpen, setQrOpen] = useState(false);
  const [classMenuOpen, setClassMenuOpen] = useState(false);
  const [classMenuPosition, setClassMenuPosition] = useState(null);
  const [resetCodeDialogOpen, setResetCodeDialogOpen] = useState(false);
  const [isResettingCode, setIsResettingCode] = useState(false);
  const [activeTab, setActiveTab] = useState('stream');
  const [enrollments, setEnrollments] = useState([]);
  const [isLoadingEnrollments, setIsLoadingEnrollments] = useState(false);
  const [enrollmentError, setEnrollmentError] = useState('');
  const [enrollmentRequest, setEnrollmentRequest] = useState(0);
  const [attendanceSession, setAttendanceSession] = useState(null);
  const [isLoadingAttendance, setIsLoadingAttendance] = useState(true);
  const [attendanceError, setAttendanceError] = useState('');
  const [isStartingAttendance, setIsStartingAttendance] = useState(false);
  const [isEndingAttendance, setIsEndingAttendance] = useState(false);
  const [qrToken, setQrToken] = useState('');
  const [qrTokenExpiresAt, setQrTokenExpiresAt] = useState('');
  const [qrSecondsRemaining, setQrSecondsRemaining] = useState(0);
  const [qrLoading, setQrLoading] = useState(false);
  const [qrError, setQrError] = useState('');
  const [qrRefreshRequest, setQrRefreshRequest] = useState(0);
  const [attendanceRecords, setAttendanceRecords] = useState(null);
  const [recordsSessionId, setRecordsSessionId] = useState('');
  const [recordsError, setRecordsError] = useState('');
  const sessionActionRef = useRef(false);
  const classMenuButtonRef = useRef(null);
  const classMenuRef = useRef(null);
  const resetCodeActionRef = useRef(false);
  const live = useLiveAttendance(
    classId,
    attendanceSession?.id,
    attendanceSession?.status === 'active'
  );

  useLayoutEffect(() => {
    if (!classMenuOpen) {
      setClassMenuPosition(null);
      return undefined;
    }

    function positionMenu() {
      const button = classMenuButtonRef.current;
      const menu = classMenuRef.current;
      if (!button || !menu) return;
      const buttonRect = button.getBoundingClientRect();
      const menuRect = menu.getBoundingClientRect();
      const margin = 8;
      const roomAbove = buttonRect.top - margin;
      const roomBelow = window.innerHeight - buttonRect.bottom - margin;
      const availableHeight = Math.max(roomAbove, roomBelow);
      const maxHeight = Math.min(window.innerHeight - margin * 2, availableHeight);
      const renderedHeight = Math.min(menu.scrollHeight, maxHeight);
      const openAbove = roomBelow < menu.scrollHeight && roomAbove > roomBelow;
      const top = openAbove
        ? Math.max(margin, buttonRect.top - renderedHeight - 6)
        : Math.min(buttonRect.bottom + 6, window.innerHeight - renderedHeight - margin);
      const left = Math.max(
        margin,
        Math.min(buttonRect.right - menuRect.width, window.innerWidth - menuRect.width - margin)
      );
      setClassMenuPosition({ top, left, maxHeight });
    }

    positionMenu();
    window.addEventListener('resize', positionMenu);
    window.addEventListener('scroll', positionMenu, true);
    return () => {
      window.removeEventListener('resize', positionMenu);
      window.removeEventListener('scroll', positionMenu, true);
    };
  }, [classMenuOpen]);

  useEffect(() => {
    if (activeTab !== 'people' || !classId) return undefined;

    let active = true;
    async function loadEnrollments() {
      setIsLoadingEnrollments(true);
      setEnrollmentError('');
      setEnrollments([]);
      try {
        const user = auth.currentUser;
        if (!user) throw new Error('Sign in to view enrolled students.');
        const results = await requestInstructorClassEnrollments(
          await user.getIdToken(),
          classId
        );
        if (active) setEnrollments(results);
      } catch (loadError) {
        if (active) {
          setEnrollmentError(
            loadError instanceof Error
              ? loadError.message
              : 'Unable to load enrolled students.'
          );
        }
      } finally {
        if (active) setIsLoadingEnrollments(false);
      }
    }

    loadEnrollments();
    return () => {
      active = false;
    };
  }, [activeTab, classId, enrollmentRequest]);

  useEffect(() => {
    if (isLoading) return undefined;
    if (!classId) {
      setAttendanceSession(null);
      setIsLoadingAttendance(false);
      return undefined;
    }

    let active = true;
    async function loadActiveSession() {
      setIsLoadingAttendance(true);
      setAttendanceError('');
      try {
        const session = await requestActiveAttendanceSession(
          await getInstructorIdToken(),
          classId
        );
        if (active) {
          setAttendanceSession(session);
          setAttendanceRecords(null);
          setRecordsSessionId('');
          setRecordsError('');
        }
      } catch (loadError) {
        if (active) {
          setAttendanceError(
            getErrorMessage(loadError, 'Unable to retrieve the active attendance session.')
          );
        }
      } finally {
        if (active) setIsLoadingAttendance(false);
      }
    }

    loadActiveSession();
    return () => {
      active = false;
    };
  }, [classId, isLoading]);

  useEffect(() => {
    if (
      attendanceSession?.status !== 'active'
      || attendanceSession.finalizationStatus !== 'not_started'
    ) {
      setQrToken('');
      setQrTokenExpiresAt('');
      setQrSecondsRemaining(0);
      setQrLoading(false);
      return undefined;
    }

    let active = true;
    let requestPending = false;
    let controller;

    async function refreshQrToken() {
      if (requestPending) return;
      requestPending = true;
      controller = new AbortController();
      setQrToken('');
      setQrTokenExpiresAt('');
      setQrError('');
      setQrLoading(true);
      try {
        const tokenData = await requestAttendanceQrToken(
          await getInstructorIdToken(),
          classId,
          attendanceSession.id,
          { signal: controller.signal }
        );
        if (active) {
          setQrToken(tokenData.token);
          setQrTokenExpiresAt(tokenData.expiresAt);
        }
      } catch (tokenError) {
        if (active && tokenError?.name !== 'AbortError') {
          setQrError(
            getErrorMessage(tokenError, 'Unable to refresh the attendance QR code.')
          );
          if (tokenError?.status === 404 || tokenError?.status === 409) {
            setAttendanceSession(current => (
              current?.id === attendanceSession.id
                ? { ...current, status: 'ending', finalizationStatus: 'pending' }
                : current
            ));
          }
        }
      } finally {
        requestPending = false;
        if (active) setQrLoading(false);
      }
    }

    refreshQrToken();
    const timer = window.setInterval(
      refreshQrToken,
      ATTENDANCE_QR_REFRESH_INTERVAL_MS
    );
    return () => {
      active = false;
      window.clearInterval(timer);
      controller?.abort();
    };
  }, [
    attendanceSession?.finalizationStatus,
    attendanceSession?.id,
    attendanceSession?.status,
    classId,
    qrRefreshRequest
  ]);

  useEffect(() => {
    if (attendanceSession?.status !== 'active' || !qrTokenExpiresAt) {
      setQrSecondsRemaining(0);
      return undefined;
    }

    function updateQrCountdown() {
      const seconds = Math.max(
        0,
        Math.ceil((Date.parse(qrTokenExpiresAt) - Date.now()) / 1000)
      );
      setQrSecondsRemaining(seconds);
    }

    updateQrCountdown();
    const timer = window.setInterval(updateQrCountdown, 1000);
    return () => window.clearInterval(timer);
  }, [attendanceSession?.status, qrTokenExpiresAt]);

  useEffect(() => {
    if (
      attendanceSession?.status !== 'active'
      || !qrTokenExpiresAt
    ) return undefined;

    function refreshExpiredTokenWhenVisible() {
      if (
        document.visibilityState === 'visible'
        && Date.parse(qrTokenExpiresAt) <= Date.now()
      ) {
        setQrRefreshRequest(request => request + 1);
      }
    }

    document.addEventListener('visibilitychange', refreshExpiredTokenWhenVisible);
    return () => {
      document.removeEventListener('visibilitychange', refreshExpiredTokenWhenVisible);
    };
  }, [attendanceSession?.status, qrTokenExpiresAt]);

  if (isLoading && classes.length === 0) {
    return <AppShell activePage="dashboard"><PageSkeleton page="class-detail.html" /></AppShell>;
  }
  if (error && classes.length === 0) {
    return <AppShell activePage="dashboard"><ErrorPanel>{error}</ErrorPanel><a className="btn btn-outline" href="dashboard.html">Return to My Classes</a></AppShell>;
  }
  if (!classInfo) {
    return <AppShell activePage="dashboard"><section className="empty-state"><h2>Class not found</h2><p className="muted">Return to My Classes and choose a class.</p><a className="btn btn-outline" href="dashboard.html">Return to My Classes</a></section></AppShell>;
  }

  const attendanceActive = attendanceSession?.status === 'active';
  const attendanceEnding = attendanceSession?.status === 'ending'
    || (
      attendanceSession?.status === 'ended'
      && attendanceSession.finalizationStatus !== 'complete'
    );
  const attendanceCompleted = attendanceSession?.status === 'ended'
    && attendanceSession.finalizationStatus === 'complete';
  const attendanceSheetHref = `attendance-sheet.html?id=${encodeURIComponent(classId)}${attendanceSession?.id ? `&sessionId=${encodeURIComponent(attendanceSession.id)}` : ''}`;

  async function copyText(value, successMessage) {
    try {
      await navigator.clipboard.writeText(value);
      setNotice(successMessage);
    } catch (error) {
      console.error('Unable to copy class information.', error);
      setNotice('Copy is unavailable in this browser.');
    }
  }

  async function copyInvitationLink() {
    try {
      const invitationLink = createClassInvitationUrl(
        classInfo.code,
        import.meta.env.VITE_PUBLIC_WEBSITE_URL || window.location.origin
      );
      await copyText(invitationLink, 'Invite link copied.');
    } catch (error) {
      setNotice(error instanceof Error ? error.message : 'Unable to create the class invite link.');
    }
  }

  async function confirmResetClassCode() {
    if (resetCodeActionRef.current || !classId) return;
    resetCodeActionRef.current = true;
    setIsResettingCode(true);
    try {
      await resetClassCode(classId);
      setResetCodeDialogOpen(false);
      setNotice('Class code reset successfully.');
    } catch (resetError) {
      setResetCodeDialogOpen(false);
      setNotice(`Unable to reset class code: ${getErrorMessage(resetError, 'Please try again.')}`);
    } finally {
      resetCodeActionRef.current = false;
      setIsResettingCode(false);
    }
  }

  async function startAttendance() {
    if (sessionActionRef.current || !classId) return;
    sessionActionRef.current = true;
    setIsStartingAttendance(true);
    setAttendanceError('');
    try {
      const session = await startAttendanceSession(
        await getInstructorIdToken(),
        classId
      );
      setAttendanceSession(session);
      setAttendanceRecords(null);
      setRecordsSessionId('');
      setQrOpen(false);
      setNotice(`Attendance session started. QR codes refresh every ${ATTENDANCE_QR_TOKEN_TTL_SECONDS} seconds and each expires after ${ATTENDANCE_QR_TOKEN_TTL_SECONDS} seconds.`);
    } catch (startError) {
      const message = getErrorMessage(
        startError,
        'Unable to start the attendance session.'
      );
      try {
        const session = await requestActiveAttendanceSession(
          await getInstructorIdToken(),
          classId
        );
        if (session) {
          setAttendanceSession(session);
          setNotice('An active attendance session was found and restored.');
        } else {
          setAttendanceError(message);
        }
      } catch (recoveryError) {
        setAttendanceError(
          `${message} ${getErrorMessage(recoveryError, 'Unable to check for an active session.')}`
        );
      }
    } finally {
      sessionActionRef.current = false;
      setIsStartingAttendance(false);
    }
  }

  async function endAttendance() {
    const session = attendanceSession;
    if (
      sessionActionRef.current
      || !classId
      || !session
      || (!attendanceActive && !attendanceEnding)
    ) return;

    sessionActionRef.current = true;
    setIsEndingAttendance(true);
    setAttendanceError('');
    setQrOpen(false);
    setQrToken('');
    setQrTokenExpiresAt('');
    setQrSecondsRemaining(0);
    setAttendanceSession(current => (
      current?.id === session.id
        ? { ...current, status: 'ending', finalizationStatus: 'pending' }
        : current
    ));

    try {
      const result = await endAttendanceSession(
        await getInstructorIdToken(),
        classId,
        session.id
      );
      setAttendanceSession(result.session);
      setNotice('Attendance session ended.');
      try {
        const records = await requestAttendanceRecords(
          await getInstructorIdToken(),
          classId,
          session.id
        );
        setAttendanceRecords(records);
        setRecordsSessionId(session.id);
        setRecordsError('');
      } catch (loadError) {
        setRecordsError(
          getErrorMessage(loadError, 'Unable to retrieve finalized attendance records.')
        );
      }
    } catch (endError) {
      setAttendanceSession(current => (
        current?.id === session.id
          ? { ...current, status: 'ending', finalizationStatus: 'pending' }
          : current
      ));
      setAttendanceError(
        getErrorMessage(endError, 'Unable to end the attendance session. Retry to continue finalization.')
      );
    } finally {
      sessionActionRef.current = false;
      setIsEndingAttendance(false);
    }
  }

  return (
    <AppShell activePage="dashboard">
      <div className="back-row"><a className="text-link" href="dashboard.html">← Back to My Classes</a></div>
      <section className={`detail-banner class-detail-banner class-color-${classColorName(classInfo.color)}`}>
        <p className="eyebrow light">{classInfo.section}</p>
        <h1>{classInfo.name}</h1>
        <p>{classInfo.room} · Instructor: You</p>
        <p className="light small">{formatSchedule(classInfo.schedule)}</p>
        <div className="class-menu-wrap">
          <button
            ref={classMenuButtonRef}
            className="class-menu-button"
            type="button"
            aria-label={`Options for ${classInfo.name}`}
            aria-expanded={classMenuOpen}
            onClick={() => setClassMenuOpen(open => !open)}
          ><Icon name="more" size={19} /></button>
          {classMenuOpen && createPortal(
            <div
              ref={classMenuRef}
              className="class-menu"
              style={{
                top: classMenuPosition?.top ?? 8,
                left: classMenuPosition?.left ?? 8,
                maxHeight: classMenuPosition?.maxHeight ?? 'calc(100dvh - 16px)'
              }}
            >
              <button type="button" onClick={() => { setClassMenuOpen(false); setResetCodeDialogOpen(true); }}>
                <Icon name="tag" />Reset Class Code
              </button>
            </div>,
            document.body
          )}
        </div>
      </section>
      <div className="tabs" role="tablist" aria-label="Class sections">
        <a
          className={activeTab === 'stream' ? 'active' : ''}
          href="#stream"
          id="stream-tab"
          role="tab"
          aria-selected={activeTab === 'stream'}
          aria-controls="stream-panel"
          onClick={event => {
            event.preventDefault();
            setActiveTab('stream');
          }}
        >Stream</a>
        <a
          className={activeTab === 'people' ? 'active' : ''}
          href="#people"
          id="people-tab"
          role="tab"
          aria-selected={activeTab === 'people'}
          aria-controls="people-panel"
          onClick={event => {
            event.preventDefault();
            setActiveTab('people');
          }}
        >People</a>
      </div>
      <div id="stream-panel" role="tabpanel" aria-labelledby="stream-tab" hidden={activeTab !== 'stream'}>
        <div className="two-column">
          <section className="panel">
            <div className="panel-heading"><div><h2>Class invitation</h2><p className="muted">Share this code or link with your students.</p></div></div>
            <div className="invite-code">{classInfo.code}</div>
            <div className="class-invitation-actions">
              <button className="btn btn-outline" type="button" onClick={() => copyText(classInfo.code, 'Class code copied.')}>Copy class code</button>
              <button className="btn btn-outline" type="button" onClick={copyInvitationLink}>Copy invite link</button>
            </div>
          </section>
          <section className={`panel attendance-panel${attendanceActive ? ' is-live' : ''}`}>
            <div className="panel-heading">
              <div><h2>Attendance QR Code</h2><p className="muted">Start a live session to display the classroom QR.</p></div>
              <span className={`status ${attendanceActive ? 'status-live' : 'status-neutral'}`}>
                {isLoadingAttendance
                  ? 'Checking session'
                  : attendanceActive
                    ? 'Session active'
                    : attendanceEnding
                      ? 'Finalizing'
                      : attendanceCompleted
                        ? 'Completed'
                        : 'Inactive'}
              </span>
            </div>
            {attendanceActive && qrToken
              ? <div className="qr-inline"><QRCodeSVG value={qrToken} size={144} includeMargin title={`${classInfo.name} live attendance QR code`} /></div>
              : <div className="qr-placeholder">
                <Icon name="attendance" size={34} />
                <small>
                  {attendanceActive
                    ? qrLoading
                      ? 'Loading secure QR token...'
                      : qrError || 'QR code is temporarily unavailable.'
                    : attendanceEnding
                      ? 'Attendance is being finalized.'
                      : 'QR code appears during an active session.'}
                </small>
              </div>}
            {attendanceActive && <LiveCount {...live} showLatest />}
            <div className="attendance-actions">
            {attendanceActive && qrToken
              && <button className="btn btn-outline" type="button" onClick={() => setQrOpen(true)}>Show full-screen QR</button>}
            {attendanceActive && <button
              className="btn btn-outline"
              type="button"
              disabled={qrLoading}
              onClick={() => setQrRefreshRequest(request => request + 1)}
            >{qrLoading ? 'Refreshing QR...' : 'Refresh QR now'}</button>}
            <button
              className={`${attendanceActive || attendanceEnding ? 'btn btn-outline' : 'btn btn-primary'} attendance-session-action`}
              type="button"
              disabled={isLoadingAttendance || isStartingAttendance || isEndingAttendance}
              onClick={attendanceActive || attendanceEnding ? endAttendance : startAttendance}
            >
              {isLoadingAttendance
                ? 'Checking session...'
                : isStartingAttendance
                  ? 'Starting...'
                  : isEndingAttendance
                    ? 'Ending...'
                    : attendanceActive
                      ? 'End attendance'
                      : attendanceEnding
                        ? 'Retry finalization'
                        : 'Start attendance'}
            </button>
            </div>
            {attendanceActive && <p className="small muted" role="status" aria-live="polite">
              QR codes refresh every {ATTENDANCE_QR_TOKEN_TTL_SECONDS} seconds. Each code expires after {ATTENDANCE_QR_TOKEN_TTL_SECONDS} seconds.
              {qrToken ? ` Current code expires in ${qrSecondsRemaining} seconds.` : ''}
            </p>}
            {attendanceError && <p className="error-text" role="alert">{attendanceError}</p>}
            {recordsError && <p className="error-text" role="alert">{recordsError}</p>}
            {attendanceRecords && recordsSessionId === attendanceSession?.id
              && <p className="small muted" role="status">{attendanceRecords.length} finalized attendance record(s) loaded.</p>}
          </section>
        </div>
        <section className="panel"><div className="panel-heading"><div><h2>Class navigation</h2><p className="muted">Manage students and attendance records.</p></div></div><div className="quick-links"><a href={attendanceSheetHref}>Open attendance sheet →</a><a href="attendance-log.html">View attendance log →</a></div></section>
      </div>
      <section
        className="panel"
        id="people-panel"
        role="tabpanel"
        aria-labelledby="people-tab"
        hidden={activeTab !== 'people'}
      >
        <div className="panel-heading">
          <div><h2>People</h2><p className="muted">Students enrolled in this class.</p></div>
        </div>
        {isLoadingEnrollments
          ? <TableSkeleton columns={2} rows={5} label="Loading enrolled students" />
          : enrollmentError
            ? <><ErrorPanel>{enrollmentError}</ErrorPanel><button className="btn btn-outline" type="button" onClick={() => setEnrollmentRequest(request => request + 1)}>Try again</button></>
            : enrollments.length === 0
              ? <p className="empty-inline">No students have joined this class yet.</p>
              : <div className="table-wrap">
                <table>
                  <thead><tr><th scope="col">Student</th><th scope="col">Student ID</th></tr></thead>
                  <tbody>
                    {enrollments.map(enrollment => (
                      <tr key={enrollment.studentId}>
                        <td>{typeof enrollment.fullName === 'string' && enrollment.fullName.trim() ? enrollment.fullName : 'Name unavailable'}</td>
                        <td>{typeof enrollment.studentNumber === 'string' && enrollment.studentNumber.trim() ? enrollment.studentNumber : enrollment.studentId}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>}
      </section>
      <ModalDialog open={qrOpen} onClose={() => setQrOpen(false)} className="qr-dialog" labelledBy="qr-dialog-title" describedBy="qr-dialog-description">
        <section className="qr-dialog-content">
          <header className="qr-dialog-header">
            <div><p className="eyebrow">LIVE ATTENDANCE QR</p><h2 id="qr-dialog-title">{classInfo.name}</h2><p className="muted">{classInfo.section} · {classInfo.code}</p></div>
            <button className="icon-button" type="button" aria-label="Close QR code display" onClick={() => setQrOpen(false)}>×</button>
          </header>
          <LiveCount {...live} />
          {qrToken
            ? <div className="qr-display"><QRCodeSVG value={qrToken} size={640} includeMargin title={`${classInfo.name} live attendance QR code`} /></div>
            : <div className="qr-placeholder">{qrLoading ? <span className="skeleton-block skeleton-qr" role="status" aria-label="Refreshing attendance QR code" /> : 'QR unavailable'}</div>}
          <p id="qr-dialog-description" className="muted" role="status" aria-live="polite">
            QR codes refresh every {ATTENDANCE_QR_TOKEN_TTL_SECONDS} seconds and each expires after {ATTENDANCE_QR_TOKEN_TTL_SECONDS} seconds. Keep the display open during attendance.
            {qrToken ? ` Current code expires in ${qrSecondsRemaining} seconds.` : ''}
          </p>
        </section>
      </ModalDialog>
      <ModalDialog
        open={resetCodeDialogOpen}
        onClose={() => { if (!isResettingCode) setResetCodeDialogOpen(false); }}
        onCancel={event => { if (isResettingCode) event.preventDefault(); else setResetCodeDialogOpen(false); }}
        className="dialog"
        labelledBy="reset-class-code-title"
        describedBy="reset-class-code-description"
      >
        <header className="dialog-head">
          <div>
            <h2 id="reset-class-code-title">Reset Class Code?</h2>
            <p id="reset-class-code-description">The current invitation link and class code will stop working. A new class code and invitation link will be generated. Students who have already joined this class will remain enrolled.</p>
          </div>
        </header>
        <div className="dialog-actions">
          <button className="btn btn-outline" type="button" disabled={isResettingCode} onClick={() => setResetCodeDialogOpen(false)}>Cancel</button>
          <button className="btn btn-primary" type="button" disabled={isResettingCode} aria-busy={isResettingCode} onClick={confirmResetClassCode}>
            {isResettingCode ? 'Resetting...' : 'Reset Code'}
          </button>
        </div>
      </ModalDialog>
      <Notice>{notice}</Notice>
    </AppShell>
  );
}
