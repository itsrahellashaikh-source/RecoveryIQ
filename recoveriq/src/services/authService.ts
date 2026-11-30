// RecoverIQ - Enterprise Authentication & Institution Registration Service
// Integrates with FastAPI backend when VITE_API_BASE_URL is configured.
// Never stores plain-text passwords or hardcodes credentials.

import type { User } from '../types';
import { endDemoMode, getDemoUser, isDemoAuthEnabled, isDemoMode, startDemoMode } from './demoMode';

export type InstitutionType = 'Bank' | 'NBFC' | 'Microfinance Institution' | 'Other';

export interface InstitutionRegistrationPayload {
  institutionName: string;
  institutionType: InstitutionType;
  contactFullName: string;
  businessEmail: string;
  businessPhone: string;
  password: string;
  administratorEmail?: string;
  designation?: string;
  administratorPhone?: string;
  country?: string;
  state?: string;
  city?: string;
  address?: string;
  registrationNumber?: string;
  website?: string;
}

export interface LoginPayload {
  businessEmail: string;
  password: string;
  rememberMe: boolean;
}

export interface AuthResult {
  status: 'authenticated' | 'registered' | 'backend_not_configured' | 'error';
  message: string;
  user?: User;
  requiredEndpoints?: string[];
}

const API_BASE = import.meta.env.VITE_API_BASE_URL as string | undefined;
const SESSION_KEY = 'recoveriq_session_meta';
const DEMO_REGISTRATIONS_KEY = 'recoveriq_demo_institution_registrations_v1';
const SESSION_TTL_SECONDS = 30 * 24 * 60 * 60;

type StoredDemoRegistration = Omit<InstitutionRegistrationPayload, 'password'> & { createdAt: string };

function isValidEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email);
}

function saveSession(
  user: User,
  rememberMe: boolean,
  ttlSeconds = rememberMe ? SESSION_TTL_SECONDS : 60 * 60,
): void {
  clearSession();
  const storage = rememberMe ? localStorage : sessionStorage;
  storage.setItem(SESSION_KEY, JSON.stringify({
    user,
    expiresAt: Date.now() + ttlSeconds * 1000,
  }));
  if (user.demoMode) startDemoMode(rememberMe);
}

function getDemoRegistrations(): StoredDemoRegistration[] {
  try {
    const raw = localStorage.getItem(DEMO_REGISTRATIONS_KEY);
    if (!raw) return [];
    const records: unknown = JSON.parse(raw);
    if (!Array.isArray(records)) throw new Error('Saved demo institution registrations have an invalid format.');
    return records as StoredDemoRegistration[];
  } catch (error) {
    if (error instanceof SyntaxError) {
      throw new Error('Saved demo institution registrations could not be read. Clear the RecoverIQ demo registration storage and retry.');
    }
    throw error;
  }
}

function createDemoUser(email: string, registration?: StoredDemoRegistration): User {
  const normalizedEmail = email.trim().toLowerCase();
  return {
    id: `DEMO-${normalizedEmail}`,
    name: registration?.contactFullName || 'Demo Administrator',
    email: registration?.administratorEmail?.trim().toLowerCase() || normalizedEmail,
    role: 'Executive',
    phone: registration?.administratorPhone || registration?.businessPhone,
    designation: registration?.designation || 'Demo Administrator',
    institutionName: registration?.institutionName || 'RecoverIQ Demo Institution',
    accountType: 'Demo Administrator',
    demoMode: true,
    createdAt: registration?.createdAt || new Date().toISOString(),
  };
}

export function isBackendConfigured(): boolean {
  return Boolean(API_BASE && API_BASE.trim().length > 0);
}

export function getStoredSession(): { user: User; expiresAt: number } | null {
  try {
    const raw = localStorage.getItem(SESSION_KEY) || sessionStorage.getItem(SESSION_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as { user: User; expiresAt: number };
      if (parsed.user && typeof parsed.expiresAt === 'number' && Date.now() <= parsed.expiresAt) return parsed;
      clearSession();
    }
  } catch {
    clearSession();
  }
  return null;
}

export function clearSession(): void {
  localStorage.removeItem(SESSION_KEY);
  sessionStorage.removeItem(SESSION_KEY);
  endDemoMode();
}

export function enterDemoWorkspace(): void {
  if (!isDemoAuthEnabled()) return;
  const user = getDemoUser();
  saveSession(user, false);
}

export async function getCurrentSession(): Promise<User | null> {
  const stored = getStoredSession();
  if (isDemoMode()) return stored?.user ?? null;
  if (!isBackendConfigured()) {
    return null;
  }
  try {
    const response = await fetch(`${API_BASE}/api/v1/auth/me`, {
      credentials: 'include',
      headers: { Accept: 'application/json' },
    });
    if (!response.ok) {
      clearSession();
      return null;
    }
    return await response.json() as User;
  } catch {
    clearSession();
    return null;
  }
}

export async function logoutInstitutionUser(): Promise<void> {
  if (isDemoMode()) {
    endDemoMode();
    clearSession();
    return;
  }
  if (isBackendConfigured()) {
    await fetch(`${API_BASE}/api/v1/auth/logout`, {
      method: 'POST',
      credentials: 'include',
    }).catch(() => undefined);
  }
  clearSession();
}

