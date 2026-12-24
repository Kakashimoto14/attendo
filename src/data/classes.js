export const CLASS_COLORS = [
  { name: 'Indigo', value: 'indigo', rgba: 'rgba(67, 56, 120, 1)' },
  { name: 'Blue', value: 'blue', rgba: 'rgba(42, 64, 92, 1)' },
  { name: 'Sky', value: 'sky', rgba: 'rgba(46, 77, 96, 1)' },
  { name: 'Cyan', value: 'cyan', rgba: 'rgba(35, 78, 82, 1)' },
  { name: 'Teal', value: 'teal', rgba: 'rgba(38, 77, 68, 1)' },
  { name: 'Green', value: 'green', rgba: 'rgba(47, 74, 56, 1)' },
  { name: 'Lime', value: 'lime', rgba: 'rgba(79, 83, 48, 1)' },
  { name: 'Amber', value: 'amber', rgba: 'rgba(105, 76, 41, 1)' },
  { name: 'Orange', value: 'orange', rgba: 'rgba(112, 61, 42, 1)' },
  { name: 'Rose', value: 'rose', rgba: 'rgba(112, 48, 62, 1)' },
  { name: 'Pink', value: 'pink', rgba: 'rgba(102, 51, 78, 1)' },
  { name: 'Violet', value: 'violet', rgba: 'rgba(78, 55, 103, 1)' }
];

export const WEEKDAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

export function classColorName(value) {
  return CLASS_COLORS.find(color => color.value === value || color.rgba === value)?.value || 'indigo';
}

export function createClassCode() {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const random = Array.from(crypto.getRandomValues(new Uint8Array(8)), value =>
    alphabet[value % alphabet.length]
  ).join('');
  return `${random.slice(0, 4)}-${random.slice(4)}`;
}

export function formatTime(time) {
  return new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' })
    .format(new Date(`2000-01-01T${time}:00`));
}

function legacyTimeToMinutes(value) {
  const match = value.match(/^(\d{1,2}):(\d{2})\s*(AM|PM)$/i);
  if (!match) return null;
  let hour = Number(match[1]);
  const minute = Number(match[2]);
  if (hour < 1 || hour > 12 || minute > 59) return null;
  const period = match[3].toUpperCase();
  if (period === 'AM' && hour === 12) hour = 0;
  if (period === 'PM' && hour !== 12) hour += 12;
  return hour * 60 + minute;
}

function minutesToTime(value) {
  const hour = Math.floor(value / 60);
  const minute = value % 60;
  return `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
}

export function parseLegacySchedule(schedule) {
  if (typeof schedule !== 'string' || !schedule.trim()) return [];

  const meetings = [];
  for (const group of schedule.split(/\s+\/\s+/)) {
    const [dayText, timeText, ...extra] = group.split('·');
    if (!dayText || !timeText || extra.length) return [];

    const days = dayText
      .split(/,|&|\band\b/i)
      .map(value => value.trim().toLowerCase())
      .filter(Boolean)
      .map(value => WEEKDAYS.find(day => day.toLowerCase().startsWith(value.slice(0, 3))));
    if (days.length === 0 || days.some(day => !day)) return [];

    const matches = [...timeText.matchAll(/(\d{1,2}:\d{2}\s*(?:AM|PM))/gi)];
    if (matches.length < 1 || matches.length > 2) return [];
    const start = legacyTimeToMinutes(matches[0][1].trim());
    const end = matches.length === 2
      ? legacyTimeToMinutes(matches[1][1].trim())
      : start === null ? null : start + 60;
    if (start === null || end === null || end <= start || end >= 24 * 60) return [];

    for (const day of days) {
      meetings.push({
        day,
        start: minutesToTime(start),
        end: minutesToTime(end)
      });
    }
  }
  return meetings;
}

export function scheduleForEditing(schedule) {
  if (Array.isArray(schedule)) {
    return schedule.map(meeting => ({ ...meeting }));
  }
  return parseLegacySchedule(schedule);
}

export function addScheduleMeeting(schedule) {
  return [...schedule, { day: '', start: '', end: '' }];
}

export function updateScheduleMeeting(schedule, index, field, value) {
  return schedule.map((meeting, meetingIndex) => {
    if (meetingIndex !== index) return meeting;
    const updated = { ...meeting, [field]: value };
    if (field === 'start' && updated.end && updated.end <= value) updated.end = '';
    return updated;
  });
}

export function removeScheduleMeeting(schedule, index) {
  if (schedule.length <= 1) return [{ day: '', start: '', end: '' }];
  return schedule.filter((_, meetingIndex) => meetingIndex !== index);
}

export function formatSchedule(schedule = []) {
  if (typeof schedule === 'string') return schedule;
  if (!Array.isArray(schedule)) return '';
  return [...schedule]
    .sort((a, b) => WEEKDAYS.indexOf(a.day) - WEEKDAYS.indexOf(b.day) || a.start.localeCompare(b.start))
    .map(item => `${item.day} · ${formatTime(item.start)}–${formatTime(item.end)}`)
    .join('  /  ');
}

// Meetings of the unarchived classes that fall on `date`'s weekday, earliest first.
export function meetingsForDay(classes, date) {
  const day = WEEKDAYS[(date.getDay() + 6) % 7];
  return classes
    .filter(classItem => !classItem.archived)
    .flatMap(classItem => scheduleForEditing(classItem.schedule)
      .filter(meeting => meeting.day === day && meeting.start && meeting.end)
      .map(meeting => ({ ...meeting, classItem })))
    .sort((left, right) => left.start.localeCompare(right.start));
}

// The first day after `date`, within a week, that has a meeting.
export function nextMeetingDay(classes, date) {
  for (let offset = 1; offset <= 7; offset += 1) {
    const candidate = new Date(date.getFullYear(), date.getMonth(), date.getDate() + offset);
    const meetings = meetingsForDay(classes, candidate);
    if (meetings.length) return { date: candidate, meetings };
  }
  return null;
}
