import { NavLink, useLocation, useNavigate } from 'react-router-dom';
import {
  LayoutDashboard, FolderOpen, BrainCircuit, Users, Map, MessageSquare,
  CreditCard, Handshake, Heart, FileText, BarChart3, FileBarChart,
  ScrollText, Settings, ChevronLeft, ChevronRight, Zap, LogOut, Briefcase
} from 'lucide-react';
import { cn } from '../utils/formatters';
import { getStoredSession, logoutInstitutionUser } from '../services/authService';

const navItems = [
  { group: 'Command', items: [
    { label: 'Executive Overview', path: '/dashboard', icon: LayoutDashboard },
  ]},
  { group: 'Recovery', items: [
    { label: 'Recovery Cases', path: '/cases', icon: FolderOpen },
    { label: 'AI Risk Intelligence', path: '/risk-analysis', icon: BrainCircuit },
  ]},
  { group: 'Operations', items: [
    { label: 'Agent Operations', path: '/agents', icon: Users },
    { label: 'Case Allocation', path: '/allocation', icon: Zap },
    { label: 'Field Worklist', path: '/agent/worklist', icon: Briefcase },
    { label: 'Territory Map', path: '/territory', icon: Map },
  ]},
  { group: 'Recovery Tools', items: [
    { label: 'Digital Campaigns', path: '/digital-campaigns', icon: MessageSquare },
    { label: 'Payments', path: '/payments', icon: CreditCard },
    { label: 'Promise-to-Pay', path: '/promises', icon: Handshake },
  ]},
  { group: 'Intelligence', items: [
    { label: 'Sentiment Intel', path: '/sentiment', icon: Heart },
    { label: 'Borrower Notes', path: '/borrower-notes', icon: FileText },
  ]},
  { group: 'Reporting', items: [
    { label: 'Analytics', path: '/analytics', icon: BarChart3 },
    { label: 'Reports', path: '/reports', icon: FileBarChart },
    { label: 'Audit Logs', path: '/audit-logs', icon: ScrollText },
  ]},
  { group: 'System', items: [
    { label: 'Settings', path: '/settings', icon: Settings },
  ]},
];

interface SidebarProps {
  collapsed: boolean;
  onToggle: () => void;
}

export function Sidebar({ collapsed, onToggle }: SidebarProps) {
  const location = useLocation();
  const navigate = useNavigate();
  const session = getStoredSession();
  const role = session?.user.role;

  const handleLogout = async () => {
    await logoutInstitutionUser();
    navigate('/login', { replace: true });
  };

  return (
    <aside
      className={cn(
        'h-screen bg-[#0B1726] border-r border-[#253D61]/40 flex flex-col fixed left-0 top-0 z-30 sidebar-transition',
        collapsed ? 'w-16' : 'w-60'
      )}
    >
      {/* Logo */}
      <div className="h-16 flex items-center px-4 border-b border-[#253D61]/40 shrink-0">
        {!collapsed && (
          <div className="flex items-center gap-2.5">
            <div className="w-7 h-7 rounded-lg bg-gradient-to-br from-cyan-400 to-violet-400 flex items-center justify-center shrink-0">
              <BrainCircuit size={14} className="text-white" />
            </div>
            <div>
              <div className="text-sm font-bold text-white font-display tracking-tight">RecoverIQ</div>
              <div className="text-[9px] text-slate-500 uppercase tracking-widest">Recovery Platform</div>
            </div>
          </div>
        )}
        {collapsed && (
          <div className="w-7 h-7 rounded-lg bg-gradient-to-br from-cyan-400 to-violet-400 flex items-center justify-center">
            <BrainCircuit size={14} className="text-white" />
          </div>
        )}
      </div>

      {/* Nav */}
      <nav className="flex-1 overflow-y-auto py-3 px-2 space-y-1">
        {navItems.map(group => (
          <div key={group.group}>
            {!collapsed && (
              <div className="text-[9px] font-semibold text-slate-600 uppercase tracking-widest px-2 py-2 mt-1">
                {group.group}
              </div>
            )}
            {group.items.map(item => {
              const Icon = item.icon;
              const isActive = location.pathname === item.path || location.pathname.startsWith(item.path + '/');
              return (
                <NavLink
                  key={item.path}
                  to={item.path}
                  title={collapsed ? item.label : undefined}
                  className={cn(
                    'flex items-center gap-3 px-2 py-2 rounded-lg text-sm transition-all group',
                    isActive
                      ? 'bg-cyan-400/10 text-cyan-400 border border-cyan-400/20'
                      : 'text-slate-400 hover:text-slate-200 hover:bg-[#15263A]'
                  )}
                >
                  <Icon size={15} className="shrink-0" />
                  {!collapsed && <span className="text-xs font-medium truncate">{item.label}</span>}
                </NavLink>
              );
            })}
          </div>
        ))}
      </nav>

      {/* Footer */}
      <div className="shrink-0 p-2 border-t border-[#253D61]/40">
        {!collapsed && (
          <div className="px-2 py-2 mb-1">
            <div className="text-xs font-medium text-slate-300">{session?.user.name || 'Authenticated User'}</div>
            <div className="text-[10px] text-slate-500">{role || 'Unknown role'}</div>
          </div>
        )}
        <div className="flex items-center gap-1">
          <button
            onClick={handleLogout}
            className="flex items-center gap-2 px-2 py-2 rounded-lg text-slate-500 hover:text-slate-300 hover:bg-[#15263A] transition-colors text-xs"
          >
            <LogOut size={14} />
            {!collapsed && 'Sign Out'}
          </button>
          <button
            onClick={onToggle}
            className="ml-auto p-2 rounded-lg text-slate-500 hover:text-slate-300 hover:bg-[#15263A] transition-colors"
          >
            {collapsed ? <ChevronRight size={14} /> : <ChevronLeft size={14} />}
          </button>
        </div>
      </div>
    </aside>
  );
}
