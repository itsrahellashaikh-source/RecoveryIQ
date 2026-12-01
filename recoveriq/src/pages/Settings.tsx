import { useEffect, useState } from 'react';
import {
  Activity, Bell, BriefcaseBusiness, CheckCircle, ChevronDown, CircleAlert,
  Database, Download, Info, LockKeyhole, RotateCcw, Save, Settings as SettingsIcon,
  Shield, SlidersHorizontal, UserRound,
} from 'lucide-react';
import { Card, CardBody, CardHeader, CardTitle } from '../components/ui/Card';
import { DemoBanner, SimulatedBadge } from '../components/ui/DemoBanner';
import { api, isApiConfigured } from '../services/api';
import { getStoredSession } from '../services/authService';
import { isDemoMode } from '../services/demoMode';
import { recoveryDataset } from '../data/recoveryDataset';
import type { User } from '../types';
import '../styles/settings.css';

const PREFERENCES_KEY = 'recoveriq_settings_preferences_v1';

type SettingsPreferences = {
  quietHours: boolean;
  escalationThresholdDpd: number;
  recoveryReminders: boolean;
  reminderCadence: 'daily' | 'weekly';
  overdueNotifications: boolean;
  overdueThresholdDpd: number;
  riskAlerts: boolean;
  riskAlertLevel: 'high' | 'critical';
  inAppNotifications: boolean;
  emailNotifications: boolean;
  dashboardPeriod: 'daily' | 'weekly' | 'monthly' | 'quarterly';
  compactDashboard: boolean;
  exportFormat: 'csv' | 'xlsx';
  includeExportTimestamp: boolean;
  sessionExpiryNotice: boolean;
  confirmSensitiveActions: boolean;
  defaultRecoveryPriority: 'balanced' | 'oldest_first' | 'highest_balance';
};

const DEFAULT_PREFERENCES: SettingsPreferences = {
  quietHours: true,
  escalationThresholdDpd: 90,
  recoveryReminders: true,
  reminderCadence: 'weekly',
  overdueNotifications: true,
  overdueThresholdDpd: 1,
  riskAlerts: true,
  riskAlertLevel: 'high',
  inAppNotifications: true,
  emailNotifications: false,
  dashboardPeriod: 'monthly',
  compactDashboard: false,
  exportFormat: 'csv',
  includeExportTimestamp: true,
  sessionExpiryNotice: true,
  confirmSensitiveActions: true,
  defaultRecoveryPriority: 'balanced',
};

type BackendStatus = 'checking' | 'verified' | 'unverified' | 'unavailable';

function isSettingsPreferences(value: unknown): value is SettingsPreferences {
  if (!value || typeof value !== 'object') return false;
  const preferences = value as Partial<SettingsPreferences>;
  return typeof preferences.quietHours === 'boolean'
    && Number.isInteger(preferences.escalationThresholdDpd)
    && typeof preferences.recoveryReminders === 'boolean'
    && (preferences.reminderCadence === 'daily' || preferences.reminderCadence === 'weekly')
    && typeof preferences.overdueNotifications === 'boolean'
    && Number.isInteger(preferences.overdueThresholdDpd)
    && typeof preferences.riskAlerts === 'boolean'
    && (preferences.riskAlertLevel === 'high' || preferences.riskAlertLevel === 'critical')
    && typeof preferences.inAppNotifications === 'boolean'
    && typeof preferences.emailNotifications === 'boolean'
    && ['daily', 'weekly', 'monthly', 'quarterly'].includes(String(preferences.dashboardPeriod))
    && typeof preferences.compactDashboard === 'boolean'
    && (preferences.exportFormat === 'csv' || preferences.exportFormat === 'xlsx')
    && typeof preferences.includeExportTimestamp === 'boolean'
    && typeof preferences.sessionExpiryNotice === 'boolean'
    && typeof preferences.confirmSensitiveActions === 'boolean'
    && ['balanced', 'oldest_first', 'highest_balance'].includes(String(preferences.defaultRecoveryPriority));
}

