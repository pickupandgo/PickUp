'use client';
import { signOut } from 'firebase/auth';
import { apiClient } from './apiClient';
import { firebaseAuth } from './firebaseClient';
import type { AdminSession } from '@/types/onboarding';
export async function getSession(): Promise<AdminSession> {
  const result = await apiClient<AdminSession>('/admin/session');
  if (result.role !== 'ADMIN' || !result.userId) throw new Error('Administrator authorization was not confirmed.');
  return result;
}
export async function logout() { await signOut(firebaseAuth()); }
