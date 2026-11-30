import { useState, useEffect } from 'react';
import { api } from '../services/api';
import type { KPIData } from '../types';

export function useKPI() {
  const [kpi, setKPI] = useState<KPIData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api.getKPIData()
      .then(setKPI)
      .catch(e => setError(e.message))
      .finally(() => setLoading(false));
  }, []);

  return { kpi, loading, error };
}
