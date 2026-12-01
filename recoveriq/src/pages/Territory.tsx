import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { CircleMarker, MapContainer, Popup, TileLayer, useMap } from 'react-leaflet';
import 'leaflet/dist/leaflet.css';
import { MapPin, Info, Download, ExternalLink, X, Plus, Minus, RotateCcw } from 'lucide-react';
import type { LatLngExpression } from 'leaflet';
import { Card } from '../components/ui/Card';
import { DemoBanner } from '../components/ui/DemoBanner';
import { LoadingState } from '../components/ui/LoadingState';
import { StatusBadge, RiskBadge } from '../components/ui/StatusBadge';
import { useAgents } from '../hooks/useAgents';
import { useRecoveryCases } from '../hooks/useRecoveryCases';
import { formatCurrency } from '../utils/formatters';
import type { RecoveryCase } from '../types';
import { createCsvFile, createTabularExport, downloadBlob, registerCurrentViewExporter, type TabularExportFormat } from '../utils/fileExport';

const STATUS_COLORS: Record<string, string> = {
  Resolved: '#32D6A0',
  'Partially Recovered': '#42D9FF',
  'Promise to Pay': '#8C72FF',
  Overdue: '#F59E0B',
  Escalated: '#EF4444',
};

const CITY_CENTROIDS: Readonly<Record<string, [number, number]>> = {
  Ahmedabad: [23.0225, 72.5714],
  Bengaluru: [12.9716, 77.5946],
  Bhopal: [23.2599, 77.4126],
  Chennai: [13.0827, 80.2707],
  Coimbatore: [11.0168, 76.9558],
  Delhi: [28.6139, 77.209],
  Hyderabad: [17.385, 78.4867],
  Indore: [22.7196, 75.8577],
  Jaipur: [26.9124, 75.7873],
  Kolkata: [22.5726, 88.3639],
  Lucknow: [26.8467, 80.9462],
  Mumbai: [19.076, 72.8777],
  Mysuru: [12.2958, 76.6394],
  Nagpur: [21.1458, 79.0882],
  Nashik: [19.9975, 73.7898],
  Pune: [18.5204, 73.8567],
  Surat: [21.1702, 72.8311],
  Thane: [19.2183, 72.9781],
  Udaipur: [24.5854, 73.7125],
  Vadodara: [22.3072, 73.1812],
};
const DEFAULT_MAP_CENTER: LatLngExpression = [21.5, 78.9];

type CitySummary = {
  city: string;
  state: string;
  cases: RecoveryCase[];
  count: number;
  outstanding: number;
  recovered: number;
  loanAmount: number;
  resolved: number;
  pending: number;
  overdue: number;
  escalated: number;
  promises: number;
  highRisk: number;
  agents: string[];
  recoveryRate: number;
};

function MapFocus({ center, zoom }: { center: LatLngExpression; zoom: number }) {
  const map = useMap();
  useEffect(() => {
    map.setView(center, zoom);
  }, [center, map, zoom]);
  return null;
}

function MapActions() {
  const map = useMap();
  return (
    <div style={{ position: 'absolute', top: 12, right: 12, zIndex: 1000 }} className="flex gap-1">
      <button aria-label="Zoom in" onClick={() => map.zoomIn()} className="rounded border border-[#253D61]/50 bg-[#101F31]/95 p-2 text-slate-200 hover:text-cyan-300"><Plus size={14} /></button>
      <button aria-label="Zoom out" onClick={() => map.zoomOut()} className="rounded border border-[#253D61]/50 bg-[#101F31]/95 p-2 text-slate-200 hover:text-cyan-300"><Minus size={14} /></button>
      <button aria-label="Reset map" onClick={() => map.setView(DEFAULT_MAP_CENTER, 5)} className="rounded border border-[#253D61]/50 bg-[#101F31]/95 p-2 text-slate-200 hover:text-cyan-300"><RotateCcw size={14} /></button>
    </div>
  );
}

