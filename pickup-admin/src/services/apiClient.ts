'use client';
import { signOut } from 'firebase/auth';
import { firebaseAuth } from './firebaseClient';
import { createApiClient } from './apiTransport';
export { ApiError } from './apiTransport';
export const apiClient = createApiClient({
  async getToken(forceRefresh) {
    const user = firebaseAuth().currentUser;
    if (!user) throw new Error('No authenticated identity');
    return user.getIdToken(forceRefresh);
  },
  async invalidate() {
    window.dispatchEvent(new Event('admin-session-invalid'));
    await signOut(firebaseAuth());
  },
});
