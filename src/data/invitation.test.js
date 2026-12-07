import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import {
  createClassInvitationUrl,
  getInvitationCodeFromPath,
  isInvitationPath
} from './invitation.js';

test('class invite URLs use the configured HTTPS website base without class IDs', async () => {
  const url = createClassInvitationUrl('eqte-pzfs', 'https://classes.attendo.test/');
  assert.equal(url, 'https://classes.attendo.test/join/EQTE-PZFS');
  assert.equal(new URL(url).search, '');

  const classCard = await readFile(new URL('../components/ClassCard.jsx', import.meta.url), 'utf8');
  const classDetails = await readFile(new URL('../pages/ClassDetailPage.jsx', import.meta.url), 'utf8');
  assert.match(classCard, /createClassInvitationUrl\([\s\S]*?item\.code/);
  assert.match(classDetails, /createClassInvitationUrl\([\s\S]*?classInfo\.code/);
  assert.doesNotMatch(classCard, /searchParams\.set\(['"]id['"]/);
});

test('invite URL construction rejects non-HTTPS production bases', () => {
  assert.throws(
    () => createClassInvitationUrl('ABCD-EFGH', 'http://attendo.example'),
    /must use HTTPS/
  );
  assert.equal(
    createClassInvitationUrl('ABCD-EFGH', 'http://localhost:5173'),
    'http://localhost:5173/join/ABCD-EFGH'
  );
});

test('public invitation paths are recognized and safely decoded', () => {
  assert.equal(getInvitationCodeFromPath('/join/abcd-efgh'), 'ABCD-EFGH');
  assert.equal(getInvitationCodeFromPath('/join/%61bcd-efgh'), 'ABCD-EFGH');
  assert.equal(getInvitationCodeFromPath('/join/invalid/code'), null);
  assert.equal(getInvitationCodeFromPath('/join/%E0%A4%A'), null);
  assert.equal(isInvitationPath('/join/ABCD-EFGH'), true);
  assert.equal(isInvitationPath('/dashboard.html'), false);
});
