import { WEEKDAYS } from '../data/classes.js';

// Every name, student number and record below is invented sample data.
const FIRST_NAMES = [
  'Andrei', 'Bianca', 'Carlo', 'Danica', 'Emil', 'Francine', 'Gab', 'Hazel', 'Ivan', 'Jessa',
  'Kurt', 'Lianne', 'Marco', 'Nicole', 'Owen', 'Patricia', 'Quincy', 'Rhea', 'Santi', 'Trisha',
  'Vince', 'Wendy', 'Xander', 'Yanna', 'Zed', 'Aira', 'Bryle', 'Celine', 'Dave', 'Ella', 'Felix'
];
const LAST_NAMES = [
  'Abad', 'Bautista', 'Cruz', 'Dizon', 'Estrella', 'Ferrer', 'Garcia', 'Hilario', 'Ignacio', 'Javier',
  'Katigbak', 'Lazaro', 'Manalo', 'Navarro', 'Ocampo', 'Pineda', 'Quizon', 'Ramos', 'Salazar', 'Tolentino',
  'Umali', 'Valdez', 'Villanueva', 'Yap', 'Zamora', 'Aquino', 'Beltran', 'Castillo', 'Domingo', 'Espino', 'Fajardo'
];

const CLASS_SEEDS = [
  {
    id: 'demo-systems-integration',
    name: 'Systems Integration and Architecture',
    section: 'BSIT 3-A',
    room: 'Computer Lab 2',
    color: 'blue',
    code: 'SYSA-3A26',
    size: 28,
    schedule: [['Monday', '08:00', '10:00'], ['Wednesday', '08:00', '10:00'], ['Friday', '13:00', '15:00']]
  },
  {
    id: 'demo-web-systems',
    name: 'Web Systems and Technologies',
    section: 'BSIT 2-B',
    room: 'Computer Lab 1',
    color: 'teal',
    code: 'WEBT-2B26',
    size: 24,
    schedule: [['Tuesday', '10:00', '12:00'], ['Thursday', '10:00', '12:00'], ['Friday', '09:00', '11:00']]
  },
  {
    id: 'demo-info-assurance',
    name: 'Information Assurance and Security',
    section: 'BSIT 3-C',
    room: 'Room 304',
    color: 'orange',
    code: 'SECU-3C26',
    size: 31,
    schedule: [['Monday', '14:00', '16:00'], ['Thursday', '14:00', '16:00'], ['Saturday', '09:00', '12:00']]
  },
  {
    id: 'demo-hci',
    name: 'Human Computer Interaction',
    section: 'BSIT 2-A',
    room: 'Room 201',
    color: 'violet',
    code: 'HCIX-2A25',
    size: 22,
    archived: true,
    schedule: [['Wednesday', '13:00', '16:00']]
  }
];

const HISTORY_DAYS = 28;

// Small deterministic generator (mulberry32), so every visitor sees the same records.
export function createRandom(seed) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6D2B79F5) >>> 0;
    let value = state;
    value = Math.imul(value ^ (value >>> 15), value | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
}

function createEnrollments(seed, classIndex) {
  return Array.from({ length: seed.size }, (_, index) => ({
    id: `${seed.id}-s${index}`,
    studentId: `${seed.id}-s${index}`,
    classId: seed.id,
    fullName: `${FIRST_NAMES[(index * 7 + classIndex * 5) % FIRST_NAMES.length]} ${LAST_NAMES[(index * 11 + classIndex * 3) % LAST_NAMES.length]}`,
    studentNumber: `${24 - (classIndex % 2)}-${String(classIndex * 1000 + index * 13 + 101).padStart(5, '0')}`
  })).sort((left, right) => left.fullName.localeCompare(right.fullName));
}

function weekdayName(date) {
  return WEEKDAYS[(date.getDay() + 6) % 7];
}

function createHistory(classItem, enrollments, random, now) {
  const sessions = [];
  // Some students miss more often than others, as in a real class.
  const habits = enrollments.map(() => {
    const roll = random();
    return roll < 0.08 ? 0.66 : roll < 0.3 ? 0.86 : 0.97;
  });
  for (let daysAgo = HISTORY_DAYS; daysAgo >= 1; daysAgo -= 1) {
    const day = new Date(now.getFullYear(), now.getMonth(), now.getDate() - daysAgo);
    const meeting = classItem.schedule.find(item => item.day === weekdayName(day));
    if (!meeting) continue;
    const [hour, minute] = meeting.start.split(':').map(Number);
    const startedAt = new Date(day.getFullYear(), day.getMonth(), day.getDate(), hour, minute + 3);
    const endedAt = new Date(startedAt.getTime() + 15 * 60_000);
    const id = `${classItem.id}-${daysAgo}`;
    sessions.push({
      id,
      classId: classItem.id,
      status: 'ended',
      finalizationStatus: 'complete',
      startedAt: startedAt.toISOString(),
      endedAt: endedAt.toISOString(),
      records: enrollments.map((student, index) => {
        const present = random() < habits[index];
        return createRecord(id, student, present ? 'Present' : 'Absent', present
          ? new Date(startedAt.getTime() + Math.round(20 + random() * 420) * 1000)
          : endedAt);
      })
    });
  }
  return sessions;
}

export function createRecord(sessionId, student, status, recordedAt) {
  return {
    id: student.studentId,
    sessionId,
    classId: student.classId,
    studentId: student.studentId,
    studentName: student.fullName,
    studentNumber: student.studentNumber,
    status,
    recordedAt: recordedAt.toISOString()
  };
}

export function createDemoState(now = new Date()) {
  const random = createRandom(2026);
  const classes = [];
  const enrollments = new Map();
  const sessions = new Map();
  CLASS_SEEDS.forEach((seed, classIndex) => {
    const classItem = {
      id: seed.id,
      name: seed.name,
      section: seed.section,
      room: seed.room,
      color: seed.color,
      code: seed.code,
      archived: Boolean(seed.archived),
      schedule: seed.schedule.map(([day, start, end]) => ({ day, start, end }))
    };
    const students = createEnrollments(seed, classIndex);
    classes.push(classItem);
    enrollments.set(seed.id, students);
    sessions.set(seed.id, createHistory(classItem, students, random, now));
  });
  return { classes, enrollments, sessions };
}
