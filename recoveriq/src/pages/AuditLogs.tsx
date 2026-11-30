import { useCallback, useEffect, useState } from 'react';
import { ScrollText, Eye, ChevronLeft, ChevronRight, Search, Download } from 'lucide-react';
import { Card } from '../components/ui/Card';
import { DemoBanner } from '../components/ui/DemoBanner';
import { Table, Thead, Tbody, Th, Td, Tr } from '../components/ui/Table';
import { formatDateTime } from '../utils/formatters';
import { api } from '../services/api';
import { LoadingState } from '../components/ui/LoadingState';
import { createTabularExport, downloadBlob, registerCurrentViewExporter, type TabularExportFormat } from '../utils/fileExport';
import type { AuditLog } from '../types';

const PAGE_SIZE = 10;

export function AuditLogs() {
  const [roleFilter, setRoleFilter] = useState('');
  const [actionFilter, setActionFilter] = useState('');
  const [entityFilter, setEntityFilter] = useState('');
  const [entityIdFilter, setEntityIdFilter] = useState('');
  const [searchFilter, setSearchFilter] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [exportFormat, setExportFormat] = useState<TabularExportFormat>('csv');
  const [logs, setLogs] = useState<AuditLog[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [exportMessage, setExportMessage] = useState<string | null>(null);
  const [retryToken, setRetryToken] = useState(0);
  const [selected, setSelected] = useState<AuditLog | null>(null);
  const [page, setPage] = useState(1);

  useEffect(() => {
    let active = true;
    api.getAuditLogs({
      page,
      page_size: PAGE_SIZE,
      actor_role: roleFilter,
      action: actionFilter,
      entity: entityFilter,
      entity_id: entityIdFilter,
      search: searchFilter,
      date_from: dateFrom,
      date_to: dateTo,
    })
      .then(result => {
        if (!active) return;
        setError(null);
        setLogs(result.items || []);
        setTotal(result.total || 0);
      })
      .catch(error => { if (active) setError(error instanceof Error ? error.message : 'Unable to load audit logs'); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [actionFilter, dateFrom, dateTo, entityFilter, entityIdFilter, page, retryToken, roleFilter, searchFilter]);

  const roles = ['Executive', 'Level-1 Manager', 'Level-2 Manager', 'Field Agent', 'Demo Administrator', 'Demo', 'System', 'Unknown'];
  const exportLogs = useCallback(async () => {
    const params = {
      page: 1, page_size: 100, actor_role: roleFilter, action: actionFilter,
      entity: entityFilter, entity_id: entityIdFilter, search: searchFilter,
      date_from: dateFrom, date_to: dateTo,
    };
    const firstPage = await api.getAuditLogs(params);
    const allLogs = [...firstPage.items];
    const pageCount = Math.ceil(firstPage.total / 100);
    for (let currentPage = 2; currentPage <= pageCount; currentPage += 1) {
      const next = await api.getAuditLogs({ ...params, page: currentPage });
      allLogs.push(...next.items);
    }
    const records = allLogs.map(log => ({
      audit_id: log.audit_id || log.log_id || '',
      timestamp: log.timestamp,
      actor_id: log.actor_id || log.actor?.user_id || log.user || '',
      actor_role: log.actor_role || log.actor?.role || log.role || '',
      action: log.action,
      entity: log.entity,
      entity_id: log.entity_id,
      change_summary: log.change_summary || log.description || '',
      correlation_id: log.correlation_id || '',
    }));
    return createTabularExport(records, 'RecoverIQ_Audit_Logs', exportFormat, [
      'audit_id', 'timestamp', 'actor_id', 'actor_role', 'action', 'entity', 'entity_id', 'change_summary', 'correlation_id',
    ], 'RecoverIQ Audit Logs');
  }, [actionFilter, dateFrom, dateTo, entityFilter, entityIdFilter, exportFormat, roleFilter, searchFilter]);

  useEffect(() => {
    if (loading || error) return;
    return registerCurrentViewExporter(exportLogs);
  }, [error, exportLogs, loading]);

  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const paged = logs;

  const statusColor = { Success: 'text-teal-400 border-teal-400/20 bg-teal-400/10', Failed: 'text-red-400 border-red-400/20 bg-red-400/10', Warning: 'text-amber-400 border-amber-400/20 bg-amber-400/10' };

  if (loading) return <LoadingState message="Loading audit logs..." />;
  if (error) return (
    <div className="p-6 text-sm text-red-400">
      {error}
      <button onClick={() => { setLoading(true); setRetryToken(current => current + 1); }}
        className="ml-3 text-cyan-400 underline">Retry</button>
    </div>
  );

  return (
    <div className="p-6 space-y-6 max-w-[1600px]">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <ScrollText size={18} className="text-cyan-400" />
            <h1 className="text-xl font-bold text-white font-display">Audit Logs</h1>
          </div>
          <p className="text-sm text-slate-500 mt-0.5">Append-only activity records with server-side filters and searchable details</p>
        </div>
        <div className="flex items-center gap-2">
          <select value={exportFormat} onChange={event => setExportFormat(event.target.value as TabularExportFormat)}
            className="px-2.5 py-1.5 bg-[#101F31] border border-[#253D61]/50 rounded-lg text-xs text-slate-300">
            <option value="csv">CSV</option><option value="xlsx">Excel</option><option value="pdf">PDF</option>
          </select>
          <button onClick={async () => {
            setExportMessage(null);
            try {
              const file = await exportLogs();
              downloadBlob(file.blob, file.filename);
              setExportMessage(`Exported ${total} filtered audit events.`);
            } catch (exportError) {
              setExportMessage(exportError instanceof Error ? exportError.message : 'Unable to export audit logs.');
            }
          }} className="flex items-center gap-1.5 px-3 py-1.5 bg-[#101F31] border border-[#253D61]/50 rounded-lg text-xs text-slate-300">
            <Download size={12} />Export
          </button>
          <DemoBanner />
        </div>
      </div>
      {exportMessage && <p role="status" className="text-xs text-slate-400">{exportMessage}</p>}

      <div className="p-3 bg-amber-400/5 border border-amber-400/15 rounded-lg">
        <p className="text-xs text-amber-400/80">Audit records reflect persisted system actions and locally saved demo operations. The source recovery dataset itself contains no historical audit trail.</p>
      </div>

      <div className="flex flex-wrap gap-3">
        <div className="relative min-w-[220px]">
          <Search size={12} className="absolute left-2.5 top-2.5 text-slate-500" />
          <input value={searchFilter} onChange={e => { setSearchFilter(e.target.value); setPage(1); }} placeholder="Search audit activity"
            className="w-full pl-8 pr-3 py-2 bg-[#101F31] border border-[#253D61]/50 rounded-lg text-xs text-slate-300" />
        </div>
        <select value={roleFilter} onChange={e => { setRoleFilter(e.target.value); setPage(1); }}
          className="px-3 py-2 bg-[#101F31] border border-[#253D61]/50 rounded-lg text-xs text-slate-300 focus:outline-none">
          <option value="">All Roles</option>
          {roles.map(r => <option key={r} value={r}>{r}</option>)}
        </select>
        <input value={actionFilter} onChange={e => { setActionFilter(e.target.value); setPage(1); }} placeholder="Action"
          className="px-3 py-2 bg-[#101F31] border border-[#253D61]/50 rounded-lg text-xs text-slate-300" />
        <input value={entityFilter} onChange={e => { setEntityFilter(e.target.value); setPage(1); }} placeholder="Entity"
          className="px-3 py-2 bg-[#101F31] border border-[#253D61]/50 rounded-lg text-xs text-slate-300" />
        <input value={entityIdFilter} onChange={e => { setEntityIdFilter(e.target.value); setPage(1); }} placeholder="Entity ID"
          className="px-3 py-2 bg-[#101F31] border border-[#253D61]/50 rounded-lg text-xs text-slate-300" />
        <input type="date" aria-label="Audit date from" value={dateFrom} onChange={e => { setDateFrom(e.target.value); setPage(1); }}
          className="px-3 py-2 bg-[#101F31] border border-[#253D61]/50 rounded-lg text-xs text-slate-300" />
        <input type="date" aria-label="Audit date to" value={dateTo} onChange={e => { setDateTo(e.target.value); setPage(1); }}
          className="px-3 py-2 bg-[#101F31] border border-[#253D61]/50 rounded-lg text-xs text-slate-300" />
        {(roleFilter || actionFilter || entityFilter || entityIdFilter || searchFilter || dateFrom || dateTo) && (
          <button onClick={() => { setRoleFilter(''); setActionFilter(''); setEntityFilter(''); setEntityIdFilter(''); setSearchFilter(''); setDateFrom(''); setDateTo(''); setPage(1); }}
            className="px-3 py-2 text-xs text-slate-500 hover:text-slate-300 border border-[#253D61]/30 rounded-lg">Clear</button>
        )}
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
        <Card className="xl:col-span-2">
          <Table>
            <Thead>
              <tr>
                <Th>Timestamp</Th>
                <Th>User</Th>
                <Th>Role</Th>
                <Th>Action</Th>
                <Th>Entity</Th>
                <Th>Status</Th>
                <Th>Detail</Th>
              </tr>
            </Thead>
            <Tbody>
              {paged.length === 0 ? (
                <Tr><Td colSpan={7}><span className="block py-6 text-center text-xs text-slate-500">No persisted audit events match the active filters.</span></Td></Tr>
              ) : paged.map(log => (
                <Tr key={log.log_id || log.audit_id || `${log.timestamp}-${log.entity_id}`} onClick={() => setSelected(log)}>
                  <Td><span className="text-[10px] text-slate-500 font-mono">{formatDateTime(log.timestamp || '')}</span></Td>
                  <Td><span className="text-xs text-slate-200">{log.actor_id || log.actor?.user_id || log.user || 'N/A'}</span></Td>
                  <Td><span className="text-[10px] text-slate-400">{log.actor_role || log.actor?.role || log.role || 'N/A'}</span></Td>
                  <Td><span className="text-xs font-medium text-cyan-400">{log.action}</span></Td>
                  <Td>
                    <div>
                      <div className="text-xs text-slate-300">{log.entity}</div>
                      <div className="text-[9px] font-mono text-slate-600">{log.entity_id}</div>
                    </div>
                  </Td>
                  <Td>
                    <span className={`text-[9px] font-bold uppercase px-1.5 py-0.5 rounded border ${statusColor[log.status || 'Success']}`}>
                      {log.status || 'Success'}
                    </span>
                  </Td>
                  <Td>
                    <button onClick={() => setSelected(log)} className="p-1.5 rounded-lg bg-cyan-400/10 text-cyan-400 hover:bg-cyan-400/20">
                      <Eye size={12} />
                    </button>
                  </Td>
                </Tr>
              ))}
            </Tbody>
          </Table>
          <div className="flex items-center justify-between px-5 py-3 border-t border-[#253D61]/30">
            <span className="text-xs text-slate-500">Showing {total ? ((page-1)*PAGE_SIZE)+1 : 0}–{Math.min(page*PAGE_SIZE, total)} of {total}</span>
            <div className="flex items-center gap-2">
              <button disabled={page === 1} onClick={() => setPage(p => p - 1)} className="p-1.5 rounded-lg border border-[#253D61]/40 text-slate-400 hover:text-slate-200 disabled:opacity-30"><ChevronLeft size={13} /></button>
              <span className="text-xs text-slate-400">{page} / {totalPages}</span>
              <button disabled={page === totalPages} onClick={() => setPage(p => p + 1)} className="p-1.5 rounded-lg border border-[#253D61]/40 text-slate-400 hover:text-slate-200 disabled:opacity-30"><ChevronRight size={13} /></button>
            </div>
          </div>
        </Card>

        {/* Activity Detail */}
        <Card>
          <div className="p-5 border-b border-[#253D61]/40">
            <h3 className="text-sm font-semibold text-slate-200">Activity Detail</h3>
          </div>
          <div className="p-5">
            {selected ? (
              <div className="space-y-3">
                <div className={`inline-flex items-center text-[9px] font-bold uppercase px-2 py-1 rounded border ${statusColor[selected.status || 'Success']}`}>
                  {selected.status || 'Success'}
                </div>
                {[
                  { label: 'Log ID', value: selected.log_id || selected.audit_id || 'N/A' },
                  { label: 'Timestamp', value: formatDateTime(selected.timestamp || '') },
                  { label: 'User', value: selected.actor_id || selected.actor?.user_id || selected.user || 'N/A' },
                  { label: 'Role', value: selected.actor_role || selected.actor?.role || selected.role || 'N/A' },
                  { label: 'Action', value: selected.action },
                  { label: 'Entity', value: selected.entity },
                  { label: 'Entity ID', value: selected.entity_id },
                  { label: 'Correlation ID', value: selected.correlation_id || 'N/A' },
                ].map(({ label, value }) => (
                  <div key={label}>
                    <div className="text-[9px] text-slate-500 uppercase tracking-wide">{label}</div>
                    <div className="text-xs text-slate-200 font-mono">{value}</div>
                  </div>
                ))}
                <div>
                  <div className="text-[9px] text-slate-500 uppercase tracking-wide mb-1">Description</div>
                  <pre className="text-xs text-slate-300 p-2 bg-[#07111F] rounded leading-relaxed whitespace-pre-wrap break-words">{selected.description || JSON.stringify(selected.change_summary || {}, null, 2)}</pre>
                </div>
              </div>
            ) : (
              <div className="text-center py-8">
                <ScrollText size={32} className="text-slate-700 mx-auto mb-3" />
                <div className="text-sm text-slate-500">Select a log entry to view details</div>
              </div>
            )}
          </div>
        </Card>
      </div>
    </div>
  );
}
