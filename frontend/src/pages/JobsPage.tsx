import { Link } from 'react-router-dom';
import { useAuth } from '../hooks/useAuth';
import { useJobs } from '../hooks/useJobs';
import { StatusBadge } from '../components/StatusBadge';
import { Spinner } from '../components/Spinner';

export default function JobsPage() {
  const { apiKey } = useAuth();
  const { jobs, loading, refetch } = useJobs(apiKey);

  return (
    <div className="p-8 max-w-5xl mx-auto">
      <div className="mb-6 flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Jobs</h1>
          <p className="text-slate-500 text-sm mt-1">
            Live list · auto-refreshes every 4 seconds
          </p>
        </div>
        <div className="flex gap-3">
          <button onClick={refetch} className="btn-secondary">
            {loading ? <Spinner size={4} /> : '🔄'} Refresh
          </button>
          <Link to="/playground" className="btn-primary">
            + Submit job
          </Link>
        </div>
      </div>

      <div className="card overflow-hidden">
        {jobs.length === 0 && !loading ? (
          <div className="p-12 text-center text-slate-400">
            <p className="text-3xl mb-2">📭</p>
            <p>No jobs found. Submit one from the Playground.</p>
          </div>
        ) : (
          <table className="min-w-full text-sm">
            <thead className="bg-slate-50 border-b border-slate-100">
              <tr>
                <th className="px-6 py-3 text-left text-xs font-semibold text-slate-500 uppercase tracking-wide">Job ID</th>
                <th className="px-6 py-3 text-left text-xs font-semibold text-slate-500 uppercase tracking-wide">Status</th>
                <th className="px-6 py-3 text-left text-xs font-semibold text-slate-500 uppercase tracking-wide">Idempotency Key</th>
                <th className="px-6 py-3 text-left text-xs font-semibold text-slate-500 uppercase tracking-wide">Attempts</th>
                <th className="px-6 py-3 text-left text-xs font-semibold text-slate-500 uppercase tracking-wide">Created</th>
                <th className="px-6 py-3" />
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-50">
              {jobs.map((job) => (
                <tr key={job.jobId} className="hover:bg-slate-50 transition-colors">
                  <td className="px-6 py-3 font-mono text-xs text-slate-600">
                    {job.jobId.slice(0, 18)}…
                  </td>
                  <td className="px-6 py-3">
                    <StatusBadge status={job.status} />
                  </td>
                  <td className="px-6 py-3 font-mono text-xs text-slate-400">
                    {job.idempotencyKey ?? '—'}
                  </td>
                  <td className="px-6 py-3 text-slate-500 text-center">{job.attempts}</td>
                  <td className="px-6 py-3 text-slate-500">
                    {new Date(job.createdAt).toLocaleString()}
                  </td>
                  <td className="px-6 py-3 text-right">
                    <Link
                      to={`/jobs/${job.jobId}`}
                      className="text-brand-600 hover:underline text-xs"
                    >
                      Details →
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
