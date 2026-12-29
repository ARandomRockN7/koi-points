import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react';
import { PICTURE_GROUPS, artPicture, pictureLabel, uploadPicture } from '../shared/pictures';
import { api } from './api';
import { CategoryIcon, pictureSrc } from './icons';
import { useApp } from './ui';

const ACCEPT = 'image/jpeg,image/png,image/webp';

export function PictureField({
  value,
  onChange,
  name,
  category,
}: {
  value: string;
  onChange: (picture: string) => void;
  name?: string;
  category?: string;
}) {
  const { profile } = useApp();
  const uid = useId();
  const labelId = `${uid}-label`;
  const hintId = `${uid}-hint`;
  const panelId = `${uid}-panel`;
  const fileId = `${uid}-file`;
  const tabRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const [open, setOpen] = useState(false);
  const [group, setGroup] = useState(PICTURE_GROUPS[0].id);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const shown = PICTURE_GROUPS.find((g) => g.id === group) ?? PICTURE_GROUPS[0];
  const preview = value || null;
  const groupIndex = Math.max(
    0,
    PICTURE_GROUPS.findIndex((g) => g.id === group),
  );

  useEffect(() => {
    if (open) tabRefs.current[groupIndex]?.focus();
  }, [open, groupIndex]);

  const moveGroup = (next: number) => {
    const i = (next + PICTURE_GROUPS.length) % PICTURE_GROUPS.length;
    setGroup(PICTURE_GROUPS[i].id);
  };

  const onTabKey = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key === 'ArrowRight' || e.key === 'ArrowDown') {
      e.preventDefault();
      moveGroup(groupIndex + 1);
    } else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') {
      e.preventDefault();
      moveGroup(groupIndex - 1);
    } else if (e.key === 'Home') {
      e.preventDefault();
      moveGroup(0);
    } else if (e.key === 'End') {
      e.preventDefault();
      moveGroup(PICTURE_GROUPS.length - 1);
    }
  };

  const upload = async (file: File | undefined) => {
    if (!file) return;
    setError('');
    setBusy(true);
    try {
      const prep = await api<{ id: string; uploadUrl: string | null }>(`workspaces/${profile}/pictures`, {
        contentType: file.type,
        size: file.size,
      });
      let saved = false;
      if (prep.uploadUrl) {
        const put = await fetch(prep.uploadUrl, {
          method: 'PUT',
          headers: { 'content-type': file.type },
          body: file,
        });
        saved = put.ok;
      }
      if (!saved) {
        const put = await fetch(`/api/workspaces/${profile}/pictures/${prep.id}`, {
          method: 'PUT',
          headers: { 'content-type': file.type, 'x-khoi': '1' },
          credentials: 'same-origin',
          body: file,
        });
        if (!put.ok) throw new Error('The picture could not be saved.');
      }
      onChange(uploadPicture(prep.id));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="picture-field" role="group" aria-labelledby={labelId}>
      <div className="picture-current">
        <CategoryIcon category={category} name={name} picture={preview} large />
        <div>
          <strong id={labelId}>Picture</strong>
          <p className="small muted">{pictureLabel(preview)}</p>
        </div>
        <button
          type="button"
          className="btn small"
          aria-expanded={open}
          aria-controls={panelId}
          onClick={() => setOpen((v) => !v)}
        >
          {open ? 'Done' : 'Choose picture'}
        </button>
      </div>
      {open && (
        <div className="picture-picker" id={panelId}>
          <div
            className="chips wrap picture-groups"
            role="tablist"
            aria-label="Picture groups"
            onKeyDown={onTabKey}
          >
            {PICTURE_GROUPS.map((g, i) => (
              <button
                key={g.id}
                ref={(el) => {
                  tabRefs.current[i] = el;
                }}
                type="button"
                role="tab"
                id={`${uid}-tab-${g.id}`}
                className="filter-chip"
                aria-selected={group === g.id}
                aria-controls={`${uid}-grid`}
                tabIndex={group === g.id ? 0 : -1}
                onClick={() => setGroup(g.id)}
              >
                {g.label}
              </button>
            ))}
          </div>
          <div
            className="picture-grid"
            id={`${uid}-grid`}
            role="tabpanel"
            aria-labelledby={`${uid}-tab-${shown.id}`}
          >
            <button
              type="button"
              className={`picture-choice ${!value ? 'on' : ''}`}
              aria-pressed={!value}
              onClick={() => onChange('')}
            >
              <CategoryIcon category={category} name={name} />
              <span>Automatic picture</span>
            </button>
            {shown.pictures.map((p) => {
              const id = artPicture(p.id);
              return (
                <button
                  key={p.id}
                  type="button"
                  className={`picture-choice ${value === id ? 'on' : ''}`}
                  aria-pressed={value === id}
                  onClick={() => onChange(id)}
                >
                  <img src={`/art/${p.id}.svg`} alt="" width={48} height={48} />
                  <span>{p.label}</span>
                </button>
              );
            })}
          </div>
          <div className="picture-upload">
            <label htmlFor={fileId}>{busy ? 'Saving picture…' : 'Upload a custom picture'}</label>
            <input
              id={fileId}
              type="file"
              accept={ACCEPT}
              disabled={busy}
              aria-busy={busy || undefined}
              aria-describedby={hintId}
              onChange={(e) => {
                void upload(e.target.files?.[0]);
                e.target.value = '';
              }}
            />
            <small id={hintId}>JPEG, PNG, or WebP. Up to 2 MB.</small>
          </div>
          {value.startsWith('upload:') && (
            <p className="small muted">
              Custom picture saved.{' '}
              <img
                className="picture-upload-preview"
                alt=""
                src={pictureSrc(value, name, category, profile)}
              />
            </p>
          )}
          {error && (
            <p className="alert error" role="alert">
              {error}
            </p>
          )}
        </div>
      )}
    </div>
  );
}
