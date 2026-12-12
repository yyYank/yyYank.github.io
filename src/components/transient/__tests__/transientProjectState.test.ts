import { describe, expect, it } from 'vitest';
import { DEFAULT_PROJECT_ID, getStorageKeys } from '../transientProjectState';

describe('transientProjectState', () => {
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
});
