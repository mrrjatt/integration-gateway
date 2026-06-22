import { useEffect, useState, FormEvent } from 'react';
import { useAuth } from '../hooks/useAuth';
import { getPartnerProfile, regenerateApiKey, updateCallbackUrl } from '../api';
import { PartnerProfile } from '../types';
import { Spinner } from '../components/Spinner';

export default function SettingsPage() {
  const { apiKey, setApiKey } = useAuth();
  const [profile, setProfile] = useState<PartnerProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [callbackUrl, setCallbackUrl] = useState('');
  const [savingUrl, setSavingUrl] = useState(false);
  const [regenerating, setRegenerating] = useState(false);
  const [newKey, setNewKey] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  function showToast(msg: string) {
    setToast(msg);
    setTimeout(() => setToast(null), 3500);
  }

  useEffect(() => {
    if (!apiKey) return;
    getPartnerProfile(apiKey)
      .then((p) => {
        setProfile(p);
        setCallbackUrl(p.callbackUrl ?? '');
      })
      .finally(() => setLoading(false));
  }, [apiKey]);

  async function handleSaveUrl(e: FormEvent) {
    e.preventDefault();
    if (!apiKey) return;
    setSavingUrl(true);
    try {
      await updateCallbackUrl(apiKey, callbackUrl);
      showToast('Callback URL updated ✅');
    } catch {
      showToast('Failed to update URL ❌');
    } finally {
      setSavingUrl(false);
    }
  }

  async function handleRegenerate() {
    if (!apiKey || !confirm('This will immediately invalidate your current key. Continue?')) return;
    setRegenerating(true);
    try {
      const { apiKey: fresh } = await regenerateApiKey(apiKey);
      setNewKey(fresh);
      setApiKey(fresh);
      showToast('API key rotated ✅');
    } catch {
      showToast('Failed to rotate key ❌');
    } finally {
      setRegenerating(false);
    }
  }

  if (loading) return <div className="p-8 flex justify-center"><Spinner /></div>;

  return (
    <div className="p-8 max-w-2xl mx-auto">
      {toast && (
        <div className="fixed top-4 right-4 bg-slate-900 text-white text-sm px-4 py-3 rounded-lg shadow-lg z-50">
          {toast}
        </div>
      )}

      <h1 className="text-2xl font-bold text-slate-900 mb-8">Settings</h1>

      {/* Profile */}
      <section className="card p-6 mb-6">
        <h2 className="font-semibold text-slate-800 mb-4">Partner Profile</h2>
        <dl className="space-y-3 text-sm">
          <div className="flex justify-between">
            <dt className="text-slate-500">Partner ID</dt>
            <dd className="font-mono text-xs text-slate-600">{profile?.partnerId}</dd>
          </div>
          <div className="flex justify-between">
            <dt className="text-slate-500">Name</dt>
            <dd className="font-medium">{profile?.name}</dd>
          </div>
          <div className="flex justify-between">
            <dt className="text-slate-500">Member since</dt>
            <dd>{profile ? new Date(profile.createdAt).toLocaleDateString() : '—'}</dd>
          </div>
        </dl>
      </section>

      {/* API Key */}
      <section className="card p-6 mb-6">
        <h2 className="font-semibold text-slate-800 mb-1">API Key</h2>
        <p className="text-sm text-slate-500 mb-4">
          Your key is never stored in plaintext. Only the prefix is visible here.
        </p>
        <div className="flex items-center gap-3 bg-slate-50 rounded-lg p-3 border border-slate-200 mb-4">
          <span className="font-mono text-sm text-slate-700">
            {newKey ? newKey : `${profile?.apiKeyPrefix}${'•'.repeat(24)}`}
          </span>
          {newKey && (
            <button
              onClick={() => navigator.clipboard.writeText(newKey)}
              className="text-xs text-brand-600 hover:underline shrink-0"
            >
              Copy
            </button>
          )}
        </div>
        {newKey && (
          <div className="bg-yellow-50 border border-yellow-200 text-yellow-800 text-xs rounded-lg p-3 mb-4">
            ⚠️ Copy this key now — it won't be shown again after you leave this page.
          </div>
        )}
        <button
          onClick={handleRegenerate}
          disabled={regenerating}
          className="btn-danger"
        >
          {regenerating ? <Spinner size={4} /> : '🔑'}
          {regenerating ? 'Rotating…' : 'Rotate API Key'}
        </button>
      </section>

      {/* Callback URL */}
      <section className="card p-6">
        <h2 className="font-semibold text-slate-800 mb-1">Webhook Callback URL</h2>
        <p className="text-sm text-slate-500 mb-4">
          We'll POST signed job results here when processing completes.
        </p>
        <form onSubmit={handleSaveUrl} className="space-y-3">
          <input
            className="input"
            type="url"
            value={callbackUrl}
            onChange={(e) => setCallbackUrl(e.target.value)}
            placeholder="https://your-server.com/webhook"
          />
          <div className="bg-slate-50 rounded-lg p-3 border border-slate-200 text-xs text-slate-500 font-mono">
            <p className="font-semibold text-slate-700 mb-1">Signature verification (Node.js)</p>
            <pre className="overflow-auto">{`const crypto = require('crypto');
const sig = req.headers['x-signature-256'];
const expected = 'sha256=' + crypto
  .createHmac('sha256', YOUR_WEBHOOK_SECRET)
  .update(JSON.stringify(req.body))
  .digest('hex');
if (sig !== expected) return res.status(401).end();`}</pre>
          </div>
          <button type="submit" disabled={savingUrl} className="btn-primary">
            {savingUrl ? <Spinner size={4} /> : null}
            {savingUrl ? 'Saving…' : 'Save URL'}
          </button>
        </form>
      </section>
    </div>
  );
}
