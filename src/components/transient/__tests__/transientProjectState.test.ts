import { describe, expect, it } from 'vitest';
import {
  DEFAULT_PROJECT_ID,
  addProject,
  deleteProject,
  getStorageKeys,
  normalizeProjects,
  renameProject,
  resolveActiveProjectId,
  type Project,
} from '../transientProjectState';

describe('transientProjectState', () => {
  const projects: Project[] = [
    { id: DEFAULT_PROJECT_ID, name: '仕事' },
    { id: 'home', name: '家' },
  ];

  // 最初のプロジェクトは既存の保存キーをそのまま使い、今のデータを引き継ぐ
  it('uses the existing storage keys for the default project', () => {
    expect(getStorageKeys(DEFAULT_PROJECT_ID)).toEqual({
      templates: 'transient-note-templates',
      notes: 'transient-notes',
      tomorrowTodos: 'transient-tomorrow-todos',
      cycleSeed: 'transient-cycle-templates-seeded',
      noteCollapse: 'transient-note-collapse',
    });
  });

  // 追加したプロジェクトは保存キーにIDが付き、データが混ざらない
  it('adds the project id to the storage keys of other projects', () => {
    expect(getStorageKeys('home')).toEqual({
      templates: 'transient-note-templates:home',
      notes: 'transient-notes:home',
      tomorrowTodos: 'transient-tomorrow-todos:home',
      cycleSeed: 'transient-cycle-templates-seeded:home',
      noteCollapse: 'transient-note-collapse:home',
    });
  });

  // 保存データがない・壊れているときは、デフォルトプロジェクトだけの一覧にする
  it('falls back to only the default project when stored data is missing or broken', () => {
    expect(normalizeProjects(null)).toEqual([{ id: DEFAULT_PROJECT_ID, name: 'デフォルト' }]);
    expect(normalizeProjects([])).toEqual([{ id: DEFAULT_PROJECT_ID, name: 'デフォルト' }]);
    expect(normalizeProjects('broken')).toEqual([{ id: DEFAULT_PROJECT_ID, name: 'デフォルト' }]);
  });

  // 不正な要素は捨て、正しいプロジェクトだけ残す
  it('keeps only valid projects', () => {
    expect(normalizeProjects([{ id: 'home', name: '家' }, { id: 1 }, null])).toEqual([
      { id: 'home', name: '家' },
    ]);
  });

  // 名前の前後の空白を除いて追加し、空の名前では追加しない
  it('adds a project with a trimmed name and ignores empty names', () => {
    const added = addProject(projects, '  趣味  ');
    expect(added).toHaveLength(3);
    expect(added[2].name).toBe('趣味');
    expect(added[2].id).not.toBe('');
    expect(addProject(projects, '   ')).toBe(projects);
  });

  // 名前を変更でき、空の名前には変更しない
  it('renames a project and ignores empty names', () => {
    expect(renameProject(projects, 'home', ' プライベート ')[1].name).toBe('プライベート');
    expect(renameProject(projects, 'home', ' ')).toBe(projects);
  });

  // プロジェクトを削除できるが、最後の1つは削除しない
  it('deletes a project but never the last one', () => {
    expect(deleteProject(projects, 'home')).toEqual([{ id: DEFAULT_PROJECT_ID, name: '仕事' }]);
    const single = [{ id: 'home', name: '家' }];
    expect(deleteProject(single, 'home')).toBe(single);
  });

  // 選択中のプロジェクトが存在しなければ、先頭のプロジェクトを選ぶ
  it('resolves the active project to the first one when it does not exist', () => {
    expect(resolveActiveProjectId(projects, 'home')).toBe('home');
    expect(resolveActiveProjectId(projects, 'gone')).toBe(DEFAULT_PROJECT_ID);
    expect(resolveActiveProjectId(projects, null)).toBe(DEFAULT_PROJECT_ID);
  });
});
