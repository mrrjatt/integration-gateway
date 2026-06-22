import { useState, FormEvent } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { getPartnerProfile } from '../api';
import { useAuth } from '../hooks/useAuth';
import { Spinner } from '../components/Spinner';

export default function LoginPage() {
  const { setApiKey } = useAuth();
  const navigate = useNavigate();
  const [key, setKey] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      await getPartnerProfile(key.trim());
      setApiKey(key.trim());
      navigate('/dashboard');
    } catch {
      setError('Invalid API key — please check and try again.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen bg-slate-50 flex items-center justify-center p-4">
      <div className="card p-8 w-full max-w-md">
        <div className="text-center mb-8">
          <span className="text-4xl">⚡</span>
          <h1 className="text-2xl font-bold mt-3 text-slate-900">Sign in</h1>
          <p className="text-slate-500 text-sm mt-1">Enter your API key to continue</p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="label">API Key</label>
            <input
              className="input font-mono text-sm"
              value={key}
              onChange={(e) => setKey(e.target.value)}
              placeholder="gw_..."
              required
            />
          </div>

          {error && (
            <div className="bg-red-50 border border-red-200 text-red-700 text-sm rounded-lg px-4 py-3">
              {error}
            </div>
          )}

          <button type="submit" disabled={loading || !key.trim()} className="btn-primary w-full">
            {loading ? <Spinner size={4} /> : null}
            {loading ? 'Verifying…' : 'Sign in'}
          </button>
        </form>

        <p className="text-center text-sm text-slate-500 mt-6">
          Don't have an account?{' '}
          <Link to="/register" className="text-brand-600 hover:underline">
            Register
          </Link>
        </p>
      </div>
    </div>
  );
}
