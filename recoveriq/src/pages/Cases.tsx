import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Search, Eye, ChevronLeft, ChevronRight, Download } from 'lucide-react';
import { Card } from '../components/ui/Card';
import { StatusBadge, RiskBadge } from '../components/ui/StatusBadge';
import { DemoBanner } from '../components/ui/DemoBanner';
import { LoadingState } from '../components/ui/LoadingState';
import { Table, Thead, Tbody, Th, Td, Tr } from '../components/ui/Table';
import { api } from '../services/api';
import { formatCurrency, getDPDBucket } from '../utils/formatters';
import type { RecoveryStatus, RiskCategory } from '../types';
import type { RecoveryCase } from '../types';
import { createCsvFile, downloadBlob, registerCurrentViewExporter } from '../utils/fileExport';

const PAGE_SIZE = 15;

export function Cases() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const [cases, setCases] = useState<RecoveryCase[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [total, setTotal] = useState(0);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>(searchParams.get('status') || '');
  const [riskFilter, setRiskFilter] = useState<string>('');
  const [cityFilter, setCityFilter] = useState<string>('');
  const [page, setPage] = useState(1);
  const [exportMessage, setExportMessage] = useState<string | null>(null);

  useEffect(() => {
    setLoading(true);
    setError(null);
    api.getCaseManagement({
      search: search || undefined,
      recovery_status: statusFilter || undefined,
      risk_level: riskFilter || undefined,
      city: cityFilter || undefined,
      page,
      page_size: PAGE_SIZE,
    }).then((result: unknown) => {
      const paged = result as { items: RecoveryCase[]; total: number };
      setCases(paged.items || []);
      setTotal(paged.total || 0);
    }).catch(err => setError(err instanceof Error ? err.message : 'Unable to load recovery cases'))
      .finally(() => setLoading(false));
  }, [search, statusFilter, riskFilter, cityFilter, page]);

  const cities = useMemo(() => [...new Set(cases.map(c => c.city))].sort(), [cases]);
  const statuses: RecoveryStatus[] = ['Resolved', 'Escalated', 'Partially Recovered', 'Overdue', 'Promise to Pay'];
  const riskCategories: RiskCategory[] = ['Low', 'Medium', 'High', 'Critical'];

  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const paged = cases;

  const clearFilters = () => { setSearch(''); setStatusFilter(''); setRiskFilter(''); setCityFilter(''); setPage(1); };
  const exportCases = useCallback(() => {
    const file = createCsvFile(
      paged as unknown as Array<Record<string, unknown>>,
      'RecoverIQ_Recovery_Cases.csv',
      ['account_id', 'borrower_id', 'loan_amount', 'outstanding_amount', 'emi_amount', 'missed_emi_count', 'days_past_due', 'last_payment_date', 'repayment_history', 'previous_promises', 'broken_promises', 'city', 'state', 'pincode', 'recovery_status', 'recovered_amount', 'assigned_agent_id', 'preferred_contact_channel', 'record_type', 'risk_score', 'risk_category'],
    );
    return file;
  }, [paged]);

  useEffect(() => {
    if (loading || error) return;
    return registerCurrentViewExporter(exportCases);
  }, [error, exportCases, loading]);

  const handleExport = () => {
    try {
      const file = exportCases();
      downloadBlob(file.blob, file.filename);
      setExportMessage(`Exported ${paged.length} visible case${paged.length === 1 ? '' : 's'}.`);
    } catch (exportError) {
      setExportMessage(exportError instanceof Error ? exportError.message : 'Unable to export recovery cases.');
    }
  };

  if (loading) return <LoadingState message="Loading recovery cases..." />;
  if (error) return <div className="p-6 text-sm text-red-400">{error}</div>;

  return (
    <div className="p-6 space-y-5 max-w-[1600px]">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-white font-display">Recovery Cases</h1>
          <p className="text-sm text-slate-500 mt-0.5">{total} accounts</p>
        </div>
        <div className="flex items-center gap-3">
          <DemoBanner />
          <button onClick={handleExport} className="flex items-center gap-1.5 px-3 py-1.5 bg-[#101F31] border border-[#253D61]/50 rounded-lg text-xs text-slate-400 hover:text-slate-200 transition-colors">
            <Download size={12} /> Export
          </button>
        </div>
      </div>
      {exportMessage && <p role="status" className="text-xs text-slate-400">{exportMessage}</p>}

      {/* Filters */}
      <Card className="p-4">
        <div className="flex flex-wrap gap-3">
          <div className="relative flex-1 min-w-[180px]">
            <Search size={13} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" />
            <input
              value={search}
              onChange={e => { setSearch(e.target.value); setPage(1); }}
              placeholder="Search by Account ID, Borrower ID, City..."
              className="w-full pl-8 pr-3 py-2 bg-[#07111F] border border-[#253D61]/50 rounded-lg text-xs text-slate-200 placeholder:text-slate-600 focus:outline-none focus:border-cyan-400/40"
            />
          </div>
          <select value={statusFilter} onChange={e => { setStatusFilter(e.target.value); setPage(1); }}
            className="px-3 py-2 bg-[#07111F] border border-[#253D61]/50 rounded-lg text-xs text-slate-300 focus:outline-none focus:border-cyan-400/40">
            <option value="">All Statuses</option>
            {statuses.map(o => <option key={o} value={o}>{o}</option>)}
          </select>
          <select value={riskFilter} onChange={e => { setRiskFilter(e.target.value); setPage(1); }}
            className="px-3 py-2 bg-[#07111F] border border-[#253D61]/50 rounded-lg text-xs text-slate-300 focus:outline-none focus:border-cyan-400/40">
            <option value="">All Risk Levels</option>
            {riskCategories.map(o => <option key={o} value={o}>{o}</option>)}
          </select>
          <select value={cityFilter} onChange={e => { setCityFilter(e.target.value); setPage(1); }}
            className="px-3 py-2 bg-[#07111F] border border-[#253D61]/50 rounded-lg text-xs text-slate-300 focus:outline-none focus:border-cyan-400/40">
            <option value="">All Cities</option>
            {cities.map(o => <option key={o} value={o}>{o}</option>)}
          </select>
          {(search || statusFilter || riskFilter || cityFilter) && (
            <button onClick={clearFilters} className="px-3 py-2 text-xs text-slate-500 hover:text-slate-300 border border-[#253D61]/30 rounded-lg transition-colors">
              Clear
            </button>
          )}
        </div>
      </Card>

      {/* Table */}
      <Card>
        <Table>
          <Thead>
            <tr>
              <Th>Account ID</Th>
              <Th>Borrower ID</Th>
              <Th>Outstanding</Th>
              <Th>DPD</Th>
              <Th>Missed EMIs</Th>
              <Th>Risk Score</Th>
              <Th>Status</Th>
              <Th>Agent</Th>
              <Th>Channel</Th>
              <Th>City</Th>
              <Th>Actions</Th>
            </tr>
          </Thead>
          <Tbody>
            {paged.map(c => (
              <Tr key={c.account_id} onClick={() => navigate(`/cases/${c.account_id}`)}>
                <Td><span className="font-mono text-xs text-cyan-400">{c.account_id}</span></Td>
                <Td><span className="font-mono text-xs text-slate-400">{c.borrower_id}</span></Td>
                <Td><span className="font-semibold text-white">{formatCurrency(c.outstanding_amount)}</span></Td>
                <Td>
                  <div className="flex flex-col">
                    <span className={`text-xs font-semibold ${c.days_past_due > 90 ? 'text-red-400' : c.days_past_due > 30 ? 'text-amber-400' : 'text-teal-400'}`}>{c.days_past_due}d</span>
                    <span className="text-[9px] text-slate-600">{getDPDBucket(c.days_past_due)}</span>
                  </div>
                </Td>
                <Td><span className="text-amber-400 font-semibold">{c.missed_emi_count}</span></Td>
                <Td>
                  <div className="flex flex-col gap-0.5">
                    <span className="text-xs font-bold text-white">{c.risk_score}</span>
                    <RiskBadge category={c.risk_category || 'Medium'} />
                  </div>
                </Td>
                <Td><StatusBadge status={c.recovery_status} /></Td>
                <Td><span className="text-xs text-slate-400 font-mono">{c.assigned_agent_id}</span></Td>
                <Td><span className="text-xs text-slate-400">{c.preferred_contact_channel}</span></Td>
                <Td><span className="text-xs text-slate-300">{c.city}</span></Td>
                <Td>
                  <button
                    onClick={e => { e.stopPropagation(); navigate(`/cases/${c.account_id}`); }}
                    className="p-1.5 rounded-lg bg-cyan-400/10 text-cyan-400 hover:bg-cyan-400/20 transition-colors"
                  >
                    <Eye size={13} />
                  </button>
                </Td>
              </Tr>
            ))}
          </Tbody>
        </Table>

        {/* Pagination */}
        <div className="flex items-center justify-between px-5 py-3 border-t border-[#253D61]/30">
          <span className="text-xs text-slate-500">Showing {total === 0 ? 0 : ((page-1)*PAGE_SIZE)+1}–{Math.min(page*PAGE_SIZE, total)} of {total}</span>
          <div className="flex items-center gap-2">
            <button disabled={page === 1} onClick={() => setPage(p => p - 1)}
              className="p-1.5 rounded-lg border border-[#253D61]/40 text-slate-400 hover:text-slate-200 disabled:opacity-30 disabled:cursor-not-allowed transition-colors">
              <ChevronLeft size={13} />
            </button>
            <span className="text-xs text-slate-400">{page} / {totalPages}</span>
            <button disabled={page === totalPages || totalPages === 0} onClick={() => setPage(p => p + 1)}
              className="p-1.5 rounded-lg border border-[#253D61]/40 text-slate-400 hover:text-slate-200 disabled:opacity-30 disabled:cursor-not-allowed transition-colors">
              <ChevronRight size={13} />
            </button>
          </div>
        </div>
      </Card>
    </div>
  );
}
