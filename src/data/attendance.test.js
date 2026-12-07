import assert from 'node:assert/strict';
import test from 'node:test';
import { strFromU8, unzipSync } from 'fflate';
import { createXlsx } from './exportXlsx.js';
import {
  attendanceClassLabel,
  addDateToSelection,
  ATTENDANCE_QR_REFRESH_INTERVAL_MS,
  ATTENDANCE_QR_TOKEN_TTL_SECONDS,
  attendanceRecordsToExportRows,
  attendanceRowsToWorksheets,
  createAttendanceRecordsLoader,
  defaultExportClassIds,
  exportSelectionRequirement,
  filterExportSessions,
  filterAttendanceSessions,
  finalizedAttendanceSessions,
  selectAllExportClassIds,
  summarizeAttendanceRecords,
  toggleExportClassSelection,
} from './attendance.js';

test('QR tokens refresh every 30 seconds and use the same lifetime', () => {
  assert.equal(ATTENDANCE_QR_TOKEN_TTL_SECONDS, 30);
  assert.equal(ATTENDANCE_QR_REFRESH_INTERVAL_MS, 30_000);
});

const session = {
  id: 'session-final',
  classId: 'class-1',
  section: 'IT 3-A',
  className: 'Information Management',
  date: '2026-11-15',
};

const records = [
  {
    studentId: 'student-1',
    classId: 'class-1',
    sessionId: 'session-final',
    status: 'Present',
    recordedAt: '2026-11-15T02:15:00Z',
  },
  {
    studentId: 'student-2',
    classId: 'class-1',
    sessionId: 'session-final',
    status: 'Absent',
    recordedAt: '2026-11-15T03:00:00Z',
  },
];

const enrollments = [
  { studentId: 'student-1', studentNumber: '2026-0001', fullName: 'Ava Student' },
  { studentId: 'student-2', studentNumber: '2026-0002', fullName: 'Ben Student' },
];

const formatCheckInTime = date => date.toISOString();

test('Attendance Log class labels include section and gracefully handle missing information', () => {
  assert.equal(
    attendanceClassLabel({ section: 'BSIT 3B', className: 'HUMCI' }),
    'BSIT 3B - HUMCI',
  );
  assert.equal(attendanceClassLabel({ section: 'BSIT 3B' }), 'BSIT 3B');
  assert.equal(
    attendanceClassLabel({}),
    'Class information unavailable',
  );
});

test('QR auto-refresh interval is exactly 30 seconds', () => {
  assert.equal(ATTENDANCE_QR_REFRESH_INTERVAL_MS, 30_000);
});

test('only ended, completely finalized sessions enter the Attendance Log', () => {
  const sessions = [
    { id: 'finished', status: 'ended', finalizationStatus: 'complete' },
    { id: 'finished-legacy', status: 'ended', finalizationStatus: 'complete' },
    { id: 'active', status: 'active', finalizationStatus: 'not_started' },
    { id: 'pending', status: 'ended', finalizationStatus: 'pending' },
    { id: 'incomplete', status: 'ended', finalizationStatus: 'not_started' },
    { id: 'active-complete', status: 'active', finalizationStatus: 'complete' },
  ];

  assert.deepEqual(
    finalizedAttendanceSessions(sessions).map(item => item.id),
    ['finished', 'finished-legacy'],
  );
});

test('Attendance Log automatically derives visible session totals from saved records', async () => {
  const visibleSessions = [session];
  const loader = createAttendanceRecordsLoader(async requestedSession => {
    assert.equal(requestedSession.id, session.id);
    return records;
  });
  const loaded = await Promise.all(visibleSessions.map(async item => ({
    id: item.id,
    ...summarizeAttendanceRecords(await loader.load(item, 'test-token')),
  })));

  assert.deepEqual(loaded, [{ id: session.id, present: 1, absent: 1 }]);
});

test('deleting a session invalidates only that session record cache', async () => {
  const otherSession = { ...session, id: 'session-other' };
  const requestCounts = new Map();
  const loader = createAttendanceRecordsLoader(async requestedSession => {
    requestCounts.set(
      requestedSession.id,
      (requestCounts.get(requestedSession.id) ?? 0) + 1
    );
    return requestedSession.id === session.id ? records : [records[0]];
  });

  await loader.load(session, 'test-token');
  await loader.load(otherSession, 'test-token');
  loader.invalidate(session);
  await loader.load(session, 'test-token');
  await loader.load(otherSession, 'test-token');

  assert.deepEqual(Object.fromEntries(requestCounts), {
    [session.id]: 2,
    [otherSession.id]: 1,
  });
});

