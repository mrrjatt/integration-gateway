import { useState, useRef, useCallback } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../hooks/useAuth';
import { submitJob, getJob } from '../api';
import { JobDetail } from '../types';
import { StatusBadge } from '../components/StatusBadge';
import { Spinner } from '../components/Spinner';
import { v4 as uuidv4 } from 'uuid';

type StepId = 'idle' | 'submitting' | 'polling' | 'done' | 'error';

interface LogEntry {
  ts: string;
  level: 'info' | 'success' | 'error' | 'warn';
  msg: string;
}

function log(entries: LogEntry[], level: LogEntry['level'], msg: string): LogEntry[] {
  return [...entries, { ts: new Date().toISOString(), level, msg }];
}

const LEVEL_COLOR: Record<LogEntry['level'], string> = {
  info:    'text-slate-400',
  success: 'text-green-400',
  error:   'text-red-400',
  warn:    'text-yellow-400',
};

const DEFAULT_META = JSON.stringify(
  { claimRef: 'CLM-2024-001', applicantName: 'Jane Doe', policyType: 'health', priority: 'high' },
  null,
  2,
);

export default function PlaygroundPage() {
  const { apiKey } = useAuth();

  // Form state
  const [metaStr, setMetaStr] = useState(DEFAULT_META);
  const [metaError, setMetaError] = useState<string | null>(null);
  const [files, setFiles] = useState<File[]>([]);
  const [useIdempotency, setUseIdempotency] = useState(true);
  const [idempotencyKey, setIdempotencyKey] = useState(() => `play-${uuidv4()}`);
  const fileRef = useRef<HTMLInputElement>(null);

  // Pipeline state
  const [step, setStep] = useState<StepId>('idle');
  const [logs, setLogs] = useState<LogEntry[]>([]);
  const [submittedJob, setSubmittedJob] = useState<{ jobId: string; statusUrl: string } | null>(null);
  const [jobDetail, setJobDetail] = useState<JobDetail | null>(null);
  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const appendLog = useCallback((level: LogEntry['level'], msg: string) => {
    setLogs((prev) => log(prev, level, msg));
  }, []);

  function validateMeta(): Record<string, unknown> | null {
    try {
      const parsed = JSON.parse(metaStr);
      setMetaError(null);
      return parsed;
    } catch {
      setMetaError('Invalid JSON — fix before submitting');
      return null;
    }
  }

  function handleFiles(e: React.ChangeEvent<HTMLInputElement>) {
    setFiles(Array.from(e.target.files ?? []));
  }

  function removeFile(i: number) {
    setFiles((prev) => prev.filter((_, idx) => idx !== i));
  }

  function resetIdempotencyKey() {
    setIdempotencyKey(`play-${uuidv4()}`);
  }

  function resetAll() {
    if (pollRef.current) clearInterval(pollRef.current);
    setStep('idle');
    setLogs([]);
    setSubmittedJob(null);
    setJobDetail(null);
    resetIdempotencyKey();
    setFiles([]);
    if (fileRef.current) fileRef.current.value = '';
  }

  async function handleSubmit() {
    if (!apiKey) return;
    const metadata = validateMeta();
    if (!metadata) return;

    if (files.length === 0) {
      appendLog('warn', 'No files attached — add at least one PDF or image.');
      return;
    }

    setStep('submitting');
    setLogs([]);
    setJobDetail(null);
    appendLog('info', '→ POST /v1/jobs (multipart/form-data)');
    if (useIdempotency) appendLog('info', `  Idempotency-Key: ${idempotencyKey}`);

    try {
      const res = await submitJob(
        apiKey,
        metadata,
        files,
        useIdempotency ? idempotencyKey : undefined,
      );
      setSubmittedJob(res);
      appendLog('success', `✓ 202 Accepted — jobId: ${res.jobId}`);
      appendLog('info', `  Polling status every 2 s…`);
      setStep('polling');

      // Start polling
      pollRef.current = setInterval(async () => {
        try {
          const detail = await getJob(apiKey, res.jobId);
          setJobDetail(detail);

          if (detail.status === 'pending') {
            appendLog('info', '  … pending');
          } else if (detail.status === 'processing') {
            appendLog('info', '  … processing');
          } else if (detail.status === 'completed') {
            clearInterval(pollRef.current!);
            appendLog('success', '✓ Job completed! Report is ready.');
            setStep('done');
          } else if (detail.status === 'failed') {
            clearInterval(pollRef.current!);
            appendLog('error', `✗ Job failed: ${detail.errorMessage ?? 'unknown error'}`);
            setStep('error');
          }
        } catch {
          appendLog('warn', '  Poll error — retrying…');
        }
      }, 2000);
    } catch (err: unknown) {
      const msg = (err as { response?: { data?: { error?: string } } })?.response?.data?.error
        ?? (err instanceof Error ? err.message : 'Unknown error');
      appendLog('error', `✗ Submission failed: ${msg}`);
      setStep('error');
    }
  }

  const isRunning = step === 'submitting' || step === 'polling';
  const formatBytes = (n: number) =>
    n < 1024 ? `${n} B` : n < 1024 ** 2 ? `${(n / 1024).toFixed(1)} KB` : `${(n / 1024 ** 2).toFixed(1)} MB`;

  return (
    <div className="p-8 max-w-5xl mx-auto">
      <div className="mb-6">
        <h1 className="text-2xl font-bold text-slate-900">API Playground</h1>
        <p className="text-slate-500 text-sm mt-1">
          Submit a test job and watch it move through the pipeline in real time.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* ── Left: form ────────────────────────────────────────────────────── */}
        <div className="space-y-5">
          {/* Metadata */}
          <div className="card p-5">
            <label className="label">Job Metadata (JSON)</label>
            <textarea
              className={`input font-mono text-xs h-36 resize-none ${metaError ? 'border-red-400 focus:ring-red-400' : ''}`}
              value={metaStr}
              onChange={(e) => setMetaStr(e.target.value)}
              spellCheck={false}
              disabled={isRunning}
            />
            {metaError && <p className="text-red-500 text-xs mt-1">{metaError}</p>}
          </div>

          {/* Files */}
          <div className="card p-5">
            <label className="label">Attachments</label>
            <div
              className="border-2 border-dashed border-slate-300 rounded-lg p-6 text-center cursor-pointer hover:border-brand-400 transition-colors"
              onClick={() => fileRef.current?.click()}
            >
              <p className="text-slate-400 text-sm">📎 Click to attach PDFs or images</p>
              <p className="text-slate-400 text-xs mt-1">Max 25 MB per file</p>
            </div>
            <input
              ref={fileRef}
              type="file"
              multiple
              accept=".pdf,image/*"
              className="hidden"
              onChange={handleFiles}
              disabled={isRunning}
            />
            {files.length > 0 && (
              <ul className="mt-3 space-y-1">
                {files.map((f, i) => (
                  <li key={i} className="flex items-center justify-between text-xs bg-slate-50 rounded px-3 py-2">
                    <span className="text-slate-700 truncate max-w-[200px]">{f.name}</span>
                    <span className="text-slate-400 mr-3">{formatBytes(f.size)}</span>
                    <button
                      onClick={() => removeFile(i)}
                      className="text-red-400 hover:text-red-600 shrink-0"
                      disabled={isRunning}
                    >✕</button>
                  </li>
                ))}
              </ul>
            )}
          </div>

          {/* Idempotency */}
          <div className="card p-5">
            <div className="flex items-center justify-between mb-2">
              <label className="label mb-0">Idempotency Key</label>
              <label className="flex items-center gap-2 text-sm text-slate-600 cursor-pointer">
                <input
                  type="checkbox"
                  checked={useIdempotency}
                  onChange={(e) => setUseIdempotency(e.target.checked)}
                  disabled={isRunning}
                  className="rounded"
                />
                Enable
              </label>
            </div>
            <div className="flex gap-2">
              <input
                className="input font-mono text-xs flex-1"
                value={idempotencyKey}
                onChange={(e) => setIdempotencyKey(e.target.value)}
                disabled={!useIdempotency || isRunning}
              />
              <button
                onClick={resetIdempotencyKey}
                className="btn-secondary text-xs px-3"
                disabled={!useIdempotency || isRunning}
                title="Generate new key"
              >
                ↺
              </button>
            </div>
            <p className="text-xs text-slate-400 mt-2">
              Retrying with the same key won't create a duplicate job.
            </p>
          </div>

          {/* Actions */}
          <div className="flex gap-3">
            <button
              onClick={handleSubmit}
              disabled={isRunning || files.length === 0}
              className="btn-primary flex-1"
            >
              {isRunning ? <Spinner size={4} /> : '▶'}
              {step === 'submitting' ? 'Submitting…' : step === 'polling' ? 'Processing…' : 'Submit Job'}
            </button>
            {step !== 'idle' && (
              <button onClick={resetAll} className="btn-secondary" disabled={isRunning && step === 'submitting'}>
                Reset
              </button>
            )}
          </div>
        </div>

        {/* ── Right: live output ────────────────────────────────────────────── */}
        <div className="space-y-5">
          {/* Pipeline stages */}
          <div className="card p-5">
            <h2 className="font-semibold text-slate-800 mb-4">Pipeline Stages</h2>
            <div className="space-y-3">
              {[
                { id: 'idle',       label: 'Submit', icon: '📤', active: step === 'submitting' },
                { id: 'auth',       label: 'Auth + Validation', icon: '🔐', active: step === 'submitting' },
                { id: 'store',      label: 'Store (encrypted)', icon: '🔒', active: step === 'submitting' },
                { id: 'queue',      label: 'Enqueue async job', icon: '📬', active: step === 'polling' },
                { id: 'process',    label: 'Processing (2–10 s)', icon: '⚙️', active: step === 'polling' && jobDetail?.status === 'processing' },
                { id: 'pdf',        label: 'Generate PDF report', icon: '📄', active: step === 'polling' && jobDetail?.status === 'processing' },
                { id: 'webhook',    label: 'Deliver webhook', icon: '🔔', active: step === 'done' },
                { id: 'done',       label: 'Complete', icon: '✅', active: step === 'done' },
              ].map(({ id, label, icon, active }) => {
                const isDone =
                  (id === 'done' && step === 'done') ||
                  (id !== 'done' && step === 'done') ||
                  (id === 'Submit' && (step === 'polling' || step === 'done'));

                let dotClass = 'w-3 h-3 rounded-full border-2 border-slate-300 bg-white';
                if (active) dotClass = 'w-3 h-3 rounded-full bg-brand-500 animate-pulse';
                else if (step === 'done' || (step === 'polling' && id === 'idle') || (step === 'polling' && id === 'auth') || (step === 'polling' && id === 'store') || (step === 'polling' && id === 'queue')) {
                  dotClass = 'w-3 h-3 rounded-full bg-green-500';
                }

                return (
                  <div key={id} className="flex items-center gap-3">
                    <div className={dotClass} />
                    <span className="text-sm text-slate-600">
                      <span className="mr-2">{icon}</span>{label}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Terminal log */}
          <div className="card overflow-hidden">
            <div className="bg-slate-900 px-4 py-2 flex items-center justify-between">
              <span className="text-slate-400 text-xs font-mono">terminal</span>
              <div className="flex gap-1">
                <span className="w-3 h-3 rounded-full bg-red-500" />
                <span className="w-3 h-3 rounded-full bg-yellow-500" />
                <span className="w-3 h-3 rounded-full bg-green-500" />
              </div>
            </div>
            <div className="bg-slate-900 p-4 h-48 overflow-y-auto font-mono text-xs">
              {logs.length === 0 ? (
                <span className="text-slate-600">$ waiting for submission…</span>
              ) : (
                logs.map((entry, i) => (
                  <div key={i} className="flex gap-2 mb-0.5">
                    <span className="text-slate-600 shrink-0">{entry.ts.slice(11, 19)}</span>
                    <span className={LEVEL_COLOR[entry.level]}>{entry.msg}</span>
                  </div>
                ))
              )}
              {isRunning && (
                <div className="flex items-center gap-2 mt-1">
                  <Spinner size={3} />
                  <span className="text-slate-500">running…</span>
                </div>
              )}
            </div>
          </div>

          {/* Result card */}
          {jobDetail && (
            <div className="card p-5">
              <div className="flex items-center justify-between mb-3">
                <h2 className="font-semibold text-slate-800">Result</h2>
                <StatusBadge status={jobDetail.status} />
              </div>
              <dl className="text-sm space-y-2">
                <div className="flex justify-between">
                  <dt className="text-slate-500">Job ID</dt>
                  <dd className="font-mono text-xs text-slate-700 truncate max-w-[200px]">{jobDetail.jobId}</dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-slate-500">Attachments</dt>
                  <dd>{jobDetail.attachments.length}</dd>
                </div>
              </dl>
              <div className="mt-4 flex gap-2">
                {jobDetail.status === 'completed' && jobDetail.downloadUrl && (
                  <a href={jobDetail.downloadUrl} download className="btn-primary text-xs">
                    ⬇ Download Report
                  </a>
                )}
                {submittedJob && (
                  <Link to={`/jobs/${submittedJob.jobId}`} className="btn-secondary text-xs">
                    View Full Detail →
                  </Link>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
