const apiBaseUrl = import.meta.env.VITE_API_BASE_URL?.replace(/\/+$/, '');

export async function requestPublicClassInvitationPreview(code) {
  if (!apiBaseUrl) throw new Error('The Attendo class service is not configured.');

  let response;
  try {
    response = await fetch(`${apiBaseUrl}/public/class-invitations/preview`, {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json'
      },
      credentials: 'omit',
      body: JSON.stringify({ code })
    });
  } catch {
    throw new Error('Unable to reach Attendo. Check your connection and try again.');
  }

  let payload = null;
  try {
    payload = await response.json();
  } catch {
    // A status-specific message below remains useful for non-JSON responses.
  }

  if (response.status === 404) {
    throw new Error('This class invitation is invalid or has expired.');
  }
  if (response.status === 409) {
    throw new Error(typeof payload?.detail === 'string'
      ? payload.detail
      : 'This class is not accepting invitations.');
  }
  if (!response.ok) {
    throw new Error('Unable to load this class invitation. Please try again later.');
  }

  if (
    !payload
    || typeof payload.name !== 'string'
    || typeof payload.section !== 'string'
    || typeof payload.instructorName !== 'string'
    || (payload.subject != null && typeof payload.subject !== 'string')
  ) {
    throw new Error('Attendo returned incomplete class invitation details.');
  }
  return payload;
}
