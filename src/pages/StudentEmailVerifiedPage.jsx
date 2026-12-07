import React from 'react';
import logoUrl from '../../assets/images/attendo-logo.png';
import { verificationSuccessPresentation } from '../auth/verificationState.js';

const { message } = verificationSuccessPresentation('student');

export function StudentEmailVerifiedPage() {
  return (
    <main className="public-invitation-page">
      <section className="public-invitation-card" aria-labelledby="student-email-verified-title">
        <div className="brand public-invitation-brand">
          <img className="brand-logo" src={logoUrl} alt="" />
          <div><strong>Attendo</strong><small>Academic Monitor</small></div>
        </div>
        <h1 id="student-email-verified-title">Email verified</h1>
        <p>{message}</p>
      </section>
    </main>
  );
}
