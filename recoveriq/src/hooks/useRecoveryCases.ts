import { useState, useEffect } from 'react';
import { api } from '../services/api';
import type { RecoveryCase } from '../types';

export function useRecoveryCases() {
  const [cases, setCases] = useState<RecoveryCase[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api.getCases()
      .then(setCases)
      .catch(e => setError(e.message))
      .finally(() => setLoading(false));
  }, []);

  return { cases, loading, error };
}

export function useCaseById(id: string | undefined) {
  const [caseData, setCaseData] = useState<RecoveryCase | undefined>();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!id) return;
    api.getCaseById(id)
      .then(setCaseData)
      .catch(e => setError(e.message))
      .finally(() => setLoading(false));
  }, [id]);

  return { caseData, loading, error };
}
