import { useEffect, useMemo, useState } from 'react';
import { Heart, TrendingUp, TrendingDown, Minus, Info } from 'lucide-react';
import { PieChart, Pie, Cell, ResponsiveContainer, Tooltip } from 'recharts';
import { Card, CardHeader, CardBody, CardTitle } from '../components/ui/Card';
import { DemoBanner } from '../components/ui/DemoBanner';
import { LoadingState } from '../components/ui/LoadingState';
import { api } from '../services/api';

const SENTIMENT_SAMPLE_SIZE = 10;

interface SentimentRecord {
  sentiment: number;
  tweet_id: string;
  date: string;
  query: string;
  user: string;
  text: string;
}

export function Sentiment() {
  const [modelStatus, setModelStatus] = useState<{ borrower_sentiment_available?: boolean; source?: string } | null>(null);
  const [records, setRecords] = useState<SentimentRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    Promise.all([
      api.getGenericSentiment().catch(() => null),
      api.getSentimentRecords(),
    ])
      .then(([status, sentimentRes]) => {
        if (!active) return;
        setModelStatus(status as { borrower_sentiment_available?: boolean; source?: string } | null);
        setRecords((sentimentRes?.items || []) as SentimentRecord[]);
      })
      .catch(err => {
        if (!active) return;
        setError(err instanceof Error ? err.message : 'Unable to load sentiment records');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => { active = false; };
  }, []);

  const sentimentDist = useMemo(() => {
    const pos = records.filter(d => d.sentiment === 4).length;
    const neg = records.filter(d => d.sentiment === 0).length;
    return [
      { name: 'Positive', value: pos, color: '#32D6A0' },
      { name: 'Negative', value: neg, color: '#EF4444' },
      { name: 'Neutral', value: 0, color: '#64748B' },
    ];
  }, [records]);

  const posRate = records.length
    ? (records.filter(d => d.sentiment === 4).length / records.length) * 100
    : 0;

  if (loading) return <LoadingState message="Loading sentiment intelligence..." />;
  if (error) return <div className="p-6 text-sm text-red-400">{error}</div>;

  return (
    <div className="p-6 space-y-6 max-w-[1600px]">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <Heart size={18} className="text-cyan-400" />
            <h1 className="text-xl font-bold text-white font-display">Sentiment Intelligence</h1>
          </div>
          <p className="text-sm text-slate-500 mt-0.5">Backend sentiment intelligence module connected to Supabase</p>
        </div>
        <DemoBanner />
      </div>

      {/* Critical Disclaimer */}
      <div className="flex items-start gap-3 p-4 bg-amber-400/5 border border-amber-400/20 rounded-xl">
        <Info size={16} className="text-amber-400 shrink-0 mt-0.5" />
        <div className="space-y-1">
          <div className="text-sm font-semibold text-amber-400">Sentiment Data Notice</div>
          <p className="text-xs text-slate-400">
            {modelStatus?.borrower_sentiment_available
              ? 'Borrower sentiment source is configured.'
              : modelStatus?.source || 'No borrower sentiment records are currently stored in the database.'}
          </p>
        </div>
      </div>

      {/* Stats */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        {[
          { label: 'Total Records', value: records.length.toString(), icon: Heart, color: '#42D9FF', sub: 'Database records' },
          { label: 'Positive Sentiment', value: records.length ? `${posRate.toFixed(0)}%` : '0%', icon: TrendingUp, color: '#32D6A0', sub: 'sentiment = 4' },
          { label: 'Negative Sentiment', value: records.length ? `${(100 - posRate).toFixed(0)}%` : '0%', icon: TrendingDown, color: '#EF4444', sub: 'sentiment = 0' },
          { label: 'Neutral', value: '0%', icon: Minus, color: '#64748B', sub: 'Not recorded' },
        ].map(m => {
          const Icon = m.icon;
          return (
            <div key={m.label} className="bg-[#101F31] border border-[#253D61]/40 rounded-xl p-4">
              <Icon size={16} style={{ color: m.color }} className="mb-2" />
              <div className="text-2xl font-bold text-white font-display">{m.value}</div>
              <div className="text-xs text-slate-500 mt-1">{m.label}</div>
              <div className="text-[9px] text-slate-600">{m.sub}</div>
            </div>
          );
        })}
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
        {/* Pie Chart */}
        <Card>
          <CardHeader><CardTitle>Sentiment Distribution</CardTitle></CardHeader>
          <CardBody>
            {records.length === 0 ? (
              <div className="py-12 text-center text-xs text-slate-500">No sentiment records in Supabase yet.</div>
            ) : (
              <>
                <ResponsiveContainer width="100%" height={200}>
                  <PieChart>
                    <Pie data={sentimentDist.filter(d => d.value > 0)} dataKey="value" nameKey="name" cx="50%" cy="50%" outerRadius={70} innerRadius={40}>
                      {sentimentDist.map((entry, i) => (
                        <Cell key={i} fill={entry.color} />
                      ))}
                    </Pie>
                    <Tooltip contentStyle={{ background: '#101F31', border: '1px solid #253D61', borderRadius: 8, fontSize: 12 }} />
                  </PieChart>
                </ResponsiveContainer>
                <div className="flex justify-center gap-6 mt-2">
                  {sentimentDist.filter(d => d.value > 0).map(d => (
                    <div key={d.name} className="flex items-center gap-1.5">
                      <div className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: d.color }} />
                      <span className="text-xs text-slate-400">{d.name}: {d.value}</span>
                    </div>
                  ))}
                </div>
              </>
            )}
          </CardBody>
        </Card>

        <Card className="xl:col-span-2">
          <CardHeader>
            <div className="flex items-center justify-between">
              <CardTitle>Recorded Sentiment Entries</CardTitle>
              <span className="text-[10px] text-slate-400">{records.length} stored</span>
            </div>
          </CardHeader>
          <CardBody className="p-0">
            {records.length === 0 ? (
              <div className="p-8 text-center text-xs text-slate-500">
                No sentiment records are stored in `public.sentiment_records`. Import or insert records via the backend API to view them here.
              </div>
            ) : (
              <div className="divide-y divide-[#253D61]/20">
                {records.slice(0, SENTIMENT_SAMPLE_SIZE).map((d, i) => (
                  <div key={d.tweet_id || i} className="flex items-start gap-3 p-4">
                    <div className={`w-2 h-2 rounded-full mt-1.5 shrink-0 ${d.sentiment === 4 ? 'bg-teal-400' : 'bg-red-400'}`} />
                    <div className="flex-1 min-w-0">
                      <div className="text-xs text-slate-300 leading-relaxed">{d.text}</div>
                      <div className="text-[9px] text-slate-600 mt-1">{d.user} • {d.date} • ID {d.tweet_id}</div>
                    </div>
                    <span className={`text-[9px] font-bold uppercase px-1.5 py-0.5 rounded border shrink-0 ${
                      d.sentiment === 4 ? 'text-teal-400 border-teal-400/20 bg-teal-400/10' : 'text-red-400 border-red-400/20 bg-red-400/10'
                    }`}>{d.sentiment === 4 ? 'Positive' : 'Negative'}</span>
                  </div>
                ))}
                <div className="p-3 text-center text-xs text-slate-500">
                  Showing {Math.min(SENTIMENT_SAMPLE_SIZE, records.length)} of {records.length} records from Supabase.
                </div>
              </div>
            )}
          </CardBody>
        </Card>
      </div>
    </div>
  );
}