function readLocalPreferences(): SettingsPreferences {
  const stored = window.localStorage.getItem(PREFERENCES_KEY);
  if (!stored) return DEFAULT_PREFERENCES;
  let parsed: unknown;
  try {
    parsed = JSON.parse(stored);
  } catch {
    throw new Error('Saved settings could not be read because their local data is malformed.');
  }
  if (!isSettingsPreferences(parsed)) {
    throw new Error('Saved settings have an unsupported format. Reset the settings to continue.');
  }
  return parsed;
}

function formatDate(value?: string | number): string {
  if (!value) return 'Not recorded';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? 'Not recorded' : date.toLocaleString();
}

function displayedRiskEngine(value: unknown): string {
  if (!value || typeof value !== 'object') return 'Status unavailable';
  const status = value as Record<string, unknown>;
  if (status.available === false && typeof status.message === 'string') return status.message;
  const model = typeof status.active_model_id === 'string'
    ? status.active_model_id
    : typeof status.model_id === 'string'
      ? status.model_id
      : null;
  if (model) return `${model}${typeof status.version === 'string' ? ` · ${status.version}` : ''}`;
  if (status.available === true) return 'Model service reports available; model details not supplied';
  return 'Status unavailable';
}

function PreferenceToggle({
  label,
  description,
  checked,
  onChange,
}: {
  label: string;
  description: string;
  checked: boolean;
  onChange: (value: boolean) => void;
}) {
  return (
    <label className="settings-toggle-row">
      <span className="min-w-0">
        <span className="block text-sm text-slate-200">{label}</span>
        <span className="mt-0.5 block text-xs text-slate-500">{description}</span>
      </span>
      <input
        type="checkbox"
        checked={checked}
        onChange={event => onChange(event.target.checked)}
        className="settings-toggle"
      />
    </label>
  );
}

function PreferenceSelect({
  label,
  value,
  onChange,
  options,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  options: Array<{ value: string; label: string }>;
}) {
  return (
    <label className="block min-w-0">
      <span className="mb-1.5 block text-xs text-slate-400">{label}</span>
      <select value={value} onChange={event => onChange(event.target.value)} className="settings-control">
        {options.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}
      </select>
    </label>
  );
}

function ExpandableSection({
  icon,
  title,
  description,
  children,
  defaultOpen = false,
}: {
  icon: React.ReactNode;
  title: string;
  description: string;
  children: React.ReactNode;
  defaultOpen?: boolean;
}) {
  return (
    <details className="settings-expandable" open={defaultOpen}>
      <summary>
        <span className="settings-section-icon">{icon}</span>
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-semibold text-slate-200">{title}</span>
          <span className="mt-0.5 block text-xs text-slate-500">{description}</span>
        </span>
        <ChevronDown size={15} className="settings-chevron text-slate-500" aria-hidden="true" />
      </summary>
      <div className="settings-expandable-content">{children}</div>
    </details>
  );
}

