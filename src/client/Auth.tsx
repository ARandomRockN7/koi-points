import { useEffect, useState, type FormEvent } from 'react';
import { api, ROLE_LABEL, type Role } from './api';
import { ThemeToggle, VersionBadge } from './Extras';
import { Field } from './ui';

function readInvite(): { token: string | null; malformed: boolean } {
  if (!location.hash.startsWith('#invite=')) return { token: null, malformed: false };
  try {
    const token = decodeURIComponent(location.hash.slice(8));
    return token ? { token, malformed: false } : { token: null, malformed: true };
  } catch {
    return { token: null, malformed: true };
  }
}

export function AuthScreen({
  info,
  onDone,
}: {
  info: { needsSetup: boolean; setupEnabled: boolean; storage: string };
  onDone: () => void;
}) {
  const inviteState = readInvite();
  const invite = inviteState.token;
  const [inviteInfo, setInviteInfo] = useState<{ email: string; name: string; role: Role } | null>(null);
  const [inviteStatus, setInviteStatus] = useState<'idle' | 'checking' | 'ready' | 'invalid' | 'offline'>(
    inviteState.malformed ? 'invalid' : invite ? 'checking' : 'idle',
  );
  const [error, setError] = useState(inviteState.malformed ? 'This invitation link is not valid.' : '');
  const [busy, setBusy] = useState(false);
  const [f, setF] = useState({ email: '', password: '', name: '', code: '' });
  const bind = (k: keyof typeof f) => ({
    value: f[k],
    onChange: (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value }),
  });

  const checkInvite = () => {
    if (!invite) return;
    setInviteStatus('checking');
    setError('');
    api('auth/invite', { token: invite }).then(
      (info) => {
        setInviteInfo(info);
        setInviteStatus('ready');
      },
      (e) => {
        const message = (e as Error).message;
        setError(message);
        setInviteStatus(/reach|connect|offline|network/i.test(message) ? 'offline' : 'invalid');
      },
    );
  };

  useEffect(() => {
    if (invite) checkInvite();
  }, [invite]);

  const goSignIn = () => {
    history.replaceState(null, '', location.pathname);
    onDone();
  };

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
          <img className="brand-logo" src="/logo.svg" alt="" width="40" height="40" />
          <h1>Khoi’s points</h1>
          <p>Habits, progress and family rewards</p>
        </header>
        <div className="panel-body">
          {error && (
            <p className="alert error" role="alert">
              {error}
            </p>
          )}
          {invite || inviteState.malformed ? (
            inviteStatus === 'checking' ? (
              <p role="status">Checking invitation…</p>
            ) : inviteStatus === 'ready' && inviteInfo ? (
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
            ) : inviteStatus === 'offline' ? (
              <button className="btn primary" type="button" onClick={checkInvite}>
                Retry
              </button>
            ) : (
              <button className="btn" type="button" onClick={goSignIn}>
                Go to sign in
              </button>
            )
          ) : info.needsSetup ? (
            info.setupEnabled ? (
              <form className="form" onSubmit={submit('auth/setup', f)}>
                <h2>Create the first family reviewer</h2>
                <Field label="Setup code">
                  <input type="password" autoComplete="off" required {...bind('code')} />
                </Field>
                <Field label="Your name">
                  <input required maxLength={60} {...bind('name')} />
                </Field>
                <Field label="Email">
                  <input type="email" autoComplete="username" required {...bind('email')} />
                </Field>
                <Field label="Password" hint="At least 10 characters.">
                  <input
                    type="password"
                    autoComplete="new-password"
                    minLength={10}
                    required
                    {...bind('password')}
                  />
                </Field>
                <button className="btn primary" disabled={busy}>
                  Create reviewer account
                </button>
              </form>
            ) : (
              <p>
                Setup isn’t enabled yet. Set KHOI_SETUP_CODE on the server to create the first reviewer
                account.
              </p>
            )
          ) : (
            <form className="form" onSubmit={submit('auth/login', { email: f.email, password: f.password })}>
              <h2>Sign in</h2>
              <Field label="Email">
                <input type="email" autoComplete="username" required {...bind('email')} />
              </Field>
              <Field label="Password">
                <input type="password" autoComplete="current-password" required {...bind('password')} />
              </Field>
              <button className="btn primary" disabled={busy}>
                {busy ? 'Signing in…' : 'Sign in'}
              </button>
              <p className="muted small">
                Accounts are by invitation. Ask a family reviewer for an invite link.
              </p>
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
