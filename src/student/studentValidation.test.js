import assert from 'node:assert/strict';
import test from 'node:test';
import {
  describeSchedule,
  extractClassCode,
  isAttendanceToken,
  isValidStudentNumber,
  normalizeFullName,
  summarizeAttendance,
  validateStudentProfile
} from './studentValidation.js';

const validProfile = {
  fullName: '  Demo   Student ',
  studentNumber: '24-00001',
  course: 'BS Information Technology',
  section: 'BSIT 3-A',
  yearLevel: '3rd Year'
};

test('student number follows the XX-XXXXX format enforced by Firestore rules', () => {
  assert.equal(isValidStudentNumber('24-00001'), true);
  for (const value of ['', '2400001', '24-0001', '24-000011', 'AB-00001', '24_00001']) {
    assert.equal(isValidStudentNumber(value), false, value);
  }
});

test('profile validation accepts valid details and reports each invalid field', () => {
  assert.deepEqual(validateStudentProfile(validProfile), {});
  const errors = validateStudentProfile({ fullName: ' ', studentNumber: '1', course: '', section: '', yearLevel: '9th Year' });
  assert.deepEqual(Object.keys(errors).sort(), ['course', 'fullName', 'section', 'studentNumber', 'yearLevel']);
  assert.equal(normalizeFullName(validProfile.fullName), 'Demo Student');
  assert.ok(validateStudentProfile({ ...validProfile, fullName: 'x'.repeat(121) }).fullName);
});

test('class codes are normalized from bare codes and invitation links', () => {
  assert.equal(extractClassCode(' abcd-2345 '), 'ABCD-2345');
  assert.equal(extractClassCode('https://attendo.example/join/abcd-2345'), 'ABCD-2345');
  assert.equal(extractClassCode('https://attendo.example/join/ABCD-2345?utm=1'), 'ABCD-2345');
  assert.equal(extractClassCode('ab'), '');
  assert.equal(extractClassCode('<script>'), '');
  assert.equal(extractClassCode(null), '');
});

test('only 43-character URL-safe attendance tokens are submitted for check-in', () => {
  assert.equal(isAttendanceToken('A'.repeat(43)), true);
  assert.equal(isAttendanceToken('A_b-9'.repeat(8) + 'abc'), true);
  assert.equal(isAttendanceToken('A'.repeat(42)), false);
  assert.equal(isAttendanceToken('https://example.com/' + 'A'.repeat(23)), false);
  assert.equal(isAttendanceToken(`${'A'.repeat(42)}=`), false);
});

test('schedule and attendance summaries are readable', () => {
  assert.equal(
    describeSchedule([{ day: 'Wednesday', start: '13:00', end: '14:30' }, { day: 'Monday', start: '08:00', end: '09:30' }]),
    'Mon 8:00 AM–9:30 AM, Wed 1:00 PM–2:30 PM'
  );
  assert.equal(describeSchedule([]), 'No schedule set');
  assert.deepEqual(
    summarizeAttendance([{ status: 'Present' }, { status: 'Present' }, { status: 'Absent' }]),
    { present: 2, absent: 1, total: 3, rate: 67 }
  );
  assert.deepEqual(summarizeAttendance([]), { present: 0, absent: 0, total: 0, rate: null });
});
