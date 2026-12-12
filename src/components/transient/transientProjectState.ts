import { createId } from './transientNoteState';

export const DEFAULT_PROJECT_ID = 'default';

export interface Project {
  id: string;
  name: string;
}

export interface StorageKeys {
  templates: string;
  notes: string;
  tomorrowTodos: string;
  cycleSeed: string;
  noteCollapse: string;
}

export function getStorageKeys(projectId: string): StorageKeys {
  // デフォルトプロジェクトは既存キーのまま使い、データ移行を不要にする
  const suffix = projectId === DEFAULT_PROJECT_ID ? '' : `:${projectId}`;
  return {
    templates: `transient-note-templates${suffix}`,
    notes: `transient-notes${suffix}`,
    tomorrowTodos: `transient-tomorrow-todos${suffix}`,
    cycleSeed: `transient-cycle-templates-seeded${suffix}`,
    noteCollapse: `transient-note-collapse${suffix}`,
  };
}

function isProject(value: unknown): value is Project {
  if (typeof value !== 'object' || value === null) {
    return false;
  }
  const candidate = value as Partial<Project>;
  return typeof candidate.id === 'string' && typeof candidate.name === 'string';
}

export function normalizeProjects(value: unknown): Project[] {
  const projects = Array.isArray(value) ? value.filter(isProject) : [];
  return projects.length > 0 ? projects : [{ id: DEFAULT_PROJECT_ID, name: 'デフォルト' }];
}

export function addProject(projects: Project[], name: string): Project[] {
  const trimmed = name.trim();
  if (!trimmed) {
    return projects;
  }
  return [...projects, { id: createId('project'), name: trimmed }];
}

export function renameProject(projects: Project[], projectId: string, name: string): Project[] {
  const trimmed = name.trim();
  if (!trimmed) {
    return projects;
  }
  return projects.map((project) => (project.id === projectId ? { ...project, name: trimmed } : project));
}

export function deleteProject(projects: Project[], projectId: string): Project[] {
  if (projects.length <= 1) {
    return projects;
  }
  return projects.filter((project) => project.id !== projectId);
}

export function resolveActiveProjectId(projects: Project[], projectId: string | null): string {
  return projects.some((project) => project.id === projectId) ? (projectId as string) : projects[0].id;
}