export function Settings() {
  const [preferences, setPreferences] = useState<SettingsPreferences>(DEFAULT_PREFERENCES);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [backendStatus, setBackendStatus] = useState<BackendStatus>('checking');
  const [riskEngine, setRiskEngine] = useState('Checking model status…');
  const session = getStoredSession();
  const user: User | null = session?.user ?? null;
  const demoMode = isDemoMode();

  useEffect(() => {
    let active = true;
    const configuredApiAtLoad = isApiConfigured();
    const demoAtLoad = isDemoMode();

    async function loadSettings() {
      let localPreferences = DEFAULT_PREFERENCES;
      let localPreferencesError: string | null = null;
      try {
        localPreferences = readLocalPreferences();
      } catch (storageError) {
        localPreferencesError = storageError instanceof Error ? storageError.message : 'Unable to read saved settings.';
      }

      const [settingsResult, modelResult] = await Promise.allSettled([
        api.getSettings(),
        api.getModelStatus(),
      ]);
      if (!active) return;

      const localMode = demoAtLoad || isDemoMode();
      if (settingsResult.status === 'fulfilled') {
        const backendSettings = settingsResult.value;
        const quiet = backendSettings.items.find(item => item.key === 'quiet_hours')?.value;
        const threshold = backendSettings.items.find(item => item.key === 'escalation_threshold_dpd')?.value;
        setPreferences({
          ...localPreferences,
          quietHours: !localMode && typeof quiet === 'boolean' ? quiet : localPreferences.quietHours,
          escalationThresholdDpd: !localMode && typeof threshold === 'number' && Number.isInteger(threshold)
            ? threshold
            : localPreferences.escalationThresholdDpd,
        });
        setBackendStatus(configuredApiAtLoad && !localMode ? 'verified' : 'unverified');
      } else {
        setBackendStatus(configuredApiAtLoad && !localMode ? 'unavailable' : 'unverified');
        setError(settingsResult.reason instanceof Error ? settingsResult.reason.message : 'Unable to load settings.');
      }
      if (modelResult.status === 'fulfilled') setRiskEngine(displayedRiskEngine(modelResult.value));
      else setRiskEngine('Status unavailable');
      if (localPreferencesError) setError(localPreferencesError);
      setLoading(false);
    }

    void loadSettings();
    return () => { active = false; };
  }, []);

  const updatePreference = <K extends keyof SettingsPreferences>(key: K, value: SettingsPreferences[K]) => {
    setPreferences(current => ({ ...current, [key]: value }));
    setSaved(false);
    setError(null);
  };

  const validate = (): string | null => {
    if (!Number.isInteger(preferences.escalationThresholdDpd)
      || preferences.escalationThresholdDpd < 1
      || preferences.escalationThresholdDpd > 3650) {
      return 'Escalation threshold must be a whole number between 1 and 3650 days.';
    }
    if (!Number.isInteger(preferences.overdueThresholdDpd)
      || preferences.overdueThresholdDpd < 0
      || preferences.overdueThresholdDpd > 3650) {
      return 'Overdue notification threshold must be a whole number between 0 and 3650 days.';
    }
    return null;
  };

  const handleSave = async () => {
    const validationError = validate();
    if (validationError) {
      setError(validationError);
      setSaved(false);
      return;
    }
    setSaving(true);
    setSaved(false);
    setError(null);
    try {
      await api.updateSetting('quiet_hours', preferences.quietHours);
      await api.updateSetting('escalation_threshold_dpd', preferences.escalationThresholdDpd);
      window.localStorage.setItem(PREFERENCES_KEY, JSON.stringify(preferences));
      setSaved(true);
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : 'Unable to save settings.');
    } finally {
      setSaving(false);
    }
  };

  const handleReset = async () => {
    if (!window.confirm('Reset all Settings page preferences to their defaults? This does not change account or institution data.')) return;
    setSaving(true);
    setSaved(false);
    setError(null);
    try {
      await api.updateSetting('quiet_hours', DEFAULT_PREFERENCES.quietHours);
      await api.updateSetting('escalation_threshold_dpd', DEFAULT_PREFERENCES.escalationThresholdDpd);
      window.localStorage.removeItem(PREFERENCES_KEY);
      setPreferences(DEFAULT_PREFERENCES);
      setSaved(true);
    } catch (resetError) {
      setError(resetError instanceof Error ? resetError.message : 'Unable to reset settings.');
    } finally {
      setSaving(false);
    }
  };

  const backendStatusLabel = backendStatus === 'checking'
    ? 'Checking'
    : backendStatus === 'verified'
      ? 'Verified: settings endpoint responded'
      : backendStatus === 'unavailable'
        ? 'Unavailable: no successful settings response'
        : 'Not verified in local/demo mode';

  return (
    <div className="settings-page p-6 space-y-6 max-w-[1200px]">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <SettingsIcon size={18} className="text-cyan-400" />
            <h1 className="text-xl font-bold text-white font-display">Platform Settings</h1>
          </div>
          <p className="text-sm text-slate-500 mt-0.5">Manage authenticated context, recovery rules, and saved workspace preferences</p>
        </div>
        <DemoBanner />
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-5">
        <Card className="settings-card">
          <CardHeader>
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <Shield size={15} className="text-cyan-400" />
                <CardTitle>Authenticated Role Context</CardTitle>
              </div>
              {demoMode && <SimulatedBadge />}
            </div>
          </CardHeader>
          <CardBody className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <ContextValue label="Current user" value={user?.name || 'Unavailable'} icon={<UserRound size={14} />} />
              <ContextValue label="Email" value={user?.email || 'Unavailable'} />
              <ContextValue label="Role" value={user?.role || 'Unknown'} />
              <ContextValue label="Account type" value={user?.accountType || 'Not supplied'} />
              <ContextValue label="Institution" value={user?.institutionName || 'Not supplied'} />
              <ContextValue label="Session mode" value={!session ? 'No active session' : demoMode ? 'Local demo session' : 'Authenticated session'} />
              <ContextValue label="Session status" value={session ? 'Active' : 'Not available'} />
              <ContextValue label="Session expires" value={session ? formatDate(session.expiresAt) : 'Unavailable'} />
              <ContextValue label="Last login" value="Not recorded by the current session" />
              <ContextValue label="Account created" value={formatDate(user?.createdAt)} />
            </div>
            <p className="text-xs leading-relaxed text-slate-500">
              {demoMode
                ? 'Demo account and session details come from this browser. Demo preference values are saved locally; no institution approval or backend authentication is implied.'
                : 'Role and account context are read-only and come from the current authenticated session. Login time is not exposed by the current session record.'}
            </p>
          </CardBody>
        </Card>

        <Card className="settings-card">
          <CardHeader>
            <div className="flex items-center gap-2">
              <Bell size={15} className="text-violet-400" />
              <CardTitle>Recovery & Compliance Rules</CardTitle>
            </div>
          </CardHeader>
          <CardBody className="space-y-4">
            <PreferenceToggle
              label="Enforce Quiet Hours (21:00–08:00)"
              description="Preference for restricting outreach during local quiet hours."
              checked={preferences.quietHours}
              onChange={value => updatePreference('quietHours', value)}
            />
            <NumberSetting
              label="Escalation Threshold (DPD)"
              value={preferences.escalationThresholdDpd}
              min={1}
              onChange={value => updatePreference('escalationThresholdDpd', value)}
            />
            <div className="settings-divider" />
            <PreferenceToggle
              label="Recovery reminders"
              description="Save a preference for periodic recovery reminders."
              checked={preferences.recoveryReminders}
              onChange={value => updatePreference('recoveryReminders', value)}
            />
            <PreferenceSelect
              label="Reminder cadence"
              value={preferences.reminderCadence}
              onChange={value => updatePreference('reminderCadence', value as SettingsPreferences['reminderCadence'])}
              options={[{ value: 'daily', label: 'Daily' }, { value: 'weekly', label: 'Weekly' }]}
            />
            <PreferenceToggle
              label="Overdue account notifications"
              description="Save a preference for overdue-account alerts."
              checked={preferences.overdueNotifications}
              onChange={value => updatePreference('overdueNotifications', value)}
            />
            <NumberSetting
              label="Overdue notification threshold (DPD)"
              value={preferences.overdueThresholdDpd}
              min={0}
              onChange={value => updatePreference('overdueThresholdDpd', value)}
            />
            <PreferenceToggle
              label="Risk alerts"
              description="Save a preference for risk-category alerts."
              checked={preferences.riskAlerts}
              onChange={value => updatePreference('riskAlerts', value)}
            />
            <PreferenceSelect
              label="Minimum risk alert level"
              value={preferences.riskAlertLevel}
              onChange={value => updatePreference('riskAlertLevel', value as SettingsPreferences['riskAlertLevel'])}
              options={[{ value: 'high', label: 'High and Critical' }, { value: 'critical', label: 'Critical only' }]}
            />
            <p className="text-[10px] leading-relaxed text-slate-600">
              Saved preferences do not initiate outreach or notifications. No notification provider or automated compliance action is configured by this page.
            </p>
          </CardBody>
        </Card>

        <Card className="settings-card xl:col-span-2">
          <CardHeader>
            <div className="flex items-center gap-2">
              <Database size={15} className="text-teal-400" />
              <CardTitle>Backend & Dataset Architecture</CardTitle>
            </div>
          </CardHeader>
          <CardBody>
            <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3">
              <ArchitectureValue label="API mode" value={demoMode ? 'Local synthetic demo' : isApiConfigured() ? 'Configured backend API' : 'API not configured'} />
              <ArchitectureValue label="Backend status" value={backendStatusLabel} status={backendStatus === 'verified' ? 'success' : backendStatus === 'unavailable' ? 'error' : 'neutral'} />
              <ArchitectureValue label="Active dataset" value="synthetic_overdue_recovery_150.csv" />
              <ArchitectureValue label="Dataset records" value={`${recoveryDataset.length} synthetic recovery accounts`} />
              <ArchitectureValue label="Risk engine" value={riskEngine} />
              <ArchitectureValue label="Model status source" value={demoMode ? 'Demo model-status endpoint' : 'Configured model-status endpoint'} />
              <ArchitectureValue label="Preference storage" value="Settings API rules + browser-local preferences" />
              <ArchitectureValue label="Dataset type" value="Overdue loan recovery; synthetic demo records" />
            </div>
            <p className="mt-3 text-[10px] leading-relaxed text-slate-500">
              Backend status is marked verified only when a configured, non-demo settings endpoint responds. Dataset count is read from the bundled recovery dataset. Risk engine details are taken from the existing model-status endpoint.
            </p>
          </CardBody>
        </Card>
      </div>

      <section className="grid grid-cols-1 xl:grid-cols-2 gap-4" aria-label="Additional settings">
        <ExpandableSection icon={<Bell size={15} />} title="Notification Preferences" description="Choose saved notification channel preferences.">
          <div className="space-y-3">
            <PreferenceToggle label="In-app notifications" description="Preferred channel for future in-app alerts." checked={preferences.inAppNotifications} onChange={value => updatePreference('inAppNotifications', value)} />
            <PreferenceToggle label="Email notifications" description="Preferred channel for future email alerts; no mail service is configured here." checked={preferences.emailNotifications} onChange={value => updatePreference('emailNotifications', value)} />
          </div>
        </ExpandableSection>

        <ExpandableSection icon={<SlidersHorizontal size={15} />} title="Dashboard Preferences" description="Save display preferences for the workspace.">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <PreferenceSelect label="Preferred reporting period" value={preferences.dashboardPeriod} onChange={value => updatePreference('dashboardPeriod', value as SettingsPreferences['dashboardPeriod'])} options={[
              { value: 'daily', label: 'Daily' }, { value: 'weekly', label: 'Weekly' },
              { value: 'monthly', label: 'Monthly' }, { value: 'quarterly', label: 'Quarterly' },
            ]} />
            <PreferenceToggle label="Compact dashboard cards" description="Save a preference for a denser card layout." checked={preferences.compactDashboard} onChange={value => updatePreference('compactDashboard', value)} />
          </div>
        </ExpandableSection>

        <ExpandableSection icon={<Download size={15} />} title="Data & Export Preferences" description="Set defaults for future exports from this browser.">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <PreferenceSelect label="Default export format" value={preferences.exportFormat} onChange={value => updatePreference('exportFormat', value as SettingsPreferences['exportFormat'])} options={[{ value: 'csv', label: 'CSV' }, { value: 'xlsx', label: 'Excel (.xlsx)' }]} />
            <PreferenceToggle label="Include export timestamp" description="Save a preference to include date and time in export filenames." checked={preferences.includeExportTimestamp} onChange={value => updatePreference('includeExportTimestamp', value)} />
          </div>
        </ExpandableSection>

        <ExpandableSection icon={<LockKeyhole size={15} />} title="Security & Session Preferences" description="Session facts are read-only; these choices are stored as preferences.">
          <div className="space-y-3">
            <PreferenceToggle label="Show session expiry reminder preference" description="Saved preference only; session warning behavior is not wired to this control." checked={preferences.sessionExpiryNotice} onChange={value => updatePreference('sessionExpiryNotice', value)} />
            <PreferenceToggle label="Confirm sensitive actions preference" description="Saved preference only; confirmation behavior remains governed by each existing module." checked={preferences.confirmSensitiveActions} onChange={value => updatePreference('confirmSensitiveActions', value)} />
            <p className="text-[10px] text-slate-600">This page does not alter authentication, session duration, or authorization behavior.</p>
          </div>
        </ExpandableSection>

        <ExpandableSection icon={<BriefcaseBusiness size={15} />} title="Recovery Workflow Preferences" description="Save a preferred ordering for recovery work.">
          <PreferenceSelect label="Default recovery priority" value={preferences.defaultRecoveryPriority} onChange={value => updatePreference('defaultRecoveryPriority', value as SettingsPreferences['defaultRecoveryPriority'])} options={[
            { value: 'balanced', label: 'Balanced' },
            { value: 'oldest_first', label: 'Oldest delinquency first' },
            { value: 'highest_balance', label: 'Highest outstanding balance first' },
          ]} />
          <p className="mt-2 text-[10px] text-slate-600">Stored as a workspace preference; existing case allocation and worklists are not changed.</p>
        </ExpandableSection>

        <ExpandableSection icon={<Info size={15} />} title="Application Information" description="Verified application and data context.">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <ArchitectureValue label="Application" value="RecoverIQ" />
            <ArchitectureValue label="Current session" value={demoMode ? 'Demo mode' : 'Production/authenticated mode'} />
            <ArchitectureValue label="Frontend version" value="Not exposed by the current application" />
            <ArchitectureValue label="Notification provider" value="Not verified/configured by this page" />
          </div>
        </ExpandableSection>
      </section>

      <Card className="settings-save-card">
        <CardBody className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0">
            {loading ? (
              <p className="text-xs text-slate-400">Loading saved settings…</p>
            ) : error ? (
              <p role="alert" className="flex items-center gap-2 text-xs text-red-400"><CircleAlert size={14} />{error}</p>
            ) : saved ? (
              <p role="status" className="flex items-center gap-2 text-xs text-teal-400">
                <CheckCircle size={14} />
                Settings saved. Supported recovery rules use the Settings API; additional preferences are stored in this browser.
              </p>
            ) : (
              <p className="text-xs text-slate-500">Validate and save supported rules and workspace preferences.</p>
            )}
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <button type="button" onClick={handleReset} disabled={loading || saving} className="settings-secondary-button">
              <RotateCcw size={13} /> Reset to Default
            </button>
            <button type="button" onClick={handleSave} disabled={loading || saving} className="settings-primary-button">
              <Save size={13} /> {saving ? 'Saving…' : 'Save Settings'}
            </button>
          </div>
        </CardBody>
      </Card>
    </div>
  );
}

