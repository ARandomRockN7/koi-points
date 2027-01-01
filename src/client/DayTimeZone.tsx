import { useState } from 'react';
import { deviceTimeZone } from '../domain/dates';
import { CommandForm, Field, useApp } from './ui';

export function DayTimeZone() {
  const { state, run, isReviewer } = useApp();
  const saved = state.data.settings.timeZone;
  const device = deviceTimeZone();
  const [tz, setTz] = useState(saved);
  const zones = (Intl as unknown as { supportedValuesOf?: (k: string) => string[] }).supportedValuesOf?.(
    'timeZone',
  );
  if (!isReviewer)
    return (
      <p className="small muted day-zone">
        Day time zone: {saved}
        {device !== saved ? ` · this device uses ${device}` : ''}
      </p>
    );
  return (
    <details className="day-zone">
      <summary>Day time zone: {saved}</summary>
      <p className="small muted">
        This zone decides when a day starts and ends. Check-ins stay on their recorded dates. Changing the
        zone does not change point balances. This device uses {device}.
      </p>
      <CommandForm submit="Save day time zone" onSubmit={() => run('settings.update', { timeZone: tz })}>
        <Field label="Time zone for the day">
          <input
            list="day-zones"
            aria-label="Time zone for the day"
            value={tz}
            onChange={(e) => setTz(e.target.value)}
          />
        </Field>
        <datalist id="day-zones">
          {zones?.map((z) => (
            <option key={z} value={z} />
          ))}
        </datalist>
        {device !== tz && (
          <button type="button" className="btn small" onClick={() => setTz(device)}>
            Use this device’s time zone
          </button>
        )}
      </CommandForm>
    </details>
  );
}
