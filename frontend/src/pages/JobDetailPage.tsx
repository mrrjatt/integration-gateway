import { useEffect, useState, useCallback } from 'react';
import { useParams, Link } from 'react-router-dom';
import { useAuth } from '../hooks/useAuth';
import { getJob, retriggerWebhook } from '../api';
import { JobDetail } from '../types';
import { StatusBadge } from '../components/StatusBadge';
import { Spinner } from '../components/Spinner';

function formatBytes(n: number) {
  if (n < 1024) return `${n} B`;
  if (n < 1024 ** 2) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / 1024 ** 2).toFixed(1)} MB`;
}

export default function JobDetailPage() {
  const { id } = useParams<{ id: string }>();
  const { apiKey } = useAuth();
  const [job, setJob] = useState<JobDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [triggering, setTriggering] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 3000);
  };

  const load = useCallback(async () => {
    if (!apiKey || !id) return;
    try {
      const data = await getJob(apiKey, id);
      setJob(data);
    } catch {
      /* handled by empty state */
    } finally {
      setLoading(false);
    }
  }, [apiKey, id]);

  useEffect(() => {
    load();
    // Poll while pending/processing
    const interval = setInterval(() => {
      if (job?.status === 'pending' || job?.status === 'processing') load();
    }, 3000);
    return () => clearInterval(interval);
  }, [load, job?.status]);

  async function handleWebhook() {
    if (!apiKey || !id) return;
    setTriggering(true);
    try {
      await retriggerWebhook(apiKey, id);
      showToast('Webhook delivery scheduled ✅');
    } catch {
      showToast('Failed to schedule webhook ❌');
    } finally {
      setTriggering(false);
    }
  }

  if (loading) return (
    <div className="p-8 flex justify-center">
      <Spinner />
    </div>
  );

  if (!job) return (
    <div className="p-8">
      <p className="text-slate-500">Job not found.</p>
      <Link to="/jobs" className="btn-secondary mt-4 inline-flex">← Back to Jobs</Link>
    </div>
  );

  return (
    <div className="p-8 max-w-4xl mx-auto">
      {/* Toast */}
      {toast && (
        <div className="fixed top-4 right-4 bg-slate-900 text-white text-sm px-4 py-3 rounded-lg shadow-lg z-50">
          {toast}
        </div>
      )}

      {/* Breadcrumb */}
      <div className="mb-6 flex items-center gap-2 text-sm text-slate-400">
        <Link to="/jobs" className="hover:text-brand-600">Jobs</Link>
        <span>/</span>
        <span className="font-mono text-slate-600">{job.jobId.slice(0, 18)}…</span>
      </div>

      {/* Header */}
      <div className="flex items-start justify-between mb-6">
        <div>
          <div className="flex items-center gap-3 mb-1">
            <h1 className="text-xl font-bold text-slate-900">Job Detail</h1>
            <StatusBadge status={job.status} />
          </div>
          <p className="font-mono text-xs text-slate-400">{job.jobId}</p>
        </div>
        <div className="flex gap-2">
          {job.status === 'completed' && job.downloadUrl && (
            <a
              href={job.downloadUrl}
              download
              className="btn-primary"
            >
              ⬇ Download Report
            </a>
          )}
          {job.status === 'completed' && (
            <button
              onClick={handleWebhook}
              disabled={triggering}
              className="btn-secondary"
            >
              {triggering ? <Spinner size={4} /> : '🔁'}
              Re-trigger Webhook
            </button>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Summary */}
        <div className="card p-6">
          <h2 className="font-semibold text-slate-800 mb-4">Summary</h2>
          <dl className="space-y-3 text-sm">
            {[
              ['Status',        <StatusBadge status={job.status} />],
              ['Attempts',      job.attempts],
              ['Created',       new Date(job.createdAt).toLocaleString()],
              ['Completed',     job.completedAt ? new Date(job.completedAt).toLocaleString() : '—'],
              ['Idempotency Key', job.idempotencyKey ?? '—'],
            ].map(([label, value]) => (
              <div key={String(label)} className="flex justify-between gap-2">
                <dt className="text-slate-500 shrink-0">{label}</dt>
                <dd className="text-slate-800 text-right font-medium">{value as React.ReactNode}</dd>
              </div>
            ))}
          </dl>

          {job.errorMessage && (
            <div className="mt-4 bg-red-50 border border-red-200 rounded-lg p-3 text-red-700 text-xs">
              <p className="font-semibold mb-1">Error</p>
              <p className="font-mono">{job.errorMessage}</p>
            </div>
          )}
        </div>

        {/* Metadata */}
        <div className="card p-6">
          <h2 className="font-semibold text-slate-800 mb-4">Metadata</h2>
          <pre className="bg-slate-900 text-green-400 rounded-lg p-4 text-xs overflow-auto max-h-52">
            {JSON.stringify(job.metadata, null, 2)}
          </pre>
        </div>

        {/* Attachments */}
        <div className="card p-6 lg:col-span-2">
          <h2 className="font-semibold text-slate-800 mb-4">
            Attachments ({job.attachments.length})
          </h2>
          {job.attachments.length === 0 ? (
            <p className="text-slate-400 text-sm">No attachments</p>
          ) : (
            <ul className="divide-y divide-slate-100">
              {job.attachments.map((att) => (
                <li key={att.id} className="py-3 flex items-center justify-between text-sm">
                  <div>
                    <p className="font-medium text-slate-800">{att.filename}</p>
                    <p className="text-xs text-slate-400 mt-0.5">
                      {att.mimeType} · {formatBytes(att.sizeBytes)}
                    </p>
                  </div>
                  <span className="badge bg-slate-100 text-slate-600">encrypted</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}