function ContextValue({ label, value, icon }: { label: string; value: string; icon?: React.ReactNode }) {
  return (
    <div className="settings-value">
      <div className="flex items-center gap-1.5 text-[10px] uppercase tracking-wide text-slate-500">
        {icon}{label}
      </div>
      <div className="mt-1 break-words text-xs font-medium text-slate-200">{value}</div>
    </div>
  );
}

function ArchitectureValue({
  label,
  value,
  status = 'neutral',
}: {
  label: string;
  value: string;
  status?: 'neutral' | 'success' | 'error';
}) {
  const statusClass = status === 'success' ? 'text-teal-300' : status === 'error' ? 'text-red-300' : 'text-slate-200';
  return (
    <div className="settings-value">
      <div className="flex items-center gap-1.5 text-[10px] uppercase tracking-wide text-slate-500">
        {status !== 'neutral' && <Activity size={11} className={statusClass} />}
        {label}
      </div>
      <div className={`mt-1 break-words text-xs font-semibold ${statusClass}`}>{value}</div>
    </div>
  );
}

function NumberSetting({
  label,
  value,
  min,
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  onChange: (value: number) => void;
}) {
  return (
    <label className="block">
      <span className="mb-1.5 block text-xs text-slate-400">{label}</span>
      <span className="relative block">
        <input
          type="number"
          min={min}
          max={3650}
          step={1}
          value={value}
          onChange={event => onChange(event.target.value === '' ? Number.NaN : Number(event.target.value))}
          className="settings-control pr-12"
          aria-label={label}
        />
        <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-[10px] text-slate-500">days</span>
      </span>
    </label>
  );
}
