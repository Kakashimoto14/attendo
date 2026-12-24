import { auth } from '../../assets/js/firebase.js';
import { isDemoMode } from '../demo/demoMode.js';
import {
  bearerAuthorizationHeader,
  getAccountDeletionToken
} from '../auth/accountDeletionToken.js';

const apiBaseUrl = import.meta.env.VITE_API_BASE_URL?.replace(/\/+$/, '');
const defaultRequestTimeoutMs = 15_000;
const localDiagnosticHosts = new Set(['localhost', '127.0.0.1', '::1']);

function includeDiagnosticRequestId(requestId) {
  if (
    !import.meta.env.DEV
    || import.meta.env.VITE_AUTH_DIAGNOSTICS !== '1'
    || typeof requestId !== 'string'
  ) return false;
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(requestId)) {
    return false;
  }
  try {
    return localDiagnosticHosts.has(new URL(apiBaseUrl).hostname);
  } catch {
    return false;
  }
}

const defaultErrorMessages = {
  401: 'Your session is invalid or expired. Please sign in again.',
  403: 'This account is not permitted to access instructor data.',
  404: 'The requested class could not be found.',
  422: 'The class details are invalid. Review them and try again.'
};

async function requestInstructorApi(idToken, path, {
  method = 'GET',
  body,
  signal,
  diagnosticRequestId,
  allowNotFound = false,
  fallbackMessage = 'The instructor service could not complete the request.',
  errorMessages = {}
} = {}) {
  if (isDemoMode) {
    const { requestDemoApi } = await import('../demo/demoApi.js');
    return requestDemoApi(path, { method, body });
  }
  if (!apiBaseUrl) {
    throw new Error('The instructor API is not configured.');
  }
  if (typeof idToken !== 'string' || !idToken.trim()) {
    throw new Error('A Firebase ID token is required.');
  }
  const requestUser = auth.currentUser;

  async function fetchWithTimeout(token) {
    const controller = new AbortController();
    let timedOut = false;
    const timeoutId = window.setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, defaultRequestTimeoutMs);
    const abortFromCaller = () => controller.abort(signal.reason);
    signal?.addEventListener('abort', abortFromCaller, { once: true });
    try {
      const response = await fetch(`${apiBaseUrl}${path}`, {
        method,
        headers: {
          Accept: 'application/json',
          ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
          Authorization: bearerAuthorizationHeader(token),
          ...(includeDiagnosticRequestId(diagnosticRequestId)
            ? { 'X-Attendo-Diagnostic-Request-ID': diagnosticRequestId }
            : {})
        },
        signal: controller.signal,
        ...(body === undefined ? {} : { body: JSON.stringify(body) })
      });
      return {
        status: response.status,
        ok: response.ok,
        text: response.status === 204 ? '' : await response.text()
      };
    } catch (error) {
      if (timedOut) {
        const timeoutError = new Error('The instructor service took too long to respond. Please try again.');
        timeoutError.code = 'REQUEST_TIMEOUT';
        throw timeoutError;
      }
      if (signal?.aborted) throw error;
      if (error instanceof TypeError) {
        throw new Error('Unable to connect to the instructor service. Check your connection and try again.');
      }
      throw error;
    } finally {
      window.clearTimeout(timeoutId);
      signal?.removeEventListener('abort', abortFromCaller);
    }
  }

  let response = await fetchWithTimeout(idToken);
  if (
    response.status === 401
    && method === 'GET'
    && requestUser
    && auth.currentUser === requestUser
  ) {
    let refreshedToken = '';
    try {
      refreshedToken = await requestUser.getIdToken(true);
    } catch {
      // Keep the original 401 response as the authoritative result if refresh fails.
    }
    if (refreshedToken) response = await fetchWithTimeout(refreshedToken);
  }

  if (allowNotFound && response.status === 404) return null;

  if (!response.ok) {
    const serverMessage = await safeResponseMessage(response);
    const error = new Error(errorMessages[response.status]
      || serverMessage
      || defaultErrorMessages[response.status]
      || fallbackMessage);
    error.status = response.status;
    throw error;
  }

  if (response.status === 204) return null;
  try {
    return JSON.parse(response.text);
  } catch {
    throw new Error('The instructor service returned an invalid response. Please try again.');
  }
}

