export function createClassInvitationUrl(code, baseUrl = window.location.origin) {
  if (typeof code !== 'string' || !code.trim()) {
    throw new Error('A class invitation code is required.');
  }

  let base;
  try {
    base = new URL(baseUrl);
  } catch {
    throw new Error('The public Attendo website URL is invalid.');
  }

  const isLocalDevelopmentHost = ['localhost', '127.0.0.1', '::1'].includes(base.hostname);
  if (base.protocol !== 'https:' && !(base.protocol === 'http:' && isLocalDevelopmentHost)) {
    throw new Error('Class invitation links must use HTTPS.');
  }

  return new URL(`/join/${encodeURIComponent(code.trim().toUpperCase())}`, base.origin).href;
}

export function getInvitationCodeFromPath(pathname) {
  if (typeof pathname !== 'string') return null;
  const match = pathname.match(/^\/join\/([^/]+)\/?$/i);
  if (!match) return null;
  try {
    return decodeURIComponent(match[1]).trim().toUpperCase() || null;
  } catch {
    return null;
  }
}

export function isInvitationPath(pathname) {
  return typeof pathname === 'string' && /^\/join(?:\/|$)/i.test(pathname);
}
