import React, { useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { auth } from '../../assets/js/firebase.js';
import { createXlsx } from '../data/exportXlsx.js';
import { AppShell, DialogCloseButton, ErrorPanel, PageHeading } from '../components/AppShell.jsx';
import { ModalDialog } from '../components/ModalDialog.jsx';
import { Icon } from '../components/Icon.jsx';
import { ListSkeleton, PageSkeleton, TableSkeleton } from '../components/PageSkeleton.jsx';
import { useClasses } from '../hooks/useClasses.jsx';
import {
  attendanceClassLabel,
  attendanceRecordsToExportRows,
  attendanceRowsToWorksheets,
  addDateToSelection,
  createAttendanceRecordsLoader,
  defaultExportClassIds,
  filterExportSessions,
  filterAttendanceSessions,
  exportSelectionRequirement,
  finalizedAttendanceSessions,
  selectAllExportClassIds,
  summarizeAttendanceRecords,
  toggleExportClassSelection,
} from '../data/attendance.js';
import {
  requestInstructorClassAttendanceSessions,
  requestAttendanceRecords,
  deleteAttendanceSession as deleteAttendanceSessionRequest,
  requestInstructorClassEnrollments,
  correctAttendanceRecord as correctAttendanceRecordRequest,
} from '../services/api.js';

function download(blob, filename) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function dateStamp() {
  return new Date().toISOString().slice(0, 10);
}

function formatCheckInTime(value) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return new Intl.DateTimeFormat(undefined, {
    hour: 'numeric',
    minute: '2-digit',
  }).format(date);
}

function dateInputValue(date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function parseDateInputValue(value) {
  const [year, month, day] = value.split('-').map(Number);
  return new Date(year, month - 1, day);
}

function AttendanceSessionActions({ session, isBusy, onView, onDelete }) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [menuPosition, setMenuPosition] = useState(null);
  const menuId = useId().replace(/:/g, '');
  const triggerRef = useRef(null);
  const menuRef = useRef(null);
  const deleteActionRef = useRef(null);

  useLayoutEffect(() => {
    if (!menuOpen) {
      setMenuPosition(null);
      return undefined;
    }

    function positionMenu() {
      const trigger = triggerRef.current;
      const menu = menuRef.current;
      if (!trigger || !menu) return;
      const rect = trigger.getBoundingClientRect();
      const margin = 8;
      const roomAbove = rect.top - margin;
      const roomBelow = window.innerHeight - rect.bottom - margin;
      const maxHeight = Math.min(
        window.innerHeight - margin * 2,
        Math.max(roomAbove, roomBelow)
      );
      const renderedHeight = Math.min(menu.scrollHeight, maxHeight);
      const openAbove = roomBelow < menu.scrollHeight && roomAbove > roomBelow;
      const top = openAbove
        ? Math.max(margin, rect.top - renderedHeight - 6)
        : Math.min(rect.bottom + 6, window.innerHeight - renderedHeight - margin);
      const left = Math.max(
        margin,
        Math.min(rect.right - menu.getBoundingClientRect().width, window.innerWidth - menu.getBoundingClientRect().width - margin)
      );
      setMenuPosition(current => (
        current?.top === top && current?.left === left && current?.maxHeight === maxHeight
          ? current
          : { top, left, maxHeight }
      ));
    }

    positionMenu();
    window.addEventListener('resize', positionMenu);
    window.addEventListener('scroll', positionMenu, true);
    return () => {
      window.removeEventListener('resize', positionMenu);
      window.removeEventListener('scroll', positionMenu, true);
    };
  }, [menuOpen]);

  useEffect(() => {
    if (!menuOpen) return undefined;
    deleteActionRef.current?.focus();
    function closeMenu(event) {
      if (event.type === 'keydown' && event.key === 'Escape') {
        setMenuOpen(false);
        triggerRef.current?.focus();
      } else if (event.type === 'keydown' && event.key === 'Tab') {
        setMenuOpen(false);
      } else if (
        event.type === 'pointerdown'
        && !triggerRef.current?.contains(event.target)
        && !menuRef.current?.contains(event.target)
      ) setMenuOpen(false);
    }
    window.addEventListener('keydown', closeMenu);
    window.addEventListener('pointerdown', closeMenu);
    return () => {
      window.removeEventListener('keydown', closeMenu);
      window.removeEventListener('pointerdown', closeMenu);
    };
  }, [menuOpen]);

  return <div className="attendance-session-actions">
    <button className="btn btn-outline" type="button" onClick={() => onView(session)}>View records</button>
    <button
      ref={triggerRef}
      className="class-menu-button attendance-session-menu-trigger"
      type="button"
      aria-label={`Actions for ${session.section} attendance session on ${session.date}`}
      aria-haspopup="menu"
      aria-controls={menuId}
      aria-expanded={menuOpen}
      disabled={isBusy}
      onClick={() => setMenuOpen(open => !open)}
    ><Icon name="more" size={18} /></button>
    {menuOpen && createPortal(
      <div
        ref={menuRef}
        id={menuId}
        className="class-menu attendance-session-action-menu"
        role="menu"
        style={{
          top: menuPosition?.top ?? 8,
          left: menuPosition?.left ?? 8,
          maxHeight: menuPosition?.maxHeight ?? 'calc(100dvh - 16px)'
        }}
      >
        <button
          className="menu-danger"
          ref={deleteActionRef}
          type="button"
          role="menuitem"
          disabled={isBusy}
          onClick={() => {
            setMenuOpen(false);
            triggerRef.current?.focus();
            onDelete(session);
          }}
        >Delete Session</button>
      </div>,
      document.body
    )}
  </div>;
}