test('invalidated in-flight attendance records are not restored to the deleted session cache', async () => {
  let requestCount = 0;
  const loader = createAttendanceRecordsLoader(async () => {
    requestCount += 1;
    return [records[0]];
  });

  const pendingLoad = loader.load(session, 'test-token');
  loader.invalidate(session);
  await loader.load(session, 'test-token');
  await pendingLoad;
  await loader.load(session, 'test-token');

  assert.equal(requestCount, 2);
});

test('Attendance Log filters determine which session totals are requested', () => {
  const sessions = [
    session,
    { ...session, id: 'session-next', classId: 'class-2', section: 'IT 3-B', className: 'Business Analytics', date: '2026-11-16' },
  ];

  assert.deepEqual(filterAttendanceSessions(sessions, {
    classFilter: 'class-2',
    dateMode: 'range',
    from: '2026-11-16',
    through: '2026-11-16',
    search: 'IT 3-B',
  }).map(item => item.id), ['session-next']);
  assert.deepEqual(filterAttendanceSessions(sessions, {
    dateMode: 'selected',
    selectedDates: ['2026-11-15'],
  }).map(item => item.id), [session.id]);
  assert.deepEqual(filterAttendanceSessions(sessions, {
    search: 'Business Analytics',
  }).map(item => item.id), ['session-next']);
});

test('export date ranges and selected dates filter independently from page filters', () => {
  const sessions = [
    session,
    { ...session, id: 'session-next', date: '2026-11-16' },
  ];
  const selectedDates = addDateToSelection([], '2026-11-16');
  assert.deepEqual(addDateToSelection(selectedDates, '2026-11-15'), [
    '2026-11-15', '2026-11-16',
  ]);
  assert.deepEqual(filterExportSessions(sessions, {
    mode: 'selected', selectedDates,
  }).map(item => item.id), ['session-next']);
  assert.deepEqual(filterExportSessions(sessions, {
    mode: 'range', from: '2026-11-15', through: '2026-11-15',
  }).map(item => item.id), [session.id]);
});

test('export class selection supports current-class defaults, Select All, and Deselect All', () => {
  const classes = [
    { id: 'class-1', section: 'IT 3-A' },
    { id: 'class-2', section: 'IT 3-B' },
  ];

  assert.deepEqual(defaultExportClassIds(classes), ['class-1', 'class-2']);
  assert.deepEqual(defaultExportClassIds(classes, 'class-2'), ['class-2']);
  assert.deepEqual(selectAllExportClassIds(classes), ['class-1', 'class-2']);
  assert.deepEqual(toggleExportClassSelection(['class-1', 'class-2'], 'class-1'), ['class-2']);
  assert.deepEqual(toggleExportClassSelection(['class-2'], 'class-1'), ['class-2', 'class-1']);
  const sessions = [
    { ...session, classId: 'class-1' },
    { ...session, classId: 'class-2' },
  ];
  assert.deepEqual(filterExportSessions(sessions, { selectedClassIds: ['class-2'] })
    .map(item => item.classId), ['class-2']);
  assert.deepEqual(filterExportSessions(sessions, { selectedClassIds: ['class-1', 'class-2'] })
    .map(item => item.classId), ['class-1', 'class-2']);
  assert.deepEqual(filterExportSessions(sessions, { selectedClassIds: [] }), []);
});

test('export requires a class and validates class selection together with date filters', () => {
  const sessions = [
    { ...session, classId: 'class-1', date: '2026-11-15' },
    { ...session, classId: 'class-2', id: 'session-next', date: '2026-11-16' },
  ];
  assert.equal(exportSelectionRequirement({ selectedClassIds: [], sessions }), 'Select at least one class to export.');

  const rangeSessions = filterExportSessions(sessions, {
    selectedClassIds: ['class-2'],
    mode: 'range',
    from: '2026-11-16',
    through: '2026-11-16',
  });
  assert.deepEqual(rangeSessions.map(item => item.id), ['session-next']);
  assert.equal(exportSelectionRequirement({
    selectedClassIds: ['class-2'], sessions: rangeSessions, mode: 'range',
    from: '2026-11-16', through: '2026-11-16',
  }), '');

  const individualSessions = filterExportSessions(sessions, {
    selectedClassIds: ['class-1'],
    mode: 'selected',
    selectedDates: ['2026-11-15'],
  });
  assert.deepEqual(individualSessions.map(item => item.id), [session.id]);
  assert.equal(exportSelectionRequirement({
    selectedClassIds: ['class-1'], sessions: individualSessions,
    mode: 'selected', selectedDates: ['2026-11-15'],
  }), '');
  assert.equal(exportSelectionRequirement({
    selectedClassIds: ['class-1'], sessions: [], mode: 'selected', selectedDates: [],
  }), 'Select at least one export date.');
});

