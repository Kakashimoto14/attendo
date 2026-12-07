export const ATTENDANCE_QR_REFRESH_INTERVAL_MS = 30_000;
export const ATTENDANCE_QR_TOKEN_TTL_SECONDS = 30;

export function finalizedAttendanceSessions(sessions) {
  return sessions.filter(session => (
    session.status === 'ended'
    && session.finalizationStatus === 'complete'
  ));
}

export function attendanceClassLabel(session) {
  const classDetails = [session.section, session.className]
    .map(value => typeof value === 'string' ? value.trim() : '')
    .filter(Boolean)
    .join(' - ');
  return classDetails || 'Class information unavailable';
}

export function summarizeAttendanceRecords(records) {
  return {
    present: records.filter(record => record.status === 'Present').length,
    absent: records.filter(record => record.status === 'Absent').length,
  };
}

export function filterAttendanceSessions(
  sessions,
  { classFilter = 'all', search = '', dateMode = 'all', from = '', through = '', selectedDates = [] } = {}
) {
  return sessions.filter(session => {
    if (classFilter !== 'all' && session.classId !== classFilter) return false;
    if (search && !(`${session.section} ${session.className} ${session.date}`).toLowerCase().includes(search.trim().toLowerCase())) return false;
    if (dateMode === 'range' && ((from && session.date < from) || (through && session.date > through))) return false;
    if (dateMode === 'selected' && (!selectedDates.length || !selectedDates.includes(session.date))) return false;
    return true;
  });
}

export function filterExportSessions(
  sessions,
  { classFilter = 'all', selectedClassIds = null, mode = 'all', from = '', through = '', selectedDates = [] } = {}
) {
  return sessions.filter(session => {
    if (classFilter !== 'all' && session.classId !== classFilter) return false;
    if (Array.isArray(selectedClassIds) && !selectedClassIds.includes(session.classId)) return false;
    if (mode === 'range' && ((from && session.date < from) || (through && session.date > through))) return false;
    if (mode === 'selected' && (!selectedDates.length || !selectedDates.includes(session.date))) return false;
    return true;
  });
}

export function defaultExportClassIds(classes, classFilter = 'all') {
  const classIds = classes.map(classItem => classItem.id).filter(Boolean);
  return classFilter === 'all'
    ? classIds
    : classIds.filter(classId => classId === classFilter);
}

export function selectAllExportClassIds(classes) {
  return defaultExportClassIds(classes);
}

export function toggleExportClassSelection(selectedClassIds, classId) {
  return selectedClassIds.includes(classId)
    ? selectedClassIds.filter(selectedId => selectedId !== classId)
    : [...selectedClassIds, classId];
}

export function exportSelectionRequirement({
  selectedClassIds = [],
  sessions = [],
  mode = 'all',
  from = '',
  through = '',
  selectedDates = [],
} = {}) {
  if (!selectedClassIds.length) return 'Select at least one class to export.';
  if (mode === 'range' && from && through && from > through) {
    return 'End date must be on or after the start date.';
  }
  if (mode === 'selected' && !selectedDates.length) {
    return 'Select at least one export date.';
  }
  if (!sessions.length) return 'No sessions match the selected dates and classes.';
  return '';
}

export function addDateToSelection(dates, date) {
  return date ? [...new Set([...dates, date])].sort() : dates;
}

export function createAttendanceRecordsLoader(fetchRecords) {
  const cache = new Map();
  const pending = new Map();
  const generations = new Map();

  return {
    load(session, idToken) {
      const key = `${session.classId}/${session.id}`;
      if (cache.has(key)) return Promise.resolve(cache.get(key));
      if (pending.has(key)) return pending.get(key);

      const generation = generations.get(key) ?? 0;
      const request = Promise.resolve()
        .then(() => fetchRecords(session, idToken))
        .then(records => {
          if (!Array.isArray(records)) {
            throw new Error('The instructor service returned invalid attendance records.');
          }
          if ((generations.get(key) ?? 0) === generation) cache.set(key, records);
          return records;
        })
        .finally(() => {
          if (pending.get(key) === request) pending.delete(key);
        });
      pending.set(key, request);
      return request;
    },
    update(session, recordId, updates) {
      const key = `${session.classId}/${session.id}`;
      const records = cache.get(key);
      if (!records) return;
      cache.set(key, records.map(record => (
        record.id === recordId ? { ...record, ...updates } : record
      )));
    },
    invalidate(session) {
      const key = `${session.classId}/${session.id}`;
      generations.set(key, (generations.get(key) ?? 0) + 1);
      cache.delete(key);
      pending.delete(key);
    },
  };
}

