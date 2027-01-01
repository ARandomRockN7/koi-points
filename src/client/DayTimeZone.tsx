import { useEffect, useState } from 'react';
import { deviceTimeZone, resolvedDayTimeZone } from '../domain/dates';
import { CommandForm, Field, useApp } from './ui';

export function DayTimeZone() {
  const { state, run, isReviewer, date } = useApp();
  const household = state.data.settings.timeZone;
  const device = deviceTimeZone();
  const saved = state.data.days.find((d) => d.date === date)?.timeZone ?? null;
  const shown = resolvedDayTimeZone(saved, household, device);
  const [tz, setTz] = useState(shown);
  const zones = (Intl as unknown as { supportedValuesOf?: (k: string) => string[] }).supportedValuesOf?.(
    'timeZone',
  );
  useEffect(() => setTz(shown), [shown, date]);
  if (!isReviewer)
    return (
      <p className="small muted day-zone">
        Time zone for this day: {shown}
        {!saved ? ' · using the household zone until one is saved' : ''}
      </p>
    );
  return (
    <details className="day-zone">
      <summary>Time zone for this day: {shown}</summary>
      <p className="small muted">
        This saves a zone for {date} only. Check-ins stay on their recorded dates, and point balances do not
        change. A day with no saved zone uses the household zone {household}. This device uses {device}. Today
        still follows the household zone.
      </p>
      <CommandForm
        submit="Save this day’s time zone"
        onSubmit={() => run('day.timezone', { date, timeZone: tz })}
      >
        <Field label="Time zone for this day">
          <input
            list="day-zones"
            aria-label="Time zone for this day"
            value={tz}
            onChange={(e) => setTz(e.target.value)}
          />
        </Field>
        <datalist id="day-zones">
          {zones?.map((z) => (
            <option key={z} value={z} />
          ))}
        </datalist>
        <div className="row">
          {device !== tz && (
            <button type="button" className="btn small" onClick={() => setTz(device)}>
              Use this device’s time zone
            </button>
          )}
          {household !== tz && (
            <button type="button" className="btn small" onClick={() => setTz(household)}>
              Use the household time zone
            </button>
          )}
        </div>
      </CommandForm>
    </details>
  );
}