function displayDate(value) {
  if (!value) return 'DD/MM/YYYY';
  const [year, month, day] = value.split('-');
  return `${day}/${month}/${year}`;
}

function AttendanceDatePicker({
  label,
  value,
  onChange,
  selectedDates = [],
  rangeStart = '',
  rangeEnd = '',
  className = '',
}) {
  const [open, setOpen] = useState(false);
  const [calendarMonth, setCalendarMonth] = useState(() => {
    const today = new Date();
    return new Date(today.getFullYear(), today.getMonth(), 1);
  });
  const pickerRef = useRef(null);
  const triggerRef = useRef(null);

  useEffect(() => {
    if (!open) return undefined;
    function closeCalendar(event) {
      if (event.type === 'keydown' && event.key === 'Escape') {
        setOpen(false);
        triggerRef.current?.focus();
      } else if (event.type === 'pointerdown' && !pickerRef.current?.contains(event.target)) {
        setOpen(false);
      }
    }
    window.addEventListener('keydown', closeCalendar);
    window.addEventListener('pointerdown', closeCalendar);
    return () => {
      window.removeEventListener('keydown', closeCalendar);
      window.removeEventListener('pointerdown', closeCalendar);
    };
  }, [open]);

  const calendarDays = useMemo(() => {
    const year = calendarMonth.getFullYear();
    const month = calendarMonth.getMonth();
    const firstDay = new Date(year, month, 1).getDay();
    const dayCount = new Date(year, month + 1, 0).getDate();
    return [
      ...Array(firstDay).fill(null),
      ...Array.from({ length: dayCount }, (_, index) => index + 1),
    ];
  }, [calendarMonth]);

  function openCalendar() {
    const date = value ? parseDateInputValue(value) : new Date();
    setCalendarMonth(new Date(date.getFullYear(), date.getMonth(), 1));
    setOpen(true);
  }

  function moveCalendarMonth(amount) {
    setCalendarMonth(current => new Date(current.getFullYear(), current.getMonth() + amount, 1));
  }

  return (
    <div className={`attendance-date-control ${className}`.trim()} ref={pickerRef}>
      <span className="attendance-date-label">{label}</span>
      <button
        ref={triggerRef}
        className="attendance-date-trigger"
        type="button"
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label={`${label}: ${displayDate(value)}`}
        onClick={() => open ? setOpen(false) : openCalendar()}
      >
        <Icon name="calendar" size={17} />
        <span>{displayDate(value)}</span>
      </button>
      {open && <div className="attendance-calendar-popover" role="dialog" aria-label={`${label} calendar`}>
        <div className="attendance-calendar-heading">
          <button className="attendance-calendar-nav" type="button" aria-label="Previous month" onClick={() => moveCalendarMonth(-1)}><Icon name="chevronLeft" size={17} /></button>
          <strong>{calendarMonth.toLocaleDateString(undefined, { month: 'long' })}</strong>
          <select
            aria-label="Calendar year"
            value={calendarMonth.getFullYear()}
            onChange={event => setCalendarMonth(current => new Date(Number(event.target.value), current.getMonth(), 1))}
          >
            {Array.from({ length: 131 }, (_, index) => 1970 + index).map(year => <option key={year} value={year}>{year}</option>)}
          </select>
          <button className="attendance-calendar-nav" type="button" aria-label="Next month" onClick={() => moveCalendarMonth(1)}><Icon name="chevronRight" size={17} /></button>
        </div>
        <div className="attendance-calendar-grid attendance-calendar-weekdays" aria-hidden="true">
          {['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'].map(day => <span key={day}>{day}</span>)}
        </div>
        <div className="attendance-calendar-grid">
          {calendarDays.map((day, index) => {
            if (!day) return <span className="attendance-calendar-blank" key={`blank-${index}`} />;
            const date = new Date(calendarMonth.getFullYear(), calendarMonth.getMonth(), day);
            const dateValue = dateInputValue(date);
            const isSelected = value === dateValue || selectedDates.includes(dateValue);
            const isRangeStart = rangeStart === dateValue;
            const isRangeEnd = rangeEnd === dateValue;
            const isInRange = rangeStart && rangeEnd
              && dateValue > rangeStart
              && dateValue < rangeEnd;
            const isToday = dateInputValue(new Date()) === dateValue;
            const dayClass = [
              'attendance-calendar-day',
              isSelected && !rangeStart && !rangeEnd ? 'is-selected' : '',
              isRangeStart ? 'is-range-start' : '',
              isRangeEnd ? 'is-range-end' : '',
              isInRange ? 'is-in-range' : '',
              isToday ? 'is-today' : '',
            ].filter(Boolean).join(' ');
            return <button
              className={dayClass}
              type="button"
              key={dateValue}
              aria-label={displayDate(dateValue)}
              aria-pressed={Boolean(isSelected || isRangeStart || isRangeEnd || isInRange)}
              onClick={() => { onChange(dateValue); setOpen(false); triggerRef.current?.focus(); }}
            >{day}</button>;
          })}
        </div>
      </div>}
    </div>
  );
}

