import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../hooks/useAuth';
import { useJobs } from '../hooks/useJobs';
import { getPartnerProfile } from '../api';
import { PartnerProfile } from '../types';
import { StatusBadge } from '../components/StatusBadge';
import { Spinner } from '../components/Spinner';

function StatCard({ label, value, color }: { label: string; value: number; color: string }) {
  return (
    <div className="card p-5">
      <p className="text-sm text-slate-500">{label}</p>
      <p className={`text-3xl font-bold mt-1 ${color}`}>{value}</p>
    </div>
  );
}

export default function DashboardPage() {
  const { apiKey } = useAuth();
  const { jobs, loading } = useJobs(apiKey);
  const [profile, setProfile] = useState<PartnerProfile | null>(null);

  useEffect(() => {
    if (!apiKey) return;
    getPartnerProfile(apiKey).then(setProfile).catch(() => {});
  }, [apiKey]);

  const counts = {
    total:      jobs.length,
    pending:    jobs.filter((j) => j.status === 'pending').length,
    processing: jobs.filter((j) => j.status === 'processing').length,
    completed:  jobs.filter((j) => j.status === 'completed').length,
    failed:     jobs.filter((j) => j.status === 'failed').length,
  };

  return (
    <div className="p-8 max-w-5xl mx-auto">
      {/* Header */}
      <div className="mb-8">
        <h1 className="text-2xl font-bold text-slate-900">Dashboard</h1>
        {profile && (
          <p className="text-slate-500 text-sm mt-1">
            Welcome back, <span className="font-medium text-slate-700">{profile.name}</span>
            {' '}· Key prefix:{' '}
            <span className="font-mono bg-slate-100 px-1 rounded text-xs">{profile.apiKeyPrefix}…</span>
          </p>
        )}
      </div>

      {/* Stats */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 mb-8">
        <StatCard label="Total Jobs"  value={counts.total}      color="text-slate-800" />
        <StatCard label="Completed"   value={counts.completed}   color="text-green-600" />
        <StatCard label="Processing"  value={counts.processing}  color="text-blue-600"  />
        <StatCard label="Failed"      value={counts.failed}      color="text-red-600"   />
      </div>

      {/* Recent jobs */}
      <div className="card overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
          <h2 className="font-semibold text-slate-800">Recent Jobs</h2>
          <Link to="/jobs" className="text-sm text-brand-600 hover:underline">
            View all →
          </Link>
        </div>

        {loading && jobs.length === 0 ? (
          <div className="p-8 flex justify-center">
            <Spinner />
          </div>
        ) : jobs.length === 0 ? (
          <div className="p-8 text-center text-slate-400">
            <p className="text-3xl mb-2">📭</p>
            <p className="text-sm">No jobs yet. Use the API Playground to submit your first job.</p>
            <Link to="/playground" className="btn-primary mt-4 inline-flex">
              Open Playground
            </Link>
          </div>
        ) : (
          <table className="min-w-full text-sm">
            <thead className="bg-slate-50 border-b border-slate-100">
              <tr>
                <th className="px-6 py-3 text-left text-xs font-semibold text-slate-500 uppercase tracking-wide">Job ID</th>
                <th className="px-6 py-3 text-left text-xs font-semibold text-slate-500 uppercase tracking-wide">Status</th>
                <th className="px-6 py-3 text-left text-xs font-semibold text-slate-500 uppercase tracking-wide">Created</th>
                <th className="px-6 py-3" />
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-50">
              {jobs.slice(0, 8).map((job) => (
                <tr key={job.jobId} className="hover:bg-slate-50 transition-colors">
                  <td className="px-6 py-3 font-mono text-xs text-slate-600 truncate max-w-[180px]">
                    {job.jobId}
                  </td>
                  <td className="px-6 py-3">
                    <StatusBadge status={job.status} />
                  </td>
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