export async function registerInstitution(
  payload: InstitutionRegistrationPayload
): Promise<AuthResult> {
  if (isDemoAuthEnabled()) {
    const businessEmail = payload.businessEmail.trim().toLowerCase();
    const administratorEmail = (payload.administratorEmail || businessEmail).trim().toLowerCase();
    if (!isValidEmail(businessEmail) || !isValidEmail(administratorEmail)) {
      return { status: 'error', message: 'Enter valid business and administrator email addresses.' };
    }
    try {
      const registrations = getDemoRegistrations();
      if (registrations.some(item =>
        item.businessEmail.trim().toLowerCase() === businessEmail
        || (item.administratorEmail || item.businessEmail).trim().toLowerCase() === administratorEmail
      )) {
        return { status: 'error', message: 'A demo institution registration already exists for this email.' };
      }
      const { password: _password, ...registrationDetails } = payload;
      const registration: StoredDemoRegistration = {
        ...registrationDetails,
        businessEmail,
        administratorEmail,
        createdAt: new Date().toISOString(),
      };
      registrations.push(registration);
      localStorage.setItem(DEMO_REGISTRATIONS_KEY, JSON.stringify(registrations));
      return {
        status: 'registered',
        message: 'Demo institution details were saved locally. This does not verify or approve the institution.',
      };
    } catch (error) {
      return {
        status: 'error',
        message: error instanceof Error ? error.message : 'Unable to save demo registration in this browser.',
      };
    }
  }

  if (!isBackendConfigured()) {
    return {
      status: 'error',
      message: 'FastAPI backend URL is not configured. Set VITE_API_BASE_URL=http://localhost:8000.',
    };
  }

  try {
    const res = await fetch(`${API_BASE}/api/v1/auth/register-institution`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify({
        institution_name: payload.institutionName.trim(),
        institution_type: payload.institutionType,
        contact_full_name: payload.contactFullName.trim(),
        business_email: payload.businessEmail.trim().toLowerCase(),
        business_phone: payload.businessPhone.trim(),
        password: payload.password,
        administrator_email: payload.administratorEmail?.trim().toLowerCase() || payload.businessEmail.trim().toLowerCase(),
        designation: payload.designation?.trim() || '',
        administrator_phone: payload.administratorPhone?.trim() || payload.businessPhone.trim(),
        country: payload.country?.trim() || '',
        state: payload.state?.trim() || '',
        city: payload.city?.trim() || '',
        address: payload.address?.trim() || '',
        registration_number: payload.registrationNumber?.trim() || '',
        website: payload.website?.trim() || '',
      }),
    });

    if (!res.ok) {
      const errBody = await res.json().catch(() => ({}));
      if (res.status === 409) {
        return { status: 'error', message: 'An institution account already exists for one of these email addresses.' };
      }
      if (res.status === 422) {
        return { status: 'error', message: errBody.detail || 'Please verify all institution registration fields.' };
      }
      return { status: 'error', message: errBody.detail || `Registration failed (HTTP ${res.status}).` };
    }

    return {
      status: 'registered',
      message: 'Institution account created. You can now sign in with the administrator email.',
    };
  } catch {
    return {
      status: 'error',
      message: 'Unable to reach the authentication server. Verify that the FastAPI backend is running and CORS is configured.',
    };
  }
}