function priorityFor(record: RecoveryCase): string {
  if (record.recovery_status === 'Escalated' || record.risk_category === 'Critical') return 'High';
  if (record.recovery_status === 'Overdue' || record.risk_category === 'High') return 'Medium';
  return 'Low';
}

export function Territory() {
  const navigate = useNavigate();
  const { cases, loading: casesLoading } = useRecoveryCases();
  const { agents, loading: agentsLoading } = useAgents();
  const [cityFilter, setCityFilter] = useState('');
  const [stateFilter, setStateFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [riskFilter, setRiskFilter] = useState('');
  const [agentFilter, setAgentFilter] = useState('');
  const [priorityFilter, setPriorityFilter] = useState('');
  const [assignmentFilter, setAssignmentFilter] = useState('');
  const [amountFilter, setAmountFilter] = useState('');
  const [dpdFilter, setDpdFilter] = useState('');
  const [selectedCity, setSelectedCity] = useState('');
  const [exportFormat, setExportFormat] = useState<TabularExportFormat>('csv');
  const [exportMessage, setExportMessage] = useState<string | null>(null);

  const cities = useMemo(() => [...new Set(cases.map(record => record.city))].sort(), [cases]);
  const states = useMemo(() => [...new Set(cases.map(record => record.state))].sort(), [cases]);
  const statuses = ['Resolved', 'Escalated', 'Partially Recovered', 'Overdue', 'Promise to Pay'];
  const hasFilters = Boolean(cityFilter || stateFilter || statusFilter || riskFilter || agentFilter || priorityFilter || assignmentFilter || amountFilter || dpdFilter);

  const filteredCases = useMemo(() =>
    cases.filter(record => {
      if (cityFilter && record.city !== cityFilter) return false;
      if (stateFilter && record.state !== stateFilter) return false;
      if (statusFilter && record.recovery_status !== statusFilter) return false;
      if (riskFilter && record.risk_category !== riskFilter) return false;
      if (agentFilter && record.assigned_agent_id !== agentFilter) return false;
      if (priorityFilter && priorityFor(record) !== priorityFilter) return false;
      if (assignmentFilter === 'assigned' && !record.assigned_agent_id) return false;
      if (assignmentFilter === 'unassigned' && record.assigned_agent_id) return false;
      if (amountFilter === 'under-50000' && record.outstanding_amount >= 50000) return false;
      if (amountFilter === '50000-150000' && (record.outstanding_amount < 50000 || record.outstanding_amount >= 150000)) return false;
      if (amountFilter === '150000-plus' && record.outstanding_amount < 150000) return false;
      if (dpdFilter === '0-30' && record.days_past_due > 30) return false;
      if (dpdFilter === '31-90' && (record.days_past_due <= 30 || record.days_past_due > 90)) return false;
      if (dpdFilter === '91-plus' && record.days_past_due <= 90) return false;
      return true;
    }),
    [agentFilter, amountFilter, assignmentFilter, cases, cityFilter, dpdFilter, priorityFilter, riskFilter, stateFilter, statusFilter]
  );

  const cityStats = useMemo<CitySummary[]>(() => {
    const groups = new Map<string, RecoveryCase[]>();
    filteredCases.forEach(record => {
      const current = groups.get(record.city) || [];
      current.push(record);
      groups.set(record.city, current);
    });
    return [...groups].map(([city, records]) => {
      const loanAmount = records.reduce((sum, record) => sum + record.loan_amount, 0);
      const recovered = records.reduce((sum, record) => sum + record.recovered_amount, 0);
      return {
        city,
        state: records[0]?.state || '',
        cases: records,
        count: records.length,
        outstanding: records.reduce((sum, record) => sum + record.outstanding_amount, 0),
        recovered,
        loanAmount,
        resolved: records.filter(record => record.recovery_status === 'Resolved').length,
        pending: records.filter(record => record.recovery_status !== 'Resolved').length,
        overdue: records.filter(record => record.recovery_status === 'Overdue').length,
        escalated: records.filter(record => record.recovery_status === 'Escalated').length,
        promises: records.filter(record => record.recovery_status === 'Promise to Pay').length,
        highRisk: records.filter(record => record.risk_category === 'High' || record.risk_category === 'Critical').length,
        agents: [...new Set(records.map(record => record.assigned_agent_id).filter(Boolean))].sort(),
        recoveryRate: loanAmount > 0 ? (recovered / loanAmount) * 100 : 0,
      };
    }).sort((a, b) => b.count - a.count || a.city.localeCompare(b.city));
  }, [filteredCases]);

  const selectedSummary = cityStats.find(summary => summary.city === selectedCity);
  const mapCenter = selectedSummary && CITY_CENTROIDS[selectedSummary.city]
    ? CITY_CENTROIDS[selectedSummary.city]
    : DEFAULT_MAP_CENTER;
  const mapZoom = selectedSummary && CITY_CENTROIDS[selectedSummary.city] ? 8 : 5;
  const maxCases = Math.max(1, ...cityStats.map(summary => summary.count));
  const agentLabel = (agentId: string) => {
    const agent = agents.find(item => item.agent_id === agentId);
    return agent?.name ? `${agent.name} (${agentId})` : agentId;
  };

  const exportRows = useMemo(() =>
    filteredCases.map(record => {
      const city = cityStats.find(summary => summary.city === record.city);
      return {
        account_id: record.account_id,
        borrower_id: record.borrower_id,
        city: record.city,
        state: record.state,
        city_case_count: city?.count ?? 0,
        city_outstanding_amount: city?.outstanding ?? 0,
        city_recovered_amount: city?.recovered ?? 0,
        city_recovery_rate_pct: city?.recoveryRate ?? 0,
        city_resolved_cases: city?.resolved ?? 0,
        city_pending_cases: city?.pending ?? 0,
        city_high_risk_cases: city?.highRisk ?? 0,
        city_assigned_agents: city?.agents.join('; ') || '',
        outstanding_amount: record.outstanding_amount,
        recovered_amount: record.recovered_amount,
        recovery_status: record.recovery_status,
        risk_category: record.risk_category || 'N/A',
        assigned_agent_id: record.assigned_agent_id || '',
        days_past_due: record.days_past_due,
      };
    }), [cityStats, filteredCases]);
  const exportTerritory = useCallback(() => createCsvFile(
      exportRows,
      'RecoverIQ_Territory_Distribution.csv',
      ['account_id', 'borrower_id', 'city', 'state', 'city_case_count', 'city_outstanding_amount', 'city_recovered_amount', 'city_recovery_rate_pct', 'city_resolved_cases', 'city_pending_cases', 'city_high_risk_cases', 'city_assigned_agents', 'outstanding_amount', 'recovered_amount', 'recovery_status', 'risk_category', 'assigned_agent_id', 'days_past_due'],
    ), [exportRows]);

  const handleExport = async () => {
    setExportMessage(null);
    try {
      const file = await createTabularExport(
        exportRows,
        'RecoverIQ_Territory_Distribution',
        exportFormat,
        ['account_id', 'borrower_id', 'city', 'state', 'city_case_count', 'city_outstanding_amount', 'city_recovered_amount', 'recovery_status', 'risk_category', 'assigned_agent_id'],
      );
      downloadBlob(file.blob, file.filename);
      setExportMessage(`Downloaded ${file.filename}`);
    } catch (error) {
      setExportMessage(error instanceof Error ? error.message : 'Unable to export territory data.');
    }
  };

  useEffect(() => {
    if (casesLoading) return;
    return registerCurrentViewExporter(exportTerritory);
  }, [casesLoading, exportTerritory]);

  const clearFilters = () => {
    setCityFilter('');
    setStateFilter('');
    setStatusFilter('');
    setRiskFilter('');
    setAgentFilter('');
    setPriorityFilter('');
    setAssignmentFilter('');
    setAmountFilter('');
    setDpdFilter('');
    setSelectedCity('');
  };

  const selectCity = (city: string) => {
    const nextCity = city === selectedCity ? '' : city;
    setSelectedCity(nextCity);
    setCityFilter(nextCity);
  };

  if (casesLoading || agentsLoading) return <LoadingState message="Loading territory map..." />;

  return (
    <div className="p-6 space-y-6 max-w-[1600px]">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <MapPin size={18} className="text-cyan-400" />
            <h1 className="text-xl font-bold text-white font-display">Territory Intelligence</h1>
          </div>
          <p className="text-sm text-slate-500 mt-0.5">City-level recovery distribution — approximate city coordinates</p>
        </div>
        <div className="flex items-center gap-2">
          <select aria-label="Territory export format" value={exportFormat} onChange={event => setExportFormat(event.target.value as TabularExportFormat)}
            className="rounded-lg border border-[#253D61]/50 bg-[#101F31] px-2 py-1.5 text-xs text-slate-400">
            <option value="csv">CSV</option><option value="xlsx">Excel (.xlsx)</option><option value="pdf">PDF</option>
          </select>
          <button onClick={() => void handleExport()} className="inline-flex items-center gap-1.5 rounded-lg border border-[#253D61]/50 bg-[#101F31] px-3 py-1.5 text-xs text-slate-400 hover:text-slate-200">
            <Download size={12} /> Export
          </button>
          <DemoBanner />
        </div>
      </div>

      <div className="flex items-start gap-2 rounded-lg border border-amber-400/15 bg-amber-400/5 p-3">
        <Info size={14} className="mt-0.5 shrink-0 text-amber-400" />
        <p className="text-xs text-slate-400">
          Markers show approximate city-centroid locations based on city/state fields, not verified borrower addresses. Case counts and metrics use the recovery records; no borrower, agent or field-visit GPS coordinates are available.
        </p>
      </div>

      <div className="flex flex-wrap gap-3">
        <select value={cityFilter} onChange={event => { setCityFilter(event.target.value); setSelectedCity(event.target.value); }}
          className="rounded-lg border border-[#253D61]/50 bg-[#101F31] px-3 py-2 text-xs text-slate-300 focus:outline-none focus:border-cyan-400/40">
          <option value="">All Cities</option>{cities.map(city => <option key={city} value={city}>{city}</option>)}
        </select>
        <select value={stateFilter} onChange={event => setStateFilter(event.target.value)}
          className="rounded-lg border border-[#253D61]/50 bg-[#101F31] px-3 py-2 text-xs text-slate-300 focus:outline-none focus:border-cyan-400/40">
          <option value="">All States</option>{states.map(state => <option key={state} value={state}>{state}</option>)}
        </select>
        <select value={statusFilter} onChange={event => setStatusFilter(event.target.value)}
          className="rounded-lg border border-[#253D61]/50 bg-[#101F31] px-3 py-2 text-xs text-slate-300 focus:outline-none focus:border-cyan-400/40">
          <option value="">All Statuses</option>{statuses.map(status => <option key={status} value={status}>{status}</option>)}
        </select>
        <select value={riskFilter} onChange={event => setRiskFilter(event.target.value)}
          className="rounded-lg border border-[#253D61]/50 bg-[#101F31] px-3 py-2 text-xs text-slate-300 focus:outline-none">
          <option value="">All Risk Levels</option>{['Low', 'Medium', 'High', 'Critical'].map(risk => <option key={risk} value={risk}>{risk}</option>)}
        </select>
        <select value={priorityFilter} onChange={event => setPriorityFilter(event.target.value)}
          className="rounded-lg border border-[#253D61]/50 bg-[#101F31] px-3 py-2 text-xs text-slate-300 focus:outline-none">
          <option value="">All Priorities</option>{['High', 'Medium', 'Low'].map(priority => <option key={priority} value={priority}>{priority} Priority</option>)}
        </select>
        <select value={agentFilter} onChange={event => setAgentFilter(event.target.value)}
          className="rounded-lg border border-[#253D61]/50 bg-[#101F31] px-3 py-2 text-xs text-slate-300 focus:outline-none">
          <option value="">All Agents</option>{agents.map(agent => <option key={agent.agent_id} value={agent.agent_id}>{agent.name || agent.agent_id}</option>)}
        </select>
        <select value={assignmentFilter} onChange={event => setAssignmentFilter(event.target.value)}
          className="rounded-lg border border-[#253D61]/50 bg-[#101F31] px-3 py-2 text-xs text-slate-300 focus:outline-none">
          <option value="">All Assignments</option><option value="assigned">Assigned</option><option value="unassigned">Unassigned</option>
        </select>
        <select value={amountFilter} onChange={event => setAmountFilter(event.target.value)}
          className="rounded-lg border border-[#253D61]/50 bg-[#101F31] px-3 py-2 text-xs text-slate-300 focus:outline-none">
          <option value="">All Outstanding</option><option value="under-50000">Under ₹50k</option><option value="50000-150000">₹50k–₹150k</option><option value="150000-plus">₹150k+</option>
        </select>
        <select value={dpdFilter} onChange={event => setDpdFilter(event.target.value)}
          className="rounded-lg border border-[#253D61]/50 bg-[#101F31] px-3 py-2 text-xs text-slate-300 focus:outline-none">
          <option value="">All DPD</option><option value="0-30">0–30 days</option><option value="31-90">31–90 days</option><option value="91-plus">91+ days</option>
        </select>
        {hasFilters && <button onClick={clearFilters} className="inline-flex items-center gap-1 rounded-lg border border-[#253D61]/30 px-3 py-2 text-xs text-slate-400 hover:text-slate-200"><X size={12} /> Clear Filters</button>}
        {exportMessage && <span role="status" className="self-center text-xs text-slate-400">{exportMessage}</span>}
        <span className="self-center text-xs text-slate-500">{filteredCases.length} cases · {cityStats.length} cities</span>
        <div className="flex flex-wrap items-center gap-3 sm:ml-auto">
          {Object.entries(STATUS_COLORS).map(([status, color]) => (
            <div key={status} className="flex items-center gap-1.5"><div className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: color }} /><span className="text-[9px] uppercase tracking-wide text-slate-500">{status}</span></div>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-4 gap-6">
        <div className="xl:col-span-3">
          <Card className="overflow-hidden">
            <div className="relative">
              <MapContainer center={DEFAULT_MAP_CENTER} zoom={5} minZoom={4} maxZoom={13} scrollWheelZoom className="h-[480px] w-full bg-[#07111F]" zoomControl>
                <TileLayer
                  attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
                  url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
                />
                <MapFocus center={mapCenter} zoom={mapZoom} />
                <MapActions />
                {cityStats.map(summary => {
                  const coordinates = CITY_CENTROIDS[summary.city];
                  if (!coordinates) return null;
                  const dominantStatus = [...summary.cases].sort((a, b) =>
                    (summary.cases.filter(item => item.recovery_status === b.recovery_status).length) -
                    (summary.cases.filter(item => item.recovery_status === a.recovery_status).length)
                  )[0]?.recovery_status || 'Resolved';
                  const radius = 7 + Math.round((summary.count / maxCases) * 10);
                  return (
                    <CircleMarker key={summary.city} center={coordinates} radius={radius}
                      pathOptions={{
                        color: selectedCity === summary.city ? '#FFFFFF' : STATUS_COLORS[dominantStatus],
                        fillColor: STATUS_COLORS[dominantStatus],
                        fillOpacity: selectedCity === summary.city ? 0.95 : 0.72,
                        weight: selectedCity === summary.city ? 3 : 1,
                      }}
                      eventHandlers={{ click: () => selectCity(summary.city) }}>
                      <Popup>
                        <div className="min-w-[210px] space-y-1 text-xs">
                          <strong>{summary.city}, {summary.state}</strong>
                          <div>{summary.count} cases · {summary.agents.length} assigned agents</div>
                          <div>Outstanding: {formatCurrency(summary.outstanding)}</div>
                          <div>Recovered: {formatCurrency(summary.recovered)}</div>
                          <div>Resolved {summary.resolved} · Pending {summary.pending}</div>
                          <div>Overdue {summary.overdue} · Escalated {summary.escalated} · Promise-to-Pay {summary.promises}</div>
                          <div>Assigned agents: {summary.agents.map(agentLabel).join(', ') || 'N/A'}</div>
                          <button onClick={() => selectCity(summary.city)} className="mt-1 text-cyan-700 underline">Select this city</button>
                        </div>
                      </Popup>
                    </CircleMarker>
                  );
                })}
              </MapContainer>
              {cityStats.some(summary => !CITY_CENTROIDS[summary.city]) && (
                <div className="absolute bottom-2 left-2 z-[500] rounded bg-[#07111F]/90 px-2 py-1 text-[10px] text-amber-300">
                  Some filtered cities have no configured centroid and are listed in City Distribution.
                </div>
              )}
            </div>
          </Card>
          <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div className="rounded-lg border border-[#253D61]/30 bg-[#101F31] p-3"><span className="text-[10px] text-slate-500">Outstanding</span><div className="mt-1 text-sm font-semibold text-white">{formatCurrency(filteredCases.reduce((sum, record) => sum + record.outstanding_amount, 0))}</div></div>
            <div className="rounded-lg border border-[#253D61]/30 bg-[#101F31] p-3"><span className="text-[10px] text-slate-500">Recovered (dataset field)</span><div className="mt-1 text-sm font-semibold text-teal-300">{formatCurrency(filteredCases.reduce((sum, record) => sum + record.recovered_amount, 0))}</div></div>
            <div className="rounded-lg border border-[#253D61]/30 bg-[#101F31] p-3"><span className="text-[10px] text-slate-500">High/Critical Risk</span><div className="mt-1 text-sm font-semibold text-amber-300">{filteredCases.filter(record => record.risk_category === 'High' || record.risk_category === 'Critical').length}</div></div>
            <div className="rounded-lg border border-[#253D61]/30 bg-[#101F31] p-3"><span className="text-[10px] text-slate-500">Resolved / Pending</span><div className="mt-1 text-sm font-semibold text-white">{filteredCases.filter(record => record.recovery_status === 'Resolved').length} / {filteredCases.filter(record => record.recovery_status !== 'Resolved').length}</div></div>
          </div>
        </div>

        <div className="space-y-3">
          <h3 className="text-sm font-semibold text-slate-300">City Distribution</h3>
          <div className="space-y-2 max-h-[480px] overflow-y-auto pr-1">
            {cityStats.map(summary => (
              <button type="button" key={summary.city} aria-pressed={selectedCity === summary.city}
                className={`block w-full rounded-lg border p-3 text-left transition-colors ${
                  selectedCity === summary.city ? 'border-cyan-400/40 bg-[#15263A]' : 'border-[#253D61]/40 bg-[#101F31] hover:border-[#253D61]/70'
                }`}
                onClick={() => selectCity(summary.city)}>
                <div className="mb-1 flex items-center justify-between">
                  <span className="text-xs font-medium text-slate-200">{summary.city}</span>
                  <span className="text-xs font-bold text-white">{summary.count} cases</span>
                </div>
                <div className="mb-1 h-1 overflow-hidden rounded-full bg-[#07111F]">
                  <div className="h-full rounded-full bg-cyan-400" style={{ width: `${(summary.count / maxCases) * 100}%` }} />
                </div>
                <div className="flex justify-between text-[9px] text-slate-500">
                  <span>O/S {formatCurrency(summary.outstanding)}</span><span>Rec {formatCurrency(summary.recovered)}</span>
                </div>
                <div className="mt-1 flex flex-wrap justify-between gap-1 text-[9px] text-slate-500">
                  <span>{summary.state}</span><span>Recovery {summary.recoveryRate.toFixed(1)}%</span>
                  <span>Resolved {summary.resolved}</span><span>Pending {summary.pending}</span>
                  <span>High risk {summary.highRisk}</span><span>Agents {summary.agents.length ? summary.agents.map(agentLabel).join(', ') : 'N/A'}</span>
                </div>
              </button>
            ))}
            {!cityStats.length && <p className="rounded-lg border border-[#253D61]/30 p-3 text-xs text-slate-500">No cities match these filters.</p>}
          </div>
        </div>
      </div>

      {selectedSummary && (
        <Card>
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#253D61]/30 p-4">
            <div>
              <h3 className="text-sm font-semibold text-white">{selectedSummary.city}, {selectedSummary.state}</h3>
              <p className="text-xs text-slate-500">{selectedSummary.count} filtered cases · assigned agents: {selectedSummary.agents.map(agentLabel).join(', ') || 'N/A'}</p>
            </div>
            <div className="flex flex-wrap gap-2">
              <button onClick={() => navigate('/allocation')} className="inline-flex items-center gap-1 text-xs text-cyan-400 hover:text-cyan-300">Case Allocation <ExternalLink size={11} /></button>
              <button onClick={() => navigate('/agents')} className="inline-flex items-center gap-1 text-xs text-cyan-400 hover:text-cyan-300">Agent Operations <ExternalLink size={11} /></button>
              <button onClick={() => navigate('/agent/worklist')} className="inline-flex items-center gap-1 text-xs text-cyan-400 hover:text-cyan-300">Field Worklist <ExternalLink size={11} /></button>
              <button onClick={() => navigate('/risk-analysis')} className="inline-flex items-center gap-1 text-xs text-cyan-400 hover:text-cyan-300">Risk Intelligence <ExternalLink size={11} /></button>
            </div>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#07111F] text-[10px] uppercase tracking-wide text-slate-500"><tr>
                <th className="px-4 py-2">Account / Borrower ID</th><th className="px-4 py-2">Outstanding</th><th className="px-4 py-2">DPD</th><th className="px-4 py-2">Status</th><th className="px-4 py-2">Risk</th><th className="px-4 py-2">Agent</th><th className="px-4 py-2">Priority</th><th className="px-4 py-2">Open</th>
              </tr></thead>
              <tbody className="divide-y divide-[#253D61]/20">{selectedSummary.cases.map(record => (
                <tr key={record.account_id}>
                  <td className="px-4 py-2"><span className="font-mono text-cyan-400">{record.account_id}</span><span className="ml-2 text-slate-500">{record.borrower_id}</span></td>
                  <td className="px-4 py-2 text-slate-200">{formatCurrency(record.outstanding_amount)}</td>
                  <td className="px-4 py-2 text-slate-400">{record.days_past_due}</td>
                  <td className="px-4 py-2"><StatusBadge status={record.recovery_status} /></td>
                  <td className="px-4 py-2"><RiskBadge category={record.risk_category || 'Medium'} /></td>
                  <td className="px-4 py-2 font-mono text-slate-400">{record.assigned_agent_id || 'N/A'}</td>
                  <td className="px-4 py-2 text-slate-400">{priorityFor(record)}</td>
                  <td className="px-4 py-2"><button onClick={() => navigate(`/cases/${encodeURIComponent(record.account_id)}`)} className="text-cyan-400 hover:text-cyan-300">Open</button></td>
                </tr>
              ))}</tbody>
            </table>
          </div>
        </Card>
      )}
    </div>
  );
}
