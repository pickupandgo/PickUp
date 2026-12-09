'use client';
import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { onIdTokenChanged, type User } from 'firebase/auth';
import type { AdminUser, AuthState } from '@/types';
import { firebaseAuth } from '@/services/firebaseClient';
import * as authService from '@/services/authService';
import { ApiError } from '@/services/apiClient';

interface AuthContextValue extends AuthState {
  logout: () => Promise<void>;
  retrySession: () => Promise<void>;
  clearError: () => void;
}
const AuthContext = createContext<AuthContextValue | undefined>(undefined);
const empty: AuthState = { isAuthenticated: false, user: null, isLoading: true, error: null };
export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [state, setState] = useState<AuthState>(empty);
  const generation = useRef(0);
  const authorize = useCallback(async (identity: User | null) => {
    const request = ++generation.current;
    if (!identity) {
      setState(previous => ({ ...empty, isLoading: false, error: previous.error }));
      return;
    }
    setState({ ...empty });
    try {
      const session = await authService.getSession();
      if (request !== generation.current || firebaseAuth().currentUser?.uid !== identity.uid) return;
      const user: AdminUser = { id: session.userId, name: 'Administrator', email: '', role: 'admin' };
      setState({ isAuthenticated: true, user, isLoading: false, error: null });
    } catch (error) {
      if (request !== generation.current) return;
      setState({ ...empty, isLoading: false, error: error instanceof ApiError ? error.message :
        'Administrator authorization could not be confirmed. Check configuration and retry.' });
    }
  }, []);
  useEffect(() => {
    // Remove the obsolete mock session, without trusting any stored role or token.
    localStorage.removeItem('pickup_admin_session');
    const invalidate = () => {
      ++generation.current;
      setState({ ...empty, isLoading: false, error: 'Administrator session ended. Please sign in again.' });
    };
    window.addEventListener('admin-session-invalid', invalidate);
    const activeGeneration = generation;
    let unsubscribe = () => {};
    try {
      unsubscribe = onIdTokenChanged(firebaseAuth(), identity => { void authorize(identity); });
    } catch {
      queueMicrotask(() => setState({ ...empty, isLoading: false,
        error: 'Firebase browser configuration is missing. See the local setup instructions.' }));
    }
    return () => { ++activeGeneration.current; unsubscribe(); window.removeEventListener('admin-session-invalid', invalidate); };
  }, [authorize]);
  const logout = useCallback(async () => {
    ++generation.current;
    setState({ ...empty, isLoading: false });
    await authService.logout();
  }, []);
  return <AuthContext.Provider value={{ ...state, logout,
    retrySession: async () => { await authorize(firebaseAuth().currentUser); },
    clearError: () => setState(previous => ({ ...previous, error: null })),
  }}>{children}</AuthContext.Provider>;
}
export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth must be used within AuthProvider');
  return context;
}