export async function loginInstitutionUser(payload: LoginPayload): Promise<AuthResult> {
  const email = payload.businessEmail.trim().toLowerCase();
  if (!isValidEmail(email)) return { status: 'error', message: 'Enter a valid email address.' };
  if (!payload.password) return { status: 'error', message: 'Password is required.' };

  if (isDemoAuthEnabled()) {
    try {
      const registration = getDemoRegistrations().find(item =>
        (item.administratorEmail || item.businessEmail).trim().toLowerCase() === email
        || item.businessEmail.trim().toLowerCase() === email
      );
      const user = createDemoUser(email, registration);
      saveSession(user, payload.rememberMe);
      return { status: 'authenticated', message: 'Signed in to the local demo as Demo Administrator.', user };
    } catch (error) {
      return { status: 'error', message: error instanceof Error ? error.message : 'Unable to create the demo session.' };
    }
  }

  if (!isBackendConfigured()) {
    return {
      status: 'error',
      message: 'FastAPI backend URL is not configured. Set VITE_API_BASE_URL=http://localhost:8000.',
    };
  }

  try {
    const res = await fetch(`${API_BASE}/api/v1/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify({
        email,
        password: payload.password,
        remember_me: payload.rememberMe,
      }),
    });

    if (res.status === 401) {
      return { status: 'error', message: 'Invalid business email or password.' };
    }
    if (!res.ok) {
      const errBody = await res.json().catch(() => ({} as { detail?: string }));
      if (res.status === 403) {
        return {
          status: 'error',
          message: typeof errBody.detail === 'string'
            ? errBody.detail
            : 'Your account is not permitted to access the portal.',
        };
      }
      if (res.status === 503) {
        return { status: 'error', message: errBody.detail || 'MongoDB authentication service is unavailable.' };
      }
      return { status: 'error', message: typeof errBody.detail === 'string' ? errBody.detail : `Authentication failed (HTTP ${res.status}).` };
    }

    const data = (await res.json()) as { user: User; expires_in_seconds?: number };
    const ttlMs = (data.expires_in_seconds ?? 3600) * 1000;
    saveSession(data.user, payload.rememberMe, Math.ceil(ttlMs / 1000));
    endDemoMode();

    return {
      status: 'authenticated',
      message: 'Signed in successfully.',
      user: data.user,
    };
  } catch {
    return {
      status: 'error',
      message: 'Unable to connect to the authentication server. Please check your network or backend configuration.',
    };
  }
}

export async function requestPasswordReset(businessEmail: string): Promise<AuthResult> {
  if (isDemoAuthEnabled()) {
    if (!isValidEmail(businessEmail.trim())) {
      return { status: 'error', message: 'Enter a valid email address.' };
    }
    return {
      status: 'registered',
      message: 'Demo password reset is simulated. No email was sent and no password was changed; sign in with any non-empty password.',
    };
  }

  if (!isBackendConfigured()) {
    return {
      status: 'backend_not_configured',
      message:
        'Password reset requires a backend email dispatch service. Connect FastAPI and configure the password-reset endpoint.',
      requiredEndpoints: ['POST /api/v1/auth/forgot-password'],
    };
  }

  try {
    const res = await fetch(`${API_BASE}/api/v1/auth/forgot-password`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: businessEmail.trim().toLowerCase() }),
    });

    if (!res.ok) {
      const body = await res.json().catch(() => ({} as { detail?: string }));
      return {
        status: 'error',
        message: typeof body.detail === 'string'
          ? body.detail
          : `Unable to process password reset (HTTP ${res.status}).`,
      };
    }

    return {
      status: 'registered',
      message: 'The reset request was accepted by the configured service. Check the provider status for delivery; this application cannot verify that an email was sent.',
    };
  } catch {
    return {
      status: 'error',
      message: 'Unable to reach the password reset service.',
    };
  }
}

export async function updateCurrentUserProfile(
  updates: Pick<User, 'name' | 'email' | 'phone' | 'designation' | 'avatar'>
): Promise<AuthResult> {
  const current = getStoredSession()?.user;
  if (!current) return { status: 'error', message: 'Your session has expired. Sign in again.' };
  const email = updates.email.trim().toLowerCase();
  if (!isValidEmail(email)) return { status: 'error', message: 'Enter a valid email address.' };
  if (!updates.name.trim()) return { status: 'error', message: 'Display name is required.' };
  const phoneDigits = (updates.phone || '').replace(/[^\d]/g, '');
  if (phoneDigits && (phoneDigits.length < 7 || phoneDigits.length > 15)) {
    return { status: 'error', message: 'Enter a valid contact number (7–15 digits).' };
  }

  if (isDemoMode()) {
    const user = { ...current, ...updates, name: updates.name.trim(), email };
    const rememberMe = Boolean(localStorage.getItem(SESSION_KEY));
    saveSession(user, rememberMe);
    return { status: 'authenticated', message: 'Demo profile saved in this browser.', user };
  }

  if (!isBackendConfigured()) return { status: 'error', message: 'Profile service is not configured.' };
  try {
    const response = await fetch(`${API_BASE}/api/v1/auth/me`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify({
        name: updates.name.trim(),
        email,
        phone: updates.phone?.trim() || '',
        designation: updates.designation?.trim() || '',
        avatar: updates.avatar || '',
      }),
    });
    const body = await response.json().catch(() => ({} as { detail?: string }));
    if (!response.ok) return { status: 'error', message: body.detail || `Unable to update profile (HTTP ${response.status}).` };
    const user = body as User;
    const rememberMe = Boolean(localStorage.getItem(SESSION_KEY));
    saveSession(user, rememberMe);
    return { status: 'authenticated', message: 'Profile updated successfully.', user };
  } catch {
    return { status: 'error', message: 'Unable to reach the profile service.' };
  }
}

export async function changeCurrentPassword(currentPassword: string, newPassword: string): Promise<AuthResult> {
  if (!newPassword) return { status: 'error', message: 'A new password is required.' };
  if (isDemoMode()) {
    return {
      status: 'registered',
      message: 'Demo passwords are not stored. Your demo account continues to accept any non-empty password.',
    };
  }
  if (!isBackendConfigured()) return { status: 'error', message: 'Password service is not configured.' };
  try {
    const response = await fetch(`${API_BASE}/api/v1/auth/change-password`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify({ current_password: currentPassword, new_password: newPassword }),
    });
    const body = await response.json().catch(() => ({} as { detail?: string; message?: string }));
    if (!response.ok) return { status: 'error', message: body.detail || `Unable to change password (HTTP ${response.status}).` };
    return { status: 'registered', message: body.message || 'Password changed successfully.' };
  } catch {
    return { status: 'error', message: 'Unable to reach the password service.' };
  }
}
