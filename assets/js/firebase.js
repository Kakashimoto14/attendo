import { getApp, getApps, initializeApp } from 'firebase/app';
import { getAuth } from 'firebase/auth';
import { getFirestore } from 'firebase/firestore';
import { createDemoAuth } from '../../src/demo/demoAuth.js';
import { isDemoMode } from '../../src/demo/demoMode.js';

// Values come from .env.local (git-ignored); see .env.example.
const env = import.meta.env ?? {};
const firebaseConfig = {
  apiKey: env.VITE_FIREBASE_API_KEY ?? '',
  authDomain: env.VITE_FIREBASE_AUTH_DOMAIN ?? '',
  projectId: env.VITE_FIREBASE_PROJECT_ID || 'SHARED_COPY_FIREBASE_DISABLED',
  storageBucket: env.VITE_FIREBASE_STORAGE_BUCKET ?? '',
  messagingSenderId: env.VITE_FIREBASE_MESSAGING_SENDER_ID ?? '',
  appId: env.VITE_FIREBASE_APP_ID ?? '',
  measurementId: env.VITE_FIREBASE_MEASUREMENT_ID ?? ''
};

export const firebaseApp = getApps().some(app => app.name === '[DEFAULT]')
  ? getApp()
  : initializeApp(firebaseConfig);

export const auth = isDemoMode ? createDemoAuth() : getAuth(firebaseApp);
export const db = getFirestore(firebaseApp);
export const firebaseReady = Boolean(env.VITE_FIREBASE_API_KEY);
