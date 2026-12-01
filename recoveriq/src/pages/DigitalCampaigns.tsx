import { useEffect, useState, useMemo, useCallback } from 'react';
import { MessageSquare, Phone, Mail, Send, FlaskConical, Clock, Search, Pause, Play, XCircle, Pencil, Save, RefreshCw } from 'lucide-react';
import { Card, CardHeader, CardBody, CardTitle } from '../components/ui/Card';
import { DemoBanner, SimulatedBadge } from '../components/ui/DemoBanner';
import { LoadingState } from '../components/ui/LoadingState';
import { useRecoveryCases } from '../hooks/useRecoveryCases';
import { formatCurrency } from '../utils/formatters';
import { api } from '../services/api';
import { createCsvFile, registerCurrentViewExporter } from '../utils/fileExport';
import type { Campaign } from '../types';

const TEMPLATES = {
  SMS: [
    { id: 'T1', name: 'Standard Reminder', body: 'Dear Borrower, your EMI payment of ₹{emi_amount} is overdue. Please pay immediately to avoid escalation. RecoverIQ Demo.' },
    { id: 'T2', name: 'Promise Follow-up', body: 'Dear Borrower, we noted your payment commitment. Please complete your promised payment to regularize your account. RecoverIQ Demo.' },
  ],
  WhatsApp: [
    { id: 'T3', name: 'WhatsApp Reminder', body: '🔔 Dear Borrower, your loan account {account_id} has an overdue payment of ₹{outstanding}. Click here to pay: [demo-link]. RecoverIQ Demo.' },
  ],
  Email: [
    { id: 'T4', name: 'Formal Notice', body: 'Dear Borrower,\n\nThis is a formal reminder regarding your outstanding loan amount of ₹{outstanding}. Your account {account_id} has been overdue for {dpd} days.\n\nPlease contact us immediately.\n\nRecoverIQ Demo — Simulated Email.' },
  ],
};

type Channel = 'SMS' | 'WhatsApp' | 'Email';
type MessageTemplate = { id: string; name: string; body: string };

async function loadCampaignData() {
  const campaigns = await api.getCampaigns();
  const countEntries = await Promise.all(campaigns.map(async campaign => {
    const messages = await api.getCampaignMessages(campaign.campaign_id);
    const counts = { queued: 0, sent: 0, delivered: 0, failed: 0 };
    for (const message of messages) {
      const state = message.delivery_state;
      if (state === 'queued' || state === 'sent' || state === 'delivered' || state === 'failed') counts[state] += 1;
    }
    return [campaign.campaign_id, counts] as const;
  }));
  return { campaigns, messageCounts: Object.fromEntries(countEntries) };
}

