import { useCallback, useEffect, useState } from 'react';
import { api, ROLE_LABEL, type Role } from './api';
import { ThemeChoice } from './Extras';
import { Avatar, CommandForm, Field, Modal, Panel, useApp, useForm } from './ui';

interface Member {
  user_id: string;
  email: string;
  display_name: string;
  role: Role;
  disabled: boolean;
  avatar?: string | null;
}
interface Invite {
  id: string;
  email: string;
  display_name: string;
  role: Role;
  expires_at: string;
}

const ROLE_HELP: Record<Role, string> = {
  reviewer: 'Approves rewards and bonus tasks, changes habits and settings, and manages accounts.',
  learner: 'Checks in habits, works on bonus tasks and requests rewards.',
  viewer: 'Can see progress and the daily log, but cannot change anything.',
};

export function Accounts() {
  const { user, notify } = useApp();
  const [data, setData] = useState<{ members: Member[]; invites: Invite[] } | null>(null);
  const [error, setError] = useState('');
  const [inviting, setInviting] = useState(false);
  const [editing, setEditing] = useState<Member | null>(null);
  const load = useCallback(() => api('members').then(setData, (e) => setError(e.message)), []);
  useEffect(() => {
    load();
  }, [load]);

  return (
    <Panel
      title="Family accounts"
      action={
        <button className="btn small primary" onClick={() => setInviting(true)}>
          + Invite someone
        </button>
      }
    >
      <p className="small muted">Only invited people can sign in. Accounts apply to both workspaces.</p>
      {error && <p className="alert error">{error}</p>}
      {data && (
        <ul className="plain divided">
          {data.members.map((m) => (
            <li key={m.user_id} className="lib-row">
              <span className="person">
                <Avatar name={m.display_name} photo={m.avatar} />
                <span>
                  <strong>{m.display_name}</strong> <span className="chip">{ROLE_LABEL[m.role]}</span>{' '}
                  {m.disabled && <span className="chip alt">Disabled</span>}
                  <br />
                  <span className="small muted">{m.email}</span>
                </span>
              </span>
              {m.user_id !== user.id && (
                <button
                  className="btn small"
                  onClick={() => setEditing(m)}
                  aria-label={`Manage ${m.display_name}`}
                >
                  Manage
                </button>
              )}
            </li>
          ))}
          {data.invites.map((i) => (
            <li key={i.id} className="lib-row">
              <span className="person">
                <Avatar name={i.display_name} />
                <span>
                  <strong>{i.display_name}</strong> <span className="chip gold">Invited</span>{' '}
                  <span className="chip">{ROLE_LABEL[i.role]}</span>
                  <br />
                  <span className="small muted">
                    {i.email} · expires {new Date(i.expires_at).toLocaleDateString()}
                  </span>
                </span>
              </span>
              <button
                className="btn small"
                onClick={async () => {
                  try {
                    await api('members/revoke', { id: i.id });
                    notify('Invitation revoked.');
                    load();
                  } catch (e) {
                    notify((e as Error).message, 'error');
                  }
                }}
              >
                Revoke
              </button>
            </li>
          ))}
        </ul>
      )}
      {inviting && (
        <Modal title="Invite a family member" onClose={() => setInviting(false)}>
          <InviteForm onCreated={load} />
        </Modal>
      )}
      {editing && (
        <Modal title={`Manage ${editing.display_name}`} onClose={() => setEditing(null)}>
          <MemberForm
            m={editing}
            onDone={() => {
              setEditing(null);
              load();
            }}
          />
        </Modal>
      )}
    </Panel>
  );
}

function RoleSelect(props: { value: string; onChange: (e: { target: { value: string } }) => void }) {
  return (
    <fieldset className="role-cards">
      <legend>Role</legend>
      {(['reviewer', 'learner', 'viewer'] as Role[]).map((r) => (
        <label key={r} className={`role-card ${props.value === r ? 'on' : ''}`}>
          <input type="radio" name="role" value={r} checked={props.value === r} onChange={props.onChange} />
          <span>
            <strong>{ROLE_LABEL[r]}</strong>
            <small>{ROLE_HELP[r]}</small>
          </span>
        </label>
      ))}
    </fieldset>
  );
}

