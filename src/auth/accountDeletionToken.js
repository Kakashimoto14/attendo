export async function getAccountDeletionToken(user, currentUser) {
  if (!user || currentUser !== user) {
    throw new Error('Your sign-in session changed. Sign in again before deleting your account.');
  }

  return user.getIdToken(true);
}

export function bearerAuthorizationHeader(idToken) {
  if (typeof idToken !== 'string' || !idToken.trim()) {
    throw new Error('A Firebase ID token is required.');
  }

  return `Bearer ${idToken.trim()}`;
}
