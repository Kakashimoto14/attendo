import assert from 'node:assert/strict';
import test from 'node:test';
import {
  bearerAuthorizationHeader,
  getAccountDeletionToken
} from './accountDeletionToken.js';

test('deletion token is force-refreshed from the currently authenticated user', async () => {
  const user = {
    getIdToken: async forceRefresh => {
      assert.equal(forceRefresh, true);
      return 'current-token';
    }
  };

  assert.equal(await getAccountDeletionToken(user, user), 'current-token');
});

test('stale cached token is not used; Firebase is asked for a refreshed token', async () => {
  let cachedTokenUsed = false;
  const user = {
    getIdToken: async forceRefresh => {
      assert.equal(forceRefresh, true);
      return cachedTokenUsed ? 'stale-token' : 'refreshed-token';
    }
  };

  assert.equal(await getAccountDeletionToken(user, user), 'refreshed-token');
  assert.equal(cachedTokenUsed, false);
});

test('failed token refresh rejects before a deletion request can be made', async () => {
  const refreshError = new Error('refresh unavailable');
  const user = { getIdToken: async () => { throw refreshError; } };

  await assert.rejects(getAccountDeletionToken(user, user), error => error === refreshError);
});

test('a different current user cannot supply the deletion token', async () => {
  const originalUser = { getIdToken: async () => 'token' };
  const otherUser = { getIdToken: async () => 'other-token' };

  await assert.rejects(
    getAccountDeletionToken(originalUser, otherUser),
    /sign-in session changed/
  );
});

test('the refreshed token is formatted as the Authorization Bearer header', () => {
  assert.equal(bearerAuthorizationHeader(' refreshed-token '), 'Bearer refreshed-token');
  assert.throws(() => bearerAuthorizationHeader('  '), /ID token is required/);
});
