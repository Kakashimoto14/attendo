import { auth } from '../../assets/js/firebase.js';
import { bearerAuthorizationHeader } from '../auth/accountDeletionToken.js';

const apiBaseUrl = import.meta.env.VITE_API_BASE_URL?.replace(/\/+$/, '');
const requestTimeoutMs = 15_000;

const defaultMessages = {
  401: 'Your session is invalid or expired. Please sign in again.',
  403: 'This account is not permitted to use the student portal.',
  404: 'The requested item could not be found.',
  409: 'The request conflicts with the current state. Refresh and try again.',
  422: 'Some details are invalid. Review them and try again.',
  503: 'The Attendo service is temporarily unavailable. Try again shortly.'
};

export class StudentApiError extends Error {
  constructor(message, status) {
    super(message);
    this.name = 'StudentApiError';
    this.status = status;
  }
}

async function sendRequest(token, path, { method, body }) {
  const controller = new AbortController();
  let timedOut = false;
  const timeoutId = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, requestTimeoutMs);
  try {
    const response = await fetch(`${apiBaseUrl}${path}`, {
      method,
      headers: {
        Accept: 'application/json',
        ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
        Authorization: bearerAuthorizationHeader(token)
      },
      signal: controller.signal,
      ...(body === undefined ? {} : { body: JSON.stringify(body) })
    });
    const text = response.status === 204 ? '' : await response.text();
    let payload = null;
    if (text) {
      try {
        payload = JSON.parse(text);
      } catch {
        payload = null;
      }
    }
    return { status: response.status, ok: response.ok, payload };
  } catch (error) {
    if (timedOut) throw new StudentApiError('Attendo took too long to respond. Please try again.', 0);
    if (error instanceof TypeError) {
      throw new StudentApiError('Unable to reach Attendo. Check your connection and try again.', 0);
    }
    throw error;
  } finally {
    clearTimeout(timeoutId);
  }
}

function serverDetail(payload) {
  if (typeof payload?.detail === 'string') return payload.detail;
  if (Array.isArray(payload?.detail) && typeof payload.detail[0]?.msg === 'string') {
    return payload.detail[0].msg.replace(/^Value error, /, '');
  }
  return '';
}

export async function requestStudentApi(path, { method = 'GET', body, messages = {} } = {}) {
  if (!apiBaseUrl) throw new StudentApiError('The Attendo service is not configured.', 0);
  const user = auth.currentUser;
  if (!user) throw new StudentApiError('Sign in to continue.', 401);

  let result = await sendRequest(await user.getIdToken(), path, { method, body });
  if (result.status === 401 && method === 'GET' && auth.currentUser === user) {
    // A fresh token recovers from a token that expired while the page was open.
    result = await sendRequest(await user.getIdToken(true), path, { method, body });
  }
  if (!result.ok) {
    const message = messages[result.status]
      || serverDetail(result.payload)
      || defaultMessages[result.status]
      || 'Attendo could not complete the request. Please try again.';
    throw new StudentApiError(message, result.status);
  }
  return result.payload;
}

export const studentApi = {
  listClasses: () => requestStudentApi('/student/enrollments'),
  previewClass: code => requestStudentApi('/student/enrollments/preview', {
    method: 'POST',
    body: { code },
    messages: { 404: 'No class matches that code. Check it with your instructor.' }
  }),
  joinClass: code => requestStudentApi('/student/enrollments', {
    method: 'POST',
    body: { code },
    messages: { 404: 'No class matches that code. Check it with your instructor.' }
  }),
  leaveClass: classId => requestStudentApi(
    `/student/classes/${encodeURIComponent(classId)}/enrollment`,
    { method: 'DELETE' }
  ),
  attendanceRecords: classId => requestStudentApi(
    `/student/classes/${encodeURIComponent(classId)}/attendance-records`
  ),
  checkIn: (classId, token) => requestStudentApi('/student/attendance/check-in', {
    method: 'POST',
    body: { classId, token },
    messages: {
      401: 'This QR code is invalid or has expired. Scan the code currently shown by your instructor.',
      403: 'You are not enrolled in this class.'
    }
  }),
  updateProfile: profile => requestStudentApi('/student/profile', { method: 'PUT', body: profile })
};
