import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';

test('public invitation page renders safe class details and required app guidance', async () => {
  const server = await createServer({
    configFile: fileURLToPath(new URL('../../vite.config.js', import.meta.url)),
    server: { middlewareMode: true },
    appType: 'custom'
  });
  try {
    const { PublicInvitationView } = await server.ssrLoadModule('/src/pages/PublicInvitationPage.jsx');
    const html = renderToStaticMarkup(React.createElement(PublicInvitationView, {
      code: 'ABCD-EFGH',
      preview: {
        name: 'Information Management',
        section: 'BSIT 3-A',
        subject: 'Information Management',
        instructorName: 'Dr. Attendo Instructor'
      },
      error: '',
      isLoading: false,
      apkUrl: 'https://downloads.example/attendo.apk'
    }));

    assert.match(html, /Attendo/);
    assert.match(html, /Information Management/);
    assert.match(html, /BSIT 3-A/);
    assert.match(html, /Dr\. Attendo Instructor/);
    assert.match(html, /Join from this browser on your phone or computer/);
    assert.match(html, /href="\/student\.html\?join=ABCD-EFGH"/);
    assert.match(html, /Download Attendo/);
    assert.match(html, /attendo:\/\/join\/ABCD-EFGH/);
    assert.doesNotMatch(html, /instructor-private|studentNumber|classId/);
  } finally {
    await server.close();
  }
});

test('public invitation view gives an accessible error for invalid or archived invites', async () => {
  const server = await createServer({
    configFile: fileURLToPath(new URL('../../vite.config.js', import.meta.url)),
    server: { middlewareMode: true },
    appType: 'custom'
  });
  try {
    const { PublicInvitationView } = await server.ssrLoadModule('/src/pages/PublicInvitationPage.jsx');
    const html = renderToStaticMarkup(React.createElement(PublicInvitationView, {
      code: null,
      preview: null,
      error: 'This class is no longer accepting invitations.',
      isLoading: false
    }));
    assert.match(html, /role="alert"/);
    assert.match(html, /Class invitation unavailable/);
    assert.match(html, /no longer accepting invitations/);
    assert.doesNotMatch(html, /Download Attendo/);
  } finally {
    await server.close();
  }
});
