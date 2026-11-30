import { useEffect, useState, type ReactNode } from 'react';
import { BrowserRouter, Routes, Route, Navigate, useLocation } from 'react-router-dom';
import { AppLayout } from './layouts/AppLayout';
import { Dashboard } from './pages/Dashboard';
import { Cases } from './pages/Cases';
import { CaseDetail } from './pages/CaseDetail';
import { RiskAnalysis } from './pages/RiskAnalysis';
import { Agents } from './pages/Agents';
import { Allocation } from './pages/Allocation';
import { AgentWorklist } from './pages/AgentWorklist';
import { Territory } from './pages/Territory';
import { DigitalCampaigns } from './pages/DigitalCampaigns';
import { Payments } from './pages/Payments';
import { Promises } from './pages/Promises';
import { Sentiment } from './pages/Sentiment';
import { BorrowerNotes } from './pages/BorrowerNotes';
import { Analytics } from './pages/Analytics';
import { Reports } from './pages/Reports';
import { AuditLogs } from './pages/AuditLogs';
import { Settings } from './pages/Settings';
import { Login } from './pages/Login';
import { Register } from './pages/Register';
import { Landing } from './pages/Landing';
import { getCurrentSession, getStoredSession, isBackendConfigured } from './services/authService';
import { isDemoMode } from './services/demoMode';
import type { User } from './types';

function ProtectedRoute({ children }: { children: ReactNode }) {
  const location = useLocation();
  const demoMode = isDemoMode();
  const [user, setUser] = useState<User | null>(getStoredSession()?.user ?? null);
  const [checking, setChecking] = useState(!demoMode && isBackendConfigured());

  useEffect(() => {
    let active = true;
    if (isDemoMode()) {
      setUser(getStoredSession()?.user ?? null);
      setChecking(false);
      return () => { active = false; };
    }
    if (!isBackendConfigured()) {
      setUser(null);
      setChecking(false);
      return () => { active = false; };
    }
    getCurrentSession().then(current => {
      if (!active) return;
      setUser(current);
      setChecking(false);
    });
    return () => { active = false; };
  }, []);

  if (checking) {
    return <div className="min-h-screen bg-[#07111F] text-slate-400 flex items-center justify-center">Verifying session...</div>;
  }
  if (!user) return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  return <>{children}</>;
}

export function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<Landing />} />
        <Route path="/login" element={<Login />} />
        <Route path="/register" element={<Register />} />
        <Route element={<ProtectedRoute><AppLayout /></ProtectedRoute>}>
          <Route path="/dashboard" element={<Dashboard />} />
          <Route path="/cases" element={<Cases />} />
          <Route path="/cases/:caseId" element={<CaseDetail />} />
          <Route path="/risk-analysis" element={<RiskAnalysis />} />
          <Route path="/agents" element={<Agents />} />
          <Route path="/allocation" element={<Allocation />} />
          <Route path="/agent/worklist" element={<AgentWorklist />} />
          <Route path="/territory" element={<Territory />} />
          <Route path="/digital-campaigns" element={<DigitalCampaigns />} />
          <Route path="/payments" element={<Payments />} />
          <Route path="/promises" element={<Promises />} />
          <Route path="/sentiment" element={<Sentiment />} />
          <Route path="/borrower-notes" element={<BorrowerNotes />} />
          <Route path="/analytics" element={<Analytics />} />
          <Route path="/reports" element={<Reports />} />
          <Route path="/audit-logs" element={<AuditLogs />} />
          <Route path="/settings" element={<Settings />} />
        </Route>
        <Route path="*" element={<Navigate to="/dashboard" replace />} />
      </Routes>
    </BrowserRouter>
  );
}

export default App;
