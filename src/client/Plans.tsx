import { useState } from 'react';
import { formatDate } from '../domain/dates';
import type { Project } from '../domain/types';
import { CommandForm, Empty, Field, Modal, Panel, useApp, useForm, WorkspaceTag } from './ui';

export function Plans() {
  const { isReviewer, state, today } = useApp();
  const [adding, setAdding] = useState<'goal' | 'project' | 'core' | null>(null);
  const goals = state.data.goals;
  const projects = state.data.projects;
  const cores = state.data.coreTasks;
  return (
    <div className="stack">
      <div className="page-head">
        <div>
          <h1>Plans</h1>
          <p className="muted">Goals, projects, and the daily tasks that keep a day’s points available.</p>
        </div>
        <WorkspaceTag />
      </div>

      <Panel
        title="Goals"
        action={
          isReviewer ? (
            <button className="btn small" onClick={() => setAdding('goal')}>
              Add goal
            </button>
          ) : undefined
        }
      >
        {goals.length === 0 ? (
          <Empty title="No goals yet">
            {isReviewer ? 'Add a goal the family is working toward.' : 'Goals will show up here.'}
          </Empty>
        ) : (
          <ul className="plain plan-list">
            {goals.map((g) => (
              <li key={g.id}>
                <strong>{g.name}</strong>
                <small>
                  {g.status}
                  {g.detail ? ` · ${g.detail}` : ''}
                </small>
              </li>
            ))}
          </ul>
        )}
      </Panel>

      <Panel
        title="Projects"
        action={
          isReviewer ? (
            <button className="btn small" onClick={() => setAdding('project')}>
              Add project
            </button>
          ) : undefined
        }
      >
        {projects.length === 0 ? (
          <Empty title="No projects yet">
            {isReviewer
              ? 'Add a project. Khoi can write what is happening, and both of you will see the timeline.'
              : 'Projects will show up here. You can add notes as they happen.'}
          </Empty>
        ) : (
          <div className="stack">
            {projects.map((p) => (
              <ProjectCard key={p.id} project={p} />
            ))}
          </div>
        )}
      </Panel>

      <Panel
        title="Core tasks"
        action={
          isReviewer ? (
            <button className="btn small" onClick={() => setAdding('core')}>
              Add core task
            </button>
          ) : undefined
        }
      >
        <p className="small muted">
          A core task is required on the days it covers. If it is not done, that day’s points stay on hold
          until it is done. Both of you can mark it.
        </p>
        {cores.length === 0 ? (
          <Empty title="No core tasks">No daily requirement is set.</Empty>
        ) : (
          <ul className="plain plan-list">
            {cores.map((t) => (
              <li key={t.id}>
                <strong>{t.name}</strong>
                <small>
                  From {formatDate(t.startDate, 'short')}
                  {t.endDate ? ` to ${formatDate(t.endDate, 'short')}` : ''}
                  {t.definition ? ` · ${t.definition}` : ''}
                </small>
              </li>
            ))}
          </ul>
        )}
      </Panel>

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

function ProjectCard({ project }: { project: Project }) {
  const { state, canMark, isReviewer, run } = useApp();
  const events = state.data.projectEvents
    .filter((e) => e.projectId === project.id)
    .slice()
    .reverse();
  return (
    <article className="project-card">
      <header className="row">
        <div>
          <strong>{project.name}</strong>
          <small className="muted">
            {project.status}
            {project.goal ? ` · ${project.goal}` : ''}
          </small>
        </div>
        {isReviewer && project.status === 'Open' && (
          <button
            className="btn small"
            onClick={() =>
              run('project.save', {
                id: project.id,
                name: project.name,
                goal: project.goal,
                status: 'Done',
              })
            }
          >
            Mark done
          </button>
        )}
      </header>
      {events.length === 0 ? (
        <p className="small muted">No notes yet.</p>
      ) : (
        <ol className="timeline">
          {events.map((e) => (
            <li key={e.id}>
              <small>
                {formatDate(e.date, 'short')} · {e.author}
              </small>
              <p>{e.body}</p>
            </li>
          ))}
        </ol>
      )}
      {canMark && project.status === 'Open' && <NoteForm projectId={project.id} />}
    </article>
  );
}

function NoteForm({ projectId }: { projectId: string }) {
  const { run, today } = useApp();
  const { v, bind, setV } = useForm({ body: '', date: today });
  return (
    <CommandForm
      submit="Add to timeline"
      onSubmit={async () => {
        const r = await run('project.log', { id: projectId, body: v.body, date: v.date });
        if (r) setV({ body: '', date: today });
        return r;
      }}
    >
      <Field label="What is happening">
        <textarea required maxLength={500} rows={2} {...bind('body')} />
      </Field>
    </CommandForm>
  );
}

function GoalForm({ onDone }: { onDone: () => void }) {
  const { run } = useApp();
  const { v, bind } = useForm({ name: '', detail: '' });
  return (
    <CommandForm submit="Add goal" onDone={onDone} onSubmit={() => run('goal.save', v)}>
      <Field label="Name">
        <input required maxLength={120} {...bind('name')} />
      </Field>
      <Field label="Detail">
        <input maxLength={300} {...bind('detail')} />
      </Field>
    </CommandForm>
  );
}

function ProjectForm({ onDone }: { onDone: () => void }) {
  const { run } = useApp();
  const { v, bind } = useForm({ name: '', goal: '' });
  return (
    <CommandForm submit="Add project" onDone={onDone} onSubmit={() => run('project.save', v)}>
      <Field label="Name">
        <input required maxLength={120} {...bind('name')} />
      </Field>
      <Field label="What it is for">
        <input maxLength={300} {...bind('goal')} />
      </Field>
    </CommandForm>
  );
}

function CoreForm({ today, onDone }: { today: string; onDone: () => void }) {
  const { run, state } = useApp();
  const opening = state.data.settings.openingDate;
  const start = opening && opening > today ? opening : today;
  const { v, bind } = useForm({ name: '', definition: '', startDate: start, endDate: '' });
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
        })
      }
    >
      <Field label="Name">
        <input required maxLength={120} {...bind('name')} />
      </Field>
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
