import { useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { Search, Bell, ChevronRight, Download, RefreshCw, UserRound, X, LogOut } from 'lucide-react';
import {
  changeCurrentPassword,
  getStoredSession,
  logoutInstitutionUser,
  updateCurrentUserProfile,
} from '../services/authService';
import type { User } from '../types';
import { isDemoMode } from '../services/demoMode';
import { createPageExport } from '../services/pageExport';
import { downloadBlob, getCurrentViewExporter, requiresCurrentViewExporter } from '../utils/fileExport';

const breadcrumbMap: Record<string, string> = {
  '/dashboard': 'Executive Overview',
  '/cases': 'Recovery Cases',
  '/risk-analysis': 'AI Risk Intelligence',
  '/agents': 'Agent Operations',
  '/allocation': 'Case Allocation',
  '/agent/worklist': 'Field Agent Worklist',
  '/territory': 'Territory Map',
  '/digital-campaigns': 'Digital Campaigns',
  '/payments': 'Payments',
  '/promises': 'Promise-to-Pay',
  '/sentiment': 'Sentiment Intelligence',
  '/borrower-notes': 'Borrower Notes',
  '/analytics': 'Analytics',
  '/reports': 'Reports',
  '/audit-logs': 'Audit Logs',
  '/settings': 'Settings',
};

export function TopNav() {
  const location = useLocation();
  const navigate = useNavigate();
  const [user, setUser] = useState<User | undefined>(getStoredSession()?.user);
  const [searchOpen, setSearchOpen] = useState(false);
  const [notifCount] = useState(3);
  const [exporting, setExporting] = useState(false);
  const [exportMessage, setExportMessage] = useState<string | null>(null);
  const [profileOpen, setProfileOpen] = useState(false);
  const [profileDraft, setProfileDraft] = useState({ name: '', email: '', phone: '', designation: '', avatar: '' });
  const [profileError, setProfileError] = useState('');
  const [profileSaving, setProfileSaving] = useState(false);
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [passwordMessage, setPasswordMessage] = useState('');
  const [passwordError, setPasswordError] = useState('');
  const [passwordSaving, setPasswordSaving] = useState(false);

  const pathParts = location.pathname.split('/').filter(Boolean);
  const currentPage = breadcrumbMap[location.pathname] || breadcrumbMap['/' + pathParts[0]] || 'RecoverIQ';

  const now = new Date();
  const dateStr = now.toLocaleDateString('en-IN', { weekday: 'short', day: '2-digit', month: 'short', year: 'numeric' });
  const timeStr = now.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' });

  const handleExport = async () => {
    if (exporting) return;
    setExporting(true);
    setExportMessage(null);
    try {
      const exporter = getCurrentViewExporter();
      if (!exporter && requiresCurrentViewExporter(location.pathname)) {
        throw new Error('Current page data is unavailable or still loading. Try exporting again shortly.');
      }
      const file = exporter ? await exporter() : await createPageExport(location.pathname);
      downloadBlob(file.blob, file.filename);
      setExportMessage(`Downloaded ${file.filename}`);
    } catch (error) {
      setExportMessage(error instanceof Error ? error.message : 'Unable to export this page.');
    } finally {
      setExporting(false);
    }
  };

  const openProfile = () => {
    const activeUser = getStoredSession()?.user;
    setUser(activeUser);
    setProfileDraft({
      name: activeUser?.name || '',
      email: activeUser?.email || '',
      phone: activeUser?.phone || '',
      designation: activeUser?.designation || '',
      avatar: activeUser?.avatar || '',
    });
    setProfileError('');
    setPasswordError('');
    setPasswordMessage('');
    setProfileOpen(true);
  };

  const handleProfileSave = async (event: React.FormEvent) => {
    event.preventDefault();
    if (profileSaving) return;
    setProfileSaving(true);
    setProfileError('');
    const result = await updateCurrentUserProfile(profileDraft);
    if (result.status === 'authenticated' && result.user) {
      setUser(result.user);
      setProfileOpen(false);
    } else {
      setProfileError(result.message);
    }
    setProfileSaving(false);
  };

  const handlePasswordChange = async (event: React.FormEvent) => {
    event.preventDefault();
    if (passwordSaving) return;
    setPasswordSaving(true);
    setPasswordError('');
    setPasswordMessage('');
    const result = await changeCurrentPassword(currentPassword, newPassword);
    if (result.status === 'registered') {
      setPasswordMessage(result.message);
      setCurrentPassword('');
      setNewPassword('');
    } else {
      setPasswordError(result.message);
    }
    setPasswordSaving(false);
  };

  const handleSignOut = async () => {
    await logoutInstitutionUser();
    navigate('/login', { replace: true });
  };

  const handleAvatarFile = (file?: File) => {
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setProfileError('Choose an image file for your avatar.');
      return;
    }
    const reader = new FileReader();
    reader.onerror = () => setProfileError('Unable to read the selected avatar image.');
    reader.onload = () => {
      const image = new Image();
      image.onerror = () => setProfileError('The selected file is not a readable image.');
      image.onload = () => {
        const canvas = document.createElement('canvas');
        const edge = 128;
        const scale = Math.min(edge / image.width, edge / image.height, 1);
        canvas.width = Math.max(1, Math.round(image.width * scale));
        canvas.height = Math.max(1, Math.round(image.height * scale));
        const context = canvas.getContext('2d');
        if (!context) {
          setProfileError('Avatar image processing is unavailable in this browser.');
          return;
        }
        context.drawImage(image, 0, 0, canvas.width, canvas.height);
        setProfileDraft(draft => ({ ...draft, avatar: canvas.toDataURL('image/jpeg', 0.8) }));
        setProfileError('');
      };
      image.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  };

  return (
    <header className="h-16 bg-[#0B1726] border-b border-[#253D61]/40 flex items-center px-6 gap-4 sticky top-0 z-20">
      {/* Breadcrumbs */}
      <div className="flex items-center gap-1.5 text-sm flex-1 min-w-0">
        <span className="text-slate-500 text-xs">RecoverIQ</span>
        <ChevronRight size={12} className="text-slate-600 shrink-0" />
        <span className="text-slate-200 text-xs font-medium truncate">{currentPage}</span>
        {pathParts.length > 1 && (
          <>
            <ChevronRight size={12} className="text-slate-600 shrink-0" />
            <span className="text-cyan-400 text-xs font-medium truncate">{pathParts[pathParts.length - 1]}</span>
          </>
        )}
      </div>

      {/* Date/Time */}
      <div className="hidden lg:flex items-center gap-1 text-xs text-slate-500 shrink-0">
        <span>{dateStr}</span>
        <span className="text-slate-600">•</span>
        <span>{timeStr}</span>
      </div>

      {/* Search */}
      <div className="relative">
        {searchOpen ? (
          <input
            autoFocus
            onBlur={() => setSearchOpen(false)}
            placeholder="Search cases, agents..."
            className="w-48 bg-[#101F31] border border-[#253D61]/60 rounded-lg px-3 py-1.5 text-xs text-slate-200 placeholder:text-slate-600 focus:outline-none focus:border-cyan-400/40"
          />
        ) : (
          <button
            onClick={() => setSearchOpen(true)}
            className="p-2 rounded-lg text-slate-500 hover:text-slate-300 hover:bg-[#15263A] transition-colors"
          >
            <Search size={15} />
          </button>
        )}
      </div>

      {/* Refresh */}
      <button className="p-2 rounded-lg text-slate-500 hover:text-slate-300 hover:bg-[#15263A] transition-colors">
        <RefreshCw size={15} />
      </button>

      {/* Notifications */}
      <button className="relative p-2 rounded-lg text-slate-500 hover:text-slate-300 hover:bg-[#15263A] transition-colors">
        <Bell size={15} />
        {notifCount > 0 && (
          <span className="absolute top-1 right-1 w-2 h-2 bg-cyan-400 rounded-full" />
        )}
      </button>

      {/* Export */}
      <button
        onClick={handleExport}
        disabled={exporting}
        title={exportMessage || 'Export current page data'}
        className="hidden sm:flex items-center gap-1.5 px-3 py-1.5 bg-[#101F31] border border-[#253D61]/50 hover:border-cyan-400/30 rounded-lg text-xs text-slate-400 hover:text-slate-200 disabled:opacity-50 transition-colors"
      >
        <Download size={12} />
        {exporting ? 'Exporting…' : 'Export'}
      </button>
      {exportMessage && <span role="status" className="max-w-40 truncate text-[10px] text-slate-400" title={exportMessage}>{exportMessage}</span>}

      {/* User profile */}
      <div className="flex items-center gap-2 pl-2 border-l border-[#253D61]/40">
        <button type="button" onClick={openProfile} className="flex items-center gap-2 text-left rounded-lg p-1 hover:bg-[#15263A]" aria-label="Open user profile">
          <div className="w-7 h-7 rounded-full bg-gradient-to-br from-cyan-400 to-violet-400 bg-cover bg-center flex items-center justify-center text-xs font-bold text-white overflow-hidden">
            {user?.avatar ? <img src={user.avatar} alt="" className="w-full h-full object-cover" /> : (user?.name || 'U').charAt(0).toUpperCase()}
          </div>
          <div className="hidden sm:block">
            <div className="text-xs font-medium text-slate-200">{user?.name || 'User'}</div>
            <div className="text-[9px] text-slate-500">{user?.role || 'Unknown role'}</div>
          </div>
        </button>
      </div>

      {profileOpen && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4" role="dialog" aria-modal="true" aria-labelledby="profile-title">
          <div className="w-full max-w-xl max-h-[90vh] overflow-y-auto rounded-2xl border border-[#253D61]/60 bg-[#0B1726] p-6 shadow-2xl">
            <div className="flex items-center justify-between mb-5">
              <div>
                <h2 id="profile-title" className="text-lg font-semibold text-white">Personal Profile</h2>
                <p className="text-xs text-slate-400 mt-1">{isDemoMode() ? 'Demo Administrator · local demo session' : 'Institution account profile'}</p>
              </div>
              <button type="button" onClick={() => setProfileOpen(false)} aria-label="Close profile" className="p-2 text-slate-400 hover:text-white"><X size={16} /></button>
            </div>
            <div className="flex items-center gap-3 mb-4 rounded-xl border border-[#253D61]/40 bg-[#07111F] p-3">
              <div className="w-12 h-12 rounded-full bg-gradient-to-br from-cyan-400 to-violet-400 bg-cover bg-center flex items-center justify-center text-white overflow-hidden">
                {profileDraft.avatar ? <img src={profileDraft.avatar} alt="Profile avatar preview" className="w-full h-full object-cover" /> : <UserRound size={20} />}
              </div>
              <div className="min-w-0">
                <div className="text-sm text-white">{user?.institutionName || 'Institution unavailable'}</div>
                <div className="text-xs text-slate-400">{user?.accountType || user?.role} · {isDemoMode() ? 'Demo mode' : 'Production mode'}</div>
                <div className="text-[10px] text-slate-500">Account created {user?.createdAt ? new Date(user.createdAt).toLocaleDateString() : 'date unavailable'}</div>
              </div>
            </div>
            <form onSubmit={handleProfileSave} className="space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="text-xs text-slate-400">Full name
                  <input value={profileDraft.name} onChange={event => setProfileDraft(draft => ({ ...draft, name: event.target.value }))} className="mt-1 w-full rounded-lg border border-[#253D61]/60 bg-[#07111F] px-3 py-2 text-sm text-white" required />
                </label>
                <label className="text-xs text-slate-400">Email
                  <input type="email" value={profileDraft.email} onChange={event => setProfileDraft(draft => ({ ...draft, email: event.target.value }))} className="mt-1 w-full rounded-lg border border-[#253D61]/60 bg-[#07111F] px-3 py-2 text-sm text-white" required />
                </label>
                <label className="text-xs text-slate-400">Contact number
                  <input value={profileDraft.phone} onChange={event => setProfileDraft(draft => ({ ...draft, phone: event.target.value }))} className="mt-1 w-full rounded-lg border border-[#253D61]/60 bg-[#07111F] px-3 py-2 text-sm text-white" />
                </label>
                <label className="text-xs text-slate-400">Designation
                  <input value={profileDraft.designation} onChange={event => setProfileDraft(draft => ({ ...draft, designation: event.target.value }))} className="mt-1 w-full rounded-lg border border-[#253D61]/60 bg-[#07111F] px-3 py-2 text-sm text-white" />
                </label>
              </div>
              <label className="block text-xs text-slate-400">Change avatar
                <input type="file" accept="image/*" onChange={event => handleAvatarFile(event.target.files?.[0])} className="mt-1 block w-full text-xs text-slate-300 file:mr-3 file:rounded-lg file:border-0 file:bg-cyan-400/10 file:px-3 file:py-2 file:text-cyan-300" />
              </label>
              {profileError && <p role="alert" className="text-xs text-red-400">{profileError}</p>}
              <div className="flex justify-end gap-2">
                <button type="button" onClick={() => setProfileOpen(false)} className="rounded-lg px-3 py-2 text-xs text-slate-300 hover:bg-slate-800">Cancel</button>
                <button disabled={profileSaving} className="rounded-lg bg-cyan-400 px-4 py-2 text-xs font-semibold text-slate-950 disabled:opacity-60">{profileSaving ? 'Saving…' : 'Save Profile'}</button>
              </div>
            </form>

            <form onSubmit={handlePasswordChange} className="mt-5 border-t border-[#253D61]/40 pt-4 space-y-3">
              <h3 className="text-sm font-medium text-slate-200">Password</h3>
              {isDemoMode() ? (
                <p className="text-xs text-slate-400">Demo passwords are never stored. Any non-empty password can be used to sign in.</p>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <input type="password" autoComplete="current-password" placeholder="Current password" value={currentPassword} onChange={event => setCurrentPassword(event.target.value)} className="rounded-lg border border-[#253D61]/60 bg-[#07111F] px-3 py-2 text-sm text-white" required />
                  <input type="password" autoComplete="new-password" placeholder="New password (8+ characters)" value={newPassword} onChange={event => setNewPassword(event.target.value)} className="rounded-lg border border-[#253D61]/60 bg-[#07111F] px-3 py-2 text-sm text-white" minLength={8} required />
                </div>
              )}
              {passwordError && <p role="alert" className="text-xs text-red-400">{passwordError}</p>}
              {passwordMessage && <p role="status" className="text-xs text-emerald-400">{passwordMessage}</p>}
              {!isDemoMode() && <button disabled={passwordSaving} className="rounded-lg border border-cyan-400/30 px-3 py-2 text-xs text-cyan-300 disabled:opacity-60">{passwordSaving ? 'Updating…' : 'Change Password'}</button>}
            </form>
            <button type="button" onClick={handleSignOut} className="mt-5 flex items-center gap-2 border-t border-[#253D61]/40 pt-4 text-xs text-slate-400 hover:text-red-300"><LogOut size={14} /> Sign Out</button>
          </div>
        </div>
      )}
    </header>
  );
}
