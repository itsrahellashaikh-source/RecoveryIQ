import { useState, useEffect } from 'react';
import { api } from '../services/api';
import type { Agent } from '../types';

export function useAgents() {
  const [agents, setAgents] = useState<Agent[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api.getAgents()
      .then(setAgents)
      .catch(e => setError(e.message))
      .finally(() => setLoading(false));
  }, []);

  return { agents, loading, error };
}
