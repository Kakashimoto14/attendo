// Pure helpers shared by the student web portal. They mirror the server-side
// validation in backend/main.py so users see errors before a request is sent;
// the FastAPI service remains the authority.

export const yearLevels = ['1st Year', '2nd Year', '3rd Year', '4th Year', '5th Year'];

const studentNumberPattern = /^\d{2}-\d{5}$/;
const classCodePattern = /^[A-Z0-9-]{4,24}$/;
const attendanceTokenPattern = /^[A-Za-z0-9_-]{43}$/;

export function normalizeFullName(value) {
  return typeof value === 'string' ? value.split(/\s+/).filter(Boolean).join(' ') : '';
}

export function isValidStudentNumber(value) {
  return typeof value === 'string' && studentNumberPattern.test(value.trim());
}

export function validateStudentProfile({ fullName, studentNumber, course, section, yearLevel }) {
  const errors = {};
  const name = normalizeFullName(fullName);
  if (!name) errors.fullName = 'Enter your full name.';
  else if (name.length > 120) errors.fullName = 'Use 120 characters or fewer.';
  if (!isValidStudentNumber(studentNumber || '')) {
    errors.studentNumber = 'Use the XX-XXXXX format, for example 24-00001.';
  }
  const trimmedCourse = (course || '').trim();
  if (!trimmedCourse) errors.course = 'Enter your course or program.';
  else if (trimmedCourse.length > 120) errors.course = 'Use 120 characters or fewer.';
  const trimmedSection = (section || '').trim();
  if (!trimmedSection) errors.section = 'Enter your section.';
  else if (trimmedSection.length > 80) errors.section = 'Use 80 characters or fewer.';
  if (!yearLevels.includes(yearLevel)) errors.yearLevel = 'Select your year level.';
  return errors;
}

// Accepts a bare class code or a full invitation link such as
// https://example.com/join/ABCD-2345 and returns the normalized code, or ''.
export function extractClassCode(value) {
  if (typeof value !== 'string') return '';
  let candidate = value.trim();
  const linkMatch = candidate.match(/\/join\/([^/?#\s]+)/i);
  if (linkMatch) {
    try {
      candidate = decodeURIComponent(linkMatch[1]);
    } catch {
      return '';
    }
  }
  candidate = candidate.trim().toUpperCase();
  return classCodePattern.test(candidate) ? candidate : '';
}

export function isAttendanceToken(value) {
  return typeof value === 'string' && attendanceTokenPattern.test(value);
}

const dayOrder = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

function formatClock(value) {
  const match = typeof value === 'string' && value.match(/^(\d{2}):(\d{2})$/);
  if (!match) return '';
  const hours = Number(match[1]);
  const suffix = hours >= 12 ? 'PM' : 'AM';
  return `${hours % 12 || 12}:${match[2]} ${suffix}`;
}

export function describeSchedule(schedule) {
  if (!Array.isArray(schedule) || schedule.length === 0) return 'No schedule set';
  return [...schedule]
    .filter(meeting => meeting && dayOrder.includes(meeting.day))
    .sort((a, b) => dayOrder.indexOf(a.day) - dayOrder.indexOf(b.day) || String(a.start).localeCompare(String(b.start)))
    .map(meeting => `${meeting.day.slice(0, 3)} ${formatClock(meeting.start)}–${formatClock(meeting.end)}`)
    .join(', ');
}

export function summarizeAttendance(records) {
  const list = Array.isArray(records) ? records : [];
  const present = list.filter(record => record?.status === 'Present').length;
  const absent = list.filter(record => record?.status === 'Absent').length;
  const total = present + absent;
  return { present, absent, total, rate: total ? Math.round((present / total) * 100) : null };
}