export function attendanceRecordsToExportRows(
  session,
  records,
  enrollments,
  formatCheckInTime
) {
  const enrollmentMap = Object.fromEntries(
    enrollments.map(enrollment => [enrollment.studentId, enrollment])
  );
  return records.map(record => {
    const enrollment = enrollmentMap[record.studentId];
    const recordedAt = record.recordedAt ? new Date(record.recordedAt) : null;
    return {
      classId: session.classId,
      section: session.section,
      sessionId: session.id,
      date: session.date,
      startedAt: session.startedAt || '',
      sessionTime: session.startedAt ? formatSessionStartTime(session.startedAt) : 'Time unavailable',
      studentId: record.studentId || null,
      studentNumber: record.studentNumber || enrollment?.studentNumber || '',
      studentName: record.studentName || enrollment?.fullName || 'Name unavailable',
      checkInTime: record.originalStatus === 'Absent' && record.correctedAt
        ? '—'
        : recordedAt && !Number.isNaN(recordedAt.getTime())
        ? formatCheckInTime(recordedAt)
        : '—',
      status: record.status,
    };
  });
}

function formatSessionStartTime(value) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return 'Time unavailable';
  return `${new Intl.DateTimeFormat('en-GB', {
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
    timeZone: 'UTC',
  }).format(date)} UTC`;
}

function attendanceReportForClass(rows, selectedSessions = []) {
  const sessionMap = new Map();
  selectedSessions.forEach(session => {
    const key = `${session.classId}/${session.id}`;
    sessionMap.set(key, {
      key,
      classId: session.classId,
      date: session.date,
      startedAt: session.startedAt || '',
      sessionTime: session.startedAt
        ? formatSessionStartTime(session.startedAt)
        : session.sessionTime || 'Time unavailable',
    });
  });
  rows.forEach(row => {
    const key = `${row.classId}/${row.sessionId}`;
    if (!sessionMap.has(key)) {
      sessionMap.set(key, {
        key,
        date: row.date,
        startedAt: row.startedAt || '',
        sessionTime: row.sessionTime || 'Time unavailable',
      });
    }
  });
  const sessions = [...sessionMap.values()].sort((left, right) => (
    left.date.localeCompare(right.date)
    || (Date.parse(left.startedAt) || 0) - (Date.parse(right.startedAt) || 0)
    || left.sessionTime.localeCompare(right.sessionTime)
  ));

  const timeCountsByDate = new Map();
  sessions.forEach(session => {
    const countKey = `${session.date}/${session.sessionTime}`;
    timeCountsByDate.set(countKey, (timeCountsByDate.get(countKey) || 0) + 1);
    const occurrence = timeCountsByDate.get(countKey);
    if (occurrence > 1) session.sessionTime = `${session.sessionTime} · Session ${occurrence}`;
    else if (sessions.some(other => other !== session
      && other.date === session.date
      && other.sessionTime === session.sessionTime)) {
      session.sessionTime = `${session.sessionTime} · Session 1`;
    }
  });

  const studentsByKey = new Map();
  rows.forEach((row, index) => {
    const identityKey = row.studentId
      ? `id:${row.studentId}`
      : row.studentNumber || row.studentName
        ? `identity:${row.studentNumber}\u0000${row.studentName}`
        : `record:${row.sessionId}:${row.recordId || index}`;
    if (!studentsByKey.has(identityKey)) {
      studentsByKey.set(identityKey, {
        studentNumber: row.studentNumber,
        studentName: row.studentName,
        cells: new Map(),
      });
    }
    const student = studentsByKey.get(identityKey);
    if (!student.studentNumber && row.studentNumber) student.studentNumber = row.studentNumber;
    if ((!student.studentName || student.studentName === 'Name unavailable')
      && row.studentName && row.studentName !== 'Name unavailable') {
      student.studentName = row.studentName;
    }
    const sessionKey = `${row.classId}/${row.sessionId}`;
    const status = row.status === 'Present' ? 'P' : row.status === 'Absent' ? 'A' : '';
    if (!status) return;
    const statuses = student.cells.get(sessionKey) || new Set();
    statuses.add(status);
    student.cells.set(sessionKey, statuses);
  });

  const students = [...studentsByKey.values()].map(student => {
    const cells = sessions.map(session => {
      const statuses = student.cells.get(session.key) || new Set();
      return [...statuses].sort().join('/');
    });
    return {
      studentNumber: student.studentNumber || '',
      studentName: student.studentName || 'Name unavailable',
      cells,
      presentTotal: cells.reduce((total, value) => total + (value.includes('P') ? 1 : 0), 0),
      absentTotal: cells.reduce((total, value) => total + (value.includes('A') ? 1 : 0), 0),
    };
  }).sort((left, right) => (
    left.studentNumber.localeCompare(right.studentNumber)
    || left.studentName.localeCompare(right.studentName)
  ));

  return { sessions, students };
}

function formatCalendarDate(dateValue) {
  const date = new Date(`${dateValue}T00:00:00Z`);
  if (Number.isNaN(date.getTime())) return dateValue;
  return new Intl.DateTimeFormat('en-US', {
    weekday: 'short', month: 'short', day: 'numeric', timeZone: 'UTC',
  }).format(date);
}

