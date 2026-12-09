'use client';
import React, { useState, useEffect, useRef } from 'react';
import { useRouter } from 'next/navigation';
import { Package, Phone, Lock, AlertCircle } from 'lucide-react';
import { RecaptchaVerifier, signInWithPhoneNumber, type ConfirmationResult } from 'firebase/auth';
import { firebaseAuth } from '@/services/firebaseClient';
import { useAuth } from '@/context/AuthContext';
import { Button } from '@/components/ui/Button/Button';
import { Input } from '@/components/ui/Input/Input';
import styles from './LoginPage.module.css';
export default function LoginPage() {
  const { isAuthenticated, isLoading, error, retrySession } = useAuth();
  const router = useRouter();
  const [phone, setPhone] = useState('');
  const [otp, setOtp] = useState('');
  const [confirmation, setConfirmation] = useState<ConfirmationResult | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [cooldown, setCooldown] = useState(0);
  const busy = useRef(false);
  const recaptchaHost = useRef<HTMLDivElement>(null);
  const verifier = useRef<RecaptchaVerifier | null>(null);
  useEffect(() => { if (isAuthenticated) router.replace('/dashboard'); }, [isAuthenticated, router]);
  useEffect(() => () => { verifier.current?.clear(); }, []);
  useEffect(() => {
    if (!cooldown) return;
    const timer = setTimeout(() => setCooldown(seconds => seconds - 1), 1000);
    return () => clearTimeout(timer);
  }, [cooldown]);
  function resetPhone() {
    verifier.current?.clear(); verifier.current = null;
    setConfirmation(null); setOtp(''); setFormError(null);
  }
  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (busy.current) return;
    setFormError(null);
    const normalized = phone.replace(/[\s()-]/g, '');
    if (!/^\+[1-9]\d{7,14}$/.test(normalized)) {
      setFormError('Enter a valid phone number including country code.'); return;
    }
    if (confirmation && !/^\d{6}$/.test(otp)) {
      setFormError('Enter the six-digit verification code.'); return;
    }
    busy.current = true; setSubmitting(true);
    try {
      if (confirmation) {
        await confirmation.confirm(otp);
      } else {
        if (!recaptchaHost.current) throw new Error('CAPTCHA unavailable');
        verifier.current ??= new RecaptchaVerifier(firebaseAuth(), recaptchaHost.current, { size: 'invisible' });
        setConfirmation(await signInWithPhoneNumber(firebaseAuth(), normalized, verifier.current));
        setCooldown(60);
      }
    } catch (failure) {
      const code = (failure as { code?: string }).code;
      setFormError(code === 'auth/invalid-verification-code' ? 'The verification code is incorrect.' :
        code === 'auth/code-expired' ? 'The code expired. Request a new code.' :
        code === 'auth/too-many-requests' ? 'Too many attempts. Please wait before retrying.' :
        code === 'auth/unauthorized-domain' ? 'This local origin is not authorized in Firebase Authentication.' :
        'Sign in failed. Check Firebase configuration, network access and the verification code.');
      if (!confirmation) { verifier.current?.clear(); verifier.current = null; }
    } finally { busy.current = false; setSubmitting(false); }
  }
  return (
    <div className={styles.page}>
      {/* Left decorative panel */}
      <div className={styles.brandPanel} aria-hidden="true">
        <div className={styles.brandContent}>
          <div className={styles.brandLogo}>
            <Package size={32} />
          </div>
          <h2 className={styles.brandTitle}>Pick Up</h2>
          <p className={styles.brandSubtitle}>
            Logistics Management Platform
          </p>
          <div className={styles.brandStats}>
            <div className={styles.statItem}>
              <span className={styles.statValue}>Jodhpur</span>
              <span className={styles.statLabel}>Operating City</span>
            </div>
            <div className={styles.statDivider} />
            <div className={styles.statItem}>
              <span className={styles.statValue}>6+</span>
              <span className={styles.statLabel}>Vehicle Types</span>
            </div>
            <div className={styles.statDivider} />
            <div className={styles.statItem}>
              <span className={styles.statValue}>24/7</span>
              <span className={styles.statLabel}>Operations</span>
            </div>
          </div>
          <div className={styles.brandDecoration}>
            <div className={styles.circle1} />
            <div className={styles.circle2} />
          </div>
        </div>
      </div>

      {/* Login Form Panel */}
      <div className={styles.formPanel}>
        <div className={styles.formWrap}>
          {/* Mobile logo */}
          <div className={styles.mobileLogo} aria-hidden="true">
            <div className={styles.mobileLogoMark}>
              <Package size={22} />
            </div>
            <span className={styles.mobileLogoText}>Pick Up</span>
          </div>

          {/* Heading */}
          <div className={styles.heading}>
            <h1 className={styles.title}>Admin Sign In</h1>
            <p className={styles.subtitle}>
              Sign in to access the Pick Up operations dashboard.
            </p>
          </div>

          {/* Server error */}
          {(formError || error) && (
            <div className={styles.serverError} role="alert">
              <AlertCircle size={16} aria-hidden="true" />
              <span>{formError || error}</span>
            </div>
          )}

          {/* Form */}
          <form
            className={styles.form}
            onSubmit={handleSubmit}
            noValidate
            aria-label="Admin login form"
          >
            <Input id="login-phone" label="Phone Number" type="tel" placeholder="+91 98765 43210"
              autoComplete="tel" value={phone} onChange={e => setPhone(e.target.value)}
              leftIcon={<Phone size={15} />} required disabled={submitting || !!confirmation}
              hint="Use the dedicated administrator identity with country code." />
            {confirmation && <Input id="login-otp" label="Verification Code" type="text"
              autoComplete="one-time-code" inputMode="numeric" maxLength={6}
              value={otp} onChange={e => setOtp(e.target.value.replace(/\D/g, ''))}
              leftIcon={<Lock size={15} />} required disabled={submitting} />}
            <div id="admin-recaptcha" ref={recaptchaHost} />
            <Button type="submit" variant="primary" size="lg" fullWidth isLoading={submitting}
              disabled={isLoading} id="login-submit-button">
              {confirmation ? 'Verify and Sign In' : 'Send Verification Code'}
            </Button>
            {confirmation && <Button type="button" variant="secondary" disabled={submitting || cooldown > 0}
              onClick={resetPhone}>{cooldown > 0 ? `Resend available in ${cooldown}s` : 'Change number / resend code'}</Button>}
            {error && !isAuthenticated && <Button type="button" variant="outline"
              onClick={() => { void retrySession().catch(() => setFormError('Session retry failed. Please sign in again.')); }}>
              Retry administrator authorization
            </Button>}
          </form>
          <div className={styles.demoHint}>
            <p className={styles.demoLabel}>Authorized administrators only</p>
            <p className={styles.demoCredential}>Firebase verifies your identity. Backend authorization is required.</p>
          </div>
          <p className={styles.footerNote}>
            Pick Up Admin Panel · Jodhpur, Rajasthan
          </p>
        </div>
      </div>
    </div>
  );
}
