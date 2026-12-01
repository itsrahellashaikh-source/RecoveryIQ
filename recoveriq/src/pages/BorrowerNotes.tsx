import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { FileText, Mic, MicOff, Globe, Plus, Search, Pause, Play, Square, Trash2, Download, Eye, Pencil, Archive, RotateCcw, CalendarClock, Handshake, ExternalLink, Clock } from 'lucide-react';
import { Card, CardHeader, CardBody, CardTitle } from '../components/ui/Card';
import { DemoBanner, SimulatedBadge } from '../components/ui/DemoBanner';
import { LoadingState } from '../components/ui/LoadingState';
import { formatDateTime } from '../utils/formatters';
import { api } from '../services/api';
import { useRecoveryCases } from '../hooks/useRecoveryCases';
import { createCsvFile, downloadBlob } from '../utils/fileExport';
import type { BorrowerNote } from '../types';

const LANGUAGES = ['English', 'Hindi', 'Marathi'] as const;
const REASONS = [
  'Job Loss', 'Medical Emergency', 'Business Closure', 'Cash Flow Shortage',
  'Salary Delay', 'Family Emergency', 'Business Loss', 'Disputed Amount',
  'Financial Hardship', 'Temporary Unemployment', 'Other',
] as const;
const PRIORITIES = ['Low', 'Medium', 'High', 'Critical'] as const;

type TimelineEvent = { event_id: string; timestamp: string; agent: string; type: string; description: string };