function formatMonthYear(dateValue) {
  const date = new Date(`${dateValue}T00:00:00Z`);
  if (Number.isNaN(date.getTime())) return 'Unknown date';
  return new Intl.DateTimeFormat('en-US', {
    month: 'long', year: 'numeric', timeZone: 'UTC',
  }).format(date);
}

function buildWorksheet(group, selectedSessions = []) {
  const { sessions, students } = attendanceReportForClass(group, selectedSessions);
  const rows = [
    ['Student Number', 'Full Name', ...sessions.map(() => ''), 'Totals', ''],
    ['', '', ...sessions.map(() => ''), 'Present', 'Absent'],
    ['', '', ...sessions.map(session => session.sessionTime), '', ''],
  ];
  sessions.forEach((session, index) => {
    const column = index + 2;
    const startsMonth = index === 0 || sessions[index - 1].date.slice(0, 7) !== session.date.slice(0, 7);
    const startsDate = index === 0 || sessions[index - 1].date !== session.date;
    rows[0][column] = startsMonth ? formatMonthYear(session.date) : '';
    rows[1][column] = startsDate ? formatCalendarDate(session.date) : '';
  });
  students.forEach(student => rows.push([
    student.studentNumber,
    student.studentName,
    ...student.cells,
    String(student.presentTotal),
    String(student.absentTotal),
  ]));

  const merges = ['A1:A3', 'B1:B3'];
  let groupStart = 0;
  while (groupStart < sessions.length) {
    let groupEnd = groupStart;
    while (groupEnd + 1 < sessions.length
      && sessions[groupEnd + 1].date.slice(0, 7) === sessions[groupStart].date.slice(0, 7)) groupEnd += 1;
    const firstColumn = columnNameFor(groupStart + 2);
    const finalColumn = columnNameFor(groupEnd + 2);
    merges.push(`${firstColumn}1:${finalColumn}1`);
    groupStart = groupEnd + 1;
  }
  groupStart = 0;
  while (groupStart < sessions.length) {
    let groupEnd = groupStart;
    while (groupEnd + 1 < sessions.length && sessions[groupEnd + 1].date === sessions[groupStart].date) groupEnd += 1;
    if (groupEnd > groupStart) {
      merges.push(`${columnNameFor(groupStart + 2)}2:${columnNameFor(groupEnd + 2)}2`);
    }
    groupStart = groupEnd + 1;
  }
  merges.push(`${columnNameFor(sessions.length + 2)}1:${columnNameFor(sessions.length + 3)}1`);
  merges.push(`${columnNameFor(sessions.length + 2)}2:${columnNameFor(sessions.length + 2)}3`);
  merges.push(`${columnNameFor(sessions.length + 3)}2:${columnNameFor(sessions.length + 3)}3`);

  const cellStyles = rows.map((row, rowIndex) => row.map((value, columnIndex) => {
    if (rowIndex === 0) return 1;
    if (rowIndex === 1) return columnIndex < 2 ? 1 : columnIndex >= sessions.length + 2 ? 1 : 7;
    if (rowIndex === 2) return columnIndex < 2 || columnIndex >= sessions.length + 2 ? 1 : 8;
    if (columnIndex < 2) return 9;
    if (columnIndex === sessions.length + 2 || columnIndex === sessions.length + 3) return 5;
    if (value === 'P') return 3;
    if (value === 'A') return 4;
    if (String(value).includes('/')) return 8;
    return 0;
  }));
  const numberWidth = Math.min(32, Math.max(15, ...students.map(student => student.studentNumber.length + 2)));
  const nameWidth = Math.min(48, Math.max(20, ...students.map(student => student.studentName.length + 2)));
  const columnWidths = [
    numberWidth,
    nameWidth,
    ...sessions.map(session => Math.min(28, Math.max(
      14,
      session.sessionTime.length + 2,
      formatCalendarDate(session.date).length + 2,
    ))),
    13,
    13,
  ];
  return {
    name: group[0]?.section || selectedSessions[0]?.section || 'Class',
    rows,
    cellStyles,
    merges,
    columnWidths,
  };
}

function columnNameFor(index) {
  let name = '';
  let value = index + 1;
  while (value > 0) {
    const remainder = (value - 1) % 26;
    name = String.fromCharCode(65 + remainder) + name;
    value = Math.floor((value - 1) / 26);
  }
  return name;
}

function groupAttendanceRows(rows, sessions) {
  const groups = new Map();
  [...sessions, ...rows].forEach(item => {
    if (!groups.has(item.classId)) groups.set(item.classId, { rows: [], sessions: [] });
    if (Object.hasOwn(item, 'sessionId')) groups.get(item.classId).rows.push(item);
    else groups.get(item.classId).sessions.push(item);
  });
  return [...groups.values()];
}

export function attendanceRowsToWorksheets(rows, selectedSessions = []) {
  return groupAttendanceRows(rows, selectedSessions).map(group => {
    return buildWorksheet(group.rows, group.sessions);
  });
}