async function safeResponseMessage(response) {
  if (![400, 409, 422, 429, 503].includes(response.status)) return '';
  try {
    const payload = JSON.parse(response.text);
    if (typeof payload?.detail === 'string') {
      return payload.detail.trim().slice(0, 240);
    }
    if (Array.isArray(payload?.detail)) {
      return payload.detail
        .map(item => typeof item?.msg === 'string' ? item.msg.trim() : '')
        .filter(Boolean)
        .slice(0, 3)
        .join(' ')
        .slice(0, 240);
    }
  } catch {
    return '';
  }
  return '';
}

export async function requestInstructorProfile(idToken, { diagnosticRequestId } = {}) {
  const profile = await requestInstructorApi(idToken, '/instructor/profile', {
    method: 'POST',
    diagnosticRequestId,
    allowNotFound: true,
    fallbackMessage: 'Unable to load your instructor profile. Please try again.',
    errorMessages: {
      403: 'This account is not permitted to access an instructor profile.',
      404: 'Unable to load your instructor profile. Please try again.',
      422: 'Unable to load your instructor profile. Please try again.'
    }
  });
  if (profile === null) return null;
  if (!profile || typeof profile !== 'object' || profile.role !== 'instructor') {
    throw new Error('This account is not permitted to access an instructor profile.');
  }

  return profile;
}

export async function completeInstructorProfile(idToken, profileData) {
  const profile = await requestInstructorApi(idToken, '/instructor/profile', {
    method: 'POST',
    body: profileData,
    fallbackMessage: 'Unable to save your instructor profile. Please try again.',
    errorMessages: {
      403: 'This account is not permitted to create an instructor profile.',
      404: 'Unable to save your instructor profile. Please try again.',
      422: 'Review your name, then try again.'
    }
  });
  if (!profile || typeof profile !== 'object' || profile.role !== 'instructor') {
    throw new Error('This account is not permitted to access an instructor profile.');
  }

  return profile;
}

export async function updateInstructorProfile(idToken, fullName) {
  const profile = await requestInstructorApi(idToken, '/instructor/profile', {
    method: 'PATCH',
    body: { fullName },
    fallbackMessage: 'Unable to save your display name. Please try again.',
    errorMessages: {
      403: 'This account is not permitted to update an instructor profile.',
      422: 'Enter a valid display name, then try again.'
    }
  });
  if (
    !profile
    || profile.role !== 'instructor'
    || typeof profile.fullName !== 'string'
  ) {
    throw new Error('The instructor service returned invalid profile data.');
  }
  return profile;
}

export async function requestInstructorClasses(idToken) {
  const classes = await requestInstructorApi(idToken, '/instructor/classes', {
    fallbackMessage: 'Unable to load your classes. Please try again.'
  });
  if (!Array.isArray(classes)) {
    throw new Error('The instructor service returned invalid class data.');
  }
  return classes;
}

export async function requestInstructorClassEnrollments(idToken, classId) {
  const enrollments = await requestInstructorApi(
    idToken,
    `/instructor/classes/${encodeURIComponent(classId)}/enrollments`,
    {
      fallbackMessage: 'Unable to load enrolled students. Please try again.'
    }
  );
  if (!Array.isArray(enrollments) || enrollments.some(enrollment => (
    !enrollment
    || typeof enrollment !== 'object'
    || typeof enrollment.studentId !== 'string'
  ))) {
    throw new Error('The instructor service returned invalid enrollment data.');
  }
  return enrollments;
}

export async function requestInstructorClassAttendanceSessions(idToken, classId) {
  const sessions = await requestInstructorApi(
    idToken,
    `/instructor/classes/${encodeURIComponent(classId)}/attendance-sessions`,
    {
      fallbackMessage: 'Unable to load attendance sessions. Please try again.',
      errorMessages: {
        403: 'This account is not permitted to manage attendance for this class.',
        404: 'The requested class could not be found.',
      },
    }
  );
  if (!Array.isArray(sessions)) {
    throw new Error('The instructor service returned invalid attendance session data.');
  }
  return sessions;
}

export function deleteAttendanceSession(idToken, classId, sessionId) {
  return requestInstructorApi(
    idToken,
    `/instructor/classes/${encodeURIComponent(classId)}/attendance-sessions/${encodeURIComponent(sessionId)}`,
    {
      method: 'DELETE',
      fallbackMessage: 'Unable to delete the attendance session. Please try again.',
      errorMessages: {
        403: 'This account is not permitted to manage attendance for this class.',
        404: 'The attendance session could not be found.',
        409: 'Only finalized attendance sessions can be deleted.'
      }
    }
  );
}

