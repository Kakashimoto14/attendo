import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { auth } from '../../assets/js/firebase.js';
import { AppShell, ErrorPanel, PageHeading } from '../components/AppShell.jsx';
import { PageSkeleton, TableSkeleton } from '../components/PageSkeleton.jsx';
import { LiveCount } from '../components/LiveCount.jsx';
import { useLiveRefresh } from '../hooks/useLiveAttendance.jsx';
import { useClasses } from '../hooks/useClasses.jsx';
import {
  requestActiveAttendanceSession,
  requestAttendanceRecords,
  requestInstructorClassEnrollments
} from '../services/api.js';

function formatCheckInTime(value) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return new Intl.DateTimeFormat(undefined, {
    hour: 'numeric',
    minute: '2-digit'
  }).format(date);
}

export function AttendanceSheetPage() {
  const { classes, isLoading: isLoadingClasses, error: classesError, refreshClasses } = useClasses();
  const requestedClassId = new URLSearchParams(location.search).get('id');
  const requestedSessionId = new URLSearchParams(location.search).get('sessionId');
  const classInfo = classes.find(item => item.id === requestedClassId) || classes[0];
  const classId = classInfo?.id;
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('All statuses');
  const [records, setRecords] = useState([]);
  const [enrollmentsByStudentId, setEnrollmentsByStudentId] = useState({});
  const [session, setSession] = useState(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState('');
  const [studentInfoWarning, setStudentInfoWarning] = useState('');
  const [refreshRequest, setRefreshRequest] = useState(0);

  useEffect(() => {
    if (isLoadingClasses) return undefined;
    if (!classId) {
      setIsLoading(false);
      setRecords([]);
      setSession(null);
      return undefined;
    }

    let active = true;
    async function loadAttendance() {
      setIsLoading(true);
      setError('');
      setStudentInfoWarning('');
      setRecords([]);
      setEnrollmentsByStudentId({});
      setSession(null);
      try {
        const user = auth.currentUser;
        if (!user) throw new Error('Sign in to view attendance records.');
        const idToken = await user.getIdToken();
        let currentSession;
        if (requestedSessionId) {
          const activeSession = await requestActiveAttendanceSession(idToken, classId);
          currentSession = activeSession?.id === requestedSessionId
            ? activeSession
            : { id: requestedSessionId, status: 'records' };
        } else {
          currentSession = await requestActiveAttendanceSession(idToken, classId);
        }

        if (!active) return;
        setSession(currentSession);
        if (!currentSession) {
          setRecords([]);
          setEnrollmentsByStudentId({});
          return;
        }

        const sessionRecords = await requestAttendanceRecords(
          idToken,
          classId,
          currentSession.id
        );
        if (!active) return;
        setRecords(sessionRecords);

        try {
          const enrollments = await requestInstructorClassEnrollments(
            idToken,
            classId
          );
          if (active) {
            setEnrollmentsByStudentId(Object.fromEntries(
              enrollments.map(enrollment => [enrollment.studentId, enrollment])
            ));
          }
        } catch (enrollmentError) {
          if (active) {
            setEnrollmentsByStudentId({});
            setStudentInfoWarning(
              enrollmentError instanceof Error
                ? `Student names could not be loaded: ${enrollmentError.message}`
                : 'Student names could not be loaded.'
            );
          }
        }
      } catch (loadError) {
        if (active) {
          setError(
            loadError instanceof Error
              ? loadError.message
              : 'Unable to load attendance records.'
          );
          setRecords([]);
          setSession(null);
        }
      } finally {
        if (active) setIsLoading(false);
      }
    }

    loadAttendance();
    return () => {
      active = false;
    };
  }, [classId, isLoadingClasses, refreshRequest, requestedSessionId]);

  const isLive = session?.status === 'active' && !isLoading && !error;
  const [isStale, setIsStale] = useState(false);
  const liveSessionId = isLive ? session.id : '';
  const liveSessionIdRef = useRef('');
  liveSessionIdRef.current = liveSessionId;
  const refreshRecords = useCallback(async () => {
    try {
      const user = auth.currentUser;
      if (!user) return;
      const latest = await requestAttendanceRecords(await user.getIdToken(), classId, liveSessionId);
      // The page may have moved to another class or session while this was loading.
      if (liveSessionIdRef.current !== liveSessionId) return;
      setRecords(latest);
      setIsStale(false);
    } catch {
      setIsStale(true);
    }
  }, [classId, liveSessionId]);
  useLiveRefresh(isLive, refreshRecords);

  const orderedRecords = useMemo(() => (isLive
    ? [...records].sort((left, right) => right.recordedAt.localeCompare(left.recordedAt))
    : records), [isLive, records]);

  const visibleStudents = useMemo(() => orderedRecords.map(record => {
    const enrollment = record.studentId
      ? enrollmentsByStudentId[record.studentId]
      : null;
    const student = {
      id: record.id,
      number: record.studentNumber || enrollment?.studentNumber || '',
      name: record.studentName || enrollment?.fullName?.trim() || 'Name unavailable',
      status: record.status,
      corrected: Boolean(record.correctedAt),
      time: record.status === 'Present'
        ? record.originalStatus === 'Absent' && record.correctedAt
          ? 'Manual correction'
          : formatCheckInTime(record.recordedAt)
        : '—'
    };
    const matchesSearch = `${student.number} ${student.name}`
      .toLowerCase()
      .includes(search.toLowerCase());
    return matchesSearch
      && (status === 'All statuses' || student.status === status)
      ? student
      : null;
  }).filter(Boolean), [enrollmentsByStudentId, orderedRecords, search, status]);

  if (isLoadingClasses && classes.length === 0 && !classesError) {
    return <AppShell activePage="dashboard"><PageSkeleton page="attendance-sheet.html" /></AppShell>;
  }

  return (
    <AppShell activePage="dashboard">
      <PageHeading
        eyebrow={classInfo?.section || 'ATTENDANCE'}
        title="Live Attendance Sheet"
        description={classInfo
          ? `${classInfo.name} · ${session?.status === 'active' ? 'Active session' : 'Session records'}`
          : 'Review check-ins for an attendance session.'}
      >
        <span className={`status ${session?.status === 'active' ? 'status-live' : 'status-neutral'}`}>
          {isLoadingClasses || isLoading
            ? 'Loading'
            : session?.status === 'active'
              ? 'Session active'
              : session
                ? 'Session records'
                : 'No active session'}
        </span>
      </PageHeading>
      {classesError && classes.length === 0
        ? <ErrorPanel onRetry={() => refreshClasses(true)}>{classesError}</ErrorPanel>
        : !classInfo
          ? <div className="empty-inline">No classes are available.</div>
          : <section className="panel">
            {isLive && <LiveCount records={records} enrolled={Object.keys(enrollmentsByStudentId).length || null} stale={isStale} />}
            <div className="toolbar attendance-toolbar">
              <input
                className="search-input"
                type="search"
                placeholder="Search student name or number"
                aria-label="Search student name or number"
                value={search}
                onChange={event => setSearch(event.target.value)}
              />
              <select
                aria-label="Filter by attendance status"
                value={status}
                onChange={event => setStatus(event.target.value)}
              >
                <option>All statuses</option>
                <option>Present</option>
                <option>Absent</option>
              </select>
              <button
                className="btn btn-outline"
                type="button"
                disabled={isLoading}
                onClick={() => {
                  setSearch('');
                  setStatus('All statuses');
                  setRefreshRequest(request => request + 1);
                }}
              >Refresh list</button>
            </div>
            {error
              ? <ErrorPanel onRetry={() => setRefreshRequest(request => request + 1)}>{error}</ErrorPanel>
              : isLoading
                ? <TableSkeleton columns={4} rows={6} label="Loading attendance records" />
                : !session
                  ? <div className="empty-inline">There is no active attendance session for this class. Start one from the class page.</div>
                  : <>
                    <div className={`table-wrap${isLive ? ' is-live' : ''}`}>
                      <table>
                        <thead>
                          <tr>
                            <th scope="col">Student number</th>
                            <th scope="col">Student name</th>
                            <th scope="col">Status</th>
                            <th scope="col">Check-in time</th>
                          </tr>
                        </thead>
                        <tbody>
                          {visibleStudents.map(student => (
                            <tr key={student.id}>
                              <td>{student.number}</td>
                              <td>{student.name}</td>
                              <td><span className={`status ${student.status === 'Present' ? 'status-present' : 'status-absent'}`}>{student.status}</span>{student.corrected && <small className="muted attendance-correction-label">Corrected</small>}</td>
                              <td>{student.time}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                    {visibleStudents.length === 0
                      && <div className="empty-inline">
                        {records.length === 0
                          ? 'No attendance records have been submitted for this session.'
                          : 'No students match your search.'}
                      </div>}
                    <span className="sr-only" role="status" aria-live="polite">
                      {visibleStudents.length} {visibleStudents.length === 1 ? 'student' : 'students'} shown.
                    </span>
                    {studentInfoWarning && <div className="notice" role="status">{studentInfoWarning}</div>}
                  </>}
          </section>}
    </AppShell>
  );
}
