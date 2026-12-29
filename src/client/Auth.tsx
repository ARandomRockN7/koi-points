import { useState, type FormEvent } from 'react';
import { api } from './api';
import { ThemeToggle, VersionBadge } from './Extras';
import { withMotion } from './motion';
import { Field } from './ui';

type Entry = 'khoi' | 'observer';

const ENTRY_COPY: Record<Entry, { title: string; blurb: string; signIn: string }> = {
  khoi: {
    title: 'I am Khoi',
    blurb: 'Log today’s habits and see your points.',
    signIn: 'Sign in as Khoi',
  },
  observer: {
    title: 'I am Observer',
    blurb: 'See Khoi’s progress. The family reviewer can approve points and rewards.',
    signIn: 'Sign in as Observer',
  },
};

export function AuthScreen({
  onDone,
}: {
  info?: {
    needsSetup: boolean;
    setupEnabled: boolean;
    storage: string;
  };
  onDone: () => void;
}) {
  const invite = location.hash.startsWith('#invite=');
  const [entry, setEntry] = useState<Entry | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [f, setF] = useState({ email: '', password: '' });
  const bind = (k: keyof typeof f) => ({
    value: f[k],
    onChange: (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value }),
  });

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      await api('auth/login', { entry, email: f.email, password: f.password });
      onDone();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className="center-screen auth">
      <section className="panel auth-card">
        <header className="auth-head">
          <h1>Khoi’s points</h1>
          <p>Habits, progress and rewards</p>
        </header>
        <div className="panel-body">
          {error && (
            <p className="alert error" role="alert">
              {error}
            </p>
          )}
          {invite && (
            <p className="muted">
              Accounts are created by the family. Sign in with the email and password you were given.
            </p>
          )}
          {!entry ? (
            <div className="entry-pick auth-step" key="pick">
              <h2>Who’s signing in?</h2>
              <p className="muted">Khoi logs his habits. An Observer follows his progress.</p>
              <div className="entry-grid">
                {(['khoi', 'observer'] as Entry[]).map((id) => (
                  <button
                    key={id}
                    type="button"
                    className={`entry-card ${id}`}
                    onClick={() =>
                      withMotion(() => {
                        setEntry(id);
                        setError('');
                      })
                    }
                  >
                    <strong>{ENTRY_COPY[id].title}</strong>
                    <span>{ENTRY_COPY[id].blurb}</span>
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <form className="form auth-step" key={entry} onSubmit={submit}>
              <button
                type="button"
                className="btn small entry-back"
                onClick={() =>
                  withMotion(() => {
                    setEntry(null);
                    setError('');
                  })
                }
              >
                Back
              </button>
              <h2>{ENTRY_COPY[entry].signIn}</h2>
              <p className="muted small">{ENTRY_COPY[entry].blurb}</p>
              <Field label="Email">
                <input type="email" autoComplete="username" required {...bind('email')} />
              </Field>
              <Field label="Password">
                <input type="password" autoComplete="current-password" required {...bind('password')} />
              </Field>
              <button className="btn primary" disabled={busy} aria-busy={busy || undefined}>
                {busy ? 'Signing in…' : 'Sign in'}
              </button>
            </form>
          )}
        </div>
      </section>
      <div className="auth-tools">
        <ThemeToggle />
        <VersionBadge />
      </div>
    </main>
  );
}
