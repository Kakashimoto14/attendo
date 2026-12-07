const STORAGE_KEY = 'attendo.devAuthDiagnostics.previousAttempt';
const METADATA_FIELDS = ['aud', 'iss', 'iat', 'exp'];

function safeTokenMetadata(idToken) {
  if (typeof idToken !== 'string') return null;
  const segments = idToken.split('.');
  if (segments.length !== 3) return null;

  try {
    const base64 = segments[1].replace(/-/g, '+').replace(/_/g, '/');
    const padded = base64.padEnd(Math.ceil(base64.length / 4) * 4, '=');
    const payload = JSON.parse(new TextDecoder().decode(
      Uint8Array.from(atob(padded), character => character.charCodeAt(0))
    ));
    return {
      aud: typeof payload.aud === 'string' ? payload.aud.slice(0, 128) : null,
      iss: typeof payload.iss === 'string' ? payload.iss.slice(0, 256) : null,
      iat: Number.isFinite(payload.iat) ? payload.iat : null,
      exp: Number.isFinite(payload.exp) ? payload.exp : null
    };
  } catch {
    return null;
  }
}

async function tokenDigest(idToken, cryptoApi) {
  if (!cryptoApi?.subtle || typeof idToken !== 'string') return null;
  try {
    const digest = await cryptoApi.subtle.digest(
      'SHA-256',
      new TextEncoder().encode(idToken)
    );
    return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('');
  } catch {
    return null;
  }
}

function previousAttemptFrom(storage) {
  try {
    const value = JSON.parse(storage?.getItem(STORAGE_KEY) || 'null');
    if (!value || typeof value !== 'object') return null;
    return value;
  } catch {
    return null;
  }
}

function metadataChanges(previous, current) {
  if (!previous || !current) return null;
  return Object.fromEntries(METADATA_FIELDS.map(field => [
    field,
    previous[field] !== current[field]
  ]));
}

export function createAuthDiagnosticRequestId(cryptoApi = globalThis.crypto) {
  try {
    if (typeof cryptoApi?.randomUUID === 'function') return cryptoApi.randomUUID();
    if (typeof cryptoApi?.getRandomValues !== 'function') return null;
    const bytes = cryptoApi.getRandomValues(new Uint8Array(16));
    bytes[6] = (bytes[6] & 0x0f) | 0x40;
    bytes[8] = (bytes[8] & 0x3f) | 0x80;
    const hex = Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('');
    return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
  } catch {
    return null;
  }
}

export async function collectGoogleSignInDiagnostics({
  requestId,
  user,
  currentUser,
  idToken,
  storage = globalThis.sessionStorage,
  cryptoApi = globalThis.crypto
}) {
  const metadata = safeTokenMetadata(idToken);
  const digest = await tokenDigest(idToken, cryptoApi);
  const previous = previousAttemptFrom(storage);
  const diagnostic = {
    requestId: typeof requestId === 'string' ? requestId : null,
    userMatchesCurrentUser: user === currentUser,
    tokenChanged: previous?.digest && digest
      ? previous.digest !== digest
      : null,
    metadata,
    metadataChanged: metadataChanges(previous?.metadata, metadata)
  };

  try {
    storage?.setItem(STORAGE_KEY, JSON.stringify({ digest, metadata }));
  } catch {
    // Diagnostics must never prevent sign-in if browser storage is unavailable.
  }

  return diagnostic;
}
