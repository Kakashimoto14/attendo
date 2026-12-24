import { useEffect, useState } from 'react';
import { auth } from '../../assets/js/firebase.js';
import { isDemoMode } from '../demo/demoMode.js';
import { requestAttendanceRecords, requestInstructorClassEnrollments } from '../services/api.js';

// Each refresh reads one document per check-in, so real sessions poll gently.
export const LIVE_REFRESH_INTERVAL_MS = isDemoMode ? 1_500 : 10_000;

// Calls `refresh` on an interval while `active`, skipping hidden tabs and overlapping requests.
export function useLiveRefresh(active, refresh) {
  useEffect(() => {
    if (!active) return undefined;
    let pending = false;

    async function run() {
      if (pending || document.visibilityState === 'hidden') return;
      pending = true;
      try {
        await refresh();
      } finally {
        pending = false;
      }
    }

    const timer = window.setInterval(run, LIVE_REFRESH_INTERVAL_MS);
    document.addEventListener('visibilitychange', run);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', run);
    };
  }, [active, refresh]);
}

const emptyState = { records: [], enrolled: null, stale: false };

// Live check-ins for one active session. `enrolled` is null until the class list loads.
export function useLiveAttendance(classId, sessionId, active) {
  const [state, setState] = useState(emptyState);
  const [refresh, setRefresh] = useState(() => async () => {});

  useEffect(() => {
    setState(emptyState);
    if (!active || !classId || !sessionId) return undefined;
    let current = true;

    async function token() {
      const user = auth.currentUser;
      if (!user) throw new Error('Sign in to view attendance records.');
      return user.getIdToken();
    }

    async function loadRecords() {
      try {
        const records = await requestAttendanceRecords(await token(), classId, sessionId);
        if (current) setState(previous => ({ ...previous, records, stale: false }));
      } catch {
        // Keep the last known count and let the next refresh recover.
        if (current) setState(previous => ({ ...previous, stale: true }));
      }
    }

    async function loadEnrolled() {
      try {
        const enrollments = await requestInstructorClassEnrollments(await token(), classId);
        if (current) setState(previous => ({ ...previous, enrolled: enrollments.length }));
      } catch {
        // The count is still useful without a class total.
      }
    }

    setRefresh(() => loadRecords);
    loadRecords();
    loadEnrolled();
    return () => { current = false; };
  }, [active, classId, sessionId]);

  useLiveRefresh(Boolean(active && classId && sessionId), refresh);
  return state;
}
