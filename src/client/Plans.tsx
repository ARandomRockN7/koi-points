import { useMemo, useState } from 'react';
import { formatDate } from '../domain/dates';
import { fmt } from '../domain/scoring';
import type { Project, ProjectEvent } from '../domain/types';
import { api } from './api';
import { CategoryIcon } from './icons';
import { PictureField } from './PicturePicker';
import { CommandForm, Empty, Field, Modal, Panel, StatTiles, TITLE_FIELD, useApp, useForm } from './ui';

export function Plans() {
  const { canMark, isReviewer, state, today } = useApp();
  const [adding, setAdding] = useState<'goal' | 'project' | 'core' | null>(null);
  const goals = state.data.goals;
  const projects = state.data.projects;
  const cores = state.data.coreTasks;
  const blank = goals.length === 0 && projects.length === 0 && cores.length === 0;
  const add = (kind: 'goal' | 'project' | 'core', label: string, allowed: boolean) =>
    allowed ? (
      <button className="btn small" onClick={() => setAdding(kind)}>
        {label}
      </button>
    ) : undefined;

  return (
    <div className="stack">
      <div className="page-head">
        <div>
          <h1>Goals</h1>
          <p className="muted">Goals, projects, and core tasks.</p>
        </div>
      </div>

      <PlanGlance />

      {blank ? (
        <Panel title="Nothing set yet">
          <ul className="plain plan-starts">
            <li className="lib-row">
              <span>
                <strong>Goals</strong>
                <small>
                  {isReviewer ? 'Add a goal you are working toward.' : 'Goals will show up here.'}
                </small>
              </span>
              {add('goal', 'Add goal', isReviewer)}
            </li>
            <li className="lib-row">
              <span>
                <strong>Projects</strong>
                <small>
                  {canMark
                    ? 'Start a project, add a photo or video each day, then ask for the points.'
                    : 'Projects will show up here.'}
                </small>
              </span>
              {add('project', 'Add project', canMark)}
            </li>
            <li className="lib-row">
              <span>
                <strong>Core tasks</strong>
                <small>A day’s points stay on hold until that day’s core tasks are done.</small>
              </span>
              {add('core', 'Add core task', isReviewer)}
            </li>
          </ul>
        </Panel>
      ) : (
        <>
          <Panel title="Goals" action={add('goal', 'Add goal', isReviewer)}>
            {goals.length === 0 ? (
              <Empty title="No goals yet">
                {isReviewer ? 'Add a goal you are working toward.' : 'Goals will show up here.'}
              </Empty>
            ) : (
              <ul className="plain plan-list">
                {goals.map((g) => (
                  <li key={g.id} className="plan-item">
                    <CategoryIcon category={null} name={g.name} picture={g.picture} />
                    <span>
                      <strong>{g.name}</strong>
                      <small>
                        {g.status}
                        {g.detail ? ` · ${g.detail}` : ''}
                        {g.createdBy ? ` · Added by ${g.createdBy}` : ''}
                      </small>
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </Panel>

          <Panel title="Projects" action={add('project', 'Add project', canMark)}>
            {projects.length === 0 ? (
              <Empty title="No projects yet">
                {canMark
                  ? 'Add a project. Each day can have a photo or video, so progress is easy to see.'
                  : 'Projects will show up here.'}
              </Empty>
            ) : (
              <div className="stack">
                {projects.map((p) => (
                  <ProjectCard key={p.id} project={p} />
                ))}
              </div>
            )}
          </Panel>

          <Panel title="Core tasks" action={add('core', 'Add core task', isReviewer)}>
            <p className="small muted">
              A core task is required on the days it covers. If it is not done, that day’s points stay on hold
              until it is done.
            </p>
            {cores.length === 0 ? (
              <Empty title="No core tasks">No daily requirement is set.</Empty>
            ) : (
              <ul className="plain plan-list">
                {cores.map((t) => (
                  <li key={t.id} className="plan-item">
                    <CategoryIcon category={null} name={t.name} picture={t.picture} />
                    <span>
                      <strong>{t.name}</strong>
                      <small>
                        From {formatDate(t.startDate, 'short')}
                        {t.endDate ? ` to ${formatDate(t.endDate, 'short')}` : ''}
                        {t.definition ? ` · ${t.definition}` : ''}
                      </small>
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </Panel>
        </>
      )}

      {adding === 'goal' && (
        <Modal title="Add a goal" onClose={() => setAdding(null)}>
          <GoalForm onDone={() => setAdding(null)} />
        </Modal>
      )}
      {adding === 'project' && (
        <Modal title="Add a project" onClose={() => setAdding(null)}>
          <ProjectForm onDone={() => setAdding(null)} />
        </Modal>
      )}
      {adding === 'core' && (
        <Modal title="Add a core task" onClose={() => setAdding(null)}>
          <CoreForm today={today} onDone={() => setAdding(null)} />
        </Modal>
      )}
    </div>
  );
}

function PlanGlance() {
  const { ledger, today, state } = useApp();
  const plans = ledger.planCounts(today);
  const core = ledger.corePeriod(today, today);
  const opening = state.data.settings.openingDate;
  const closed = !!opening && today < opening;
  return (
    <Panel title="Plan totals">
      <StatTiles
        testid="plan-glance"
        items={[
          { label: 'Open goals', value: fmt(plans.goalsOpen), testid: 'plan-goals-open' },
          { label: 'Goals done', value: fmt(plans.goalsDone), testid: 'plan-goals-done' },
          {
            label: 'Projects in progress',
            value: fmt(plans.projectsOpen),
            testid: 'plan-projects-open',
          },
          {
            label: 'Projects waiting',
            value: fmt(plans.projectsWaiting),
            testid: 'plan-projects-waiting',
          },
          {
            label: 'Core tasks today',
            value: closed ? '—' : `${fmt(core.done)} of ${fmt(core.due)}`,
            testid: 'plan-core-today',
          },
        ]}
      />
      {closed && (
        <p className="small muted info-note">
          Core-task marks stay closed until {formatDate(opening!, 'long')}.
        </p>
      )}
    </Panel>
  );
}

function statusLabel(status: Project['status']) {
  if (status === 'Waiting') return 'Waiting for points';
  if (status === 'Done') return 'Points approved';
  return 'In progress';
}

function ProjectCard({ project }: { project: Project }) {
  const { state, canMark, isReviewer, run, profile } = useApp();
  const events = state.data.projectEvents
    .filter((e) => e.projectId === project.id)
    .slice()
    .sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt));
  const days = useMemo(() => {
    const map = new Map<string, ProjectEvent[]>();
    for (const event of events) {
      const list = map.get(event.date) ?? [];
      list.push(event);
      map.set(event.date, list);
    }
    return [...map.entries()];
  }, [events]);
  const checks = events.filter((e) => e.proofId).length;

  return (
    <article className="project-card">
      <header className="row">
        <div className="plan-item">
          <CategoryIcon category={null} name={project.name} picture={project.picture} />
          <div>
            <strong>{project.name}</strong>
            <small className="muted">
              {statusLabel(project.status)}
              {project.points ? ` · ${fmt(project.points)} pts` : ''}
              {project.goal ? ` · ${project.goal}` : ''}
            </small>
          </div>
        </div>
        <span className="chip">
          {checks} {checks === 1 ? 'check' : 'checks'}
        </span>
      </header>

      {days.length === 0 ? (
        <p className="small muted">No daily checks yet.</p>
      ) : (
        <ol className="proof-days">
          {days.map(([date, items]) => (
            <li key={date}>
              <small>{formatDate(date, 'short')}</small>
              <div className="proof-row">
                {items.map((event) => (
                  <figure key={event.id} className="proof-tile">
                    {event.proofId && event.proofKind === 'video' ? (
                      <video
                        controls
                        preload="metadata"
                        src={`/api/workspaces/${profile}/proofs/${event.proofId}`}
                      />
                    ) : event.proofId ? (
                      <img alt="" src={`/api/workspaces/${profile}/proofs/${event.proofId}`} />
                    ) : null}
                    <figcaption>
                      <span>{event.author}</span>
                      <span>{event.body}</span>
                    </figcaption>
                  </figure>
                ))}
              </div>
            </li>
          ))}
        </ol>
      )}

      {canMark && project.status === 'Open' && <CheckForm project={project} />}
      {canMark && project.status === 'Open' && (
        <button className="btn" onClick={() => run('project.request', { id: project.id })}>
          Ask for {fmt(project.points)} points
        </button>
      )}
      {isReviewer && project.status === 'Waiting' && (
        <div className="row">
          <button
            className="btn primary"
            onClick={() => run('project.approve', { id: project.id, confirmed: true })}
          >
            Approve {fmt(project.points)} points
          </button>
          <button className="btn" onClick={() => run('project.return', { id: project.id })}>
            Ask for another check
          </button>
        </div>
      )}
    </article>
  );
}

function CheckForm({ project }: { project: Project }) {
  const { run, today, profile } = useApp();
  const { v, bind, setV } = useForm({ body: '', date: today });
  const [file, setFile] = useState<File | null>(null);
  const [error, setError] = useState('');
  return (
    <CommandForm
      submit="Save today’s check"
      onSubmit={async () => {
        setError('');
        let proofId: string | null = null;
        let proofKind: 'photo' | 'video' | null = null;
        if (file) {
          try {
            const prep = await api<{ id: string; kind: 'photo' | 'video'; uploadUrl: string | null }>(
              `workspaces/${profile}/proofs`,
              { contentType: file.type, size: file.size },
            );
            let uploaded = false;
            if (prep.uploadUrl) {
              const put = await fetch(prep.uploadUrl, {
                method: 'PUT',
                headers: { 'content-type': file.type },
                body: file,
              });
              uploaded = put.ok;
            }
            if (!uploaded) {
              const put = await fetch(`/api/workspaces/${profile}/proofs/${prep.id}`, {
                method: 'PUT',
                headers: { 'content-type': file.type, 'x-khoi': '1' },
                credentials: 'same-origin',
                body: file,
              });
              if (!put.ok) throw new Error('The photo or video could not be saved.');
            }
            proofId = prep.id;
            proofKind = prep.kind;
          } catch (e) {
            setError((e as Error).message);
            return null;
          }
        }
        const r = await run('project.log', {
          id: project.id,
          body: v.body,
          date: v.date,
          proofId,
          proofKind,
        });
        if (r) {
          setV({ body: '', date: today });
          setFile(null);
        }
        return r;
      }}
    >
      <Field label="Day">
        <input type="date" required max={today} {...bind('date')} />
      </Field>
      <Field label="Photo or video">
        <input
          type="file"
          accept="image/jpeg,image/png,image/webp,image/heic,video/mp4,video/webm,video/quicktime"
          onChange={(e) => setFile(e.target.files?.[0] ?? null)}
        />
      </Field>
      <Field label="What happened" hint="Optional when a photo or video is attached.">
        <textarea maxLength={500} rows={2} {...bind('body')} />
      </Field>
      {error && (
        <p className="alert error" role="alert">
          {error}
        </p>
      )}
    </CommandForm>
  );
}

export function GoalForm({ onDone }: { onDone: () => void }) {
  const { run } = useApp();
  const { v, setV, bind } = useForm({ name: '', detail: '', picture: '' });
  return (
    <CommandForm
      submit="Add goal"
      onDone={onDone}
      onSubmit={() => run('goal.save', { ...v, picture: v.picture || null })}
    >
      <Field label="Title">
        <input required maxLength={120} {...TITLE_FIELD} {...bind('name')} />
      </Field>
      <PictureField
        value={v.picture}
        onChange={(picture) => setV((s) => ({ ...s, picture }))}
        name={v.name}
      />
      <Field label="Detail">
        <input maxLength={300} {...bind('detail')} />
      </Field>
    </CommandForm>
  );
}

export function ProjectForm({ onDone }: { onDone: () => void }) {
  const { run } = useApp();
  const { v, setV, bind } = useForm({ name: '', goal: '', points: '50', picture: '' });
  return (
    <CommandForm
      submit="Add project"
      onDone={onDone}
      onSubmit={() =>
        run('project.save', {
          name: v.name,
          goal: v.goal,
          points: Number(v.points),
          picture: v.picture || null,
        })
      }
    >
      <Field label="Title">
        <input required maxLength={120} {...TITLE_FIELD} {...bind('name')} />
      </Field>
      <PictureField
        value={v.picture}
        onChange={(picture) => setV((s) => ({ ...s, picture }))}
        name={v.name}
      />
      <Field label="What it is for">
        <input maxLength={300} {...bind('goal')} />
      </Field>
      <Field label="Points when it is done">
        <input type="number" min={1} max={100000} required {...bind('points')} />
      </Field>
    </CommandForm>
  );
}

export function CoreForm({ today, onDone }: { today: string; onDone: () => void }) {
  const { run, state } = useApp();
  const opening = state.data.settings.openingDate;
  const start = opening && opening > today ? opening : today;
  const { v, setV, bind } = useForm({ name: '', definition: '', startDate: start, endDate: '', picture: '' });
  return (
    <CommandForm
      submit="Add core task"
      onDone={onDone}
      onSubmit={() =>
        run('core.save', {
          name: v.name,
          definition: v.definition,
          startDate: v.startDate,
          endDate: v.endDate || null,
          picture: v.picture || null,
        })
      }
    >
      <Field label="Title">
        <input required maxLength={120} {...TITLE_FIELD} {...bind('name')} />
      </Field>
      <PictureField
        value={v.picture}
        onChange={(picture) => setV((s) => ({ ...s, picture }))}
        name={v.name}
      />
      <Field label="What counts">
        <input maxLength={300} {...bind('definition')} />
      </Field>
      <div className="grid2">
        <Field label="Starts">
          <input type="date" required {...bind('startDate')} />
        </Field>
        <Field label="Ends" hint="Leave blank if it continues.">
          <input type="date" {...bind('endDate')} />
        </Field>
      </div>
    </CommandForm>
  );
}
