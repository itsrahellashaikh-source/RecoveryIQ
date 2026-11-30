import csv from '../../../Datasets/sentiment_150_rows.csv?raw';
import type { SentimentRecord } from '../types';
import { parseCsv } from '../utils/parseCsv';

const [header, ...records] = parseCsv(csv);
const columns = new Map(header.map((name, index) => [name, index]));

export const sentimentDataset: SentimentRecord[] = records.map(record => ({
  sentiment: Number(record[columns.get('sentiment') ?? -1]),
  tweet_id: record[columns.get('tweet_id') ?? -1] || '',
  date: record[columns.get('date') ?? -1] || '',
  query: record[columns.get('query') ?? -1] || '',
  user: record[columns.get('user') ?? -1] || '',
  text: record[columns.get('text') ?? -1] || '',
}));