export function BorrowerNotes() {
  const navigate = useNavigate();
  const { cases } = useRecoveryCases();
  const [language, setLanguage] = useState<'English' | 'Hindi' | 'Marathi'>('English');
  const [statement, setStatement] = useState('');
  const [translatedStatement, setTranslatedStatement] = useState('');
  const [reason, setReason] = useState('');
  const [remarks, setRemarks] = useState('');
  const [priority, setPriority] = useState<typeof PRIORITIES[number]>('Medium');
  const [accountId, setAccountId] = useState('');
  const [borrowerId, setBorrowerId] = useState('');
  const [promisedDate, setPromisedDate] = useState('');
  const [followUpDate, setFollowUpDate] = useState('');
  const [submitted, setSubmitted] = useState(false);
  const [notes, setNotes] = useState<BorrowerNote[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [filterLanguage, setFilterLanguage] = useState('');
  const [filterReason, setFilterReason] = useState('');
  const [filterPriority, setFilterPriority] = useState('');
  const [filterStatus, setFilterStatus] = useState('');
  const [filterAccount, setFilterAccount] = useState('');
  const [filterBorrower, setFilterBorrower] = useState('');
  const [sort, setSort] = useState('created_at_desc');
  const [page, setPage] = useState(1);
  const [selectedNote, setSelectedNote] = useState<BorrowerNote | null>(null);
  const [editing, setEditing] = useState(false);
  const [timeline, setTimeline] = useState<TimelineEvent[]>([]);
  const [followUps, setFollowUps] = useState<Array<Record<string, unknown>>>([]);

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<number | null>(null);
  const startedAtRef = useRef<number>(0);
  const [recording, setRecording] = useState(false);
  const [paused, setPaused] = useState(false);
  const [recordingSeconds, setRecordingSeconds] = useState(0);
  const [recordedUrl, setRecordedUrl] = useState<string | null>(null);
  const [recordedBlob, setRecordedBlob] = useState<Blob | null>(null);
  const [voiceError, setVoiceError] = useState<string | null>(null);

  const pageSize = 8;

  const loadNotes = async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const result = await api.getBorrowerNotes({
        page,
        page_size: pageSize,
        search,
        language: filterLanguage || undefined,
        reason: filterReason || undefined,
        priority: filterPriority || undefined,
        status: filterStatus || undefined,
        account_id: filterAccount || undefined,
        borrower_id: filterBorrower || undefined,
      });
      setNotes(result.items as BorrowerNote[]);
    } catch (loadException) {
      setLoadError(loadException instanceof Error ? loadException.message : 'Unable to load borrower notes');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { void loadNotes(); }, [page, filterLanguage, filterReason, filterPriority, filterStatus, filterAccount, filterBorrower]);

  useEffect(() => {
    api.getBorrowerFollowUps().then(result => setFollowUps(result.items as Array<Record<string, unknown>>)).catch(() => setFollowUps([]));
  }, [submitted]);

  useEffect(() => () => {
    if (recordedUrl) URL.revokeObjectURL(recordedUrl);
    mediaStreamRef.current?.getTracks().forEach(track => track.stop());
    if (timerRef.current) window.clearInterval(timerRef.current);
  }, [recordedUrl]);

  const selectedCase = useMemo(() => cases.find(item => item.account_id === accountId), [accountId, cases]);
  const filteredNotes = useMemo(() => {
    const term = search.trim().toLowerCase();
    const result = notes.filter(note =>
      (!term || `${note.account_id} ${note.borrower_id} ${note.original_statement} ${note.translated_statement || ''} ${note.non_payment_reason}`.toLowerCase().includes(term)),
    );
    if (sort === 'priority') {
      const weight = { Critical: 4, High: 3, Medium: 2, Low: 1 };
      result.sort((a, b) => (weight[b.priority || 'Low'] || 0) - (weight[a.priority || 'Low'] || 0));
    } else if (sort === 'updated_at') {
      result.sort((a, b) => String(b.updated_at || b.created_at).localeCompare(String(a.updated_at || a.created_at)));
    }
    return result;
  }, [notes, search, sort]);

  const analytics = useMemo(() => {
    const today = new Date().toISOString().slice(0, 10);
    const languageCounts = LANGUAGES.map(languageName => ({ name: languageName, count: notes.filter(note => note.language === languageName).length }));
    const reasonCounts = REASONS.map(reasonName => ({ name: reasonName, count: notes.filter(note => note.non_payment_reason === reasonName).length })).filter(item => item.count);
    const pendingFollowUps = followUps.filter(item => item.status === 'Pending').length;
    const completedFollowUps = followUps.filter(item => item.status === 'Completed').length;
    const overdueFollowUps = followUps.filter(item => item.status === 'Overdue').length;
    return {
      total: notes.length,
      today: notes.filter(note => (note.created_at || '').slice(0, 10) === today).length,
      languageCounts,
      reasonCounts,
      pendingFollowUps,
      completedFollowUps,
      overdueFollowUps,
    };
  }, [followUps, notes]);

  const startRecording = async () => {
    setVoiceError(null);
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      setVoiceError('Browser voice recording is unavailable. Manual text capture remains available.');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      mediaStreamRef.current = stream;
      const recorder = new MediaRecorder(stream);
      mediaRecorderRef.current = recorder;
      chunksRef.current = [];
      recorder.ondataavailable = event => { if (event.data.size) chunksRef.current.push(event.data); };
      recorder.onstop = () => {
        const blob = new Blob(chunksRef.current, { type: recorder.mimeType || 'audio/webm' });
        const url = URL.createObjectURL(blob);
        setRecordedUrl(current => { if (current) URL.revokeObjectURL(current); return url; });
        setRecordedBlob(blob);
        stream.getTracks().forEach(track => track.stop());
        if (timerRef.current) window.clearInterval(timerRef.current);
      };
      recorder.start();
      startedAtRef.current = Date.now() - recordingSeconds * 1000;
      timerRef.current = window.setInterval(() => setRecordingSeconds(Math.floor((Date.now() - startedAtRef.current) / 1000)), 250);
      setRecording(true);
      setPaused(false);
    } catch (recordException) {
      setVoiceError(recordException instanceof Error ? recordException.message : 'Microphone permission was denied.');
    }
  };

  const pauseRecording = () => {
    const recorder = mediaRecorderRef.current;
    if (!recorder || recorder.state !== 'recording') return;
    recorder.pause();
    setPaused(true);
    if (timerRef.current) window.clearInterval(timerRef.current);
  };

  const resumeRecording = () => {
    const recorder = mediaRecorderRef.current;
    if (!recorder || recorder.state !== 'paused') return;
    recorder.resume();
    startedAtRef.current = Date.now() - recordingSeconds * 1000;
    timerRef.current = window.setInterval(() => setRecordingSeconds(Math.floor((Date.now() - startedAtRef.current) / 1000)), 250);
    setPaused(false);
  };

  const stopRecording = () => {
    const recorder = mediaRecorderRef.current;
    if (recorder && recorder.state !== 'inactive') recorder.stop();
    setRecording(false);
  };

  const deleteRecording = () => {
    if (recordedUrl) URL.revokeObjectURL(recordedUrl);
    setRecordedUrl(null);
    setRecordedBlob(null);
    setRecordingSeconds(0);
  };

  const handleSubmit = async () => {
    setError(null);
    if (!statement.trim()) { setError('Enter the borrower statement.'); return; }
    if (!accountId.trim() || !selectedCase) { setError('Select a valid recovery account.'); return; }
    if (!borrowerId.trim() || borrowerId !== selectedCase.borrower_id) { setError('The borrower ID does not belong to the selected account.'); return; }
    if (recording) { setError('Stop the voice recording before saving the note.'); return; }
    try {
      const payload = {
        borrower_id: borrowerId.trim(),
        account_id: accountId.trim(),
        language,
        category: reason || 'Other',
        non_payment_reason: reason || 'Other',
        original_statement: statement.trim(),
        translated_statement: translatedStatement.trim() || undefined,
        promised_payment_date: promisedDate || undefined,
        follow_up_date: followUpDate || undefined,
        priority,
        status: 'Open' as const,
        remarks: remarks.trim() || undefined,
        recording: recordedBlob ? {
          recording_id: `REC-${Date.now()}`,
          duration_seconds: recordingSeconds,
          mime_type: recordedBlob.type,
          persisted: false as const,
        } : undefined,
      };
      const created = editing && selectedNote
        ? await api.updateBorrowerNote(selectedNote.note_id, payload)
        : await api.createBorrowerNote(payload);
      setNotes(current => [created, ...current.filter(note => note.note_id !== created.note_id)]);
      setSubmitted(true);
      setEditing(false);
      setSelectedNote(created);
      setStatement('');
      setTranslatedStatement('');
      setReason('');
      setRemarks('');
      setPriority('Medium');
      setPromisedDate('');
      setFollowUpDate('');
      setAccountId('');
      setBorrowerId('');
      deleteRecording();
      await loadNotes();
    } catch (saveException) {
      setError(saveException instanceof Error ? saveException.message : 'Unable to save borrower note');
    }
  };

  const openTimeline = async (note: BorrowerNote) => {
    setSelectedNote(note);
    try {
      const result = await api.getBorrowerTimeline(note.borrower_id, note.account_id) as { events?: TimelineEvent[] };
      setTimeline(result.events || []);
    } catch {
      setTimeline([]);
    }
  };

  const editNote = (note: BorrowerNote) => {
    setEditing(true);
    setSelectedNote(note);
    setLanguage(note.language);
    setStatement(note.original_statement);
    setTranslatedStatement(note.translated_statement || '');
    setReason(note.non_payment_reason || note.category || '');
    setRemarks(note.remarks || '');
    setPriority(note.priority || 'Medium');
    setAccountId(note.account_id);
    setBorrowerId(note.borrower_id);
    setPromisedDate(note.promised_payment_date ? note.promised_payment_date.slice(0, 10) : '');
    setFollowUpDate(note.follow_up_date ? note.follow_up_date.slice(0, 10) : '');
  };

  const archiveNote = async (note: BorrowerNote, restore = false) => {
    if (!restore && !window.confirm('Archive this borrower note? It can be restored later.')) return;
    try {
      const updated = restore ? await api.restoreBorrowerNote(note.note_id) : await api.archiveBorrowerNote(note.note_id);
      setNotes(current => current.map(item => item.note_id === updated.note_id ? updated : item));
      setSubmitted(true);
      await loadNotes();
    } catch (actionException) {
      setError(actionException instanceof Error ? actionException.message : 'Unable to update borrower note');
    }
  };

  const deleteNote = async (note: BorrowerNote) => {
    if (!window.confirm('Permanently delete this archived note? This cannot be undone.')) return;
    try {
      await api.deleteBorrowerNote(note.note_id);
      setNotes(current => current.filter(item => item.note_id !== note.note_id));
      await loadNotes();
    } catch (actionException) {
      setError(actionException instanceof Error ? actionException.message : 'Unable to delete borrower note');
    }
  };

  const createFollowUp = async (note: BorrowerNote) => {
    const date = window.prompt('Enter follow-up date (YYYY-MM-DD)', followUpDate || new Date(Date.now() + 86400000).toISOString().slice(0, 10));
    if (!date) return;
    try {
      await api.createBorrowerFollowUp({
        account_id: note.account_id,
        borrower_id: note.borrower_id,
        note_id: note.note_id,
        follow_up_date: date,
        follow_up_type: 'Phone Call',
        assigned_agent_id: note.agent_id,
        priority: note.priority || 'Medium',
        remarks: 'Created from borrower note',
      });
      setSubmitted(true);
      await api.getBorrowerFollowUps().then(result => setFollowUps(result.items as Array<Record<string, unknown>>));
    } catch (actionException) {
      setError(actionException instanceof Error ? actionException.message : 'Unable to create follow-up');
    }
  };

  const createPromise = async (note: BorrowerNote) => {
    const amount = window.prompt('Enter promised amount', '10000');
    if (!amount || !Number.isFinite(Number(amount)) || Number(amount) <= 0) return;
    const date = window.prompt('Enter promise date (YYYY-MM-DD)', promisedDate || new Date(Date.now() + 86400000).toISOString().slice(0, 10));
    if (!date) return;
    try {
      await api.createPromise({
        account_id: note.account_id,
        borrower_id: note.borrower_id,
        promised_amount: Number(amount),
        promised_date: date,
        source: 'Borrower Note',
        notes: note.note_id,
      });
      setSubmitted(true);
    } catch (actionException) {
      setError(actionException instanceof Error ? actionException.message : 'Unable to create Promise-to-Pay');
    }
  };

  const exportNotes = () => {
    const file = createCsvFile(
      filteredNotes as unknown as Array<Record<string, unknown>>,
      'RecoverIQ_Borrower_Notes.csv',
      ['note_id', 'account_id', 'borrower_id', 'agent_id', 'language', 'original_statement', 'translated_statement', 'non_payment_reason', 'promised_payment_date', 'follow_up_date', 'priority', 'status', 'created_at', 'updated_at'],
    );
    downloadBlob(file.blob, file.filename);
  };

  const clearFilters = () => {
    setSearch('');
    setFilterLanguage('');
    setFilterReason('');
    setFilterPriority('');
    setFilterStatus('');
    setFilterAccount('');
    setFilterBorrower('');
    setPage(1);
  };

  const recordingDuration = `${String(Math.floor(recordingSeconds / 60)).padStart(2, '0')}:${String(recordingSeconds % 60).padStart(2, '0')}`;

  return (
    <div className="p-6 space-y-6 max-w-[1600px]">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2"><FileText size={18} className="text-cyan-400" /><h1 className="text-xl font-bold text-white font-display">Multilingual Borrower Notes</h1></div>
          <p className="text-sm text-slate-500 mt-0.5">Borrower interaction, follow-up and promise management</p>
        </div>
        <div className="flex items-center gap-2"><DemoBanner /><button onClick={exportNotes} className="px-3 py-1.5 bg-[#101F31] border border-[#253D61]/50 rounded-lg text-xs text-slate-300 flex items-center gap-1.5"><Download size={12} />Export CSV</button></div>
      </div>

      <div className="grid grid-cols-2 md:grid-cols-4 xl:grid-cols-7 gap-3">
        {[
          ['Total Notes', analytics.total],
          ['Created Today', analytics.today],
          ['Pending Follow-ups', analytics.pendingFollowUps],
          ['Completed Follow-ups', analytics.completedFollowUps],
          ['Overdue Follow-ups', analytics.overdueFollowUps],
          ['English Notes', analytics.languageCounts.find(item => item.name === 'English')?.count || 0],
          ['Hindi/Marathi', analytics.languageCounts.slice(1).reduce((sum, item) => sum + item.count, 0)],
        ].map(([label, value]) => (
          <Card key={String(label)} className="p-3"><div className="text-lg font-bold text-white">{String(value)}</div><div className="text-[9px] text-slate-500 uppercase">{label}</div></Card>
        ))}
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
        <Card>
          <CardHeader><CardTitle>{editing ? 'Edit Borrower Note' : 'Add Borrower Note'}</CardTitle></CardHeader>
          <CardBody className="space-y-4">
            <div>
              <label className="text-xs text-slate-400 uppercase tracking-wide mb-2 block">Language</label>
              <div className="flex gap-2">{LANGUAGES.map(item => (
                <button key={item} onClick={() => setLanguage(item)} className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border ${language === item ? 'bg-cyan-400/10 text-cyan-400 border-cyan-400/30' : 'text-slate-500 border-[#253D61]/40'}`}><Globe size={11} />{item}</button>
              ))}</div>
            </div>

            <div>
              <label className="text-xs text-slate-400 uppercase tracking-wide mb-2 block">Voice Recording</label>
              <div className="p-4 bg-[#07111F] border border-[#253D61]/30 rounded-lg">
                <div className="flex items-center gap-3">
                  <button onClick={recording ? stopRecording : startRecording} className={`w-10 h-10 rounded-full flex items-center justify-center ${recording ? 'bg-red-400' : 'bg-[#15263A] border border-[#253D61]/50'}`} aria-label={recording ? 'Stop voice recording' : 'Start voice recording'}>
                    {recording ? <MicOff size={16} /> : <Mic size={16} />}
                  </button>
                  {recording && <>
                    <button onClick={paused ? resumeRecording : pauseRecording} className="w-8 h-8 rounded-full border border-[#253D61]/50 text-slate-300 flex items-center justify-center">{paused ? <Play size={13} /> : <Pause size={13} />}</button>
                    <button onClick={stopRecording} className="w-8 h-8 rounded-full border border-red-400/30 text-red-400 flex items-center justify-center"><Square size={12} /></button>
                  </>}
                  <div className="text-xs text-slate-300 font-mono">{recordingDuration}</div>
                  {recordedUrl && <><audio controls src={recordedUrl} className="h-8 max-w-[180px]" /><button onClick={deleteRecording} className="p-2 text-red-400"><Trash2 size={13} /></button></>}
                </div>
                {voiceError && <p className="mt-2 text-[10px] text-amber-400">{voiceError}</p>}
                {!recordedBlob && <p className="mt-2 text-[9px] text-slate-600">Browser recording only. Speech-to-text is unavailable and no cloud transcription is performed.</p>}
              </div>
            </div>

            <div><label className="text-xs text-slate-400 uppercase tracking-wide mb-2 block">Borrower Statement ({language})</label><textarea value={statement} onChange={event => setStatement(event.target.value)} rows={4} placeholder="Enter the original borrower statement..." className="w-full px-3 py-2 bg-[#07111F] border border-[#253D61]/50 rounded-lg text-sm text-slate-200 resize-none" /></div>
            <div><label className="text-xs text-slate-400 uppercase tracking-wide mb-2 block">English Translation / Translation Status</label><textarea value={translatedStatement} onChange={event => setTranslatedStatement(event.target.value)} rows={3} placeholder={language === 'English' ? 'Optional English text' : 'Enter a manual translation; automated translation is unavailable'} className="w-full px-3 py-2 bg-[#07111F] border border-[#253D61]/50 rounded-lg text-sm text-slate-200 resize-none" /></div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <div><label className="text-xs text-slate-400 mb-2 block">Non-Payment Reason</label><select value={reason} onChange={event => setReason(event.target.value)} className="w-full px-3 py-2 bg-[#07111F] border border-[#253D61]/50 rounded-lg text-sm text-slate-300"><option value="">Select reason...</option>{REASONS.map(item => <option key={item}>{item}</option>)}</select></div>
              <div><label className="text-xs text-slate-400 mb-2 block">Priority</label><select value={priority} onChange={event => setPriority(event.target.value as typeof PRIORITIES[number])} className="w-full px-3 py-2 bg-[#07111F] border border-[#253D61]/50 rounded-lg text-sm text-slate-300">{PRIORITIES.map(item => <option key={item}>{item}</option>)}</select></div>
              <div><label className="text-xs text-slate-400 mb-2 block">Linked Account ID</label><input value={accountId} onChange={event => { const value = event.target.value; setAccountId(value); setBorrowerId(cases.find(item => item.account_id === value)?.borrower_id || ''); }} placeholder="Select or enter account ID" className="w-full px-3 py-2 bg-[#07111F] border border-[#253D61]/50 rounded-lg text-sm text-slate-200 font-mono" /></div>
              <div><label className="text-xs text-slate-400 mb-2 block">Borrower ID</label><input value={borrowerId} onChange={event => setBorrowerId(event.target.value)} placeholder="Matching borrower ID" className="w-full px-3 py-2 bg-[#07111F] border border-[#253D61]/50 rounded-lg text-sm text-slate-200 font-mono" /></div>
              <div><label className="text-xs text-slate-400 mb-2 block">Promise Date</label><input type="date" value={promisedDate} onChange={event => setPromisedDate(event.target.value)} className="w-full px-3 py-2 bg-[#07111F] border border-[#253D61]/50 rounded-lg text-sm text-slate-300" /></div>
              <div><label className="text-xs text-slate-400 mb-2 block">Follow-up Date</label><input type="date" value={followUpDate} onChange={event => setFollowUpDate(event.target.value)} className="w-full px-3 py-2 bg-[#07111F] border border-[#253D61]/50 rounded-lg text-sm text-slate-300" /></div>
            </div>
            <div><label className="text-xs text-slate-400 mb-2 block">Additional Remarks</label><textarea value={remarks} onChange={event => setRemarks(event.target.value)} rows={3} className="w-full px-3 py-2 bg-[#07111F] border border-[#253D61]/50 rounded-lg text-sm text-slate-200 resize-none" /></div>
            {accountId && !selectedCase && <p className="text-xs text-red-400">Linked account does not exist in the recovery dataset.</p>}
            {accountId && selectedCase && borrowerId && borrowerId !== selectedCase.borrower_id && <p className="text-xs text-red-400">Borrower ID does not belong to this account.</p>}
            {error && <div role="alert" className="p-3 bg-red-400/10 border border-red-400/20 rounded-lg text-xs text-red-400">{error}</div>}
            {submitted && <div className="p-3 bg-teal-400/10 border border-teal-400/20 rounded-lg text-xs text-teal-400">Note or related action saved.</div>}
            <button onClick={handleSubmit} disabled={!statement.trim() || !accountId.trim() || !borrowerId.trim()} className="w-full py-2.5 bg-cyan-400/10 border border-cyan-400/20 rounded-lg text-xs font-semibold text-cyan-400 disabled:opacity-30 flex items-center justify-center gap-2"><Plus size={13} />{editing ? 'Update Note' : 'Save Note'}</button>
          </CardBody>
        </Card>

        <div className="space-y-4">
          <Card>
            <CardHeader><CardTitle>Search and Filters</CardTitle></CardHeader>
            <CardBody>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-2">
                <div className="relative md:col-span-3"><Search size={12} className="absolute left-2.5 top-2.5 text-slate-500" /><input value={search} onChange={event => setSearch(event.target.value)} onBlur={() => { setPage(1); void loadNotes(); }} placeholder="Search statement, account or borrower" className="w-full pl-8 pr-3 py-2 bg-[#07111F] border border-[#253D61]/40 rounded text-xs text-slate-200" /></div>
                <input value={filterAccount} onChange={event => setFilterAccount(event.target.value)} placeholder="Account ID" className="px-2 py-2 bg-[#07111F] border border-[#253D61]/40 rounded text-xs text-slate-300" />
                <input value={filterBorrower} onChange={event => setFilterBorrower(event.target.value)} placeholder="Borrower ID" className="px-2 py-2 bg-[#07111F] border border-[#253D61]/40 rounded text-xs text-slate-300" />
                <select value={filterLanguage} onChange={event => setFilterLanguage(event.target.value)} className="px-2 py-2 bg-[#07111F] border border-[#253D61]/40 rounded text-xs text-slate-300"><option value="">All languages</option>{LANGUAGES.map(item => <option key={item}>{item}</option>)}</select>
                <select value={filterReason} onChange={event => setFilterReason(event.target.value)} className="px-2 py-2 bg-[#07111F] border border-[#253D61]/40 rounded text-xs text-slate-300"><option value="">All reasons</option>{REASONS.map(item => <option key={item}>{item}</option>)}</select>
                <select value={filterPriority} onChange={event => setFilterPriority(event.target.value)} className="px-2 py-2 bg-[#07111F] border border-[#253D61]/40 rounded text-xs text-slate-300"><option value="">All priorities</option>{PRIORITIES.map(item => <option key={item}>{item}</option>)}</select>
                <select value={filterStatus} onChange={event => setFilterStatus(event.target.value)} className="px-2 py-2 bg-[#07111F] border border-[#253D61]/40 rounded text-xs text-slate-300"><option value="">All statuses</option>{['Open', 'In Progress', 'Resolved', 'Archived'].map(item => <option key={item}>{item}</option>)}</select>
                <select value={sort} onChange={event => setSort(event.target.value)} className="px-2 py-2 bg-[#07111F] border border-[#253D61]/40 rounded text-xs text-slate-300"><option value="created_at_desc">Newest</option><option value="created_at_asc">Oldest</option><option value="updated_at">Last updated</option><option value="priority">Priority</option></select>
              </div>
              <button onClick={clearFilters} className="mt-3 text-[10px] text-slate-400">Clear filters</button>
            </CardBody>
          </Card>

          <h2 className="text-sm font-semibold text-slate-300">Recorded Notes</h2>
          {loading ? <LoadingState message="Loading borrower notes..." /> : loadError ? <div role="alert" className="p-4 rounded-lg border border-red-400/20 bg-red-400/5 text-xs text-red-400">{loadError}</div> : filteredNotes.length === 0 ? <div className="p-4 rounded-lg border border-[#253D61]/30 bg-[#101F31] text-xs text-slate-500">No notes match the available filters.</div> : (
            <div className="space-y-3">{filteredNotes.map(note => (
              <Card key={note.note_id}>
                <CardBody className="space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div><button onClick={() => navigate(`/cases/${note.account_id}`)} className="font-mono text-xs text-cyan-400 hover:underline">{note.account_id}</button><span className="mx-2 text-slate-600">•</span><span className="text-xs text-slate-500">{note.borrower_id}</span></div>
                    <div className="flex items-center gap-1.5"><span className="text-[9px] px-2 py-0.5 bg-violet-400/10 border border-violet-400/20 rounded text-violet-400 uppercase">{note.language}</span>{note.priority && <span className="text-[9px] text-slate-400">{note.priority}</span>}{note.status === 'Archived' && <span className="text-[9px] text-amber-400">Archived</span>}{note.transcription_method === 'Simulated Voice' && <SimulatedBadge />}</div>
                  </div>
                  <div className="p-3 bg-[#07111F] rounded-lg border border-[#253D61]/30"><div className="text-[10px] text-slate-500 uppercase mb-1">Original Statement</div><div className="text-sm text-slate-200 leading-relaxed">{note.original_statement}</div></div>
                  {note.translated_statement && <div className="p-3 bg-[#07111F] rounded-lg border border-[#253D61]/30"><div className="text-[10px] text-slate-500 uppercase mb-1">English Translation</div><div className="text-sm text-slate-300">{note.translated_statement}</div></div>}
                  <div className="grid grid-cols-2 md:grid-cols-4 gap-3 text-xs"><div><div className="text-[10px] text-slate-500">Reason</div><div className="text-slate-300">{note.non_payment_reason || 'Other'}</div></div><div><div className="text-[10px] text-slate-500">Promise</div><div className="text-slate-300">{note.promised_payment_date ? String(note.promised_payment_date).slice(0, 10) : 'Not specified'}</div></div><div><div className="text-[10px] text-slate-500">Follow-up</div><div className="text-slate-300">{note.follow_up_date ? String(note.follow_up_date).slice(0, 10) : 'Not specified'}</div></div><div><div className="text-[10px] text-slate-500">Agent</div><div className="text-slate-300">{note.agent_name || note.agent_id || 'Not assigned'}</div></div></div>
                  {note.remarks && <div className="text-xs text-slate-400"><span className="text-slate-600">Remarks:</span> {note.remarks}</div>}
                  <div className="flex flex-wrap gap-2 border-t border-[#253D61]/20 pt-3">
                    <button onClick={() => openTimeline(note)} className="px-2 py-1 text-[10px] border border-[#253D61]/40 rounded text-slate-300 flex items-center gap-1"><Eye size={10} />View Timeline</button>
                    <button onClick={() => editNote(note)} disabled={note.status === 'Archived'} className="px-2 py-1 text-[10px] border border-[#253D61]/40 rounded text-slate-300 flex items-center gap-1 disabled:opacity-30"><Pencil size={10} />Edit</button>
                    {note.status === 'Archived' ? <><button onClick={() => archiveNote(note, true)} className="px-2 py-1 text-[10px] border border-teal-400/20 rounded text-teal-400 flex items-center gap-1"><RotateCcw size={10} />Restore</button><button onClick={() => deleteNote(note)} className="px-2 py-1 text-[10px] border border-red-400/20 rounded text-red-400 flex items-center gap-1"><Trash2 size={10} />Delete</button></> : <button onClick={() => archiveNote(note)} className="px-2 py-1 text-[10px] border border-amber-400/20 rounded text-amber-400 flex items-center gap-1"><Archive size={10} />Archive</button>}
                    <button onClick={() => createFollowUp(note)} className="px-2 py-1 text-[10px] border border-cyan-400/20 rounded text-cyan-400 flex items-center gap-1"><CalendarClock size={10} />Follow-up</button>
                    <button onClick={() => createPromise(note)} className="px-2 py-1 text-[10px] border border-violet-400/20 rounded text-violet-400 flex items-center gap-1"><Handshake size={10} />Promise</button>
                    <button onClick={() => navigate(`/cases/${note.account_id}`)} className="px-2 py-1 text-[10px] border border-[#253D61]/40 rounded text-slate-400 flex items-center gap-1"><ExternalLink size={10} />Case</button>
                  </div>
                  <div className="text-[9px] text-slate-600">{formatDateTime(note.created_at)} • Updated {formatDateTime(note.updated_at || note.created_at)} • {note.transcription_method || 'Manual text'}</div>
                </CardBody>
              </Card>
            ))}</div>
          )}
          {notes.length > pageSize && <div className="flex justify-between text-xs text-slate-500"><button disabled={page === 1} onClick={() => setPage(page - 1)}>Previous</button><span>Page {page}</span><button onClick={() => setPage(page + 1)}>Next</button></div>}
        </div>
      </div>

      {(selectedNote || timeline.length > 0) && (
        <Card>
          <CardHeader><CardTitle>{selectedNote ? `Interaction Timeline — ${selectedNote.borrower_id}` : 'Interaction Timeline'}</CardTitle></CardHeader>
          <CardBody>
            {timeline.length === 0 ? <div className="text-xs text-slate-500 py-4">No persisted timeline events are available for this borrower.</div> : <div className="space-y-3">{timeline.map(event => (
              <div key={event.event_id} className="flex gap-3"><div className="mt-1"><Clock size={13} className="text-cyan-400" /></div><div><div className="text-xs text-slate-200">{event.type}</div><div className="text-[10px] text-slate-500">{formatDateTime(event.timestamp)} • {event.agent}</div><div className="text-xs text-slate-400 mt-1">{event.description}</div></div></div>
            ))}</div>}
          </CardBody>
        </Card>
      )}
    </div>
  );
}
