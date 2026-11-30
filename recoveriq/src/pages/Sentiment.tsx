import { useEffect, useMemo, useState } from 'react';
import { Heart, TrendingUp, TrendingDown, Minus, Info } from 'lucide-react';
import { PieChart, Pie, Cell, ResponsiveContainer, Tooltip } from 'recharts';
import { Card, CardHeader, CardBody, CardTitle } from '../components/ui/Card';
import { DemoBanner } from '../components/ui/DemoBanner';
import { api } from '../services/api';
import { sentimentDataset } from '../data/sentimentDataset';

const SENTIMENT_SAMPLE_SIZE = 10;

export function Sentiment() {
  const [modelStatus, setModelStatus] = useState<{ borrower_sentiment_available?: boolean; source?: string } | null>(null);
  useEffect(() => {
    api.getGenericSentiment()
      .then(value => setModelStatus(value as { borrower_sentiment_available?: boolean; source?: string }))
      .catch(() => setModelStatus(null));
  }, []);

  const sentimentDist = useMemo(() => {
    const pos = sentimentDataset.filter(d => d.sentiment === 4).length;
    const neg = sentimentDataset.filter(d => d.sentiment === 0).length;
    return [
      { name: 'Positive', value: pos, color: '#32D6A0' },
      { name: 'Negative', value: neg, color: '#EF4444' },
      { name: 'Neutral', value: 0, color: '#64748B' },
    ];
  }, []);

  const posRate = sentimentDataset.length
    ? (sentimentDataset.filter(d => d.sentiment === 4).length / sentimentDataset.length) * 100
    : 0;

  return (
    <div className="p-6 space-y-6 max-w-[1600px]">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <Heart size={18} className="text-cyan-400" />
            <h1 className="text-xl font-bold text-white font-display">Sentiment Intelligence</h1>
          </div>
          <p className="text-sm text-slate-500 mt-0.5">Generic social media sentiment dataset — separate from borrower data</p>
        </div>
        <DemoBanner />
      </div>

      {/* Critical Disclaimer */}
      <div className="flex items-start gap-3 p-4 bg-amber-400/5 border border-amber-400/20 rounded-xl">
        <Info size={16} className="text-amber-400 shrink-0 mt-0.5" />
        <div className="space-y-1">
          <div className="text-sm font-semibold text-amber-400">Important Dataset Notice</div>
          <p className="text-xs text-slate-400">The sentiment dataset (sentiment_150_rows.csv) contains generic public social media tweets from 2009, not actual borrower feedback. This page shows what a sentiment analytics module would look like. Do not use these sentiment readings to make decisions about individual borrowers or their financial situations.</p>
        </div>
        {modelStatus && (
          <div className="text-xs text-slate-500">
            {modelStatus.borrower_sentiment_available
              ? 'Borrower sentiment source is configured.'
              : modelStatus.source || 'No borrower sentiment is connected.'}
          </div>
        )}
      </div>

      {/* Stats */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        {[
          { label: 'Total Records', value: sentimentDataset.length.toString(), icon: Heart, color: '#42D9FF', sub: 'Generic tweets' },
          { label: 'Positive Sentiment', value: `${posRate.toFixed(0)}%`, icon: TrendingUp, color: '#32D6A0', sub: 'sentiment = 4' },
          { label: 'Negative Sentiment', value: `${(100 - posRate).toFixed(0)}%`, icon: TrendingDown, color: '#EF4444', sub: 'sentiment = 0' },
          { label: 'Neutral', value: '0%', icon: Minus, color: '#64748B', sub: 'Not in this subset' },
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
          </CardBody>
        </Card>

        {/* What a borrower sentiment module would show */}
        <Card className="xl:col-span-2">
          <CardHeader>
            <div className="flex items-center justify-between">
              <CardTitle>Analysed Statements (Generic Tweets — Demo)</CardTitle>
              <span className="text-[10px] text-amber-400">Not borrower data</span>
            </div>
          </CardHeader>
          <CardBody className="p-0">
            <div className="divide-y divide-[#253D61]/20">
              {sentimentDataset.slice(0, SENTIMENT_SAMPLE_SIZE).map((d, i) => (
                <div key={i} className="flex items-start gap-3 p-4">
                  <div className={`w-2 h-2 rounded-full mt-1.5 shrink-0 ${d.sentiment === 4 ? 'bg-teal-400' : 'bg-red-400'}`} />
                  <div className="flex-1 min-w-0">
                    <div className="text-xs text-slate-300 leading-relaxed">{d.text}</div>
                    <div className="text-[9px] text-slate-600 mt-1">{d.user} • {d.date} • Tweet {d.tweet_id}</div>
                  </div>
                  <span className={`text-[9px] font-bold uppercase px-1.5 py-0.5 rounded border shrink-0 ${
                    d.sentiment === 4 ? 'text-teal-400 border-teal-400/20 bg-teal-400/10' : 'text-red-400 border-red-400/20 bg-red-400/10'
                  }`}>{d.sentiment === 4 ? 'Positive' : 'Negative'}</span>
                </div>
              ))}
              <div className="p-3 text-center text-xs text-slate-500">
                Showing {Math.min(SENTIMENT_SAMPLE_SIZE, sentimentDataset.length)} of {sentimentDataset.length} records from the existing sentiment dataset.
              </div>
            </div>
            <div className="p-4 border-t border-[#253D61]/20">
              <div className="p-3 bg-[#07111F] rounded-lg">
                <p className="text-xs text-slate-500">These are sample records from the sentiment dataset. The full dataset contains 150 generic social media posts. For actual borrower sentiment analysis, real borrower interaction data is required — not generic social media content.</p>
              </div>
            </div>
          </CardBody>
        </Card>
      </div>
    </div>
  );
}
