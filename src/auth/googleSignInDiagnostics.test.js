import assert from 'node:assert/strict';
import test from 'node:test';
import { webcrypto } from 'node:crypto';
import {
  collectGoogleSignInDiagnostics,
  createAuthDiagnosticRequestId
} from './googleSignInDiagnostics.js';

class MemoryStorage {
  values = new Map();

  getItem(key) {
    return this.values.get(key) ?? null;
  }

  setItem(key, value) {
    this.values.set(key, value);
  }
}

function testToken({ iat = 100, exp = 400 } = {}) {
  const payload = Buffer.from(JSON.stringify({
    aud: 'attendo-e237f',
    iss: 'https://securetoken.google.com/attendo-e237f',
    iat,
    exp,
    sub: 'private-user-uid',
    email: 'private@example.test'
  })).toString('base64url');
  return `header.${payload}.private-signature-token`;
}

test('diagnostics compare token attempts but expose only approved metadata and booleans', async () => {
  const storage = new MemoryStorage();
  const token = testToken();
  const first = await collectGoogleSignInDiagnostics({
    requestId: '4fa13a6e-957b-40ae-9637-c70b69d2f68f',
    user: {},
    currentUser: null,
    idToken: token,
    storage,
    cryptoApi: webcrypto
  });
  const repeated = await collectGoogleSignInDiagnostics({
    requestId: '0d29d2cc-5ec4-46f8-9144-434922ce880f',
    user: null,
    currentUser: null,
    idToken: token,
    storage,
    cryptoApi: webcrypto
  });
  const refreshed = await collectGoogleSignInDiagnostics({
    requestId: '9b381ad4-c2f7-4cca-a0e5-24583f3dce50',
    user: {},
    currentUser: {},
    idToken: testToken({ iat: 200, exp: 500 }),
    storage,
    cryptoApi: webcrypto
  });

  assert.equal(first.userMatchesCurrentUser, false);
  assert.equal(first.tokenChanged, null);
  assert.deepEqual(first.metadata, {
    aud: 'attendo-e237f',
    iss: 'https://securetoken.google.com/attendo-e237f',
    iat: 100,
    exp: 400
  });
  assert.equal(repeated.userMatchesCurrentUser, true);
  assert.equal(repeated.tokenChanged, false);
  assert.deepEqual(repeated.metadataChanged, {
    aud: false,
    iss: false,
    iat: false,
    exp: false
  });
  assert.equal(refreshed.tokenChanged, true);
  assert.deepEqual(refreshed.metadataChanged, {
    aud: false,
    iss: false,
    iat: true,
    exp: true
  });

  const emitted = JSON.stringify([first, repeated, refreshed]);
  const stored = JSON.stringify([...storage.values.values()]);
  for (const sensitive of [token, 'private-signature-token', 'private-user-uid', 'private@example.test']) {
    assert.equal(emitted.includes(sensitive), false);
    assert.equal(stored.includes(sensitive), false);
  }
  assert.equal(Object.hasOwn(first, 'digest'), false);
});

test('diagnostic request IDs are random UUIDs and diagnostics tolerate unavailable crypto', () => {
  assert.match(
    createAuthDiagnosticRequestId(webcrypto),
    /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
  );
  assert.equal(createAuthDiagnosticRequestId(null), null);
});
