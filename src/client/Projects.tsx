import { useMemo, useState } from 'react';
import { addDays, asWeekStart, daysFromWeekStart, formatDate, monthOf, weekdayOrder } from '../domain/dates';
import { PROJECT_STATUSES, type Project, type ProjectStatus } from '../domain/types';
import { ItemLookButton, LookFields } from './ItemLook';
import { CommandForm, Empty, Field, Modal, useApp, useForm } from './ui';

function ProjectForm({ project, onDone }: { project?: Project; onDone: () => void }) {
  const { run } = useApp();
  const { v, bind } = useForm({
    name: project?.name ?? '',
    notes: project?.notes ?? '',
    status: project?.status ?? 'Planned',
    dueDate: project?.dueDate ?? '',
    person: project?.person ?? '',
  });
  const [look, setLook] = useState({ icon: project?.icon ?? null, photo: project?.photo ?? null });
  return (
    <CommandForm
      submit={project ? 'Save project' : 'Add project'}
      onDone={onDone}
      onSubmit={() =>
        run('project.save', {
          id: project?.id,
          name: v.name,
          notes: v.notes,
          status: v.status,
          dueDate: v.dueDate || null,
          person: v.person,
          icon: look.icon,
          photo: look.photo,
        })
      }
    >
      <LookFields icon={look.icon} photo={look.photo} onChange={setLook} />
      <Field label="Name">
        <input required maxLength={120} {...bind('name')} />
      </Field>
      <Field label="Status">
        <select {...bind('status')}>
          {PROJECT_STATUSES.map((status) => (
            <option key={status}>{status}</option>
          ))}
        </select>
      </Field>
      <Field label="Due date">
        <input type="date" {...bind('dueDate')} />
      </Field>
      <Field label="For">
        <input maxLength={60} placeholder="Who this is for" {...bind('person')} />
      </Field>
      <Field label="Notes">
        <textarea maxLength={1000} rows={3} {...bind('notes')} />
      </Field>
    </CommandForm>
  );
}

function monthDays(month: string, weekStart: number) {
  const start = `${month}-01`;
  const lead = daysFromWeekStart(start, asWeekStart(weekStart));
  const days: string[] = [];
  for (let i = 0; i < lead; i++) days.push('');
  let cursor = start;
  while (cursor.startsWith(month)) {
    days.push(cursor);
    cursor = addDays(cursor, 1);
  }
  return days;
}

