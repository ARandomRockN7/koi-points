import { useState, type FormEvent } from 'react';
import { api, ROLE_LABEL, type User } from './api';
import { Field, Modal } from './ui';

export function DeveloperModeButton({ onClick }: { onClick: () => void }) {
  return (
    <button
      type="button"
      className="btn small top-switch"
      aria-haspopup="dialog"
      aria-label="Developer Mode"
      title="Developer Mode"
      onClick={onClick}
    >
      Developer Mode
    </button>
  );
}

export function DeveloperModeModal({
  user,
  accounts,
  onClose,
  onSwitched,
}: {
  user: User;
  accounts: User[];
  onClose: () => void;
  onSwitched: () => void;
}) {
  const [adding, setAdding] = useState(accounts.filter((a) => a.id !== user.id).length === 0);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const switchTo = async (id: string) => {
    if (id === user.id || busy) return;
    setBusy(true);
    setError('');
    try {
      await api('auth/switch', { userId: id });
      onSwitched();
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  };

  const addAccount = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      await api('auth/login', { email, password });
      setPassword('');
      onSwitched();
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  };

  return (
    <Modal title="Developer Mode" onClose={onClose}>
      <p className="small muted">
        Switch accounts and see each signed-in account. This control is only for the reviewer developer
        account.
      </p>
      {error && (
        <p className="alert error" role="alert">
          {error}
        </p>
      )}
      <ul className="plain divided account-switch-list">
        {accounts.map((a) => (
          <li key={a.id}>
            <button
              type="button"
              className={`account-switch-choice ${a.id === user.id ? 'on' : ''}`}
              disabled={busy || a.id === user.id}
              onClick={() => switchTo(a.id)}
            >
              <span>
                <strong>{a.name}</strong> <span className="chip">{ROLE_LABEL[a.role]}</span>
                <br />
                <span className="small muted">{a.email}</span>
              </span>
              {a.id === user.id ? (
                <span className="small">Current</span>
              ) : (
                <span className="small">View this account</span>
              )}
            </button>
          </li>
        ))}
      </ul>
      {adding ? (
        <form className="form" onSubmit={addAccount}>
          <h3>Sign in another account</h3>
          <p className="small muted">This keeps the current account signed in so you can switch back.</p>
          <Field label="Email">
            <input
              type="email"
              autoComplete="username"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </Field>
          <Field label="Password">
            <input
              type="password"
              autoComplete="current-password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          </Field>
          <div className="form-actions">
            {accounts.length > 1 && (
              <button type="button" className="btn" disabled={busy} onClick={() => setAdding(false)}>
                Cancel
              </button>
            )}
            <button className="btn primary" disabled={busy}>
              {busy ? 'Signing in…' : 'Sign in and switch'}
            </button>
          </div>
        </form>
      ) : (
        <button type="button" className="btn" disabled={busy} onClick={() => setAdding(true)}>
          Sign in another account
        </button>
      )}
    </Modal>
  );
}
