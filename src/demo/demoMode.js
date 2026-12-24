// The public demo is the real instructor app served under /demo/. It runs entirely
// in the browser on sample data: no Firebase sign-in and no request to the API.
const demoPathPattern = /^\/demo(?:\/|$)/;

export const DEMO_HOME = '/demo/dashboard.html';

export function isDemoPath(pathname) {
  return typeof pathname === 'string' && demoPathPattern.test(pathname);
}

// Fixed for the lifetime of the document. App.jsx forces a full page load whenever
// navigation crosses the /demo/ boundary, so a demo user can never leak into the
// real app or the other way round.
export const isDemoMode = isDemoPath(globalThis.location?.pathname);