export function AttendanceLogPage() {
  const { classes, isLoading: isLoadingClasses, error: classesError, refreshClasses } = useClasses();

  const [sessions, setSessions] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState('');

  const [classFilter, setClassFilter] = useState('all');
  const [dateMode, setDateMode] = useState('all');
  const [search, setSearch] = useState('');
  const [from, setFrom] = useState('');
  const [through, setThrough] = useState('');
  const [dateToAdd, setDateToAdd] = useState('');
  const [selectedDates, setSelectedDates] = useState([]);
  const [exportOpen, setExportOpen] = useState(false);
  const [sessionOpen, setSessionOpen] = useState(false);
  const [selectedSession, setSelectedSession] = useState(null);
  const [sessionRecords, setSessionRecords] = useState({});
  const [sessionTotals, setSessionTotals] = useState({});
  const [totalsRetry, setTotalsRetry] = useState(0);
  const [recordsLoading, setRecordsLoading] = useState(false);
  const [recordsError, setRecordsError] = useState('');
  const [correctionFeedback, setCorrectionFeedback] = useState(null);
  const [correctingStudentId, setCorrectingStudentId] = useState('');
  const [attendanceCorrection, setAttendanceCorrection] = useState(null);
  const [sessionToDelete, setSessionToDelete] = useState(null);
  const [deletingSessionKey, setDeletingSessionKey] = useState('');
  const [sessionDeleteFeedback, setSessionDeleteFeedback] = useState(null);
  const deletingSessionKeyRef = useRef('');
  const recordsRequestId = useRef(0);
  const attendanceRecordsLoader = useRef(null);
  if (!attendanceRecordsLoader.current) {
    attendanceRecordsLoader.current = createAttendanceRecordsLoader(
      (session, idToken) => requestAttendanceRecords(idToken, session.classId, session.id)
    );
  }
  const [exportMode, setExportMode] = useState('all');
  const [exportFrom, setExportFrom] = useState('');
  const [exportThrough, setExportThrough] = useState('');
  const [exportDateToAdd, setExportDateToAdd] = useState('');
  const [exportSelectedDates, setExportSelectedDates] = useState([]);
  const [exportClassSelection, setExportClassSelection] = useState(null);
  const [isExporting, setIsExporting] = useState(false);
  const [exportError, setExportError] = useState('');

  const loadSessions = useCallback(async () => {
    setIsLoading(true);
    setError('');
    try {
      const user = auth.currentUser;
      if (!user) throw new Error('Sign in to view attendance records.');
      const idToken = await user.getIdToken();

      const allSessions = [];
      for (const classItem of classes) {
        const classSessions = await requestInstructorClassAttendanceSessions(idToken, classItem.id);
        for (const session of finalizedAttendanceSessions(classSessions)) {
          const date = session.startedAt
            ? new Date(session.startedAt).toISOString().slice(0, 10)
            : '';

          allSessions.push({
            id: session.id,
            classId: session.classId,
            date,
            startedAt: session.startedAt,
            section: classItem.section,
            className: classItem.name,
            status: session.status,
            finalizationStatus: session.finalizationStatus,
          });
        }
      }

      setSessions(allSessions.sort((a, b) => b.date.localeCompare(a.date)));
      setIsLoading(false);
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : 'Unable to load attendance sessions.');
      setIsLoading(false);
    }
  }, [classes]);

  useEffect(() => {
    if (isLoadingClasses) return undefined;
    loadSessions();
    return undefined;
  }, [isLoadingClasses, loadSessions]);

  function openSessionDelete(session) {
    setSessionDeleteFeedback(null);
    setSessionToDelete(session);
  }

  async function deleteSelectedSession() {
    const session = sessionToDelete;
    const sessionKey = session ? `${session.classId}/${session.id}` : '';
    if (!session || deletingSessionKeyRef.current) return;

    deletingSessionKeyRef.current = sessionKey;
    setDeletingSessionKey(sessionKey);
    setSessionDeleteFeedback(null);
    try {
      const user = auth.currentUser;
      if (!user) throw new Error('Sign in to delete attendance sessions.');
      await deleteAttendanceSessionRequest(
        await user.getIdToken(),
        session.classId,
        session.id
      );
      attendanceRecordsLoader.current.invalidate(session);
      setSessions(current => current.filter(item => (
        item.classId !== session.classId || item.id !== session.id
      )));
      setSessionTotals(current => {
        const next = { ...current };
        delete next[sessionKey];
        return next;
      });
      setSessionRecords(current => {
        const next = { ...current };
        delete next[session.id];
        return next;
      });
      if (
        selectedSession?.classId === session.classId
        && selectedSession?.id === session.id
      ) closeSession();
      setSessionToDelete(null);
      setSessionDeleteFeedback({
        message: 'Attendance session permanently deleted.',
        isError: false,
      });
    } catch (deleteError) {
      setSessionDeleteFeedback({
        message: deleteError instanceof Error
          ? deleteError.message
          : 'Unable to delete the attendance session. Please try again.',
        isError: true,
      });
    } finally {
      deletingSessionKeyRef.current = '';
      setDeletingSessionKey('');
    }
  }

  const classOptions = [...new Map(sessions.map(session => [session.classId, session.section])).entries()];

  const rows = useMemo(() => filterAttendanceSessions(sessions, {
    classFilter,
    search,
    dateMode,
    from,
    through,
    selectedDates,
  }).sort((a, b) => b.date.localeCompare(a.date)),
    [classFilter, dateMode, search, from, through, selectedDates, sessions]);

  useEffect(() => {
    const sessionsNeedingTotals = rows.filter(session => (
      sessionTotals[`${session.classId}/${session.id}`]?.status !== 'loaded'
    ));
    if (!sessionsNeedingTotals.length) return undefined;

    let active = true;
    setSessionTotals(current => ({
      ...current,
      ...Object.fromEntries(sessionsNeedingTotals.map(session => [
        `${session.classId}/${session.id}`,
        { ...current[`${session.classId}/${session.id}`], status: 'loading' },
      ])),
    }));

    async function loadVisibleTotals() {
      try {
        const user = auth.currentUser;
        if (!user) throw new Error('Sign in to view attendance records.');
        const idToken = await user.getIdToken();
        const results = await Promise.all(sessionsNeedingTotals.map(async session => {
          try {
            const records = await attendanceRecordsLoader.current.load(session, idToken);
            return {
              key: `${session.classId}/${session.id}`,
              status: 'loaded',
              ...summarizeAttendanceRecords(records),
            };
          } catch (loadError) {
            return {
              key: `${session.classId}/${session.id}`,
              status: 'error',
              error: loadError instanceof Error
                ? loadError.message
                : 'Unable to load attendance totals.',
            };
          }
        }));
        if (!active) return;
        setSessionTotals(current => ({
          ...current,
          ...Object.fromEntries(results.map(({ key, ...value }) => [key, value])),
        }));
      } catch (loadError) {
        if (!active) return;
        const message = loadError instanceof Error
          ? loadError.message
          : 'Unable to load attendance totals.';
        setSessionTotals(current => ({
          ...current,
          ...Object.fromEntries(sessionsNeedingTotals.map(session => [
            `${session.classId}/${session.id}`,
            { status: 'error', error: message },
          ])),
        }));
      }
    }

    loadVisibleTotals();
    return () => { active = false; };
  }, [rows, totalsRetry]);

  const visibleTotalsLoading = rows.some(session => (
    sessionTotals[`${session.classId}/${session.id}`]?.status === 'loading'
  ));
  const visibleTotalsError = rows.some(session => (
    sessionTotals[`${session.classId}/${session.id}`]?.status === 'error'
  ));
  const totalsErrorMessage = rows
    .map(session => sessionTotals[`${session.classId}/${session.id}`])
    .find(totals => totals?.status === 'error')?.error;
  const availableExportClassIds = classes.map(classItem => classItem.id).filter(Boolean);
  const selectedExportClassIds = (exportClassSelection
    ?? defaultExportClassIds(classes, classFilter)).filter(classId => (
    availableExportClassIds.includes(classId)
  ));
  const selectedExportSessions = useMemo(() => filterExportSessions(sessions, {
    selectedClassIds: selectedExportClassIds,
    mode: exportMode,
    from: exportFrom,
    through: exportThrough,
    selectedDates: exportSelectedDates,
  }), [selectedExportClassIds, exportMode, exportFrom, exportThrough, exportSelectedDates, sessions]);
  const exportRequirementMessage = exportSelectionRequirement({
    selectedClassIds: selectedExportClassIds,
    sessions: selectedExportSessions,
    mode: exportMode,
    from: exportFrom,
    through: exportThrough,
    selectedDates: exportSelectedDates,
  });
  const canExport = !exportRequirementMessage;

  function addDate() {
    if (!dateToAdd) return;
    setSelectedDates(current => [...new Set([...current, dateToAdd])].sort());
    setDateToAdd('');
  }

  function addExportDate() {
    if (!exportDateToAdd) return;
    setExportSelectedDates(current => addDateToSelection(current, exportDateToAdd));
    setExportDateToAdd('');
  }

  function toggleExportClass(classId) {
    setExportClassSelection(current => (
      toggleExportClassSelection(
        current ?? selectedExportClassIds,
        classId
      )
    ));
  }

  function openExport() {
    setExportError('');
    setExportOpen(true);
  }

  async function exportRows() {
    setExportError('');
    setIsExporting(true);
    try {
      const user = auth.currentUser;
      if (!user) throw new Error('Sign in to export attendance records.');
      const idToken = await user.getIdToken();
      const exportRows = [];
      for (const session of selectedExportSessions) {
        const records = await attendanceRecordsLoader.current.load(session, idToken);
        if (records.length === 0) continue;
        const enrollments = await requestInstructorClassEnrollments(idToken, session.classId);
        exportRows.push(...attendanceRecordsToExportRows(
          session,
          records,
          enrollments,
          formatCheckInTime
        ));
      }
      const exportSessionHeaders = selectedExportSessions.map(session => ({
        id: session.id,
        classId: session.classId,
        section: session.section,
        date: session.date,
        startedAt: session.startedAt,
      }));
      if (!exportRows.length) {
        setExportError('No saved attendance records are available for the selected dates and classes.');
        return;
      }
      const buffer = createXlsx(attendanceRowsToWorksheets(exportRows, exportSessionHeaders));
      download(new Blob([buffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), `attendance-${dateStamp()}.xlsx`);
      setExportOpen(false);
    } catch (exportError) {
      console.error('Unable to export attendance records.', exportError);
      setExportError(exportError instanceof Error
        ? exportError.message
        : 'Unable to export attendance records. Please try again.');
    } finally {
      setIsExporting(false);
    }
  }

  function mapAttendanceStudents(records, enrollments) {
    const enrollmentMap = Object.fromEntries(
      enrollments.map(enrollment => [enrollment.studentId, enrollment])
    );
    return records.map(record => {
      const enrollment = record.studentId ? enrollmentMap[record.studentId] : null;
      const recordedAt = record.recordedAt ? new Date(record.recordedAt) : null;
      return {
        recordId: record.id,
        number: record.studentNumber || enrollment?.studentNumber || '',
        name: record.studentName || enrollment?.fullName || 'Name unavailable',
        studentId: record.studentId,
        status: record.status,
        originalStatus: record.originalStatus || record.status,
        corrected: Boolean(record.correctedAt),
        time: record.originalStatus === 'Absent' && record.correctedAt
          ? 'Manual correction'
          : recordedAt && !Number.isNaN(recordedAt.getTime())
          ? formatCheckInTime(recordedAt)
          : '—',
      };
    });
  }

  async function showSession(session) {
    const requestId = ++recordsRequestId.current;
    setSelectedSession(session);
    setSessionOpen(true);
    setRecordsError('');
    setCorrectionFeedback(null);
    const cachedRecords = sessionRecords[session.id];
    if (cachedRecords) {
      setRecordsLoading(false);
      return;
    }

    setRecordsLoading(true);
    try {
      const user = auth.currentUser;
      if (!user) throw new Error('Sign in to view attendance records.');
      const idToken = await user.getIdToken();
      const [records, enrollments] = await Promise.all([
        attendanceRecordsLoader.current.load(session, idToken),
        requestInstructorClassEnrollments(idToken, session.classId),
      ]);
      if (requestId !== recordsRequestId.current) return;
      const students = mapAttendanceStudents(records, enrollments);
      setSessionRecords(current => ({
        ...current,
        [session.id]: {
          students,
          present: records.filter(record => record.status === 'Present').length,
          absent: records.filter(record => record.status === 'Absent').length,
        },
      }));
      setSessionTotals(current => ({
        ...current,
        [`${session.classId}/${session.id}`]: {
          status: 'loaded',
          ...summarizeAttendanceRecords(records),
        },
      }));
    } catch (loadError) {
      if (requestId !== recordsRequestId.current) return;
      setRecordsError(loadError instanceof Error
        ? loadError.message
        : 'Unable to load attendance records.');
    } finally {
      if (requestId === recordsRequestId.current) setRecordsLoading(false);
    }
  }

  function requestAttendanceCorrection(student) {
    if (!selectedSession || correctingStudentId || attendanceCorrection) return;
    setCorrectionFeedback(null);
    setAttendanceCorrection({
      session: selectedSession,
      student,
      proposedStatus: student.status === 'Present' ? 'Absent' : 'Present',
    });
  }

  async function confirmAttendanceCorrection() {
    const correction = attendanceCorrection;
    if (!correction || correctingStudentId) return;
    const { session, student, proposedStatus } = correction;

    setCorrectionFeedback(null);
    setCorrectingStudentId(student.recordId);
    try {
      const user = auth.currentUser;
      if (!user) throw new Error('Sign in to correct attendance records.');
      const correctedRecord = await correctAttendanceRecordRequest(
        await user.getIdToken(),
        session.classId,
        session.id,
        student.recordId,
        student.status,
        proposedStatus
      );
      attendanceRecordsLoader.current.update(session, student.recordId, correctedRecord);
      setSessionRecords(current => {
        const saved = current[session.id];
        if (!saved) return current;
        const students = saved.students.map(item => (
          item.recordId === student.recordId
            ? {
              ...item,
              status: correctedRecord.status,
              originalStatus: correctedRecord.originalStatus,
              corrected: true,
              time: correctedRecord.originalStatus === 'Absent'
                ? 'Manual correction'
                : item.time,
            }
            : item
        ));
        return {
          ...current,
          [session.id]: {
            ...saved,
            students,
            present: students.filter(item => item.status === 'Present').length,
            absent: students.filter(item => item.status === 'Absent').length,
          },
        };
      });
      setSessionTotals(current => ({
        ...current,
        [`${session.classId}/${session.id}`]: {
          status: 'loaded',
          ...summarizeAttendanceRecords(
            sessionRecords[session.id]?.students?.map(item => (
              item.recordId === student.recordId
                ? { ...item, status: correctedRecord.status }
                : item
            )) ?? []
          ),
        },
      }));
      setCorrectionFeedback({
        sessionId: session.id,
        message: `${student.name}'s attendance was changed to ${correctedRecord.status}.`,
        isError: false,
      });
    } catch (correctionError) {
      setCorrectionFeedback({
        sessionId: session.id,
        message: correctionError instanceof Error
          ? correctionError.message
          : 'Unable to correct this attendance record. Please try again.',
        isError: true,
      });
    } finally {
      setCorrectingStudentId('');
      setAttendanceCorrection(null);
    }
  }

  function closeSession() {
    recordsRequestId.current += 1;
    setSessionOpen(false);
    setSelectedSession(null);
    setRecordsLoading(false);
    setRecordsError('');
    setCorrectionFeedback(null);
  }

  if (!classesError && (isLoadingClasses || isLoading)) {
    return <AppShell activePage="attendance-log"><PageSkeleton page="attendance-log.html" /></AppShell>;
  }

  return (
    <AppShell activePage="attendance-log">
      <PageHeading eyebrow="RECORDS" title="Attendance Log" description="Review finalized attendance sessions and export records.">
        <button className="btn btn-primary attendance-export-button" type="button" onClick={openExport}>
          <Icon name="download" size={17} />
          <span>Export Excel</span>
        </button>
      </PageHeading>
      {classesError && classes.length === 0
        ? <ErrorPanel onRetry={() => refreshClasses(true)}>{classesError}</ErrorPanel>
        : error
          ? <ErrorPanel onRetry={loadSessions}>{error}</ErrorPanel>
          : isLoading
            ? <TableSkeleton columns={5} rows={6} label="Loading attendance sessions" />
            : sessions.length === 0
              ? <div className="empty-inline">No finalized attendance sessions are available.</div>
              : <>
                  <div className="stats-grid"><div className="stat-card"><span className="muted">Saved sessions</span><strong>{sessions.length}</strong></div><div className="stat-card"><span className="muted">Class sections</span><strong>{new Set(sessions.map(session => session.classId)).size}</strong></div></div>
                  <section className="panel">
                    <div className="panel-heading"><div><h2>Filter records</h2><p className="muted">Narrow the archive by class, date, or search term.</p></div></div>
                    <div className="filter-grid">
                      <label>Class section<select value={classFilter} onChange={event => setClassFilter(event.target.value)}><option value="all">All classes</option>{classOptions.map(([id, name]) => <option value={id} key={id}>{name}</option>)}</select></label>
                      <label>Date selection<select value={dateMode} onChange={event => setDateMode(event.target.value)}><option value="all">All dates</option><option value="range">Date range</option><option value="selected">Individual dates</option></select></label>
                      <label className="search-label">Search<input type="search" placeholder="Search class or date" value={search} onChange={event => setSearch(event.target.value)} /></label>
                    </div>
                    {dateMode === 'range' && <div className="filter-grid attendance-date-range-grid">
                      <AttendanceDatePicker label="Start date" value={from} onChange={setFrom} rangeStart={from} rangeEnd={through} />
                      <AttendanceDatePicker label="End date" value={through} onChange={setThrough} rangeStart={from} rangeEnd={through} />
                    </div>}
                    {dateMode === 'selected' && <div className="date-picker-row attendance-date-picker-row">
                      <AttendanceDatePicker label="Add date" value={dateToAdd} onChange={setDateToAdd} selectedDates={selectedDates} className="individual-date-picker" />
                      <button className="btn btn-outline attendance-add-date" type="button" onClick={addDate} disabled={!dateToAdd}>Add date</button>
                      <div className="chip-list selected-dates attendance-selected-dates" aria-label="Selected dates">
                        {selectedDates.map(date => <button className="chip" type="button" key={date} aria-label={`Remove ${displayDate(date)}`} onClick={() => setSelectedDates(current => current.filter(value => value !== date))}>{displayDate(date)} ×</button>)}
                      </div>
                    </div>}
                  </section>
                  <section className="panel">
                    <div className="panel-heading"><div><h2>Saved attendance sessions</h2><p className="muted">Open a session to inspect its student-level records.</p></div><span className="muted small" role="status" aria-live="polite">{rows.length} session(s)</span></div>
                    {visibleTotalsLoading && <ListSkeleton rows={2} label="Loading attendance totals" />}
                    {visibleTotalsError && <p className="error-text" role="alert">{totalsErrorMessage || 'Unable to load attendance totals.'} <button className="btn btn-outline" type="button" onClick={() => setTotalsRetry(current => current + 1)}>Retry totals</button></p>}
                    <div className="table-wrap"><table><thead><tr><th>Attendance date</th><th>Class section</th><th>Present</th><th>Absent</th><th>Action</th></tr></thead><tbody>
                      {rows.map(session => {
                        const totals = sessionTotals[`${session.classId}/${session.id}`];
                        const present = totals?.status === 'loaded' ? totals.present : totals?.status === 'error' ? '—' : '…';
                        const absent = totals?.status === 'loaded' ? totals.absent : totals?.status === 'error' ? '—' : '…';
                        const sessionKey = `${session.classId}/${session.id}`;
                        const classLabel = attendanceClassLabel(session);
                        return <tr key={sessionKey}><td>{new Date(`${session.date}T00:00:00`).toLocaleDateString()}</td><td><strong>{classLabel}</strong></td><td><span className="status status-present" aria-label={totals?.status === 'loaded' ? `${present} present` : `Present total ${totals?.status ?? 'loading'}`}>{present}</span></td><td><span className="status status-absent" aria-label={totals?.status === 'loaded' ? `${absent} absent` : `Absent total ${totals?.status ?? 'loading'}`}>{absent}</span></td><td><AttendanceSessionActions
                          session={session}
                          isBusy={Boolean(deletingSessionKey)}
                          onView={showSession}
                          onDelete={openSessionDelete}
                        /></td></tr>;
                      })}
                    </tbody></table></div>
                    {rows.length === 0 && <div className="empty-inline">No attendance sessions match the selected filters.</div>}
                  </section>
                </>}

      {sessionDeleteFeedback && !sessionToDelete && <p
        className={sessionDeleteFeedback.isError ? 'error-text attendance-delete-feedback' : 'attendance-delete-success'}
        role={sessionDeleteFeedback.isError ? 'alert' : 'status'}
        aria-live={sessionDeleteFeedback.isError ? 'assertive' : 'polite'}
      >{sessionDeleteFeedback.message}</p>}

      <ModalDialog open={exportOpen} onClose={() => setExportOpen(false)} className="dialog attendance-export-dialog" labelledBy="export-dialog-title" describedBy="export-dialog-description">
        <div className="dialog-head"><div><h2 id="export-dialog-title">Export to Excel</h2><p className="muted" id="export-dialog-description">Create an Excel attendance workbook for your selected classes and dates.</p></div><DialogCloseButton onClick={() => setExportOpen(false)} /></div>
        <div className="dialog-body">
          <div className="export-date-settings">
            <label className="export-date-mode">Date selection<select value={exportMode} onChange={event => setExportMode(event.target.value)}><option value="all">All dates</option><option value="range">Date range</option><option value="selected">Individual dates</option></select></label>
          </div>
          <fieldset className="export-class-selection">
            <legend>Class selection</legend>
            <div className="export-class-selection-heading">
              <span className="export-class-selection-count" role="status" aria-live="polite">
                {selectedExportClassIds.length} of {availableExportClassIds.length} classes selected
              </span>
              <div className="export-class-selection-actions">
                <button className="btn btn-outline" type="button" disabled={selectedExportClassIds.length === availableExportClassIds.length} onClick={() => setExportClassSelection(selectAllExportClassIds(classes))}>Select all</button>
                <button className="btn btn-outline" type="button" disabled={selectedExportClassIds.length === 0} onClick={() => setExportClassSelection([])}>Deselect all</button>
              </div>
            </div>
            {isLoadingClasses && classes.length === 0
              ? <ListSkeleton rows={3} label="Loading classes for export" />
              : classesError && classes.length === 0
                ? <p className="error-text" role="alert">{classesError}</p>
                : classes.length === 0
                  ? <p className="muted small">No classes are available to export.</p>
                  : <div className="export-class-options">
                    {classes.map(classItem => {
                      const classLabel = classItem.name && classItem.section
                        ? `${classItem.name} · ${classItem.section}`
                        : classItem.name || classItem.section || 'Unnamed class';
                      const isSelected = selectedExportClassIds.includes(classItem.id);
                      return <label className={`export-class-option${isSelected ? ' is-selected' : ''}`} key={classItem.id}>
                        <input
                          type="checkbox"
                          checked={isSelected}
                          onChange={() => toggleExportClass(classItem.id)}
                        />
                        <span>{classLabel}</span>
                      </label>;
                    })}
                  </div>}
          </fieldset>
          {exportMode === 'range' && <div className="filter-grid attendance-date-range-grid export-date-range-grid">
            <AttendanceDatePicker label="Start date" value={exportFrom} onChange={setExportFrom} rangeStart={exportFrom} rangeEnd={exportThrough} />
            <AttendanceDatePicker label="End date" value={exportThrough} onChange={setExportThrough} rangeStart={exportFrom} rangeEnd={exportThrough} />
          </div>}
          {exportMode === 'selected' && <div className="date-picker-row attendance-date-picker-row">
            <AttendanceDatePicker label="Add export date" value={exportDateToAdd} onChange={setExportDateToAdd} selectedDates={exportSelectedDates} className="individual-date-picker" />
            <button className="btn btn-outline attendance-add-date" type="button" onClick={addExportDate} disabled={!exportDateToAdd}>Add date</button>
            <div className="chip-list selected-dates attendance-selected-dates" aria-label="Selected export dates">
              {exportSelectedDates.map(date => <button className="chip" type="button" key={date} aria-label={`Remove export date ${displayDate(date)}`} onClick={() => setExportSelectedDates(current => current.filter(value => value !== date))}>{displayDate(date)} ×</button>)}
            </div>
          </div>}
          <p className="export-help-text small muted">Each selected class is exported to its own worksheet. Attendance dates and session times remain separate.</p>
          {exportRequirementMessage && <p className="export-requirement-message small" role="status">{exportRequirementMessage}</p>}
          {exportError && <p className="error-text" role="alert">{exportError}</p>}
        </div>
        <div className="dialog-actions"><button className="btn btn-outline" type="button" onClick={() => setExportOpen(false)}>Cancel</button><button className="btn btn-primary" type="button" onClick={exportRows} disabled={!canExport || isExporting} aria-busy={isExporting}>{isExporting ? 'Preparing Excel workbook...' : 'Export Excel'}</button></div>
      </ModalDialog>

      <ModalDialog open={sessionOpen} onClose={closeSession} className="dialog dialog-wide" labelledBy="session-dialog-title" describedBy="session-dialog-description">
        {selectedSession && <>
          <div className="dialog-head"><div><h2 id="session-dialog-title">{selectedSession.section} · {selectedSession.date}</h2><p className="muted" id="session-dialog-description">{sessionRecords[selectedSession.id]
            ? `${sessionRecords[selectedSession.id].present} present ${String.fromCharCode(183)} ${sessionRecords[selectedSession.id].absent} absent`
            : 'Student attendance records'}</p></div><DialogCloseButton onClick={closeSession} /></div>
          {correctionFeedback?.sessionId === selectedSession.id && <p
            className={correctionFeedback.isError ? 'error-text' : 'small muted'}
            role={correctionFeedback.isError ? 'alert' : 'status'}
          >{correctionFeedback.message}</p>}
          {recordsLoading
            ? <TableSkeleton columns={5} rows={5} label="Loading student records" />
            : recordsError
              ? <div className="empty-inline"><p className="error-text" role="alert">{recordsError}</p><button className="btn btn-outline" type="button" onClick={() => showSession(selectedSession)}>Retry</button></div>
              : sessionRecords[selectedSession.id]?.students.length === 0
                ? <div className="empty-inline">No attendance records were saved for this session.</div>
                : <div className="table-wrap"><table><thead><tr><th>Student number</th><th>Student name</th><th>Status</th><th>Check-in time</th><th>Action</th></tr></thead><tbody>{(sessionRecords[selectedSession.id]?.students ?? []).map(student => <tr key={student.recordId}><td>{student.number}</td><td>{student.name}</td><td><span className={`status ${student.status === 'Present' ? 'status-present' : 'status-absent'}`}>{student.status}</span>{student.corrected && <small className="muted attendance-correction-label">Corrected</small>}</td><td>{student.time}</td><td><button
                  className="btn btn-outline"
                  type="button"
                  disabled={Boolean(correctingStudentId || attendanceCorrection)}
                  onClick={() => requestAttendanceCorrection(student)}
                  aria-label={`Change ${student.name} from ${student.status} to ${student.status === 'Present' ? 'Absent' : 'Present'}`}
                >{correctingStudentId === student.recordId
                    ? 'Saving...'
                    : `Mark ${student.status === 'Present' ? 'Absent' : 'Present'}`}</button></td></tr>)}</tbody></table></div>}
        </>}
      </ModalDialog>

      <ModalDialog
        open={Boolean(attendanceCorrection)}
        onCancel={event => {
          if (correctingStudentId) event.preventDefault();
        }}
        onClose={() => {
          if (!correctingStudentId) setAttendanceCorrection(null);
        }}
        className="dialog attendance-status-confirm-dialog"
        labelledBy="attendance-status-confirm-title"
        describedBy="attendance-status-confirm-description"
      >
        {attendanceCorrection && <>
          <div className="dialog-head">
            <div>
              <h2 id="attendance-status-confirm-title">Change attendance status?</h2>
              <p className="muted" id="attendance-status-confirm-description">
                Confirm the attendance status change for this saved record.
              </p>
            </div>
          </div>
          <div className="dialog-body attendance-status-confirm-body">
            <div className="attendance-status-confirm-student">
              <span className="small muted">Student</span>
              <strong>{attendanceCorrection.student.name}</strong>
            </div>
            <div
              className="attendance-status-confirm-change"
              aria-label={`Status change: ${attendanceCorrection.student.status} to ${attendanceCorrection.proposedStatus}`}
            >
              <div className="attendance-status-confirm-step">
                <span className="small muted">Current status</span>
                <span className={`status ${attendanceCorrection.student.status === 'Present' ? 'status-present' : 'status-absent'}`}>
                  {attendanceCorrection.student.status}
                </span>
              </div>
              <span className="attendance-status-confirm-arrow" aria-hidden="true">→</span>
              <div className="attendance-status-confirm-step">
                <span className="small muted">New status</span>
                <span className={`status ${attendanceCorrection.proposedStatus === 'Present' ? 'status-present' : 'status-absent'}`}>
                  {attendanceCorrection.proposedStatus}
                </span>
              </div>
            </div>
          </div>
          <div className="dialog-actions">
            <button
              className="btn btn-outline"
              type="button"
              autoFocus
              onClick={() => setAttendanceCorrection(null)}
              disabled={Boolean(correctingStudentId)}
            >Cancel</button>
            <button
              className="btn btn-primary"
              type="button"
              onClick={confirmAttendanceCorrection}
              disabled={Boolean(correctingStudentId)}
              aria-busy={Boolean(correctingStudentId)}
            >{correctingStudentId ? 'Saving...' : 'Confirm Change'}</button>
          </div>
        </>}
      </ModalDialog>

      <ModalDialog
        open={Boolean(sessionToDelete)}
        onCancel={event => {
          if (deletingSessionKeyRef.current) event.preventDefault();
        }}
        onClose={() => {
          if (!deletingSessionKeyRef.current) setSessionToDelete(null);
        }}
        className="dialog attendance-delete-session-dialog"
        labelledBy="delete-session-title"
        describedBy="delete-session-description"
      >
        <div className="dialog-head"><div>
          <h2 id="delete-session-title">Delete attendance session?</h2>
          <p className="muted" id="delete-session-description">
            Are you sure you want to permanently delete this attendance session and all its associated attendance records? This action cannot be undone.
          </p>
        </div></div>
        {sessionDeleteFeedback?.isError && <p className="error-text attendance-delete-feedback" role="alert">{sessionDeleteFeedback.message}</p>}
        <div className="dialog-actions">
          <button className="btn btn-outline" type="button" onClick={() => setSessionToDelete(null)} disabled={Boolean(deletingSessionKey)}>Cancel</button>
          <button className="btn btn-danger" type="button" onClick={deleteSelectedSession} disabled={Boolean(deletingSessionKey)} aria-busy={Boolean(deletingSessionKey)}>
            {deletingSessionKey ? 'Deleting...' : 'Delete session'}
          </button>
        </div>
      </ModalDialog>
    </AppShell>
  );
}
