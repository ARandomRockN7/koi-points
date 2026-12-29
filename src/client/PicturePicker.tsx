import { useState } from 'react';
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
  const [open, setOpen] = useState(false);
  const [group, setGroup] = useState(PICTURE_GROUPS[0].id);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const shown = PICTURE_GROUPS.find((g) => g.id === group) ?? PICTURE_GROUPS[0];
  const preview = value || null;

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
    <div className="picture-field">
      <div className="picture-current">
        <CategoryIcon category={category} name={name} picture={preview} large />
        <div>
          <strong>Picture</strong>
          <p className="small muted">{pictureLabel(preview)}</p>
        </div>
        <button type="button" className="btn small" onClick={() => setOpen((v) => !v)}>
          {open ? 'Done' : 'Choose picture'}
        </button>
      </div>
      {open && (
        <div className="picture-picker" role="group" aria-label="Choose a picture">
          <div className="chips wrap picture-groups" role="tablist" aria-label="Picture groups">
            {PICTURE_GROUPS.map((g) => (
              <button
                key={g.id}
                type="button"
                role="tab"
                className="filter-chip"
                aria-selected={group === g.id}
                aria-pressed={group === g.id}
                onClick={() => setGroup(g.id)}
              >
                {g.label}
              </button>
            ))}
          </div>
          <div className="picture-grid">
            <button
              type="button"
              className={`picture-choice ${!value ? 'on' : ''}`}
              aria-pressed={!value}
              aria-label="Automatic picture"
              onClick={() => onChange('')}
            >
              <CategoryIcon category={category} name={name} />
              <span>Auto</span>
            </button>
            {shown.pictures.map((p) => {
              const id = artPicture(p.id);
              return (
                <button
                  key={p.id}
                  type="button"
                  className={`picture-choice ${value === id ? 'on' : ''}`}
                  aria-pressed={value === id}
                  aria-label={p.label}
                  onClick={() => onChange(id)}
                >
                  <img src={`/art/${p.id}.svg`} alt="" width={48} height={48} />
                  <span>{p.label}</span>
                </button>
              );
            })}
          </div>
          <label className="picture-upload">
            <span>{busy ? 'Saving picture…' : 'Upload a custom picture'}</span>
            <input
              type="file"
              accept={ACCEPT}
              disabled={busy}
              onChange={(e) => {
                void upload(e.target.files?.[0]);
                e.target.value = '';
              }}
            />
          </label>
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
