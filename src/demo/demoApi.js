import { ATTENDANCE_QR_TOKEN_TTL_SECONDS } from '../data/attendance.js';
import { createClassCode } from '../data/classes.js';
import { createDemoState, createRandom, createRecord } from './demoData.js';

const ARRIVAL_WINDOW_MS = 50_000;

function demoError(status, message) {
  const error = new Error(message);
  error.status = status;
  return error;
}

function randomToken() {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  return btoa(String.fromCharCode(...bytes)).replace(/[+/=]/g, character => (
    { '+': '-', '/': '_', '=': '' }[character]
  ));
}

// Answers the same paths as backend/main.py from an in-memory copy of the sample
// data. Reloading the page starts over.
export function createDemoBackend({ now = () => new Date() } = {}) {
  const state = createDemoState(now());
  const profile = {
    uid: 'demo-instructor',
    role: 'instructor',
    fullName: 'Demo Instructor',
    email: 'demo@attendo.example'
  };
  let createdCount = 0;

  function requireClass(classId) {
    const classItem = state.classes.find(item => item.id === classId);
    if (!classItem) throw demoError(404, 'The requested class could not be found.');
    return classItem;
  }

  function requireSession(classId, sessionId) {
    const session = state.sessions.get(classId)?.find(item => item.id === sessionId);
    if (!session) throw demoError(404, 'The attendance session could not be found.');
    return session;
  }

  // Sample students "scan" one by one after a session starts; a few never do.
  function scheduleArrivals(classId, startedAt) {
    const students = state.enrollments.get(classId) || [];
    const random = createRandom(startedAt.getTime());
    return students
      .map(student => ({
        student,
        at: new Date(startedAt.getTime() + 2500 + random() ** 1.5 * ARRIVAL_WINDOW_MS),
        order: random()
      }))
      .sort((left, right) => left.order - right.order)
      .slice(0, Math.max(0, students.length - Math.round(students.length * 0.1)));
  }

  function syncArrivals(session) {
    if (session.status !== 'active') return;
    const recorded = new Set(session.records.map(record => record.studentId));
    for (const { student, at } of session.arrivals) {
      if (at <= now() && !recorded.has(student.studentId)) {
        session.records.push(createRecord(session.id, student, 'Present', at));
      }
    }
  }

  function publicSession({ records, arrivals, ...session }) {
    return { ...session };
  }

  function route(method, path, body) {
    const parts = path.split('/').filter(Boolean).map(decodeURIComponent);
    const key = `${method} ${parts.length}`;
    const [area, resource, classId, child, sessionId, action, recordId] = parts;

    if (area === 'instructor' && resource === 'profile') {
      if (method === 'PATCH') profile.fullName = body.fullName;
      return { ...profile };
    }
    if (area !== 'instructor' || resource !== 'classes') {
      throw demoError(403, 'This action is turned off in the demo.');
    }

    if (key === 'GET 2') return state.classes.map(item => ({ ...item }));
    if (key === 'POST 2') {
      createdCount += 1;
      const created = {
        ...body,
        id: `demo-created-${createdCount}`,
        code: body.code || createClassCode(),
        archived: Boolean(body.archived)
      };
      state.classes.push(created);
      state.enrollments.set(created.id, []);
      state.sessions.set(created.id, []);
      return { ...created };
    }

    const classItem = requireClass(classId);
    const sessions = state.sessions.get(classId);
    if (key === 'PATCH 3') return { ...Object.assign(classItem, body) };
    if (key === 'DELETE 3') {
      state.classes = state.classes.filter(item => item !== classItem);
      state.sessions.delete(classId);
      state.enrollments.delete(classId);
      return null;
    }
    if (key === 'POST 5' && child === 'invitation') {
      classItem.code = createClassCode();
      return { classId, code: classItem.code, invitationUrl: '' };
    }
    if (key === 'GET 4' && child === 'enrollments') {
      return state.enrollments.get(classId).map(item => ({ ...item }));
    }
    if (child !== 'attendance-sessions') throw demoError(404, 'The requested item could not be found.');

    if (key === 'GET 4') return sessions.map(publicSession);
    if (key === 'POST 4') {
      if (sessions.some(session => session.status === 'active')) {
        throw demoError(409, 'An attendance session is already active or the previous session is still being finalized.');
      }
      const startedAt = now();
      const session = {
        id: `demo-session-${startedAt.getTime()}`,
        classId,
        status: 'active',
        finalizationStatus: 'not_started',
        startedAt: startedAt.toISOString(),
        records: [],
        arrivals: scheduleArrivals(classId, startedAt)
      };
      sessions.push(session);
      return publicSession(session);
    }
    if (key === 'GET 5' && sessionId === 'active') {
      const active = sessions.find(session => session.status === 'active');
      return active ? publicSession(active) : null;
    }

    const session = requireSession(classId, sessionId);
    if (key === 'DELETE 5') {
      if (session.status === 'active') throw demoError(409, 'Only finalized attendance sessions can be deleted.');
      state.sessions.set(classId, sessions.filter(item => item !== session));
      return null;
    }
    if (key === 'POST 6' && action === 'qr-token') {
      if (session.status !== 'active') throw demoError(409, 'The attendance session is no longer active.');
      return {
        classId,
        sessionId,
        token: randomToken(),
        expiresAt: new Date(now().getTime() + ATTENDANCE_QR_TOKEN_TTL_SECONDS * 1000).toISOString()
      };
    }
    if (key === 'POST 6' && action === 'end') {
      syncArrivals(session);
      const recorded = new Set(session.records.map(record => record.studentId));
      const missing = state.enrollments.get(classId).filter(student => !recorded.has(student.studentId));
      const endedAt = now();
      session.records.push(...missing.map(student => createRecord(session.id, student, 'Absent', endedAt)));
      session.status = 'ended';
      session.finalizationStatus = 'complete';
      session.endedAt = endedAt.toISOString();
      return { session: publicSession(session), absentRecordsCreated: missing.length };
    }
    if (key === 'GET 6' && action === 'records') {
      syncArrivals(session);
      return session.records.map(record => ({ ...record }));
    }
    if (key === 'PATCH 7' && action === 'records') {
      const record = session.records.find(item => item.id === recordId);
      if (!record) throw demoError(404, 'The attendance record or session could not be found.');
      if (session.status !== 'ended' || record.status !== body.expectedStatus) {
        throw demoError(409, 'This attendance record changed or its session is not finalized. Reload the records and try again.');
      }
      return {
        ...Object.assign(record, {
          originalStatus: record.originalStatus || record.status,
          status: body.status,
          correctedAt: now().toISOString(),
          correctedBy: profile.uid
        })
      };
    }
    throw demoError(404, 'The requested item could not be found.');
  }

  return {
    async request(path, { method = 'GET', body } = {}) {
      return structuredClone(route(method, path, body) ?? null);
    }
  };
}

let backend;

export function requestDemoApi(path, options) {
  backend ??= createDemoBackend();
  return backend.request(path, options);
}
