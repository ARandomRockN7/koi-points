import { useEffect, useId, useRef, useState } from 'react';
import { CategoryIcon } from './icons';
import { ICONOIR_ICONS, IconoirIcon } from './iconoir';
import { PHOTO_ACCEPT, preparePhoto } from './photos';
import { Field, Modal, useApp } from './ui';

export type LookKind = 'habit' | 'reward' | 'task' | 'project';

export function ItemLookButton({
  kind,
  id,
  name,
  category,
  icon,
  photo,
  large,
}: {
  kind: LookKind;
  id: string;
  name: string;
  category?: string | null;
  icon?: string | null;
  photo?: string | null;
  large?: boolean;
}) {
  const { isReviewer } = useApp();
  const [open, setOpen] = useState(false);
  const mark = <CategoryIcon category={category} icon={icon} photo={photo} large={large} />;
  if (!isReviewer) return mark;
  return (
    <>
      <button
        type="button"
        className="item-look"
        aria-label={`Edit picture for ${name}`}
        onClick={() => setOpen(true)}
      >
        {mark}
      </button>
      {open && (
        <ItemLookEditor
          kind={kind}
          id={id}
          name={name}
          category={category}
          icon={icon ?? null}
          photo={photo ?? null}
          onClose={() => setOpen(false)}
        />
      )}
    </>
  );
}

export function LookFields({
  category,
  icon,
  photo,
  onChange,
}: {
  category?: string | null;
  icon: string | null;
  photo: string | null;
  onChange: (next: { icon: string | null; photo: string | null }) => void;
}) {
  const [error, setError] = useState('');
  const [preparing, setPreparing] = useState(false);
  const [open, setOpen] = useState(false);
  const [hint, setHint] = useState('');
  const box = useRef<HTMLDivElement>(null);
  const listId = useId();
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => {
      if (!box.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', close);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', close);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);
  return (
    <fieldset className="look-fields">
      <legend>Picture</legend>
      <div className="look-preview">
        <CategoryIcon category={category} icon={icon} photo={photo} large />
        <span className="small muted">Starts from the default icon. Choose another icon or a photo.</span>
      </div>
      <div className="look-picker" ref={box}>
        <button
          type="button"
          className="btn small"
          aria-haspopup="listbox"
          aria-expanded={open}
          aria-controls={listId}
          onClick={() => setOpen((v) => !v)}
        >
          Choose icon
        </button>
        {hint && <span className="look-hint">{hint}</span>}
        {open && (
          <div className="look-icons" id={listId} role="listbox" aria-label="Icons">
            <button
              type="button"
              className={`look-choice ${!icon && !photo ? 'on' : ''}`}
              aria-pressed={!icon && !photo}
              aria-label="Default"
              title="Default"
              onMouseEnter={() => setHint('Default')}
              onFocus={() => setHint('Default')}
              onMouseLeave={() => setHint('')}
              onBlur={() => setHint('')}
              onClick={() => {
                onChange({ icon: null, photo: null });
                setOpen(false);
              }}
            >
              <CategoryIcon category={category} />
            </button>
            {ICONOIR_ICONS.map((item) => (
              <button
                key={item.id}
                type="button"
                className={`look-choice ${icon === item.id && !photo ? 'on' : ''}`}
                aria-pressed={icon === item.id && !photo}
                aria-label={item.label}
                title={item.label}
                onMouseEnter={() => setHint(item.label)}
                onFocus={() => setHint(item.label)}
                onMouseLeave={() => setHint('')}
                onBlur={() => setHint('')}
                onClick={() => {
                  onChange({ icon: item.id, photo: null });
                  setOpen(false);
                }}
              >
                <IconoirIcon name={item.id} />
              </button>
            ))}
          </div>
        )}
      </div>
      <Field label="Photo">
        <input
          type="file"
          accept={PHOTO_ACCEPT}
          disabled={preparing}
          onChange={async (e) => {
            const file = e.target.files?.[0];
            e.target.value = '';
            if (!file) return;
            try {
              setError('');
              setPreparing(true);
              onChange({ icon: null, photo: await preparePhoto(file, 256) });
            } catch (err) {
              setError((err as Error).message);
            } finally {
              setPreparing(false);
            }
          }}
        />
      </Field>
      {preparing && <span role="status">Preparing photo…</span>}
      {photo && (
        <button type="button" className="btn small" onClick={() => onChange({ icon, photo: null })}>
          Use icon
        </button>
      )}
      {!open && (
        <p className="small muted look-license">
          Icons from Iconoir, MIT license.{' '}
          <a href="/licenses/iconoir-MIT.txt" target="_blank" rel="noreferrer">
            Iconoir license
          </a>
        </p>
      )}
      {error && (
        <p className="alert error" role="alert">
          {error}
        </p>
      )}
    </fieldset>
  );
}

function ItemLookEditor({
  kind,
  id,
  name,
  category,
  icon,
  photo,
  onClose,
}: {
  kind: LookKind;
  id: string;
  name: string;
  category?: string | null;
  icon: string | null;
  photo: string | null;
  onClose: () => void;
}) {
  const { run } = useApp();
  const [look, setLook] = useState({ icon, photo });
  const [busy, setBusy] = useState(false);
  return (
    <Modal title={`Picture for ${name}`} onClose={onClose}>
      <LookFields category={category} icon={look.icon} photo={look.photo} onChange={setLook} />
      <div className="row">
        <button type="button" className="btn" onClick={onClose}>
          Cancel
        </button>
        <button
          type="button"
          className="btn primary"
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            const ok = await run('item.look', { kind, id, icon: look.icon, photo: look.photo });
            setBusy(false);
            if (ok) onClose();
          }}
        >
          {busy ? 'Saving…' : 'Save picture'}
        </button>
      </div>
    </Modal>
  );
}