function InviteForm({ onCreated }: { onCreated: () => void }) {
  const { v, bind } = useForm({ name: '', email: '', role: 'viewer' });
  const [link, setLink] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const [copyHint, setCopyHint] = useState('');
  if (link)
    return (
      <div className="form">
        <p>Send this one-time link to {v.name}. It expires in 7 days and won’t be shown again.</p>
        <Field label="Invite link">
          <input id="invite-link" readOnly value={link} onFocus={(e) => e.target.select()} />
        </Field>
        {copyHint && (
          <p className="small" role="status">
            {copyHint}
          </p>
        )}
        <button
          className="btn primary"
          onClick={() =>
            navigator.clipboard?.writeText(link).then(
              () => {
                setCopied(true);
                setCopyHint('');
              },
              () => {
                const field = document.getElementById('invite-link') as HTMLInputElement | null;
                field?.focus();
                field?.select();
                setCopyHint('Copy failed. The link is selected. Copy it with your keyboard or menu.');
              },
            ) ??
            (() => {
              const field = document.getElementById('invite-link') as HTMLInputElement | null;
              field?.focus();
              field?.select();
              setCopyHint('Copy failed. The link is selected. Copy it with your keyboard or menu.');
            })()
          }
        >
          {copied ? 'Copied' : 'Copy link'}
        </button>
      </div>
    );
  return (
    <form
      className="form"
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        setError('');
        try {
          const r = await api('members/invite', v);
          setLink(`${location.origin}/#invite=${encodeURIComponent(r.token)}`);
          onCreated();
        } catch (err) {
          setError((err as Error).message);
        } finally {
          setBusy(false);
        }
      }}
    >
      <Field label="Name">
        <input required maxLength={60} {...bind('name')} />
      </Field>
      <Field label="Email">
        <input type="email" required {...bind('email')} />
      </Field>
      <RoleSelect {...bind('role')} />
      {error && (
        <p className="alert error" role="alert">
          {error}
        </p>
      )}
      <div className="form-actions">
        <button className="btn primary" disabled={busy}>
          Create invite link
        </button>
      </div>
    </form>
  );
}

function MemberForm({ m, onDone }: { m: Member; onDone: () => void }) {
  const { lastError, notify } = useApp();
  const { v, bind } = useForm({ role: m.role as string });
  const [disabled, setDisabled] = useState(m.disabled);
  return (
    <CommandForm
      submit="Save account"
      confirm="Apply these account changes."
      onDone={onDone}
      onSubmit={async () => {
        try {
          await api('members/update', { id: m.user_id, role: v.role, disabled, confirmed: true });
          notify(`Updated ${m.display_name}.`);
          return { message: 'ok' };
        } catch (e) {
          lastError.current = (e as Error).message;
          return null;
        }
      }}
    >
      <RoleSelect {...bind('role')} />
      <label className="check">
        <input type="checkbox" checked={disabled} onChange={(e) => setDisabled(e.target.checked)} />
        <span>Disable this account</span>
      </label>
    </CommandForm>
  );
}

