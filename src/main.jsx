import React from 'react';
import { createRoot } from 'react-dom/client';
import '../assets/css/styles.css';
import '../assets/css/dashboard.css';
import '../assets/css/auth.css';
import './styles/app.css';
import App from './App.jsx';

if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/service-worker.js', {
      scope: '/',
      updateViaCache: 'none'
    }).catch(() => {});
  });
}

createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
