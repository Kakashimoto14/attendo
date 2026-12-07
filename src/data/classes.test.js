import assert from 'node:assert/strict';
import test from 'node:test';
import {
  addScheduleMeeting,
  formatSchedule,
  parseLegacySchedule,
  removeScheduleMeeting,
  scheduleForEditing,
  updateScheduleMeeting
} from './classes.js';

test('schedule editing preserves every meeting as an independent editable row', () => {
  const schedule = [
    { day: 'Monday', start: '08:00', end: '09:00' },
    { day: 'Monday', start: '10:00', end: '11:00' },
    { day: 'Tuesday', start: '12:00', end: '13:00' },
    { day: 'Wednesday', start: '08:00', end: '09:00' },
    { day: 'Thursday', start: '08:00', end: '09:00' },
    { day: 'Friday', start: '08:00', end: '09:00' },
    { day: 'Saturday', start: '08:00', end: '09:00' },
    { day: 'Sunday', start: '08:00', end: '09:00' }
  ];

  const editableSchedule = scheduleForEditing(schedule);
  assert.deepEqual(editableSchedule, schedule);
  assert.notEqual(editableSchedule, schedule);
  assert.notEqual(editableSchedule[0], schedule[0]);
  editableSchedule[0].start = '09:00';
  assert.equal(schedule[0].start, '08:00');

  const withAddedRow = addScheduleMeeting(editableSchedule);
  assert.deepEqual(withAddedRow.at(-1), { day: '', start: '', end: '' });
  const updated = updateScheduleMeeting(withAddedRow, 0, 'start', '11:00');
  assert.equal(updated[0].end, '');
  assert.equal(updated[1].start, '10:00');
  assert.equal(removeScheduleMeeting(updated, 0).length, updated.length - 1);
  assert.deepEqual(removeScheduleMeeting([updated.at(-1)], 0), [
    { day: '', start: '', end: '' }
  ]);
});

test('legacy schedules are converted to meeting rows and remain safely displayable', () => {
  const legacy = 'Mon, Wed · 8:00 AM - 9:30 AM / Sunday · 2:00 PM';

  assert.deepEqual(parseLegacySchedule(legacy), [
    { day: 'Monday', start: '08:00', end: '09:30' },
    { day: 'Wednesday', start: '08:00', end: '09:30' },
    { day: 'Sunday', start: '14:00', end: '15:00' }
  ]);
  assert.deepEqual(scheduleForEditing('unrecognized schedule'), []);
  assert.equal(formatSchedule('unrecognized schedule'), 'unrecognized schedule');
});