export function DigitalCampaigns() {
  const { cases, loading } = useRecoveryCases();
  const [activeChannel, setActiveChannel] = useState<Channel>('SMS');
  const [selectedTemplate, setSelectedTemplate] = useState<MessageTemplate>(TEMPLATES.SMS[0]);
  const [templateBody, setTemplateBody] = useState(TEMPLATES.SMS[0].body);
  const [savedTemplates, setSavedTemplates] = useState<MessageTemplate[]>([]);
  const [campaignName, setCampaignName] = useState('SMS Recovery Campaign');
  const [campaignDescription, setCampaignDescription] = useState('');
  const [scheduledAt, setScheduledAt] = useState(() => {
    const tomorrow = new Date(Date.now() + 24 * 60 * 60 * 1000);
    tomorrow.setMinutes(tomorrow.getMinutes() - tomorrow.getTimezoneOffset());
    return tomorrow.toISOString().slice(0, 16);
  });
  const [targetSearch, setTargetSearch] = useState('');
  const [targetCity, setTargetCity] = useState('All cities');
  const [minimumDpd, setMinimumDpd] = useState('');
  const [selectedAccountIds, setSelectedAccountIds] = useState<Set<string>>(new Set());
  const [campaignSearch, setCampaignSearch] = useState('');
  const [campaignStatusFilter, setCampaignStatusFilter] = useState('All statuses');
  const [quietStart, setQuietStart] = useState('21:00');
  const [quietEnd, setQuietEnd] = useState('08:00');
  const [campaigns, setCampaigns] = useState<Campaign[]>([]);
  const [messageCounts, setMessageCounts] = useState<Record<string, { queued: number; sent: number; delivered: number; failed: number }>>({});
  const [campaignLoading, setCampaignLoading] = useState(true);
  const [campaignError, setCampaignError] = useState<string | null>(null);
  const [campaignSaved, setCampaignSaved] = useState<string | null>(null);
  const [campaignActionError, setCampaignActionError] = useState<string | null>(null);
  const [editingCampaignId, setEditingCampaignId] = useState<string | null>(null);

  const refreshCampaigns = useCallback(async () => {
    try {
      const { campaigns: current, messageCounts: counts } = await loadCampaignData();
      setCampaignError(null);
      setCampaigns(current);
      setMessageCounts(counts);
    } catch (error) {
      setCampaignError(error instanceof Error ? error.message : 'Unable to load campaigns');
    } finally {
      setCampaignLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    loadCampaignData()
      .then(({ campaigns: loadedCampaigns, messageCounts: counts }) => {
        if (!active) return;
        setCampaigns(loadedCampaigns);
        setMessageCounts(counts);
      })
      .catch(error => {
        if (active) setCampaignError(error instanceof Error ? error.message : 'Unable to load campaigns');
      })
      .finally(() => { if (active) setCampaignLoading(false); });
    return () => { active = false; };
  }, []);
  useEffect(() => {
    api.getCampaignTemplates(activeChannel)
      .then(items => setSavedTemplates(items.map(item => ({ id: item.template_id, name: item.name, body: item.body }))))
      .catch(error => setCampaignActionError(error instanceof Error ? error.message : 'Unable to load saved templates'));
  }, [activeChannel]);

  const channelCases = useMemo(() =>
    cases.filter(c => c.preferred_contact_channel === activeChannel),
    [cases, activeChannel]
  );
  const targetCities = useMemo(() => [...new Set(channelCases.map(item => item.city).filter(Boolean))].sort(), [channelCases]);
  const filteredCases = useMemo(() => channelCases.filter(item =>
    (!targetSearch || `${item.account_id} ${item.borrower_id}`.toLowerCase().includes(targetSearch.toLowerCase())) &&
    (targetCity === 'All cities' || item.city === targetCity) &&
    (!minimumDpd || item.days_past_due >= Number(minimumDpd)),
  ), [channelCases, minimumDpd, targetCity, targetSearch]);
  const visibleCampaigns = useMemo(() => campaigns.filter(campaign =>
    (campaignStatusFilter === 'All statuses' || campaign.status === campaignStatusFilter) &&
    (!campaignSearch || `${campaign.name} ${campaign.channel} ${campaign.campaign_id}`.toLowerCase().includes(campaignSearch.toLowerCase())),
  ), [campaignSearch, campaignStatusFilter, campaigns]);
  const templates: MessageTemplate[] = [
    ...TEMPLATES[activeChannel],
    ...savedTemplates.filter(template => !TEMPLATES[activeChannel].some(item => item.id === template.id)),
  ];
  const selectTemplate = (template: MessageTemplate) => {
    setSelectedTemplate(template);
    setTemplateBody(template.body);
  };
  const changeChannel = (channel: Channel) => {
    setActiveChannel(channel);
    const initial = TEMPLATES[channel][0];
    setSelectedTemplate(initial);
    setTemplateBody(initial.body);
    setSelectedAccountIds(new Set());
    setCampaignName(`${channel} Recovery Campaign`);
    setEditingCampaignId(null);
  };
  const exportCampaigns = useCallback(() => createCsvFile(
    visibleCampaigns.map(campaign => ({
      campaign_id: campaign.campaign_id,
      name: campaign.name,
      channel: campaign.channel,
      status: campaign.status,
      target_count: campaign.target_account_ids?.length ?? campaign.target_count ?? 0,
      eligible_account_count: campaign.eligible_account_ids?.length ?? 0,
      scheduled_at: campaign.scheduled_at,
      record_type: campaign.record_type,
    })),
    'RecoverIQ_Digital_Campaigns.csv',
    ['campaign_id', 'name', 'channel', 'status', 'target_count', 'eligible_account_count', 'scheduled_at', 'record_type'],
  ), [visibleCampaigns]);

  useEffect(() => {
    if (loading || campaignLoading || campaignError) return;
    return registerCurrentViewExporter(exportCampaigns);
  }, [campaignError, campaignLoading, exportCampaigns, loading]);

  if (loading || campaignLoading) return <LoadingState message="Loading campaigns..." />;
  if (campaignError) return (
    <div className="p-6 text-sm text-red-400">
      {campaignError}
      <button onClick={() => { setCampaignLoading(true); void refreshCampaigns(); }}
        className="ml-3 text-cyan-400 underline">Retry</button>
    </div>
  );

  const channelIcon = { SMS: Phone, WhatsApp: MessageSquare, Email: Mail };

  return (
    <div className="p-6 space-y-6 max-w-[1600px]">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-white font-display">Digital Recovery Campaigns</h1>
          <p className="text-sm text-slate-500 mt-0.5">Communication management — all actions are simulated in demo phase</p>
        </div>
        <DemoBanner />
      </div>

      {/* Campaign Overview */}
      {campaigns.length === 0 && (
        <div className="p-3 bg-amber-400/5 border border-amber-400/15 rounded-lg text-xs text-amber-400/80">
          No historical campaign delivery records are included in the dataset. Campaign schedules are saved for review only; no messages are sent. The local dataset has no consent field, so demo schedules have zero eligible recipients.
        </div>
      )}
      <div className="flex items-center justify-between">
        <h2 className="text-sm font-semibold text-slate-200">Campaign Schedule</h2>
        <button onClick={() => void refreshCampaigns()} className="px-2.5 py-1.5 flex items-center gap-1.5 text-xs text-slate-300 border border-[#253D61]/50 rounded-lg">
          <RefreshCw size={12} />Refresh
        </button>
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
        <input value={campaignSearch} onChange={event => setCampaignSearch(event.target.value)} placeholder="Search campaigns"
          className="px-3 py-2 bg-[#07111F] border border-[#253D61]/40 rounded text-xs text-slate-200" />
        <select value={campaignStatusFilter} onChange={event => setCampaignStatusFilter(event.target.value)}
          className="px-3 py-2 bg-[#07111F] border border-[#253D61]/40 rounded text-xs text-slate-200">
          {['All statuses', 'Draft', 'Scheduled', 'Active', 'Paused', 'Cancelled', 'Completed'].map(status => <option key={status}>{status}</option>)}
        </select>
      </div>
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
        {visibleCampaigns.map(c => {
          const statusColor = c.status === 'Active' ? 'teal' : c.status === 'Scheduled' ? 'violet' : c.status === 'Paused' ? 'amber' : 'slate';
          const counts = messageCounts[c.campaign_id] || { queued: 0, sent: 0, delivered: 0, failed: 0 };
          return (
            <Card key={c.campaign_id} className="p-4">
              <div className="flex items-start justify-between mb-3">
                <div>
                  <div className="text-sm font-semibold text-slate-200">{c.name}</div>
                  <div className="text-xs text-slate-500 mt-0.5">{c.channel} • {c.scheduled_at ? c.scheduled_at.slice(0, 10) : 'Schedule unavailable'}</div>
                </div>
                <div className="flex flex-col items-end gap-1">
                  <span className={`text-[9px] font-bold uppercase px-2 py-0.5 rounded border ${
                    statusColor === 'teal' ? 'text-teal-400 border-teal-400/20 bg-teal-400/10' :
                    statusColor === 'violet' ? 'text-violet-400 border-violet-400/20 bg-violet-400/10' :
                    statusColor === 'amber' ? 'text-amber-400 border-amber-400/20 bg-amber-400/10' :
                    'text-slate-400 border-slate-400/20 bg-slate-400/10'
                  }`}>{c.status}</span>
                  <SimulatedBadge />
                </div>
              </div>
              <div className="grid grid-cols-4 gap-2 text-center">
                <div><div className="text-sm font-bold text-white">{c.eligible_account_ids?.length ?? 'N/A'}</div><div className="text-[9px] text-slate-500">Eligible</div></div>
                <div><div className="text-sm font-bold text-cyan-400">{counts.queued}</div><div className="text-[9px] text-slate-500">Queued</div></div>
                <div><div className="text-sm font-bold text-slate-300">{counts.sent}</div><div className="text-[9px] text-slate-500">Sent</div></div>
                <div><div className="text-sm font-bold text-teal-400">{counts.delivered}</div><div className="text-[9px] text-slate-500">Delivered</div></div>
              </div>
              <div className="mt-3 flex flex-wrap gap-2">
                {(c.status === 'Scheduled' || c.status === 'Draft' || c.status === 'Active') && (
                  <>
                    <button onClick={async () => { try { await api.updateCampaignStatus(c.campaign_id, 'Paused'); await refreshCampaigns(); } catch (error) { setCampaignActionError(error instanceof Error ? error.message : 'Unable to pause campaign'); } }}
                      className="px-2 py-1 text-[10px] rounded border border-amber-400/20 text-amber-300"><Pause size={10} className="inline mr-1" />Pause</button>
                    <button onClick={() => {
                      setEditingCampaignId(c.campaign_id);
                      setCampaignName(c.name);
                      setCampaignDescription(c.description || '');
                      if (c.scheduled_at) {
                        const localDate = new Date(c.scheduled_at);
                        localDate.setMinutes(localDate.getMinutes() - localDate.getTimezoneOffset());
                        setScheduledAt(localDate.toISOString().slice(0, 16));
                      }
                      if (c.channel === 'SMS' || c.channel === 'WhatsApp' || c.channel === 'Email') setActiveChannel(c.channel);
                    }} className="px-2 py-1 text-[10px] rounded border border-[#253D61]/50 text-slate-300"><Pencil size={10} className="inline mr-1" />Edit</button>
                  </>
                )}
                {c.status === 'Paused' && <button onClick={async () => { try { await api.updateCampaignStatus(c.campaign_id, 'Scheduled'); await refreshCampaigns(); } catch (error) { setCampaignActionError(error instanceof Error ? error.message : 'Unable to resume campaign'); } }}
                  className="px-2 py-1 text-[10px] rounded border border-teal-400/20 text-teal-300"><Play size={10} className="inline mr-1" />Resume</button>}
                {(c.status === 'Scheduled' || c.status === 'Paused' || c.status === 'Draft' || c.status === 'Active') && <button onClick={async () => { try { await api.updateCampaignStatus(c.campaign_id, 'Cancelled'); await refreshCampaigns(); } catch (error) { setCampaignActionError(error instanceof Error ? error.message : 'Unable to cancel campaign'); } }}
                  className="px-2 py-1 text-[10px] rounded border border-red-400/20 text-red-300"><XCircle size={10} className="inline mr-1" />Cancel</button>}
              </div>
            </Card>
          );
        })}
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
        {/* Channel Selector & Template Builder */}
        <div className="space-y-4">
          {/* Channel Tabs */}
          <Card>
            <CardHeader><CardTitle>Message Channel</CardTitle></CardHeader>
            <CardBody>
              <div className="flex gap-2">
                {(['SMS', 'WhatsApp', 'Email'] as Channel[]).map(ch => {
                  const Icon = channelIcon[ch];
                  return (
                    <button
                      key={ch}
                      onClick={() => changeChannel(ch)}
                      className={`flex-1 flex items-center justify-center gap-1.5 py-2 rounded-lg text-xs font-medium transition-colors border ${
                        activeChannel === ch
                          ? 'bg-cyan-400/10 text-cyan-400 border-cyan-400/30'
                          : 'text-slate-500 border-[#253D61]/40 hover:text-slate-300'
                      }`}
                    >
                      <Icon size={12} /> {ch}
                    </button>
                  );
                })}
              </div>
            </CardBody>
          </Card>

          {/* Templates */}
          <Card>
            <CardHeader><CardTitle>Message Templates</CardTitle></CardHeader>
            <CardBody className="space-y-2">
              {templates.map(t => (
                <div
                  key={t.id}
                  onClick={() => selectTemplate(t)}
                  className={`p-3 rounded-lg border cursor-pointer transition-colors ${
                    selectedTemplate?.id === t.id ? 'border-cyan-400/30 bg-cyan-400/5' : 'border-[#253D61]/30 hover:border-[#253D61]/60'
                  }`}
                >
                  <div className="text-xs font-medium text-slate-200">{t.name}</div>
                  <div className="text-[10px] text-slate-500 mt-1 line-clamp-2">{t.body.substring(0, 80)}...</div>
                </div>
              ))}
            </CardBody>
          </Card>

          {/* Quiet Hours */}
          <Card>
            <CardHeader>
              <div className="flex items-center gap-2">
                <Clock size={14} className="text-slate-400" />
                <CardTitle>Quiet Hours</CardTitle>
              </div>
            </CardHeader>
            <CardBody>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-[10px] text-slate-500 uppercase tracking-wide mb-1 block">From</label>
                  <input type="time" value={quietStart} onChange={e => setQuietStart(e.target.value)}
                    className="w-full px-2 py-1.5 bg-[#07111F] border border-[#253D61]/50 rounded text-xs text-slate-200 focus:outline-none" />
                </div>
                <div>
                  <label className="text-[10px] text-slate-500 uppercase tracking-wide mb-1 block">To</label>
                  <input type="time" value={quietEnd} onChange={e => setQuietEnd(e.target.value)}
                    className="w-full px-2 py-1.5 bg-[#07111F] border border-[#253D61]/50 rounded text-xs text-slate-200 focus:outline-none" />
                </div>
              </div>
              <p className="text-[10px] text-slate-600 mt-2">Quiet hours are shown as a preview preference; no messages are sent.</p>
            </CardBody>
          </Card>
        </div>

        {/* Message Preview */}
        <Card>
          <CardHeader>
            <div className="flex items-center justify-between">
              <CardTitle>Message Preview</CardTitle>
              <SimulatedBadge />
            </div>
          </CardHeader>
          <CardBody>
            <div className="p-4 bg-[#07111F] border border-[#253D61]/30 rounded-lg min-h-[120px]">
              <textarea value={templateBody} onChange={event => setTemplateBody(event.target.value)} rows={6}
                aria-label="Campaign message template body"
                className="w-full bg-transparent text-xs text-slate-300 whitespace-pre-wrap leading-relaxed resize-y focus:outline-none" />
            </div>
            <div className="mt-3 p-2 bg-amber-400/5 border border-amber-400/15 rounded text-[10px] text-amber-400/80 flex items-start gap-1.5">
              <FlaskConical size={10} className="shrink-0 mt-0.5" />
              Demo only. No actual message will be sent. Real integration requires a registered SMS/WhatsApp/Email provider.
            </div>
            {campaignSaved && <div className="mt-3 text-xs text-teal-400">{campaignSaved}</div>}
            {campaignActionError && <div className="mt-3 text-xs text-red-400">{campaignActionError}</div>}
            <label className="block mt-4 text-[10px] text-slate-500 uppercase tracking-wide">Campaign name</label>
            <input value={campaignName} onChange={event => setCampaignName(event.target.value)} maxLength={120}
              className="w-full mt-1 px-3 py-2 bg-[#07111F] border border-[#253D61]/50 rounded text-xs text-slate-200 focus:outline-none" />
            <label className="block mt-3 text-[10px] text-slate-500 uppercase tracking-wide">Description</label>
            <input value={campaignDescription} onChange={event => setCampaignDescription(event.target.value)} maxLength={300}
              className="w-full mt-1 px-3 py-2 bg-[#07111F] border border-[#253D61]/50 rounded text-xs text-slate-200 focus:outline-none" />
            <label className="block mt-3 text-[10px] text-slate-500 uppercase tracking-wide">Schedule date and time</label>
            <input type="datetime-local" value={scheduledAt} onChange={event => setScheduledAt(event.target.value)}
              className="w-full mt-1 px-3 py-2 bg-[#07111F] border border-[#253D61]/50 rounded text-xs text-slate-200 focus:outline-none" />
            <button onClick={async () => {
              setCampaignActionError(null);
              try {
                const template = await api.createCampaignTemplate({ name: selectedTemplate.name, channel: activeChannel, body: templateBody });
                const saved = { id: template.template_id, name: template.name, body: template.body };
                setSavedTemplates(current => [saved, ...current.filter(item => item.id !== saved.id)]);
                setSelectedTemplate(saved);
                setCampaignSaved('Template saved. It is not sent to any recipient.');
              } catch (error) {
                setCampaignActionError(error instanceof Error ? error.message : 'Unable to save template');
              }
            }} className="w-full mt-3 py-2 border border-[#253D61]/50 rounded-lg text-xs text-slate-300 flex items-center justify-center gap-2">
              <Save size={12} />Save as Template
            </button>
            <button
              onClick={async () => {
                setCampaignSaved(null);
                setCampaignActionError(null);
                try {
                  if (!campaignName.trim()) throw new Error('Enter a campaign name.');
                  if (new Date(scheduledAt).getTime() <= Date.now()) throw new Error('Choose a future schedule date and time.');
                  if (!editingCampaignId && selectedAccountIds.size === 0) throw new Error('Select at least one target account.');
                  if (editingCampaignId) {
                    await api.updateCampaign(editingCampaignId, {
                      name: campaignName.trim(),
                      description: campaignDescription,
                      scheduled_at: new Date(scheduledAt).toISOString(),
                    });
                    setCampaignSaved('Campaign schedule updated. No message was sent.');
                    setEditingCampaignId(null);
                  } else {
                    await api.createCampaign({
                      name: campaignName.trim(),
                      description: campaignDescription,
                      channel: activeChannel,
                      template_id: selectedTemplate.id,
                      template_body: templateBody,
                      target_account_ids: [...selectedAccountIds],
                      scheduled_at: new Date(scheduledAt).toISOString(),
                    });
                    setCampaignSaved('Campaign schedule saved. Delivery remains pending provider integration and recorded consent.');
                    setSelectedAccountIds(new Set());
                  }
                  await refreshCampaigns();
                } catch (error) {
                  setCampaignActionError(error instanceof Error ? error.message : 'Unable to create campaign');
                }
              }}
              className="w-full mt-4 py-2.5 bg-cyan-400/10 border border-cyan-400/20 rounded-lg text-xs font-semibold text-cyan-400 hover:bg-cyan-400/15 transition-colors flex items-center justify-center gap-2">
              <Send size={12} />{editingCampaignId ? 'Save Campaign Changes' : 'Save Campaign Schedule'}
            </button>
          </CardBody>
        </Card>

        {/* Target Accounts Preview */}
        <Card>
          <CardHeader>
            <div className="flex items-center justify-between">
              <CardTitle>Target Accounts — {activeChannel}</CardTitle>
            <span className="text-xs text-slate-500">{selectedAccountIds.size} selected / {filteredCases.length} shown</span>
            </div>
          </CardHeader>
          <CardBody className="p-0">
            <div className="p-3 space-y-2 border-b border-[#253D61]/20">
            <div className="relative">
              <Search size={12} className="absolute left-2.5 top-2.5 text-slate-500" />
              <input value={targetSearch} onChange={event => setTargetSearch(event.target.value)} placeholder="Search account or borrower"
                className="w-full pl-8 pr-3 py-2 bg-[#07111F] border border-[#253D61]/40 rounded text-xs text-slate-200" />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <select value={targetCity} onChange={event => setTargetCity(event.target.value)} className="bg-[#07111F] border border-[#253D61]/40 rounded px-2 py-1.5 text-xs text-slate-300">
                <option>All cities</option>{targetCities.map(city => <option key={city}>{city}</option>)}
              </select>
              <input type="number" min="0" value={minimumDpd} onChange={event => setMinimumDpd(event.target.value)} placeholder="Minimum DPD"
                className="bg-[#07111F] border border-[#253D61]/40 rounded px-2 py-1.5 text-xs text-slate-300" />
            </div>
            <div className="flex gap-2">
              <button onClick={() => setSelectedAccountIds(new Set([...selectedAccountIds, ...filteredCases.map(item => item.account_id)]))}
                className="text-[10px] text-cyan-400">Select shown</button>
              <button onClick={() => setSelectedAccountIds(new Set())} className="text-[10px] text-slate-400">Clear selection</button>
            </div>
            <div className="text-[10px] text-amber-400/80">Consent is not present in this local dataset. Backend scheduling includes only records with explicit consent; local demo schedules include zero eligible recipients.</div>
            </div>
            <div className="divide-y divide-[#253D61]/20 max-h-[380px] overflow-y-auto">
            {filteredCases.map(c => (
              <label key={c.account_id} className="flex items-center gap-3 px-5 py-2.5 cursor-pointer hover:bg-white/[0.02]">
                <input type="checkbox" checked={selectedAccountIds.has(c.account_id)} onChange={event => {
                  setSelectedAccountIds(current => {
                    const next = new Set(current);
                    if (event.target.checked) next.add(c.account_id);
                    else next.delete(c.account_id);
                    return next;
                  });
                }} />
                  <div>
                    <div className="font-mono text-xs text-cyan-400">{c.account_id}</div>
                    <div className="text-[10px] text-slate-500">{c.city} • DPD: {c.days_past_due}d</div>
                  </div>
                  <div className="text-right">
                    <div className="text-xs text-white font-semibold">{formatCurrency(c.outstanding_amount)}</div>
                    <span className="text-[9px] text-slate-500">{c.recovery_status}</span>
                  </div>
                </label>
              ))}
              {filteredCases.length === 0 && <div className="px-5 py-4 text-xs text-slate-500 text-center">No accounts match these filters.</div>}
            </div>
          </CardBody>
        </Card>
      </div>
    </div>
  );
}