test('a session without saved attendance records displays zero Present and Absent totals', async () => {
  const loader = createAttendanceRecordsLoader(async () => []);
  assert.deepEqual(summarizeAttendanceRecords(await loader.load(session, 'test-token')), {
    present: 0,
    absent: 0,
  });
});

test('attendance totals show loading through a shared request and expose retry after errors', async () => {
  let resolveRecords;
  let requests = 0;
  const loader = createAttendanceRecordsLoader(() => {
    requests += 1;
    return new Promise(resolve => { resolveRecords = resolve; });
  });
  const firstLoad = loader.load(session, 'test-token');
  const duplicateLoad = loader.load(session, 'test-token');
  assert.equal(requests, 0, 'request begins asynchronously');
  await Promise.resolve();
  assert.equal(requests, 1);
  resolveRecords(records);
  assert.deepEqual(await firstLoad, records);
  assert.deepEqual(await duplicateLoad, records);

  let attempts = 0;
  const retryLoader = createAttendanceRecordsLoader(async () => {
    attempts += 1;
    if (attempts === 1) throw new Error('Network unavailable');
    return [];
  });
  await assert.rejects(retryLoader.load(session, 'test-token'), /Network unavailable/);
  assert.deepEqual(await retryLoader.load(session, 'test-token'), []);
  assert.equal(attempts, 2);
});

test('export rows are built only from saved records and skip sessions with none', () => {
  const rows = attendanceRecordsToExportRows(
    session,
    records,
    enrollments,
    formatCheckInTime,
  );

  assert.equal(attendanceRecordsToExportRows(
    session,
    [],
    enrollments,
    formatCheckInTime,
  ).length, 0);
  assert.deepEqual(rows.map(row => [row.studentNumber, row.studentName, row.status]), [
    ['2026-0001', 'Ava Student', 'Present'],
    ['2026-0002', 'Ben Student', 'Absent'],
  ]);

  const correctedAbsent = attendanceRecordsToExportRows(
    session,
    [{
      ...records[1],
      status: 'Present',
      originalStatus: 'Absent',
      correctedAt: '2026-11-15T04:00:00Z',
    }],
    enrollments,
    formatCheckInTime,
  );
  assert.equal(correctedAbsent[0].checkInTime, '—');
});

test('retained deleted-student attendance exports saved identity without the Firebase UID', () => {
  const retained = {
    id: 'opaque-record-7H2m',
    classId: 'class-1',
    sessionId: 'session-final',
    studentId: null,
    studentName: 'Ava Student',
    studentNumber: '2026-0001',
    status: 'Present',
    recordedAt: '2026-11-15T02:15:00Z',
  };
  const rows = attendanceRecordsToExportRows(
    session,
    [retained],
    [],
    formatCheckInTime,
  );

  assert.equal(rows[0].studentName, 'Ava Student');
  assert.equal(rows[0].studentNumber, '2026-0001');
  assert.equal(rows[0].status, 'Present');
  const worksheet = attendanceRowsToWorksheets(rows)[0];
  assert.ok(worksheet.rows.some(row => row.includes('Ava Student')));
  assert.equal(JSON.stringify(worksheet).includes('student-1'), false);
});

