import type { User } from '../types';

const DEMO_MODE_KEY = 'recoveriq_demo_mode';

const DEMO_USER: User = {
  id: 'DEMO-ADMIN',
  name: 'Demo Administrator',
  email: 'demo@recoveriq.invalid',
  role: 'Executive',
  accountType: 'Demo Administrator',
  demoMode: true,
};

export function isDemoAuthEnabled(): boolean {
  return import.meta.env.VITE_DEMO_MODE === 'true';
}

export function isDemoMode(): boolean {
  if (!isDemoAuthEnabled()) return false;
  return typeof window !== 'undefined'
    && (window.sessionStorage.getItem(DEMO_MODE_KEY) === 'enabled'
      || window.localStorage.getItem(DEMO_MODE_KEY) === 'enabled');
}

export function startDemoMode(rememberMe = false): void {
  if (typeof window === 'undefined' || !isDemoAuthEnabled()) return;
  window.sessionStorage.removeItem(DEMO_MODE_KEY);
  window.localStorage.removeItem(DEMO_MODE_KEY);
  (rememberMe ? window.localStorage : window.sessionStorage).setItem(DEMO_MODE_KEY, 'enabled');
}

export function endDemoMode(): void {
  if (typeof window === 'undefined') return;
  window.sessionStorage.removeItem(DEMO_MODE_KEY);
  window.localStorage.removeItem(DEMO_MODE_KEY);
}

export function getDemoUser(): User {
  return { ...DEMO_USER };
}

if (typeof window !== 'undefined' && !isDemoAuthEnabled()) {
  window.sessionStorage.removeItem(DEMO_MODE_KEY);
  window.localStorage.removeItem(DEMO_MODE_KEY);
}
