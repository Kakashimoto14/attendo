import assert from 'node:assert/strict';
import test from 'node:test';
import { createServer } from 'vite';

test('class invitation rotation posts to the authenticated endpoint and validates its response', async () => {
  const previousApiUrl = process.env.VITE_API_BASE_URL;
  process.env.VITE_API_BASE_URL = 'https://api.attendo.test';
  const server = await createServer({
    configFile: false,
    logLevel: 'silent',
    server: { middlewareMode: true },
    appType: 'custom'
  });
  const previousFetch = globalThis.fetch;
  const previousWindow = globalThis.window;
  const requests = [];
  globalThis.window = { setTimeout, clearTimeout };
  globalThis.fetch = async (url, options) => {
    requests.push({ url, options });
    return {
      status: 200,
      ok: true,
      text: async () => JSON.stringify({
        classId: 'class-one',
        code: 'ABCD-EFGH',
        invitationUrl: 'https://classes.attendo.test/join/ABCD-EFGH',
        archived: false
      })
    };
  };

  try {
    const api = await server.ssrLoadModule('/src/services/api.js');
    const result = await api.rotateInstructorClassInvitation('test-id-token', 'class-one');
    assert.equal(result.code, 'ABCD-EFGH');
    assert.equal(requests.length, 1);
    assert.equal(
      requests[0].url,
      'https://api.attendo.test/instructor/classes/class-one/invitation/rotate'
    );
    assert.equal(requests[0].options.method, 'POST');
    assert.equal(requests[0].options.headers.Authorization, 'Bearer test-id-token');
    assert.equal(requests[0].options.body, undefined);

    globalThis.fetch = async () => ({
      status: 200,
      ok: true,
      text: async () => JSON.stringify({ classId: 'class/one', code: 'invalid' })
    });
    await assert.rejects(
      api.rotateInstructorClassInvitation('test-id-token', 'class-one'),
      /invalid class invitation/i
    );

    globalThis.fetch = async () => ({
      status: 503,
      ok: false,
      text: async () => JSON.stringify({ detail: 'The instructor invitation service is unavailable' })
    });
    await assert.rejects(
      api.rotateInstructorClassInvitation('test-id-token', 'class-one'),
      /invitation service is unavailable/i
    );
  } finally {
    globalThis.fetch = previousFetch;
    if (previousWindow === undefined) delete globalThis.window;
    else globalThis.window = previousWindow;
    await server.close();
    if (previousApiUrl === undefined) delete process.env.VITE_API_BASE_URL;
    else process.env.VITE_API_BASE_URL = previousApiUrl;
  }
});