test('Excel report preserves different statuses in separate same-date session columns', () => {
  const morning = { ...session, id: 'session-morning', startedAt: '2026-11-15T09:00:00Z' };
  const afternoon = { ...session, id: 'session-afternoon', startedAt: '2026-11-15T14:30:00Z' };
  const noRecords = { ...session, id: 'session-empty', startedAt: '2026-11-15T12:00:00Z' };
  const reportRows = [
    ...attendanceRecordsToExportRows(morning, [records[0]], enrollments, formatCheckInTime),
    ...attendanceRecordsToExportRows(afternoon, [records[1]], enrollments, formatCheckInTime),
  ];
  const [worksheetData] = attendanceRowsToWorksheets(reportRows, [noRecords]);
  assert.deepEqual(worksheetData.rows.slice(0, 3), [
    ['Student Number', 'Full Name', 'November 2026', '', '', 'Totals', ''],
    ['', '', 'Sun, Nov 15', '', '', 'Present', 'Absent'],
    ['', '', '09:00 UTC', '12:00 UTC', '14:30 UTC', '', ''],
  ]);
  assert.deepEqual(worksheetData.rows[3], ['2026-0001', 'Ava Student', 'P', '', '', '1', '0']);
  assert.deepEqual(worksheetData.rows[4], ['2026-0002', 'Ben Student', '', '', 'A', '0', '1']);
  assert.deepEqual(worksheetData.rows.map(row => row.at(-2)).slice(3), ['1', '0']);

  const files = unzipSync(createXlsx([worksheetData]));
  const worksheet = strFromU8(files['xl/worksheets/sheet1.xml']);
  const styles = strFromU8(files['xl/styles.xml']);
  assert.match(worksheet, /<c r="C4" s="3" t="inlineStr"><is><t xml:space="preserve">P<\/t>/);
  assert.match(worksheet, /<c r="E5" s="4" t="inlineStr"><is><t xml:space="preserve">A<\/t>/);
  assert.match(worksheet, /<mergeCell ref="C1:E1"\/>/);
  assert.match(worksheet, /<mergeCell ref="C2:E2"\/>/);
  assert.match(worksheet, /bestFit="1" customWidth="1"/);
  assert.match(worksheet, /fitToWidth="1" fitToHeight="0"/);
  assert.match(styles, /FFD1FAE5/);
  assert.match(styles, /FFFEE2E2/);
  assert.match(styles, /FF991B1B/);
  assert.match(styles, /wrapText="1"/);
  assert.match(worksheet, /<row r="4">/);
  assert.doesNotMatch(worksheet, /Session ID/);
});

test('Excel date and session columns are chronological and same-time sessions stay distinct', () => {
  const laterDay = { ...session, id: 'later-day', date: '2026-11-16', startedAt: '2026-11-16T09:00:00Z' };
  const sameTime = { ...session, id: 'same-time-session', startedAt: '2026-11-15T09:00:00Z' };
  const morning = { ...session, id: 'morning-session', startedAt: '2026-11-15T09:00:00Z' };
  const reportRows = [
    ...attendanceRecordsToExportRows(laterDay, [records[0]], enrollments, formatCheckInTime),
    ...attendanceRecordsToExportRows(sameTime, [records[1]], enrollments, formatCheckInTime),
    ...attendanceRecordsToExportRows(morning, [records[0]], enrollments, formatCheckInTime),
  ];
  const [worksheet] = attendanceRowsToWorksheets(reportRows);

  assert.deepEqual(worksheet.rows[2].slice(2, 5), [
    '09:00 UTC · Session 1',
    '09:00 UTC · Session 2',
    '09:00 UTC',
  ]);
  assert.deepEqual(worksheet.rows[1].slice(2, 5), [
    'Sun, Nov 15', '', 'Mon, Nov 16',
  ]);
  assert.deepEqual(worksheet.rows[0].slice(2, 5), [
    'November 2026', '', '',
  ]);
});

test('Excel reports continue to use one worksheet per class section', () => {
  const classRows = [
    ...attendanceRecordsToExportRows(session, [records[0]], enrollments, formatCheckInTime),
    ...attendanceRecordsToExportRows({ ...session, classId: 'class-2', section: 'IT 3-B' }, [
      { ...records[1], classId: 'class-2' },
    ], enrollments, formatCheckInTime),
  ];
  const worksheets = attendanceRowsToWorksheets(classRows);
  const files = unzipSync(createXlsx(worksheets));
  assert.equal(worksheets.length, 2);
  assert.ok(files['xl/worksheets/sheet1.xml']);
  assert.ok(files['xl/worksheets/sheet2.xml']);

  const sessions = [
    session,
    { ...session, classId: 'class-2', section: 'IT 3-B' },
  ];
  const selectedSessions = filterExportSessions(sessions, {
    selectedClassIds: ['class-2'],
  });
  const selectedRows = classRows.filter(row => row.classId === 'class-2');
  const selectedWorkbook = attendanceRowsToWorksheets(selectedRows, selectedSessions);
  assert.equal(selectedWorkbook.length, 1);
  assert.equal(selectedWorkbook[0].name, 'IT 3-B');

});
