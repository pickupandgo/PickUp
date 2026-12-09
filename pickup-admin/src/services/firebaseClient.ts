'use client';
import { getApp, getApps, initializeApp } from 'firebase/app';
import { browserSessionPersistence, getAuth, initializeAuth } from 'firebase/auth';

export function firebaseAuth() {
  const apiKey = process.env.NEXT_PUBLIC_FIREBASE_API_KEY;
  const projectId = process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID;
  const authDomain = process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN;
  if (!apiKey || projectId !== 'multipleride-customer' || authDomain !== 'multipleride-customer.firebaseapp.com') {
    throw new Error('Firebase browser configuration is missing or does not match the approved staging project.');
  }
  if (getApps().length) return getAuth(getApp());
  const app = initializeApp({
    apiKey, projectId, authDomain,
    ...(process.env.NEXT_PUBLIC_FIREBASE_APP_ID ? { appId: process.env.NEXT_PUBLIC_FIREBASE_APP_ID } : {}),
  });
  // Supported Firebase session persistence; no application-managed bearer token storage.
  return initializeAuth(app, { persistence: browserSessionPersistence });
}
