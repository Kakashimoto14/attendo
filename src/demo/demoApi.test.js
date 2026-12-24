import assert from 'node:assert/strict';
import test from 'node:test';
import { createDemoBackend } from './demoApi.js';
import { isDemoPath } from './demoMode.js';

const classPath = '/instructor/classes/demo-systems-integration';

test('only the /demo/ path turns the demo on', () => {
  assert.equal(isDemoPath('/demo'), true);
  assert.equal(isDemoPath('/demo/dashboard.html'), true);
  assert.equal(isDemoPath('/dashboard.html'), false);
  assert.equal(isDemoPath('/demolition/dashboard.html'), false);
  assert.equal(isDemoPath('/join/demo'), false);
  assert.equal(isDemoPath(undefined), false);
});

test('a demo session fills up, then marks everyone else absent when it ends', async () => {
  let time = Date.parse('2026-12-21T01:00:00Z');
  const api = createDemoBackend({ now: () => new Date(time) });
  const enrolled = await api.request(`${classPath}/enrollments`);
  const session = await api.request(`${classPath}/attendance-sessions`, { method: 'POST' });
  const records = () => api.request(`${classPath}/attendance-sessions/${session.id}/records`);

  assert.equal((await records()).length, 0);
  await assert.rejects(
    api.request(`${classPath}/attendance-sessions`, { method: 'POST' }),
    { status: 409 }
  );
  time += 30_000;
  const partway = (await records()).length;
  time += 60_000;
  const everyone = (await records()).length;
  assert.ok(partway > 0 && partway < everyone);
  assert.ok(everyone < enrolled.length);

  const result = await api.request(`${classPath}/attendance-sessions/${session.id}/end`, { method: 'POST' });
  assert.equal(result.session.finalizationStatus, 'complete');
  assert.equal(result.absentRecordsCreated, enrolled.length - everyone);
  assert.equal((await records()).length, enrolled.length);
  await assert.rejects(
    api.request(`${classPath}/attendance-sessions/${session.id}/qr-token`, { method: 'POST' }),
    { status: 409 }
  );
});

test('demo corrections keep the original status and reject stale edits', async () => {
  const api = createDemoBackend();
  const [session] = await api.request(`${classPath}/attendance-sessions`);
  const recordsPath = `${classPath}/attendance-sessions/${session.id}/records`;
  const [record] = await api.request(recordsPath);
  const next = record.status === 'Present' ? 'Absent' : 'Present';
  const change = { method: 'PATCH', body: { expectedStatus: record.status, status: next } };
  const corrected = await api.request(`${recordsPath}/${record.id}`, change);
  assert.equal(corrected.originalStatus, record.status);
  assert.equal(corrected.status, next);
  await assert.rejects(api.request(`${recordsPath}/${record.id}`, change), { status: 409 });
});

test('account actions are not available in the demo', async () => {
  await assert.rejects(createDemoBackend().request('/account', { method: 'DELETE' }), { status: 403 });
});
