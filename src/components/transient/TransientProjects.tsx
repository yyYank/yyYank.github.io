import { useEffect, useState } from 'react';
import TransientNotes from './TransientNotes';
import {
  addProject,
  deleteProject,
  getStorageKeys,
  normalizeProjects,
  renameProject,
  resolveActiveProjectId,
  type Project,
} from './transientProjectState';

const PROJECTS_STORAGE_KEY = 'transient-projects';
const ACTIVE_PROJECT_STORAGE_KEY = 'transient-active-project';

const inputClassName =
  'min-w-0 flex-1 rounded-ui border border-border bg-surface-2 px-4 py-2 text-sm text-text outline-none transition-colors focus:border-accent/50';
const primaryButtonClassName =
  'rounded-full bg-accent/15 px-4 py-2 text-sm font-medium text-accent transition-colors hover:bg-accent/25 disabled:cursor-not-allowed disabled:opacity-40';
const secondaryButtonClassName =
  'rounded-full border border-border px-3 py-1 text-xs text-text transition-colors hover:border-accent/30 disabled:cursor-not-allowed disabled:opacity-40';

function loadProjects(): Project[] {
  try {
    const raw = localStorage.getItem(PROJECTS_STORAGE_KEY);
    return normalizeProjects(raw ? JSON.parse(raw) : null);
  } catch {
    return normalizeProjects(null);
  }
}

function saveProjects(projects: Project[]): void {
  localStorage.setItem(PROJECTS_STORAGE_KEY, JSON.stringify(projects));
}

function loadActiveProjectId(projects: Project[]): string {
  try {
    return resolveActiveProjectId(projects, localStorage.getItem(ACTIVE_PROJECT_STORAGE_KEY));
  } catch {
    return resolveActiveProjectId(projects, null);
  }
}

function saveActiveProjectId(projectId: string): void {
  localStorage.setItem(ACTIVE_PROJECT_STORAGE_KEY, projectId);
}

function removeProjectData(projectId: string): void {
  Object.values(getStorageKeys(projectId)).forEach((key) => localStorage.removeItem(key));
}

type FormMode = 'none' | 'add' | 'rename';

export default function TransientProjects() {
  const [projects, setProjects] = useState<Project[]>([]);
  const [activeProjectId, setActiveProjectId] = useState<string | null>(null);
  const [formMode, setFormMode] = useState<FormMode>('none');
  const [nameDraft, setNameDraft] = useState('');

  useEffect(() => {
    const storedProjects = loadProjects();
    setProjects(storedProjects);
    setActiveProjectId(loadActiveProjectId(storedProjects));
  }, []);

  const activeProject = projects.find((project) => project.id === activeProjectId) ?? null;

  const closeForm = () => {
    setFormMode('none');
    setNameDraft('');
  };

  const updateProjects = (nextProjects: Project[], nextActiveProjectId: string) => {
    setProjects(nextProjects);
    saveProjects(nextProjects);
    setActiveProjectId(nextActiveProjectId);
    saveActiveProjectId(nextActiveProjectId);
  };

  const handleSelect = (projectId: string) => {
    closeForm();
    setActiveProjectId(projectId);
    saveActiveProjectId(projectId);
  };

  const handleSubmit = () => {
    if (formMode === 'add') {
      const nextProjects = addProject(projects, nameDraft);
      if (nextProjects === projects) return;
      updateProjects(nextProjects, nextProjects[nextProjects.length - 1].id);
    } else if (formMode === 'rename' && activeProject) {
      const nextProjects = renameProject(projects, activeProject.id, nameDraft);
      if (nextProjects === projects) return;
      updateProjects(nextProjects, activeProject.id);
    }
    closeForm();
  };

  const handleDelete = () => {
    if (!activeProject || projects.length <= 1) return;
    if (!window.confirm(`「${activeProject.name}」を削除しますか？テンプレートとノートも消えます。`)) return;

    const nextProjects = deleteProject(projects, activeProject.id);
    removeProjectData(activeProject.id);
    updateProjects(nextProjects, nextProjects[0].id);
    closeForm();
  };

  if (!activeProjectId) {
    return null;
  }

  return (
    <div className="space-y-6">
      <div className="space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          {projects.map((project) => (
            <button
              key={project.id}
              onClick={() => handleSelect(project.id)}
              type="button"
              aria-pressed={project.id === activeProjectId}
              className={
                project.id === activeProjectId
                  ? 'rounded-full border border-accent/40 bg-accent-soft px-4 py-2 text-sm font-medium text-accent'
                  : 'rounded-full border border-border px-4 py-2 text-sm text-muted transition-colors hover:border-accent/30 hover:text-text'
              }
            >
              {project.name}
            </button>
          ))}
          <button
            onClick={() => {
              setFormMode('add');
              setNameDraft('');
            }}
            type="button"
            className={secondaryButtonClassName}
          >
            ＋ 追加
          </button>
          <button
            onClick={() => {
              setFormMode('rename');
              setNameDraft(activeProject?.name ?? '');
            }}
            type="button"
            className={secondaryButtonClassName}
          >
            名前変更
          </button>
          <button
            onClick={handleDelete}
            disabled={projects.length <= 1}
            type="button"
            className="rounded-full border border-danger/25 px-3 py-1 text-xs text-danger transition-colors hover:bg-danger/10 disabled:cursor-not-allowed disabled:opacity-40"
          >
            削除
          </button>
        </div>

        {formMode !== 'none' && (
          <form
            onSubmit={(event) => {
              event.preventDefault();
              handleSubmit();
            }}
            className="flex flex-wrap gap-2"
          >
            <input
              autoFocus
              value={nameDraft}
              onChange={(event) => setNameDraft(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Escape') closeForm();
              }}
              placeholder={formMode === 'add' ? '新しいプロジェクト名（例：仕事、家）' : 'プロジェクト名'}
              aria-label="プロジェクト名"
              className={inputClassName}
            />
            <button type="submit" disabled={!nameDraft.trim()} className={primaryButtonClassName}>
              {formMode === 'add' ? '追加' : '変更'}
            </button>
            <button type="button" onClick={closeForm} className={secondaryButtonClassName}>
              キャンセル
            </button>
          </form>
        )}
      </div>

      <TransientNotes key={activeProjectId} projectId={activeProjectId} />
    </div>
  );
}