export function PhotoEditor() {
  const { user, setUser, notify } = useApp();
  const [error, setError] = useState('');
  const [draft, setDraft] = useState<string | null | undefined>();
  const [preparing, setPreparing] = useState(false);
  const [busy, setBusy] = useState(false);
  const save = async (photo: string | null) => {
    setBusy(true);
    setError('');
    try {
      const out = await api<{ user: typeof user }>('auth/avatar', { photo });
      setUser(out.user);
      setDraft(undefined);
      notify(photo ? 'Profile photo saved.' : 'Profile photo removed.');
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="photo-editor">
      <label className="btn small">
        {user.photo ? 'Change photo' : 'Add photo'}
        <input
          id="profile-photo-input"
          className="sr-only"
          type="file"
          accept="image/jpeg,image/png,image/webp"
          disabled={busy || preparing}
          onChange={async (e) => {
            const file = e.target.files?.[0];
            e.target.value = '';
            if (!file) return;
            try {
              setError('');
              setDraft(undefined);
              setPreparing(true);
              setDraft(await squarePhoto(file));
            } catch (err) {
              setError((err as Error).message);
            } finally {
              setPreparing(false);
            }
          }}
        />
      </label>
      {user.photo && (
        <button
          className="btn small"
          disabled={busy || preparing}
          onClick={() => {
            setError('');
            setDraft(null);
          }}
        >
          Use letter
        </button>
      )}
      {preparing && <span role="status">Preparing preview…</span>}
      {draft !== undefined && !preparing && (
        <div className="photo-preview">
          {draft === null ? (
            <Avatar name={user.name} />
          ) : (
            <img alt="New profile crop" width={72} height={72} src={draft} />
          )}
          <p className="small" role="status">
            {draft === null ? 'Use your initial instead?' : 'Preview · Not saved yet'}
          </p>
          <div className="row">
            <button
              type="button"
              className="btn"
              disabled={busy}
              onClick={() => {
                setDraft(undefined);
                setError('');
              }}
            >
              Cancel
            </button>
            <button type="button" className="btn primary" disabled={busy} onClick={() => save(draft)}>
              {busy ? 'Saving…' : draft === null ? 'Remove photo' : 'Save photo'}
            </button>
          </div>
        </div>
      )}
      {error && (
        <p className="alert error" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}

async function squarePhoto(file: File) {
  const bitmap = await createImageBitmap(file);
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const side = Math.min(bitmap.width, bitmap.height);
  ctx.drawImage(bitmap, (bitmap.width - side) / 2, (bitmap.height - side) / 2, side, side, 0, 0, size, size);
  bitmap.close();
  return canvas.toDataURL('image/jpeg', 0.86);
}

export function MyAccount({ onSignOut }: { onSignOut: () => void }) {
  const { user, notify } = useApp();
  const f = useForm({ current: '', password: '' });
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  return (
    <Panel title="Your account">
      <div className="person">
        <button
          type="button"
          className="avatar-edit"
          aria-label={user.photo ? 'Change photo' : 'Add photo'}
          onClick={() => document.getElementById('profile-photo-input')?.click()}
        >
          <Avatar name={user.name} photo={user.photo} />
        </button>
        <span>
          <strong>{user.name}</strong> <span className="chip">{ROLE_LABEL[user.role]}</span>
          <br />
          <span className="small muted">{user.email}</span>
        </span>
      </div>
      <PhotoEditor />
      <p className="small muted">{ROLE_HELP[user.role]}</p>
      <ThemeChoice />
      <details>
        <summary>Change password</summary>
        <form
          className="form"
          onSubmit={async (e) => {
            e.preventDefault();
            if (saving) return;
            setSaving(true);
            setError('');
            try {
              await api('auth/password', f.v);
              f.setV({ current: '', password: '' });
              notify('Password changed.');
            } catch (err) {
              setError((err as Error).message);
            } finally {
              setSaving(false);
            }
          }}
        >
          <Field label="Current password">
            <input type="password" autoComplete="current-password" required {...f.bind('current')} />
          </Field>
          <Field label="New password" hint="At least 10 characters.">
            <input
              type="password"
              autoComplete="new-password"
              minLength={10}
              required
              {...f.bind('password')}
            />
          </Field>
          {error && (
            <p className="alert error" role="alert">
              {error}
            </p>
          )}
          <div className="form-actions">
            <button className="btn primary" disabled={saving}>
              {saving ? 'Saving…' : 'Change password'}
            </button>
          </div>
        </form>
      </details>
      <button className="btn" onClick={onSignOut}>
        Sign out
      </button>
    </Panel>
  );
}