function validateAttendanceSession(session, classId, sessionId) {
  if (
    !session
    || typeof session !== 'object'
    || typeof session.id !== 'string'
    || session.classId !== classId
    || (sessionId && session.id !== sessionId)
    || !['active', 'ended'].includes(session.status)
    || !['not_started', 'pending', 'complete'].includes(session.finalizationStatus)
  ) {
    throw new Error('The instructor service returned invalid attendance session data.');
  }
  return session;
}

export async function requestActiveAttendanceSession(idToken, classId) {
  const session = await requestInstructorApi(
    idToken,
    `/instructor/classes/${encodeURIComponent(classId)}/attendance-sessions/active`,
    {
      fallbackMessage: 'Unable to retrieve the active attendance session.',
      errorMessages: {
        403: 'This account is not permitted to manage attendance for this class.',
        404: 'The requested class could not be found.'
      }
    }
  );
  return session === null ? null : validateAttendanceSession(session, classId);
}

export async function startAttendanceSession(idToken, classId) {
  const session = await requestInstructorApi(
    idToken,
    `/instructor/classes/${encodeURIComponent(classId)}/attendance-sessions`,
    {
      method: 'POST',
      fallbackMessage: 'Unable to start the attendance session.',
      errorMessages: {
        403: 'This account is not permitted to manage attendance for this class.',
        404: 'The requested class could not be found.',
        409: 'An attendance session is already active or the previous session is still being finalized.'
      }
    }
  );
  return validateAttendanceSession(session, classId);
}

export async function requestAttendanceQrToken(
  idToken,
  classId,
  sessionId,
  { signal } = {}
) {
  const tokenData = await requestInstructorApi(
    idToken,
    `/instructor/classes/${encodeURIComponent(classId)}/attendance-sessions/${encodeURIComponent(sessionId)}/qr-token`,
    {
      method: 'POST',
      signal,
      fallbackMessage: 'Unable to refresh the attendance QR code.',
      errorMessages: {
        403: 'This account is not permitted to manage attendance for this class.',
        404: 'The attendance session could not be found.',
        409: 'The attendance session is no longer active.'
      }
    }
  );
  if (
    !tokenData
    || typeof tokenData.token !== 'string'
    || !tokenData.token
    || tokenData.classId !== classId
    || tokenData.sessionId !== sessionId
    || typeof tokenData.expiresAt !== 'string'
    || Number.isNaN(Date.parse(tokenData.expiresAt))
  ) {
    throw new Error('The instructor service returned invalid attendance QR data.');
  }
  return tokenData;
}

export async function endAttendanceSession(idToken, classId, sessionId) {
  const result = await requestInstructorApi(
    idToken,
    `/instructor/classes/${encodeURIComponent(classId)}/attendance-sessions/${encodeURIComponent(sessionId)}/end`,
    {
      method: 'POST',
      fallbackMessage: 'Unable to end the attendance session.',
      errorMessages: {
        403: 'This account is not permitted to manage attendance for this class.',
        404: 'The attendance session could not be found.',
        409: 'The attendance session cannot be ended.'
      }
    }
  );
  if (
    !result
    || !Number.isInteger(result.absentRecordsCreated)
    || result.absentRecordsCreated < 0
  ) {
    throw new Error('The instructor service returned invalid attendance finalization data.');
  }
  return {
    ...result,
    session: validateAttendanceSession(result.session, classId, sessionId)
  };
}

export async function requestAttendanceRecords(idToken, classId, sessionId) {
  const records = await requestInstructorApi(
    idToken,
    `/instructor/classes/${encodeURIComponent(classId)}/attendance-sessions/${encodeURIComponent(sessionId)}/records`,
    {
      fallbackMessage: 'Unable to retrieve attendance records.',
      errorMessages: {
        403: 'This account is not permitted to manage attendance for this class.',
        404: 'The attendance session could not be found.'
      }
    }
  );
  if (!Array.isArray(records) || records.some(record => (
    !record
    || typeof record !== 'object'
    || typeof record.id !== 'string'
    || (record.studentId !== undefined && record.studentId !== null && typeof record.studentId !== 'string')
    || (record.studentName !== undefined && typeof record.studentName !== 'string')
    || (record.studentNumber !== undefined && typeof record.studentNumber !== 'string')
    || record.classId !== classId
    || record.sessionId !== sessionId
    || !['Present', 'Absent'].includes(record.status)
    || typeof record.recordedAt !== 'string'
    || (record.originalStatus !== undefined && !['Present', 'Absent'].includes(record.originalStatus))
    || (record.correctedAt !== undefined && typeof record.correctedAt !== 'string')
    || (record.correctedBy !== undefined && typeof record.correctedBy !== 'string')
  ))) {
    throw new Error('The instructor service returned invalid attendance records.');
  }
  return records;
}

