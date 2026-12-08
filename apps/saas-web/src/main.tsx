import { StrictMode, useCallback, useEffect, useState, type CSSProperties, type FormEvent } from 'react';
import { createRoot } from 'react-dom/client';
import { api, ApiError, type AppDeletionRequest, type Overview } from './api';

const card: CSSProperties = { background: '#fff', borderRadius: 8, padding: 16, boxShadow: '0 1px 3px rgba(0,0,0,.1)' };
const cell: CSSProperties = { textAlign: 'left', padding: '8px 12px', borderBottom: '1px solid #e5e7ee' };
const button: CSSProperties = { padding: '8px 14px', borderRadius: 6, border: 0, background: '#3b4cca', color: '#fff', cursor: 'pointer' };

const message = (error: unknown) => (error instanceof Error ? error.message : 'Something went wrong');

function SignIn({ onDone }: { onDone: (name: string) => void }) {
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setBusy(true);
    setError('');
    try {
      onDone((await api.signIn(String(form.get('email')), String(form.get('password')))).name);
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} style={{ ...card, maxWidth: 360, margin: '80px auto', display: 'grid', gap: 12 }}>
      <h1 style={{ margin: 0, fontSize: 20 }}>Operator sign-in</h1>
      <input name="email" type="email" placeholder="Email" autoComplete="username" required style={{ padding: 8 }} />
      <input name="password" type="password" placeholder="Password" autoComplete="current-password" required style={{ padding: 8 }} />
      {error && <div role="alert" style={{ color: '#b42318' }}>{error}</div>}
      <button type="submit" disabled={busy} style={button}>{busy ? 'Signing in…' : 'Sign in'}</button>
    </form>
  );
}

function Requests({ onChanged }: { onChanged: () => void }) {
  const [rows, setRows] = useState<AppDeletionRequest[]>([]);
  const [error, setError] = useState('');

  const load = useCallback(() => api.deletionRequests().then(setRows).catch((e) => setError(message(e))), []);
  useEffect(() => { load(); }, [load]);

  async function decide(id: number, decision: 'approve' | 'reject') {
    const note = window.prompt('Review note (optional)') ?? '';
    try {
      await api.review(id, decision, note);
      await load();
      onChanged();
    } catch (e) {
      setError(message(e));
    }
  }

  return (
    <section style={card}>
      <h2 style={{ marginTop: 0, fontSize: 16 }}>App deletion requests</h2>
      <p style={{ margin: '0 0 8px', color: '#5b6275' }}>Decisions are recorded only; no data is deleted.</p>
      {error && <div role="alert" style={{ color: '#b42318' }}>{error}</div>}
      <table style={{ width: '100%', borderCollapse: 'collapse' }}>
        <thead><tr><th style={cell}>Requested by</th><th style={cell}>Reason</th><th style={cell}>Status</th><th style={cell} /></tr></thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.id}>
              <td style={cell}>{row.user_name ?? 'Removed user'}<br /><small>{row.user_email}</small></td>
              <td style={cell}>{row.reason || '—'}</td>
              <td style={cell}>{row.status}{row.review_note ? ` — ${row.review_note}` : ''}</td>
              <td style={cell}>
                {row.status === 'pending' && (
                  <>
                    <button style={button} onClick={() => decide(row.id, 'approve')}>Approve</button>{' '}
                    <button style={{ ...button, background: '#6b7280' }} onClick={() => decide(row.id, 'reject')}>Reject</button>
                  </>
                )}
              </td>
            </tr>
          ))}
          {rows.length === 0 && <tr><td style={cell} colSpan={4}>No requests.</td></tr>}
        </tbody>
      </table>
    </section>
  );
}

function Dashboard({ name, onSignOut }: { name: string; onSignOut: () => void }) {
  const [overview, setOverview] = useState<Overview | null>(null);
  const [error, setError] = useState('');

  const load = useCallback(() => {
    api.overview().then(setOverview).catch((e) => {
      if (e instanceof ApiError && e.status === 401) onSignOut();
      else setError(message(e));
    });
  }, [onSignOut]);
  useEffect(() => { load(); }, [load]);

  const totals = overview?.totals;
  return (
    <main style={{ maxWidth: 960, margin: '0 auto', padding: 16, display: 'grid', gap: 16 }}>
      <header style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <h1 style={{ margin: 0, fontSize: 20 }}>StayDesk Operator Console</h1>
        <span>{name} <button style={{ ...button, background: '#6b7280' }} onClick={onSignOut}>Sign out</button></span>
      </header>
      {error && <div role="alert" style={{ color: '#b42318' }}>{error}</div>}
      {totals && (
        <section style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(150px,1fr))', gap: 12 }}>
          {([['Active properties', totals.properties], ['Archived', totals.archivedProperties], ['Admins', totals.admins],
            ['Active tenants', totals.activeTenants], ['Pending deletion requests', totals.pendingAppDeletionRequests]] as const).map(([label, value]) => (
            <div key={label} style={card}><div style={{ color: '#5b6275' }}>{label}</div><strong style={{ fontSize: 24 }}>{value}</strong></div>
          ))}
        </section>
      )}
      <section style={card}>
        <h2 style={{ marginTop: 0, fontSize: 16 }}>Portfolio</h2>
        <table style={{ width: '100%', borderCollapse: 'collapse' }}>
          <thead><tr><th style={cell}>Property</th><th style={cell}>Status</th><th style={cell}>Occupancy</th><th style={cell}>Tenants</th></tr></thead>
          <tbody>
            {overview?.properties.map((p) => (
              <tr key={p.id}>
                <td style={cell}>{p.name}{p.city ? `, ${p.city}` : ''}</td>
                <td style={cell}>{p.status}</td>
                <td style={cell}>{p.occupied_beds}/{p.total_beds} beds</td>
                <td style={cell}>{p.active_tenants}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
      <Requests onChanged={load} />
    </main>
  );
}

function App() {
  const [name, setName] = useState<string | null>(null);
  const signOut = useCallback(() => { api.signOut(); setName(null); }, []);
  return name ? <Dashboard name={name} onSignOut={signOut} /> : <SignIn onDone={setName} />;
}

createRoot(document.getElementById('root')!).render(<StrictMode><App /></StrictMode>);
