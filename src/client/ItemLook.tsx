import { useEffect, useId, useRef, useState } from 'react';
import { ITEM_ICONS } from '../domain/types';
import { CategoryIcon, Icon, ITEM_ICON_LABEL, type IconName } from './icons';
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
  const [query, setQuery] = useState('');
  const box = useRef<HTMLDivElement>(null);
  const menuId = useId();
  const chosen = photo ? 'Photo' : icon ? (ITEM_ICON_LABEL[icon] ?? icon) : 'Default';
  const q = query.trim().toLowerCase();
  const shownIcons = ITEM_ICONS.filter((key) => {
    if (!q) return true;
    return key.includes(q) || (ITEM_ICON_LABEL[key] ?? '').toLowerCase().includes(q);
  });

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
          className="look-trigger"
          aria-haspopup="listbox"
          aria-expanded={open}
          aria-controls={menuId}
          onClick={() => setOpen((v) => !v)}
        >
          <CategoryIcon category={category} icon={icon} photo={photo} />
          <span>{chosen}</span>
          <Icon name="down" size={16} />
        </button>
        {open && (
          <div className="look-menu" id={menuId} role="listbox" aria-label="Default icons">
            <input
              className="look-search"
              type="search"
              aria-label="Search icons"
              placeholder="Search icons"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
            <button
              type="button"
              role="option"
              className={`look-choice ${!icon && !photo ? 'on' : ''}`}
              aria-selected={!icon && !photo}
              onClick={() => {
                onChange({ icon: null, photo: null });
                setOpen(false);
              }}
            >
              <CategoryIcon category={category} />
              <span>Default</span>
            </button>
            {shownIcons.map((key) => (
              <button
                key={key}
                type="button"
                role="option"
                className={`look-choice ${icon === key && !photo ? 'on' : ''}`}
                aria-selected={icon === key && !photo}
                onClick={() => {
                  onChange({ icon: key, photo: null });
                  setOpen(false);
                }}
              >
                <Icon name={key as IconName} />
                <span>{ITEM_ICON_LABEL[key] ?? key}</span>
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
