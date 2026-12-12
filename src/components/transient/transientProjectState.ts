export const DEFAULT_PROJECT_ID = 'default';

export interface StorageKeys {
  templates: string;
  notes: string;
  tomorrowTodos: string;
  cycleSeed: string;
  noteCollapse: string;
}

export function getStorageKeys(_projectId: string): StorageKeys {
  return {
    templates: 'transient-note-templates',
    notes: 'transient-notes',
    tomorrowTodos: 'transient-tomorrow-todos',
    cycleSeed: 'transient-cycle-templates-seeded',
    noteCollapse: 'transient-note-collapse',
  };
}
