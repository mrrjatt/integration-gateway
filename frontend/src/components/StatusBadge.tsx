import { JobStatus } from '../types';

const CONFIG: Record<JobStatus, { label: string; classes: string }> = {
  pending:    { label: 'Pending',    classes: 'bg-yellow-100 text-yellow-800' },
  processing: { label: 'Processing', classes: 'bg-blue-100 text-blue-800 animate-pulse' },
  completed:  { label: 'Completed',  classes: 'bg-green-100 text-green-800' },
  failed:     { label: 'Failed',     classes: 'bg-red-100 text-red-800' },
};

export function StatusBadge({ status }: { status: JobStatus }) {
  const { label, classes } = CONFIG[status] ?? CONFIG.pending;
  return <span className={`badge ${classes}`}>{label}</span>;
}
