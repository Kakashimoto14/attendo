import React from 'react';
import { createRoot } from 'react-dom/client';

if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/service-worker.js', {
      scope: '/',
      updateViaCache: 'none'
    }).catch(() => {});
  });
}

// The public front page stays light: Firebase and the app load only on app pages.
const loadPage = window.location.pathname === '/'
  ? import('./landing/LandingPage.jsx')
  : import('./App.jsx');

loadPage.then(({ default: Page }) => {
  createRoot(document.getElementById('root')).render(
    <React.StrictMode>
      <Page />
    </React.StrictMode>
  );
});
