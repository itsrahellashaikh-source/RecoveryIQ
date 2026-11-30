import { useEffect, useState, useMemo, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Handshake, CheckCircle, XCircle, Clock, CalendarDays,
  ChevronLeft, ChevronRight, RefreshCw, Search, Plus, ExternalLink,
} from 'lucide-react';
import { Card, CardHeader, CardBody, CardTitle } from '../components/ui/Card';
import { DemoBanner } from '../components/ui/DemoBanner';
import { LoadingState } from '../components/ui/LoadingState';
import { Table, Thead, Tbody, Th, Td, Tr } from '../components/ui/Table';
import { StatusBadge } from '../components/ui/StatusBadge';
import { useRecoveryCases } from '../hooks/useRecoveryCases';
import { formatCurrency, formatDate } from '../utils/formatters';
import { api } from '../services/api';
import { isDemoMode } from '../services/demoMode';
import type { BorrowerNote, PromiseToPay, RecoveryCase } from '../types';
import { createCsvFile, registerCurrentViewExporter } from '../utils/fileExport';

type CalendarEntry = {
  id: string;
  date: string;
  account_id: string;
  borrower_id: string;
  amount?: number;
  status: string;
  agent_id?: string;
  notes?: string;
  source: string;
  record_type?: 'SYNTHETIC_DEMO' | 'Original';
};

