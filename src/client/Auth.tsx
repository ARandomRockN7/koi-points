import { useEffect, useState, type FormEvent } from 'react';
import { api, ROLE_LABEL, type Role } from './api';
import { ThemeToggle, VersionBadge } from './Extras';
import { Field } from './ui';

type Entry = 'khoi' | 'observer';

const ENTRY_COPY: Record<Entry, { title: string; blurb: string; signIn: string; create: string }> = {
  khoi: {
    title: 'I am Khoi',
    blurb: 'Log today’s habits and see your points.',
    signIn: 'Sign in as Khoi',
    create: 'Create Khoi’s account',
  },
  observer: {
    title: 'I am Observer',
    blurb: 'See Khoi’s progress. The family reviewer can approve points and rewards.',
    signIn: 'Sign in as Observer',
    create: 'Create an Observer account',
  },
};

export function AuthScreen({
  info,
  onDone,
}: {
  info: {
    needsSetup: boolean;
    setupEnabled: boolean;
    storage: string;
    join?: { khoi: boolean; observer: boolean };
  };
  onDone: () => void;
}) {
  const invite = location.hash.startsWith('#invite=') ? decodeURIComponent(location.hash.slice(8)) : null;
  const [inviteInfo, setInviteInfo] = useState<{ email: string; name: string; role: Role } | null>(null);
  const [entry, setEntry] = useState<Entry | null>(null);
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [f, setF] = useState({ email: '', password: '', name: '' });
  const bind = (k: keyof typeof f) => ({
    value: f[k],
    onChange: (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value }),
  });
  const canCreate = entry ? (info.join?.[entry] ?? true) : false;

  useEffect(() => {
    if (invite) api('auth/invite', { token: invite }).then(setInviteInfo, (e) => setError(e.message));
  }, [invite]);

  const submit = (path: string, body: object) => async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      await api(path, body);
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
          <p>Habits, progress and family rewards</p>
        </header>
        <div className="panel-body">
          {error && (
            <p className="alert error" role="alert">
              {error}
            </p>
          )}
          {invite ? (
            inviteInfo ? (
              <form
                className="form"
                onSubmit={submit('auth/accept', { token: invite, password: f.password })}
              >
                <h2>Welcome, {inviteInfo.name}</h2>
                <p>
                  You’ve been invited as <strong>{ROLE_LABEL[inviteInfo.role]}</strong> with{' '}
                  {inviteInfo.email}.
                </p>
                <Field label="Choose a password" hint="At least 10 characters.">
                  <input
                    type="password"
                    autoComplete="new-password"
                    minLength={10}
                    required
                    {...bind('password')}
                  />
                </Field>
                <button className="btn primary" disabled={busy}>
                  Create account
                </button>
              </form>
            ) : (
              error && (
                <a
                  className="btn"
                  href="/"
                  onClick={(e) => {
                    e.preventDefault();
                    onDone();
                  }}
                >
                  Go to sign in
                </a>
              )
            )
          ) : !entry ? (
            <div className="entry-pick">
              <h2>Who’s signing in?</h2>
              <p className="muted">Khoi logs his habits. An Observer follows along with the family.</p>
              <div className="entry-grid">
                {(['khoi', 'observer'] as Entry[]).map((id) => (
                  <button
                    key={id}
                    type="button"
                    className={`entry-card ${id}`}
                    onClick={() => {
                      setEntry(id);
                      setCreating(false);
                      setError('');
                    }}
                  >
                    <strong>{ENTRY_COPY[id].title}</strong>
                    <span>{ENTRY_COPY[id].blurb}</span>
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <form
              className="form"
              onSubmit={submit(creating ? 'auth/join' : 'auth/login', {
                entry,
                email: f.email,
                password: f.password,
                ...(creating ? { name: f.name } : {}),
              })}
            >
              <button
                type="button"
                className="btn small entry-back"
                onClick={() => {
                  setEntry(null);
                  setCreating(false);
                  setError('');
                }}
              >
                Back
              </button>
              <h2>{creating ? ENTRY_COPY[entry].create : ENTRY_COPY[entry].signIn}</h2>
              <p className="muted small">{ENTRY_COPY[entry].blurb}</p>
              {creating && (
                <Field label="Your name">
                  <input required maxLength={60} autoComplete="name" {...bind('name')} />
                </Field>
              )}
              <Field label="Email">
                <input type="email" autoComplete="username" required {...bind('email')} />
              </Field>
              <Field label="Password" hint={creating ? 'At least 10 characters.' : undefined}>
                <input
                  type="password"
                  autoComplete={creating ? 'new-password' : 'current-password'}
                  minLength={creating ? 10 : undefined}
                  required
                  {...bind('password')}
                />
              </Field>
              <button className="btn primary" disabled={busy}>
                {busy
                  ? creating
                    ? 'Creating account…'
                    : 'Signing in…'
                  : creating
                    ? 'Create account'
                    : 'Sign in'}
              </button>
              {canCreate && (
                <button
                  type="button"
                  className="btn"
                  onClick={() => {
                    setCreating(!creating);
                    setError('');
                  }}
                >
                  {creating ? 'I already have an account' : 'Create an account'}
                </button>
              )}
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