export function Projects() {
  const { state, today, isReviewer, run } = useApp();
  const projects = state.data.projects ?? [];
  const weekStart = asWeekStart(state.data.settings.weekStart);
  const [view, setView] = useState<'board' | 'calendar'>('board');
  const [month, setMonth] = useState(monthOf(today));
  const [editing, setEditing] = useState<Project | 'new' | null>(null);
  const [detail, setDetail] = useState<Project | null>(null);
  const [confirmDelete, setConfirmDelete] = useState('');
  const [jump, setJump] = useState(today);
  const byDay = useMemo(() => {
    const map = new Map<string, Project[]>();
    for (const project of projects) {
      if (!project.dueDate) continue;
      map.set(project.dueDate, [...(map.get(project.dueDate) ?? []), project]);
    }
    return map;
  }, [projects]);

  return (
    <div className="stack">
      <div className="page-head">
        <div>
          <h1>Projects</h1>
          <p className="muted">
            {isReviewer
              ? 'Plan the work, move it along, and keep the due dates in view.'
              : 'See what is planned, underway, and finished.'}
          </p>
        </div>
        <div className="row">
          <div className="tabs" role="tablist" aria-label="Project view">
            <button
              type="button"
              role="tab"
              aria-selected={view === 'board'}
              onClick={() => setView('board')}
            >
              Board
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={view === 'calendar'}
              onClick={() => setView('calendar')}
            >
              Calendar
            </button>
          </div>
          {isReviewer && (
            <button className="btn primary" onClick={() => setEditing('new')}>
              + Add project
            </button>
          )}
        </div>
      </div>

      {projects.length === 0 ? (
        <Empty title="No projects yet">
          {isReviewer
            ? 'Add a project to start the board and calendar.'
            : 'A reviewer can add projects here.'}
        </Empty>
      ) : view === 'board' ? (
        <div className="project-board">
          {PROJECT_STATUSES.map((status) => {
            const items = projects.filter((project) => project.status === status);
            return (
              <section key={status} className="project-column">
                <h2>
                  {status} ({items.length})
                </h2>
                {items.length === 0 ? (
                  <p className="muted small">Nothing here.</p>
                ) : (
                  items.map((project) => (
                    <article key={project.id} className="project-card">
                      <ItemLookButton
                        kind="project"
                        id={project.id}
                        name={project.name}
                        icon={project.icon}
                        photo={project.photo}
                      />
                      <strong>{project.name}</strong>
                      {project.person && <span className="small">{project.person}</span>}
                      {project.dueDate && <span className="small">Due {formatDate(project.dueDate)}</span>}
                      {project.notes && <p className="small">{project.notes}</p>}
                      {(project.links ?? []).length > 0 && (
                        <p className="small">{(project.links ?? []).length} linked items</p>
                      )}
                      <button className="btn small" onClick={() => setDetail(project)}>
                        Details
                      </button>
                      {isReviewer && (
                        <div className="row">
                          <label className="small">
                            Move
                            <select
                              value={project.status}
                              onChange={(e) =>
                                run('project.save', { ...project, status: e.target.value as ProjectStatus })
                              }
                            >
                              {PROJECT_STATUSES.map((next) => (
                                <option key={next}>{next}</option>
                              ))}
                            </select>
                          </label>
                          <button className="btn small" onClick={() => setEditing(project)}>
                            Edit
                          </button>
                        </div>
                      )}
                    </article>
                  ))
                )}
              </section>
            );
          })}
        </div>
      ) : (
        <div className="project-calendar">
          <div className="row">
            <button className="btn small" onClick={() => setMonth(monthOf(addDays(`${month}-01`, -1)))}>
              Previous
            </button>
            <strong>{month}</strong>
            <button className="btn small" onClick={() => setMonth(monthOf(addDays(`${month}-28`, 7)))}>
              Next
            </button>
            <label className="small">
              Jump to date
              <input
                type="date"
                value={jump}
                onChange={(e) => {
                  setJump(e.target.value);
                  if (e.target.value) setMonth(monthOf(e.target.value));
                }}
              />
            </label>
          </div>
          <div className="project-month">
            {weekdayOrder(weekStart).map((day) => (
              <span key={day} className="small muted">
                {day.slice(0, 3)}
              </span>
            ))}
            {monthDays(month, weekStart).map((day, index) => (
              <div key={day || `empty-${index}`} className={`project-day ${day === today ? 'today' : ''}`}>
                {day && <span className="small">{Number(day.slice(8))}</span>}
                {(byDay.get(day) ?? []).map((project) => (
                  <button
                    key={project.id}
                    type="button"
                    className="project-chip"
                    onClick={() => setDetail(project)}
                  >
                    {project.name}
                  </button>
                ))}
              </div>
            ))}
          </div>
          {projects.some((project) => !project.dueDate) && (
            <p className="muted small">
              No due date:{' '}
              {projects
                .filter((project) => !project.dueDate)
                .map((project) => project.name)
                .join(', ')}
            </p>
          )}
        </div>
      )}

      {editing && (
        <Modal
          title={editing === 'new' ? 'Add a project' : `Edit ${editing.name}`}
          onClose={() => setEditing(null)}
        >
          <ProjectForm project={editing === 'new' ? undefined : editing} onDone={() => setEditing(null)} />
          {editing !== 'new' && (
            <div className="delete-zone">
              <p className="small">
                Deleting removes the project. Linked habits and tasks stay, with their history.
              </p>
              <label className="small">
                Type {editing.name} to confirm
                <input value={confirmDelete} onChange={(e) => setConfirmDelete(e.target.value)} />
              </label>
              <button
                className="btn danger"
                disabled={confirmDelete !== editing.name}
                onClick={async () => {
                  const result = await run('project.delete', { id: editing.id, confirmName: confirmDelete });
                  if (result) {
                    setEditing(null);
                    setConfirmDelete('');
                  }
                }}
              >
                Delete project
              </button>
            </div>
          )}
        </Modal>
      )}
      {detail && (
        <Modal title={detail.name} onClose={() => setDetail(null)}>
          <p>{detail.notes || 'No details yet.'}</p>
          <p className="small muted">
            {detail.status}
            {detail.dueDate ? ` · Due ${formatDate(detail.dueDate)}` : ''}
            {detail.person ? ` · ${detail.person}` : ''}
          </p>
          <ul className="plain">
            {(detail.links ?? []).map((link) => (
              <li key={`${link.kind}-${link.id}`}>
                {link.kind} {link.id}
              </li>
            ))}
          </ul>
          {isReviewer && (
            <button className="btn" onClick={() => setEditing(detail)}>
              Edit
            </button>
          )}
        </Modal>
      )}
    </div>
  );
}