const pad = (value: number) => String(value).padStart(2, '0');
const dateKey = (date: Date) => `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;

function isDateKey(value: string | null | undefined): value is string {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [year, month, day] = value.split('-').map(Number);
  const date = new Date(year, month - 1, day);
  return date.getFullYear() === year && date.getMonth() === month - 1 && date.getDate() === day;
}

function formatCalendarDate(value: string): string {
  if (!isDateKey(value)) return 'Date unavailable';
  const [year, month, day] = value.split('-').map(Number);
  return new Date(year, month - 1, day).toLocaleDateString('en-IN', {
    day: 'numeric', month: 'short', year: 'numeric',
  });
}

function effectivePromiseStatus(promise: PromiseToPay, today: string): string {
  if (promise.status !== 'Pending') return promise.status;
  if (promise.promised_date < today) return 'Overdue';
  if (promise.promised_date === today) return 'Due Today';
  return 'Upcoming';
}

function getStatusStyle(status: string): string {
  if (status === 'Fulfilled') return 'border-teal-400/30 bg-teal-400/10 text-teal-300';
  if (status === 'Broken' || status === 'Overdue') return 'border-red-400/30 bg-red-400/10 text-red-300';
  if (status === 'Due Today') return 'border-amber-400/30 bg-amber-400/10 text-amber-300';
  if (status === 'Upcoming' || status === 'Pending') return 'border-cyan-400/30 bg-cyan-400/10 text-cyan-300';
  if (status === 'Partially Fulfilled') return 'border-violet-400/30 bg-violet-400/10 text-violet-300';
  if (status === 'Rescheduled') return 'border-indigo-400/30 bg-indigo-400/10 text-indigo-300';
  return 'border-slate-500/30 bg-slate-500/10 text-slate-300';
}

function caseMatchesSearch(record: RecoveryCase, query: string): boolean {
  return !query || `${record.account_id} ${record.borrower_id} ${record.city} ${record.assigned_agent_id}`
    .toLowerCase().includes(query.toLowerCase());
}

function getPromisePageData() {
  return Promise.all([api.getPromises(), api.getBorrowerNotes()]);
}

export function Promises() {
  const navigate = useNavigate();
  const { cases, loading } = useRecoveryCases();
  const [view, setView] = useState<'table' | 'calendar'>('table');
  const [filter, setFilter] = useState('');
  const [search, setSearch] = useState('');
  const [agentFilter, setAgentFilter] = useState('');
  const [eventStatusFilter, setEventStatusFilter] = useState('');
  const [promises, setPromises] = useState<PromiseToPay[]>([]);
  const [borrowerNotes, setBorrowerNotes] = useState<BorrowerNote[]>([]);
  const [promiseLoading, setPromiseLoading] = useState(true);
  const [todayKey] = useState(() => dateKey(new Date()));
  const [promiseError, setPromiseError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [visibleMonth, setVisibleMonth] = useState(() => {
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth(), 1);
  });
  const [selectedDate, setSelectedDate] = useState(() => dateKey(new Date()));
  const [selectedEntryId, setSelectedEntryId] = useState<string | null>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [createAccountId, setCreateAccountId] = useState('');
  const [createAmount, setCreateAmount] = useState('');
  const [createDate, setCreateDate] = useState('');
  const [createNotes, setCreateNotes] = useState('');
  const [createError, setCreateError] = useState<string | null>(null);
  const [createMessage, setCreateMessage] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);

  const reloadPromiseData = useCallback(async () => {
    try {
      const [promiseRecords, noteRecords] = await getPromisePageData();
      setPromises(promiseRecords);
      setBorrowerNotes(noteRecords.items);
      setPromiseError(null);
    } catch (error) {
      setPromiseError(error instanceof Error ? error.message : 'Unable to load promise records');
    } finally {
      setPromiseLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    getPromisePageData()
      .then(([promiseRecords, noteRecords]) => {
        if (!active) return;
        setPromises(promiseRecords);
        setBorrowerNotes(noteRecords.items);
        setPromiseError(null);
      })
      .catch(error => {
        if (active) setPromiseError(error instanceof Error ? error.message : 'Unable to load promise records');
      })
      .finally(() => {
        if (active) setPromiseLoading(false);
      });
    return () => { active = false; };
  }, []);

  const promiseCases = useMemo(() =>
    cases.filter(c => c.recovery_status === 'Promise to Pay' || c.previous_promises > 0),
    [cases]
  );
  const filtered = useMemo(() =>
    promiseCases.filter(c =>
      (!filter || c.recovery_status === filter) &&
      (!agentFilter || c.assigned_agent_id === agentFilter) &&
      caseMatchesSearch(c, search)),
    [agentFilter, filter, promiseCases, search]
  );
  const exportPromises = useCallback(() => createCsvFile(
    filtered as unknown as Array<Record<string, unknown>>,
    'RecoverIQ_Promise_to_Pay_Cases.csv',
    ['account_id', 'borrower_id', 'previous_promises', 'broken_promises', 'recovery_status', 'last_payment_date'],
  ), [filtered]);

  useEffect(() => {
    if (loading) return;
    return registerCurrentViewExporter(exportPromises);
  }, [exportPromises, loading]);

  const datedEntries = useMemo<CalendarEntry[]>(() => {
    const apiEntries = promises.flatMap(promise => {
      if (!isDateKey(promise.promised_date)) return [];
      return [{
        id: `promise:${promise.promise_id}`,
        date: promise.promised_date,
        account_id: promise.account_id,
        borrower_id: promise.borrower_id,
        amount: promise.promised_amount,
        status: effectivePromiseStatus(promise, todayKey),
        agent_id: promise.agent_id,
        notes: promise.notes,
        source: promise.record_type === 'SYNTHETIC_DEMO' ? 'Synthetic demo promise' : 'Recorded promise',
        record_type: promise.record_type,
      }];
    });
    const noteEntries = borrowerNotes.flatMap(note => {
      if (!isDateKey(note.promised_payment_date)) return [];
      return [{
        id: `note:${note.note_id}`,
        date: note.promised_payment_date,
        account_id: note.account_id,
        borrower_id: note.borrower_id,
        status: 'Status not recorded',
        agent_id: note.agent_id,
        notes: note.original_statement,
        source: isDemoMode() ? 'Synthetic demo borrower note' : 'Borrower note date',
      }];
    });
    return [...apiEntries, ...noteEntries]
      .filter(entry =>
        (!agentFilter || entry.agent_id === agentFilter) &&
        (!eventStatusFilter || entry.status === eventStatusFilter) &&
        (!search || `${entry.account_id} ${entry.borrower_id} ${entry.agent_id || ''} ${entry.notes || ''} ${entry.source}`
          .toLowerCase().includes(search.toLowerCase())))
      .sort((a, b) => a.date.localeCompare(b.date));
  }, [agentFilter, borrowerNotes, eventStatusFilter, promises, search, todayKey]);

  const undatedPromiseRecords = useMemo(() =>
    promises.filter(promise => !isDateKey(promise.promised_date))
      .filter(promise =>
        (!eventStatusFilter || promise.status === eventStatusFilter) &&
        (!agentFilter || promise.agent_id === agentFilter) &&
        (!search || `${promise.account_id} ${promise.borrower_id} ${promise.agent_id} ${promise.notes}`
          .toLowerCase().includes(search.toLowerCase()))),
    [agentFilter, eventStatusFilter, promises, search]
  );

  const undatedCases = filtered;

  const availableAgents = useMemo(() =>
    [...new Set([
      ...cases.map(record => record.assigned_agent_id),
      ...promises.map(promise => promise.agent_id),
      ...borrowerNotes.map(note => note.agent_id),
    ].filter(Boolean))].sort(),
    [borrowerNotes, cases, promises]
  );

  const statusOptions = useMemo(() =>
    [...new Set([
      ...datedEntries.map(entry => entry.status),
      ...undatedPromiseRecords.map(promise => promise.status),
    ])].sort(),
    [datedEntries, undatedPromiseRecords]
  );

  const stats = useMemo(() => ({
    total: promiseCases.reduce((sum, record) => sum + record.previous_promises, 0),
    broken: promiseCases.reduce((sum, record) => sum + record.broken_promises, 0),
    active: promiseCases.filter(record => record.recovery_status === 'Promise to Pay').length,
    resolved_after_promise: 'N/A',
  }), [promiseCases]);

  const monthLabel = visibleMonth.toLocaleDateString('en-IN', { month: 'long', year: 'numeric' });
  const firstWeekday = new Date(visibleMonth.getFullYear(), visibleMonth.getMonth(), 1).getDay();
  const daysInMonth = new Date(visibleMonth.getFullYear(), visibleMonth.getMonth() + 1, 0).getDate();
  const cellCount = Math.ceil((firstWeekday + daysInMonth) / 7) * 7;
  const calendarDays = Array.from({ length: cellCount }, (_, index) =>
    new Date(visibleMonth.getFullYear(), visibleMonth.getMonth(), index - firstWeekday + 1)
  );
  const selectedDayEntries = datedEntries.filter(entry => entry.date === selectedDate);
  const selectedEntry = datedEntries.find(entry => entry.id === selectedEntryId);

  const handleCreatePromise = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setCreateError(null);
    setCreateMessage(null);
    const selectedCase = cases.find(record => record.account_id === createAccountId);
    const amount = Number(createAmount);
    if (!selectedCase || !Number.isFinite(amount) || amount <= 0 || !isDateKey(createDate) || createDate < todayKey) {
      setCreateError('Choose an existing recovery case, enter a positive amount, and select today or a future date.');
      return;
    }

    setCreating(true);
    try {
      const created = await api.createPromise({
        account_id: selectedCase.account_id,
        borrower_id: selectedCase.borrower_id,
        promised_amount: amount,
        promised_date: createDate,
        source: 'Promise-to-Pay Tracker',
        notes: createNotes.trim(),
      });
      setPromises(current => [created, ...current.filter(item => item.promise_id !== created.promise_id)]);
      setSearch('');
      setAgentFilter('');
      setEventStatusFilter('');
      setSelectedDate(created.promised_date);
      const [year, month] = created.promised_date.split('-').map(Number);
      setVisibleMonth(new Date(year, month - 1, 1));
      setSelectedEntryId(`promise:${created.promise_id}`);
      setCreateOpen(false);
      setCreateAccountId('');
      setCreateAmount('');
      setCreateDate('');
      setCreateNotes('');
      setCreateMessage('Promise saved and added to the calendar.');
    } catch (error) {
      setCreateError(error instanceof Error ? error.message : 'Unable to save promise.');
    } finally {
      setCreating(false);
    }
  };

  const openCase = (accountId: string) => navigate(`/cases/${encodeURIComponent(accountId)}`);

  if (loading) return <LoadingState message="Loading promises..." />;

  return (
    <div className="p-6 space-y-6 max-w-[1600px]">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <Handshake size={18} className="text-cyan-400" />
            <h1 className="text-xl font-bold text-white font-display">Promise-to-Pay Tracker</h1>
          </div>
          <p className="text-sm text-slate-500 mt-0.5">Track borrower payment commitments from dated records and recovery dataset counts</p>
        </div>
        <DemoBanner />
      </div>

      <div className="p-3 bg-amber-400/5 border border-amber-400/15 rounded-lg">
        <p className="text-xs text-amber-400/80">
          The recovery dataset contains promise counts, not promise dates or borrower names. Calendar events use explicitly dated promise records or borrower-note promised dates; borrower IDs are shown, and note entries do not imply an amount or fulfilment status.
        </p>
      </div>
      {promiseError && <div role="alert" className="p-3 bg-red-400/10 border border-red-400/20 rounded-lg text-xs text-red-400">{promiseError}</div>}
      {createMessage && <div role="status" className="p-3 bg-teal-400/10 border border-teal-400/20 rounded-lg text-xs text-teal-300">{createMessage}</div>}

      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        {[
          { label: 'Previous Promises (Dataset Count)', value: stats.total, icon: Handshake, color: '#42D9FF' },
          { label: 'Broken Promises (Dataset Count)', value: stats.broken, icon: XCircle, color: '#EF4444' },
          { label: 'Promise-to-Pay Cases', value: stats.active, icon: Clock, color: '#8C72FF' },
          { label: 'Fulfilment Events', value: stats.resolved_after_promise, icon: CheckCircle, color: '#32D6A0' },
        ].map(m => {
          const Icon = m.icon;
          return (
            <div key={m.label} className="bg-[#101F31] border border-[#253D61]/40 rounded-xl p-4">
              <Icon size={16} style={{ color: m.color }} className="mb-2" />
              <div className="text-2xl font-bold text-white font-display">{m.value}</div>
              <div className="text-xs text-slate-500 mt-1">{m.label}</div>
            </div>
          );
        })}
      </div>

      <div className="flex items-center gap-3 flex-wrap">
        <div className="flex gap-2">
          <button onClick={() => setView('table')} className={`px-3 py-1.5 text-xs rounded-lg border transition-colors ${view === 'table' ? 'bg-cyan-400/10 text-cyan-400 border-cyan-400/30' : 'text-slate-500 border-[#253D61]/30 hover:text-slate-300'}`}>Table View</button>
          <button onClick={() => setView('calendar')} className={`px-3 py-1.5 text-xs rounded-lg border transition-colors ${view === 'calendar' ? 'bg-cyan-400/10 text-cyan-400 border-cyan-400/30' : 'text-slate-500 border-[#253D61]/30 hover:text-slate-300'}`}>Calendar View</button>
        </div>
        <div className="relative min-w-[190px] flex-1">
          <Search size={13} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" />
          <input value={search} onChange={event => setSearch(event.target.value)} placeholder="Search account, borrower, notes or agent"
            className="w-full pl-8 pr-3 py-1.5 bg-[#101F31] border border-[#253D61]/50 rounded-lg text-xs text-slate-300 placeholder:text-slate-600 focus:outline-none focus:border-cyan-400/40" />
        </div>
        <select value={filter} onChange={event => setFilter(event.target.value)}
          className="px-3 py-1.5 bg-[#101F31] border border-[#253D61]/50 rounded-lg text-xs text-slate-300 focus:outline-none">
          <option value="">All Cases with Promises</option>
          <option value="Promise to Pay">Active P2P Only</option>
          <option value="Resolved">Resolved</option>
        </select>
        <select value={agentFilter} onChange={event => setAgentFilter(event.target.value)}
          className="px-3 py-1.5 bg-[#101F31] border border-[#253D61]/50 rounded-lg text-xs text-slate-300 focus:outline-none">
          <option value="">All Agents</option>
          {availableAgents.map(agentId => <option key={agentId} value={agentId}>{agentId}</option>)}
        </select>
        <span className="text-xs text-slate-500">{filtered.length} accounts</span>
      </div>

      {view === 'table' ? (
        <div className="space-y-5">
          <Card>
            <Table>
              <Thead>
                <tr>
                  <Th>Account ID</Th><Th>Borrower ID</Th><Th>City</Th><Th>Outstanding</Th>
                  <Th>Previous Promises</Th><Th>Broken Promises</Th><Th>Fulfilment Rate</Th>
                  <Th>Last Payment</Th><Th>Status</Th><Th>Agent</Th><Th>Details</Th>
                </tr>
              </Thead>
              <Tbody>
                {filtered.map(c => {
                  const fulfilled = c.previous_promises - c.broken_promises;
                  const rate = c.previous_promises > 0 ? (fulfilled / c.previous_promises) * 100 : 0;
                  return (
                    <Tr key={c.account_id}>
                      <Td><span className="font-mono text-xs text-cyan-400">{c.account_id}</span></Td>
                      <Td><span className="font-mono text-xs text-slate-400">{c.borrower_id}</span></Td>
                      <Td><span className="text-xs text-slate-300">{c.city}</span></Td>
                      <Td><span className="text-sm font-semibold text-white">{formatCurrency(c.outstanding_amount)}</span></Td>
                      <Td><div className="flex items-center gap-1.5"><Handshake size={12} className="text-cyan-400" /><span className="text-sm font-bold text-white">{c.previous_promises}</span></div></Td>
                      <Td><div className="flex items-center gap-1.5"><XCircle size={12} className={c.broken_promises > 0 ? 'text-red-400' : 'text-slate-600'} /><span className={`text-sm font-bold ${c.broken_promises > 0 ? 'text-red-400' : 'text-slate-500'}`}>{c.broken_promises}</span></div></Td>
                      <Td>{c.previous_promises > 0 ? <div className="flex items-center gap-2"><div className="w-12 h-1.5 bg-[#07111F] rounded-full overflow-hidden"><div className="h-full rounded-full" style={{ width: `${rate}%`, backgroundColor: rate >= 75 ? '#32D6A0' : rate >= 50 ? '#F59E0B' : '#EF4444' }} /></div><span className="text-xs text-slate-400">{rate.toFixed(0)}%</span></div> : <span className="text-xs text-slate-600">N/A</span>}</Td>
                      <Td><span className="text-xs text-slate-400">{formatDate(c.last_payment_date)}</span></Td>
                      <Td><StatusBadge status={c.recovery_status} /></Td>
                      <Td><span className="font-mono text-xs text-slate-500">{c.assigned_agent_id}</span></Td>
                      <Td><button onClick={() => openCase(c.account_id)} className="inline-flex items-center gap-1 text-xs text-cyan-400 hover:text-cyan-300"><ExternalLink size={12} /> Open</button></Td>
                    </Tr>
                  );
                })}
                {!filtered.length && <Tr><Td colSpan={11}><span className="text-xs text-slate-500">No promise cases match these filters.</span></Td></Tr>}
              </Tbody>
            </Table>
          </Card>

          <Card>
            <CardHeader><CardTitle>Dated Promise Records</CardTitle></CardHeader>
            <CardBody>
              {promiseLoading ? <p className="text-xs text-slate-500">Loading dated promise records…</p> : datedEntries.length ? (
                <div className="overflow-x-auto">
                  <Table>
                    <Thead><tr><Th>Date</Th><Th>Account</Th><Th>Borrower</Th><Th>Amount</Th><Th>Status</Th><Th>Assigned Agent</Th><Th>Source</Th><Th>Details</Th></tr></Thead>
                    <Tbody>{datedEntries.map(entry => (
                      <Tr key={entry.id}>
                        <Td><span className="text-xs text-slate-300">{formatCalendarDate(entry.date)}</span></Td>
                        <Td><span className="font-mono text-xs text-cyan-400">{entry.account_id}</span></Td>
                        <Td><span className="font-mono text-xs text-slate-400">{entry.borrower_id}</span></Td>
                        <Td><span className="text-xs text-slate-300">{entry.amount === undefined ? 'Not recorded' : formatCurrency(entry.amount)}</span></Td>
                        <Td><span className={`inline-flex rounded-full border px-2 py-0.5 text-[10px] ${getStatusStyle(entry.status)}`}>{entry.status}</span></Td>
                        <Td><span className="font-mono text-xs text-slate-400">{entry.agent_id || 'Not recorded'}</span></Td>
                        <Td><span className="text-xs text-slate-500">{entry.source}</span></Td>
                        <Td><button onClick={() => openCase(entry.account_id)} className="text-xs text-cyan-400 hover:text-cyan-300">Open details</button></Td>
                      </Tr>
                    ))}</Tbody>
                  </Table>
                </div>
              ) : <p className="text-xs text-slate-500">No dated promise records match these filters.</p>}
            </CardBody>
          </Card>
        </div>
      ) : (
        <div className="space-y-5">
          <Card>
            <CardHeader className="flex flex-row items-center justify-between gap-3">
              <CardTitle>Promise Calendar</CardTitle>
              <div className="flex items-center gap-2">
                <select value={eventStatusFilter} onChange={event => setEventStatusFilter(event.target.value)}
                  className="max-w-40 px-2 py-1.5 bg-[#07111F] border border-[#253D61]/50 rounded-lg text-xs text-slate-300 focus:outline-none">
                  <option value="">All Event Statuses</option>
                  {statusOptions.map(status => <option key={status} value={status}>{status}</option>)}
                </select>
                <button onClick={() => { setRefreshing(true); setPromiseLoading(true); setPromiseError(null); void reloadPromiseData(); }} disabled={refreshing}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 border border-[#253D61]/50 rounded-lg text-xs text-slate-400 hover:text-slate-200 disabled:opacity-50">
                  <RefreshCw size={12} className={refreshing ? 'animate-spin' : ''} /> Refresh
                </button>
                <button onClick={() => { setCreateOpen(open => !open); setCreateError(null); }}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 bg-cyan-400/10 border border-cyan-400/30 rounded-lg text-xs text-cyan-300 hover:bg-cyan-400/15">
                  <Plus size={12} /> Create Promise
                </button>
              </div>
            </CardHeader>
            <CardBody className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <button aria-label="Previous month" onClick={() => setVisibleMonth(month => new Date(month.getFullYear(), month.getMonth() - 1, 1))}
                    className="p-2 rounded-lg border border-[#253D61]/40 text-slate-400 hover:text-white"><ChevronLeft size={15} /></button>
                  <h2 className="min-w-40 text-center text-base font-semibold text-white">{monthLabel}</h2>
                  <button aria-label="Next month" onClick={() => setVisibleMonth(month => new Date(month.getFullYear(), month.getMonth() + 1, 1))}
                    className="p-2 rounded-lg border border-[#253D61]/40 text-slate-400 hover:text-white"><ChevronRight size={15} /></button>
                  <button onClick={() => { const today = new Date(); setVisibleMonth(new Date(today.getFullYear(), today.getMonth(), 1)); setSelectedDate(dateKey(today)); }}
                    className="px-2.5 py-1.5 rounded-lg border border-[#253D61]/40 text-xs text-slate-400 hover:text-white">Today</button>
                </div>
                <p className="text-xs text-slate-500">{datedEntries.length} dated event{datedEntries.length === 1 ? '' : 's'} match current filters</p>
              </div>

              {promiseLoading && <p className="text-xs text-slate-500">Loading promise events… The calendar remains available.</p>}
              <div className="overflow-x-auto">
                <div className="min-w-[700px]">
                  <div className="grid grid-cols-7 border-l border-t border-[#253D61]/30">
                    {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map(day => (
                      <div key={day} className="border-r border-b border-[#253D61]/30 bg-[#07111F] py-2 text-center text-[10px] font-semibold uppercase tracking-wide text-slate-500">{day}</div>
                    ))}
                    {calendarDays.map((day, index) => {
                      const key = dateKey(day);
                      const dayEntries = datedEntries.filter(entry => entry.date === key);
                      const isCurrentMonth = day.getMonth() === visibleMonth.getMonth();
                      const isToday = key === todayKey;
                      const isSelected = key === selectedDate;
                      return (
                        <div key={`${key}-${index}`} className={`min-h-[112px] border-r border-b border-[#253D61]/30 p-1.5 ${isCurrentMonth ? 'bg-[#0B1726]' : 'bg-[#07111F]/70'}`}>
                          <button onClick={() => { setSelectedDate(key); setSelectedEntryId(null); }}
                            aria-pressed={isSelected}
                            className={`mb-1 flex h-7 w-7 items-center justify-center rounded-full text-xs ${isSelected ? 'bg-cyan-400 text-[#07111F] font-bold' : isToday ? 'border border-cyan-400 text-cyan-300 font-semibold' : isCurrentMonth ? 'text-slate-300 hover:bg-[#15263A]' : 'text-slate-600'}`}>
                            {day.getDate()}
                          </button>
                          <div className="space-y-1">
                            {dayEntries.slice(0, 3).map(entry => (
                              <button key={entry.id} onClick={() => { setSelectedDate(key); setSelectedEntryId(entry.id); }}
                                title={`${entry.account_id} · ${entry.status}`}
                                className={`block w-full truncate rounded border px-1 py-0.5 text-left text-[9px] ${getStatusStyle(entry.status)} ${entry.record_type === 'SYNTHETIC_DEMO' ? 'border-dashed' : ''}`}>
                                {entry.account_id} · {entry.status}
                              </button>
                            ))}
                            {dayEntries.length > 3 && <span className="block px-1 text-[9px] text-slate-500">+{dayEntries.length - 3} more</span>}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap gap-x-4 gap-y-2 border-t border-[#253D61]/30 pt-3 text-[10px] text-slate-500">
                {[
                  ['Upcoming', 'border-cyan-400 bg-cyan-400/10'],
                  ['Due Today', 'border-amber-400 bg-amber-400/10'],
                  ['Fulfilled', 'border-teal-400 bg-teal-400/10'],
                  ['Partially Fulfilled', 'border-violet-400 bg-violet-400/10'],
                  ['Broken / Overdue', 'border-red-400 bg-red-400/10'],
                  ['Rescheduled', 'border-indigo-400 bg-indigo-400/10'],
                  ['Note date; status unavailable', 'border-slate-500 bg-slate-500/10'],
                ].map(([label, classes]) => <span key={label} className="inline-flex items-center gap-1.5"><i className={`h-2.5 w-2.5 rounded-sm border ${classes}`} />{label}</span>)}
              </div>

              <div className="rounded-lg border border-[#253D61]/30 bg-[#07111F]/60 p-3">
                <div className="mb-2 flex items-center gap-2 text-xs font-semibold text-slate-300">
                  <CalendarDays size={13} className="text-cyan-400" /> {formatCalendarDate(selectedDate)}
                </div>
                {selectedDayEntries.length ? (
                  <div className="space-y-2">
                    {selectedDayEntries.map(entry => (
                      <button key={entry.id} onClick={() => setSelectedEntryId(entry.id)}
                        className={`flex w-full flex-wrap items-center justify-between gap-2 rounded-lg border p-2 text-left ${selectedEntryId === entry.id ? 'border-cyan-400/40 bg-cyan-400/5' : 'border-[#253D61]/30 hover:border-[#253D61]'}`}>
                        <span className="text-xs text-slate-200"><span className="font-mono text-cyan-300">{entry.account_id}</span> · Borrower {entry.borrower_id}</span>
                        <span className="text-xs text-slate-400">{entry.amount === undefined ? 'Amount not recorded' : formatCurrency(entry.amount)}</span>
                        <span className={`rounded-full border px-2 py-0.5 text-[10px] ${getStatusStyle(entry.status)}`}>{entry.status}</span>
                        <span className="text-[10px] text-slate-500">{entry.source}</span>
                      </button>
                    ))}
                  </div>
                ) : <p className="text-xs text-slate-500">No dated promise events on this day. Historical promise dates are not inferred from last-payment dates.</p>}
              </div>

              {selectedEntry && (
                <div className="rounded-lg border border-cyan-400/20 bg-cyan-400/5 p-3">
                  <div className="text-xs font-semibold text-white">Promise details</div>
                  <div className="mt-2 grid gap-2 text-xs text-slate-400 sm:grid-cols-2">
                    <div>Borrower ID: <span className="text-slate-200">{selectedEntry.borrower_id}</span></div>
                    <div>Account: <span className="font-mono text-slate-200">{selectedEntry.account_id}</span></div>
                    <div>Promised amount: <span className="text-slate-200">{selectedEntry.amount === undefined ? 'Not recorded' : formatCurrency(selectedEntry.amount)}</span></div>
                    <div>Assigned agent: <span className="font-mono text-slate-200">{selectedEntry.agent_id || 'Not recorded'}</span></div>
                    <div>Status: <span className="text-slate-200">{selectedEntry.status}</span></div>
                    <div>Source: <span className="text-slate-200">{selectedEntry.source}</span></div>
                  </div>
                  {selectedEntry.notes && <p className="mt-2 text-xs text-slate-400">{selectedEntry.notes}</p>}
                  <button onClick={() => openCase(selectedEntry.account_id)} className="mt-3 inline-flex items-center gap-1.5 text-xs text-cyan-300 hover:text-cyan-200">
                    <ExternalLink size={12} /> Open borrower and recovery case details
                  </button>
                </div>
              )}
            </CardBody>
          </Card>

          <Card>
            <CardHeader><CardTitle>Undated Promise Records</CardTitle></CardHeader>
            <CardBody className="space-y-4">
              <p className="text-xs text-slate-500">
                {undatedCases.length} recovery case{undatedCases.length === 1 ? '' : 's'} have promise counts or Promise-to-Pay status without an individual promise date. These are case-level dataset counts, not dated events.
              </p>
              {undatedPromiseRecords.length > 0 && (
                <div className="rounded-lg border border-amber-400/15 bg-amber-400/5 p-3">
                  <p className="mb-2 text-xs font-medium text-amber-300">{undatedPromiseRecords.length} promise record{undatedPromiseRecords.length === 1 ? '' : 's'} returned without a usable date</p>
                  <div className="space-y-2">
                    {undatedPromiseRecords.map(record => (
                      <div key={record.promise_id} className="flex flex-wrap items-center justify-between gap-2 text-xs">
                        <span className="font-mono text-cyan-300">{record.account_id}</span>
                        <span className="text-slate-400">Borrower {record.borrower_id} · {formatCurrency(record.promised_amount)} · {record.status}</span>
                        <button onClick={() => openCase(record.account_id)} className="text-cyan-300 hover:text-cyan-200">Open details</button>
                      </div>
                    ))}
                  </div>
                </div>
              )}
              {undatedCases.length ? (
                <div className="overflow-x-auto">
                  <Table>
                    <Thead><tr><Th>Account</Th><Th>Borrower</Th><Th>Previous Promises</Th><Th>Broken Promises</Th><Th>Recovery Status</Th><Th>Agent</Th><Th>Details</Th></tr></Thead>
                    <Tbody>{undatedCases.map(record => (
                      <Tr key={record.account_id}>
                        <Td><span className="font-mono text-xs text-cyan-400">{record.account_id}</span></Td>
                        <Td><span className="font-mono text-xs text-slate-400">{record.borrower_id}</span></Td>
                        <Td><span className="text-xs text-slate-300">{record.previous_promises}</span></Td>
                        <Td><span className="text-xs text-slate-300">{record.broken_promises}</span></Td>
                        <Td><StatusBadge status={record.recovery_status} /></Td>
                        <Td><span className="font-mono text-xs text-slate-500">{record.assigned_agent_id}</span></Td>
                        <Td><button onClick={() => openCase(record.account_id)} className="text-xs text-cyan-400 hover:text-cyan-300">Open borrower / case</button></Td>
                      </Tr>
                    ))}</Tbody>
                  </Table>
                </div>
              ) : <p className="text-xs text-slate-500">No undated promise cases match the current search and filters.</p>}
            </CardBody>
          </Card>

          {createOpen && (
            <Card>
              <CardHeader><CardTitle>Create Promise</CardTitle></CardHeader>
              <CardBody>
                <p className="mb-4 text-xs text-slate-500">
                  A new commitment will be stored as a demo promise in local browser storage when demo mode is active. It is not a historical dataset record or payment.
                </p>
                <form onSubmit={handleCreatePromise} className="grid gap-3 sm:grid-cols-2">
                  <label className="text-xs text-slate-400">
                    Recovery case
                    <select required value={createAccountId} onChange={event => setCreateAccountId(event.target.value)}
                      className="mt-1 w-full rounded-lg border border-[#253D61]/50 bg-[#07111F] px-3 py-2 text-xs text-slate-200">
                      <option value="">Select an existing account</option>
                      {cases.map(record => <option key={record.account_id} value={record.account_id}>{record.account_id} · {record.borrower_id}</option>)}
                    </select>
                  </label>
                  <label className="text-xs text-slate-400">
                    Promised amount
                    <input required type="number" min="0.01" step="0.01" value={createAmount} onChange={event => setCreateAmount(event.target.value)}
                      className="mt-1 w-full rounded-lg border border-[#253D61]/50 bg-[#07111F] px-3 py-2 text-xs text-slate-200" />
                  </label>
                  <label className="text-xs text-slate-400">
                    Promise date
                    <input required type="date" min={todayKey} value={createDate} onChange={event => setCreateDate(event.target.value)}
                      className="mt-1 w-full rounded-lg border border-[#253D61]/50 bg-[#07111F] px-3 py-2 text-xs text-slate-200" />
                  </label>
                  <label className="text-xs text-slate-400">
                    Notes (optional)
                    <input value={createNotes} onChange={event => setCreateNotes(event.target.value)} maxLength={500}
                      className="mt-1 w-full rounded-lg border border-[#253D61]/50 bg-[#07111F] px-3 py-2 text-xs text-slate-200" />
                  </label>
                  {createError && <p role="alert" className="text-xs text-red-400 sm:col-span-2">{createError}</p>}
                  <div className="flex gap-2 sm:col-span-2">
                    <button disabled={creating} type="submit" className="rounded-lg border border-cyan-400/30 bg-cyan-400/10 px-3 py-2 text-xs text-cyan-300 disabled:opacity-50">{creating ? 'Saving…' : 'Save Promise'}</button>
                    <button type="button" onClick={() => { setCreateOpen(false); setCreateError(null); }} className="rounded-lg border border-[#253D61]/40 px-3 py-2 text-xs text-slate-400">Cancel</button>
                  </div>
                </form>
              </CardBody>
            </Card>
          )}
        </div>
      )}
    </div>
  );
}
