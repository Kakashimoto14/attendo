// Stand-in for the Firebase Auth instance while the demo is open. Its token is a
// plain label that the backend would reject; demo requests never reach the backend.
export function createDemoAuth() {
  const user = {
    uid: 'demo-instructor',
    email: 'demo@attendo.example',
    displayName: 'Demo Instructor',
    photoURL: null,
    emailVerified: true,
    providerData: [],
    reload: async () => {},
    getIdToken: async () => 'demo-session'
  };
  const listeners = new Set();
  const auth = {
    currentUser: user,
    onAuthStateChanged(next) {
      listeners.add(next);
      queueMicrotask(() => {
        if (listeners.has(next)) next(auth.currentUser);
      });
      return () => listeners.delete(next);
    },
    async signOut() {
      auth.currentUser = null;
    }
  };
  return auth;
}
