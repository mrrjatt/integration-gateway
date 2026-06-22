import { useState, useEffect, useCallback } from 'react';
import { listJobs } from '../api';
import { Job } from '../types';

export function useJobs(apiKey: string | null) {
  const [jobs, setJobs] = useState<Job[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const fetch = useCallback(async () => {
    if (!apiKey) return;
    setLoading(true);
    try {
      const data = await listJobs(apiKey);
      setJobs(data);
      setError(null);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to load jobs');
    } finally {
      setLoading(false);
    }
  }, [apiKey]);

  useEffect(() => {
    fetch();
    const id = setInterval(fetch, 4000);
    return () => clearInterval(id);
  }, [fetch]);

  return { jobs, loading, error, refetch: fetch };
}
