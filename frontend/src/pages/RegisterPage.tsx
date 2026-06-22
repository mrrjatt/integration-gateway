import { useState, FormEvent } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { registerPartner } from '../api';
import { useAuth } from '../hooks/useAuth';
import { Spinner } from '../components/Spinner';

export default function RegisterPage() {
  const { setApiKey } = useAuth();
  const navigate = useNavigate();

  const [name, setName] = useState('');
  const [callbackUrl, setCallbackUrl] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [revealed, setRevealed] = useState<{ apiKey: string; prefix: string } | null>(null);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      const res = await registerPartner(name.trim(), callbackUrl.trim() || undefined);
      setRevealed({ apiKey: res.apiKey, prefix: res.apiKeyPrefix });
      setApiKey(res.apiKey);
    } catch (err: unknown) {
      const msg = (err as { response?: { data?: { error?: string } } })?.response?.data?.error;
      setError(msg ?? 'Registration failed');
    } finally {
      setLoading(false);
    }
  }

  if (revealed) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-4">
        <div className="card p-8 w-full max-w-md">
          <div className="text-center mb-6">
            <span className="text-5xl">🎉</span>
            <h1 className="text-2xl font-bold mt-3 text-slate-900">You're registered!</h1>
            <p className="text-slate-500 text-sm mt-1">
              Copy your API key now — it won't be shown again.
            </p>
          </div>

          <div className="bg-slate-900 rounded-lg p-4 mb-4">
            <p className="text-xs text-slate-400 mb-1 font-mono">API Key</p>
            <p className="font-mono text-sm text-green-400 break-all">{revealed.apiKey}</p>
          </div>

          <button
            onClick={() => navigator.clipboard.writeText(revealed.apiKey)}
            className="btn-secondary w-full mb-3"
          >
            📋 Copy to clipboard
          </button>

          <button
            onClick={() => navigate('/dashboard')}
            className="btn-primary w-full"
          >
            Go to Dashboard →
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 flex items-center justify-center p-4">
      <div className="card p-8 w-full max-w-md">
        <div className="text-center mb-8">
          <span className="text-4xl">⚡</span>
          <h1 className="text-2xl font-bold mt-3 text-slate-900">Create an account</h1>
          <p className="text-slate-500 text-sm mt-1">Integration Gateway Developer Console</p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="label">Company / Partner name *</label>
            <input
              className="input"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Acme Insurance Inc."
              required
            />
          </div>

          <div>
            <label className="label">Webhook callback URL (optional)</label>
            <input
              className="input"
              type="url"
              value={callbackUrl}
              onChange={(e) => setCallbackUrl(e.target.value)}
              placeholder="https://your-server.com/webhook"
            />
            <p className="text-xs text-slate-400 mt-1">
              We'll POST job results here when processing completes.
            </p>
          </div>

          {error && (
            <div className="bg-red-50 border border-red-200 text-red-700 text-sm rounded-lg px-4 py-3">
              {error}
            </div>
          )}

          <button type="submit" disabled={loading || !name.trim()} className="btn-primary w-full">
            {loading ? <Spinner size={4} /> : null}
            {loading ? 'Creating…' : 'Create account'}
          </button>
        </form>

        <p className="text-center text-sm text-slate-500 mt-6">
          Already have a key?{' '}
          <Link to="/login" className="text-brand-600 hover:underline">
            Sign in
          </Link>
        </p>
      </div>
    </div>
  );
}