export async function correctAttendanceRecord(
  idToken,
  classId,
  sessionId,
  recordId,
  expectedStatus,
  status
) {
  if (!['Present', 'Absent'].includes(expectedStatus)
    || !['Present', 'Absent'].includes(status)) {
    throw new Error('Attendance status must be Present or Absent.');
  }
  const record = await requestInstructorApi(
    idToken,
    `/instructor/classes/${encodeURIComponent(classId)}/attendance-sessions/${encodeURIComponent(sessionId)}/records/${encodeURIComponent(recordId)}`,
    {
      method: 'PATCH',
      body: { expectedStatus, status },
      fallbackMessage: 'Unable to correct this attendance record.',
      errorMessages: {
        403: 'This account is not permitted to manage attendance for this class.',
        404: 'The attendance record or session could not be found.',
        409: 'This attendance record changed or its session is not finalized. Reload the records and try again.',
        422: 'Choose Present or Absent as the attendance status.'
      }
    }
  );
  if (
    !record
    || typeof record !== 'object'
    || record.id !== recordId
    || (record.studentId !== undefined && record.studentId !== null && typeof record.studentId !== 'string')
    || (record.studentName !== undefined && typeof record.studentName !== 'string')
    || (record.studentNumber !== undefined && typeof record.studentNumber !== 'string')
    || record.classId !== classId
    || record.sessionId !== sessionId
    || record.status !== status
    || typeof record.recordedAt !== 'string'
    || !['Present', 'Absent'].includes(record.originalStatus)
    || typeof record.correctedAt !== 'string'
    || typeof record.correctedBy !== 'string'
  ) {
    throw new Error('The instructor service returned invalid corrected attendance data.');
  }
  return record;
}

export function createInstructorClass(idToken, classData) {
  return requestInstructorApi(idToken, '/instructor/classes', {
    method: 'POST',
    body: classData,
    fallbackMessage: 'Unable to create the class. Please try again.'
  });
}

export function updateInstructorClass(idToken, classId, changes) {
  return requestInstructorApi(
    idToken,
    `/instructor/classes/${encodeURIComponent(classId)}`,
    {
      method: 'PATCH',
      body: changes,
      fallbackMessage: 'Unable to update the class. Please try again.'
    }
  );
}

export async function rotateInstructorClassInvitation(idToken, classId) {
  const result = await requestInstructorApi(
    idToken,
    `/instructor/classes/${encodeURIComponent(classId)}/invitation/rotate`,
    {
      method: 'POST',
      fallbackMessage: 'Unable to reset the class code. Please try again.'
    }
  );
  if (
    !result
    || result.classId !== classId
    || typeof result.code !== 'string'
    || !/^[A-Z0-9]{4}-[A-Z0-9]{4}$/.test(result.code)
    || typeof result.invitationUrl !== 'string'
  ) {
    throw new Error('The instructor service returned an invalid class invitation.');
  }
  return result;
}

export function deleteInstructorClass(idToken, classId) {
  return requestInstructorApi(
    idToken,
    `/instructor/classes/${encodeURIComponent(classId)}`,
    {
      method: 'DELETE',
      fallbackMessage: 'Unable to delete the class. Please try again.'
    }
  );
}

export async function deleteAccount(user) {
  if (!user || auth.currentUser !== user) {
    throw new Error('Your sign-in session changed. Sign in again before deleting your account.');
  }

  let idToken;
  try {
    idToken = await getAccountDeletionToken(user, auth.currentUser);
  } catch {
    throw new Error('Unable to refresh your sign-in. Sign in again before deleting your account.');
  }

  return requestInstructorApi(idToken, '/account', {
    method: 'DELETE',
    fallbackMessage: 'Account deletion could not be completed. You can safely try again.',
    errorMessages: {
      401: 'Your session is invalid or expired. Sign in again before deleting your account.',
      403: 'Reauthenticate with your current sign-in method before deleting your account.',
      503: 'Account deletion could not be fully completed. Retry to finish it; contact support if the problem continues.'
    }
  });
}
