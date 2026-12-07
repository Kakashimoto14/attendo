import React, { useEffect, useState } from 'react';
import logoUrl from '../../assets/images/attendo-logo.png';
import { requestPublicClassInvitationPreview } from '../services/publicApi.js';

const configuredDownloadUrl = import.meta.env.VITE_ANDROID_APK_DOWNLOAD_URL?.trim() || '';
let downloadUrl = '';
try {
  const parsedDownloadUrl = new URL(configuredDownloadUrl);
  if (parsedDownloadUrl.protocol === 'https:') downloadUrl = parsedDownloadUrl.href;
} catch {
  // A missing or invalid release URL leaves the download action disabled.
}

export function PublicInvitationView({ code, preview, error, isLoading, apkUrl = downloadUrl }) {
  return (
    <main className="public-invitation-page">
      <section className="public-invitation-card" aria-labelledby="invite-title">
        <div className="brand public-invitation-brand">
          <img className="brand-logo" src={logoUrl} alt="" />
          <div><strong>Attendo</strong><small>Academic Monitor</small></div>
        </div>
        {isLoading ? (
          <div className="public-invitation-status" role="status" aria-live="polite">
            <span className="skeleton-block public-invitation-skeleton" />
            <p className="muted">Loading class invitation…</p>
          </div>
        ) : error ? (
          <div className="public-invitation-status" role="alert">
            <h1 id="invite-title">Class invitation unavailable</h1>
            <p className="muted">{error}</p>
          </div>
        ) : (
          <>
            <p className="eyebrow">Class invitation</p>
            <h1 id="invite-title">Join {preview.name}</h1>
            <dl className="public-invitation-details">
              <div><dt>Section</dt><dd>{preview.section}</dd></div>
              {preview.subject && <div><dt>Subject</dt><dd>{preview.subject}</dd></div>}
              <div><dt>Instructor</dt><dd>{preview.instructorName}</dd></div>
            </dl>
            <p className="public-invitation-guidance">
              Join from this browser on your phone or computer, or open the invitation in the Attendo Student Android app. Sign in or create a student account to continue.
            </p>
            <a className="btn btn-primary public-invitation-open" href={`/student.html?join=${encodeURIComponent(code)}`}>
              Join on the web
            </a>
            <a className="btn btn-outline public-invitation-open" href={`attendo://join/${encodeURIComponent(code)}`}>
              Open in Android app
            </a>
            {apkUrl ? (
              <a className="btn btn-outline public-invitation-download" href={apkUrl} target="_blank" rel="noopener noreferrer">
                Download Attendo
              </a>
            ) : (
              <button className="btn btn-outline public-invitation-download" type="button" disabled>
                Download Attendo
              </button>
            )}
            {!apkUrl && <p className="public-invitation-download-note">The Android download link will be available soon.</p>}
          </>
        )}
      </section>
    </main>
  );
}

export function PublicInvitationPage({ code }) {
  const [state, setState] = useState({ preview: null, error: '', isLoading: true });

  useEffect(() => {
    let active = true;
    if (!code || !/^[A-Z0-9-]{4,24}$/.test(code)) {
      setState({ preview: null, error: 'This class invitation is invalid or has expired.', isLoading: false });
      return () => { active = false; };
    }

    setState({ preview: null, error: '', isLoading: true });
    requestPublicClassInvitationPreview(code)
      .then(preview => {
        if (active) setState({ preview, error: '', isLoading: false });
      })
      .catch(error => {
        if (active) {
          setState({
            preview: null,
            error: error instanceof Error ? error.message : 'Unable to load this class invitation.',
            isLoading: false
          });
        }
      });
    return () => { active = false; };
  }, [code]);

  return <PublicInvitationView code={code} {...state} />;
}
