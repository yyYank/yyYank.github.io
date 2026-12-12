import { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import CelebrationConfetti from './CelebrationConfetti';
import {
  createId,
  createNoteFromTemplate,
  normalizeStoredNotes,
  synchronizeNotesWithTemplates,
  type StoredNotes,
  type Template,
  type TransientNote,
} from './transientNoteState';
import {
  addNoteItem,
  addPersistentTodo,
  changeNoteMemo,
  createCopyText,
  deleteNote,
  deleteNoteItem,
  deletePersistentTodo,
  toggleNoteItem,
  togglePersistentTodo,
  type PersistentTodo,
} from './transientNoteActions';
import {
  ensureCycleTemplates,
  getNextTemplateOrder,
  moveTemplate,
  normalizeTemplates,
  reindexTemplates,
  sortTemplates,
} from './transientTemplateState';
import { type Cycle } from './transientNoteState';
import { useCycleRoutine } from './useCycleRoutine';
import { CycleBadge, CycleSnackbar, RemainingDaysChip } from './CycleReminder';
import { DEFAULT_PROJECT_ID, getStorageKeys, type StorageKeys } from './transientProjectState';

interface NoteCollapseState {
  date: string;
  notes: Record<string, boolean>;
}

function loadNoteCollapse(keys: StorageKeys): Record<string, boolean> {
  try {
    const raw = localStorage.getItem(keys.noteCollapse);
    if (!raw) return {};
    const parsed: NoteCollapseState = JSON.parse(raw);
    if (parsed.date !== getTodayKey()) return {};
    return parsed.notes ?? {};
  } catch {
    return {};
  }
}

function saveNoteCollapse(keys: StorageKeys, collapsed: Record<string, boolean>): void {
  const payload: NoteCollapseState = { date: getTodayKey(), notes: collapsed };
  localStorage.setItem(keys.noteCollapse, JSON.stringify(payload));
}

const DEFAULT_TEMPLATES: Template[] = [
  {
    id: 'morning-routine',
    name: '朝のルーティン',
    summary: '外出前の短期確認用',
    items: ['鍵を持った', '財布を持った', 'スマホを持った', 'ゴミ出しを確認した'],
    order: 1,
  },
  {
    id: 'midday-routine',
    name: '昼のルーティン',
    summary: '昼休みや移動前の確認用',
    items: ['午後の予定を確認した', '必要な持ち物を揃えた', '連絡が必要な相手を確認した'],
    order: 2,
  },
  {
    id: 'night-routine',
    name: '夜のルーティン',
    summary: '就寝前の短期確認用',
    items: ['鍵を閉めた', '火元を確認した', 'アラームを設定した', '明日の持ち物を置いた'],
    order: 3,
  },
];

const CYCLE_LABELS: Record<Cycle, string> = {
  daily: '毎日',
  weekly: '毎週',
  monthly: '毎月',
};

const fadeTransition = {
  duration: 0.3,
  ease: [0.2, 0.8, 0.2, 1] as const,
};

function getTodayKey(): string {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function loadTemplates(keys: StorageKeys, withDefaults: boolean): Template[] {
  // 追加したプロジェクトはユーザーが自分でテンプレートを作るので、空から始める
  const fallbackTemplates = withDefaults ? sortTemplates(DEFAULT_TEMPLATES) : [];
  let templates: Template[];
  try {
    const raw = localStorage.getItem(keys.templates);
    if (!raw) {
      templates = fallbackTemplates;
    } else {
      const parsed = JSON.parse(raw) as Partial<Template>[];
      templates = parsed.length > 0 ? normalizeTemplates(parsed) : fallbackTemplates;
    }
  } catch {
    templates = fallbackTemplates;
  }

  // 週次・月次のデフォルトは一度だけ既存テンプレートへ追加する(削除したユーザーに再追加しない)
  if (withDefaults && !localStorage.getItem(keys.cycleSeed)) {
    templates = ensureCycleTemplates(templates);
    localStorage.setItem(keys.cycleSeed, '1');
    saveTemplates(keys, templates);
  }

  return templates;
}

function saveTemplates(keys: StorageKeys, templates: Template[]): void {
  localStorage.setItem(keys.templates, JSON.stringify(sortTemplates(templates)));
}

function loadNotes(keys: StorageKeys): StoredNotes {
  const today = getTodayKey();

  try {
    const raw = localStorage.getItem(keys.notes);
    if (!raw) {
      return { date: today, notes: [], deletedTemplateIds: [] };
    }

    const parsed = JSON.parse(raw);
    return normalizeStoredNotes(parsed, today);
  } catch {
    return { date: today, notes: [], deletedTemplateIds: [] };
  }
}

function saveNotes(keys: StorageKeys, notes: TransientNote[], deletedTemplateIds: string[]): void {
  const payload: StoredNotes = { date: getTodayKey(), notes, deletedTemplateIds };
  localStorage.setItem(keys.notes, JSON.stringify(payload));
}

function loadTomorrowTodos(keys: StorageKeys): PersistentTodo[] {
  try {
    const raw = localStorage.getItem(keys.tomorrowTodos);
    if (!raw) {
      return [];
    }

    const parsed = JSON.parse(raw) as PersistentTodo[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function saveTomorrowTodos(keys: StorageKeys, todos: PersistentTodo[]): void {
  localStorage.setItem(keys.tomorrowTodos, JSON.stringify(todos));
}

function formatDateTime(value: string): string {
  const date = new Date(value);

  return new Intl.DateTimeFormat('ja-JP', {
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date);
}

export default function TransientNotes({ projectId = DEFAULT_PROJECT_ID }: { projectId?: string }) {
  const storageKeys = useMemo(() => getStorageKeys(projectId), [projectId]);
  const [templates, setTemplates] = useState<Template[]>([]);
  const [notes, setNotes] = useState<TransientNote[]>([]);
  const [selectedTemplateId, setSelectedTemplateId] = useState('');
  const [templateName, setTemplateName] = useState('');
  const [templateSummary, setTemplateSummary] = useState('');
  const [templateItemsText, setTemplateItemsText] = useState('');
  const [templateCycle, setTemplateCycle] = useState<Cycle>('daily');
  const [editingTemplateId, setEditingTemplateId] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [todayKey, setTodayKey] = useState('');
  const [templatesOpen, setTemplatesOpen] = useState(false);
  const [nextOpen, setNextOpen] = useState(false);
  const [triageOpen, setTriageOpen] = useState(false);
  const [isHydrated, setIsHydrated] = useState(false);
  const [showDoneSummary, setShowDoneSummary] = useState(false);
  const [tomorrowTodos, setTomorrowTodos] = useState<PersistentTodo[]>([]);
  const [tomorrowTodoDraft, setTomorrowTodoDraft] = useState('');
  const [deletedTemplateIds, setDeletedTemplateIds] = useState<string[]>([]);
  const [noteItemDrafts, setNoteItemDrafts] = useState<Record<string, string>>({});
  const [noteCollapsed, setNoteCollapsed] = useState<Record<string, boolean>>({});
  const templateNameInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const storedTemplates = loadTemplates(storageKeys, projectId === DEFAULT_PROJECT_ID);
    const loadedNotes = loadNotes(storageKeys);
    const storedNotes = loadedNotes.notes;
    const storedDeletedTemplateIds = loadedNotes.deletedTemplateIds;
    const storedTomorrowTodos = loadTomorrowTodos(storageKeys);
    const syncedNotes = synchronizeNotesWithTemplates(
      storedNotes,
      storedTemplates,
      storedDeletedTemplateIds
    );

    setTemplates(storedTemplates);
    setNotes(syncedNotes);
    setDeletedTemplateIds(storedDeletedTemplateIds);
    setTomorrowTodos(storedTomorrowTodos);
    setSelectedTemplateId(storedTemplates[0]?.id ?? '');
    setNoteCollapsed(loadNoteCollapse(storageKeys));
    setTodayKey(loadedNotes.date);
    setIsHydrated(true);
  }, []);

  useEffect(() => {
    if (templates.length === 0) {
      setSelectedTemplateId('');
      return;
    }

    if (!templates.some((template) => template.id === selectedTemplateId)) {
      setSelectedTemplateId(templates[0].id);
    }
  }, [templates, selectedTemplateId]);

  useEffect(() => {
    if (!isHydrated) {
      return;
    }

    if (templates.length === 0) {
      setNotes([]);
      return;
    }

    setNotes((currentNotes) => {
      return synchronizeNotesWithTemplates(currentNotes, templates, deletedTemplateIds);
    });
  }, [deletedTemplateIds, isHydrated, templates]);

  useEffect(() => {
    if (!isHydrated) {
      return;
    }

    saveNotes(storageKeys, notes, deletedTemplateIds);
  }, [deletedTemplateIds, isHydrated, notes]);

  useEffect(() => {
    if (!isHydrated) {
      return;
    }

    saveTomorrowTodos(storageKeys, tomorrowTodos);
  }, [isHydrated, tomorrowTodos]);

  useEffect(() => {
    if (!isHydrated) {
      return;
    }

    const timer = window.setInterval(() => {
      const currentDay = getTodayKey();
      if (currentDay !== todayKey) {
        setTodayKey(currentDay);
        setDeletedTemplateIds([]);
        setNoteCollapsed({});
        saveNoteCollapse(storageKeys, {});
        // 週次・月次は周期内ならチェック状態を保持したまま日次のみ再生成される
        setNotes((currentNotes) => synchronizeNotesWithTemplates(currentNotes, templates, []));
      }
    }, 60 * 1000);

    return () => window.clearInterval(timer);
  }, [isHydrated, templates, todayKey]);

  const activeTemplate = useMemo(
    () => templates.find((template) => template.id === selectedTemplateId) ?? null,
    [templates, selectedTemplateId]
  );

  const templateCycleById = useMemo(() => {
    const map = new Map<string, Cycle>();
    templates.forEach((template) => map.set(template.id, template.cycle ?? 'daily'));
    return map;
  }, [templates]);
  const weeklyRoutine = useCycleRoutine('weekly', notes, templateCycleById, todayKey);
  const monthlyRoutine = useCycleRoutine('monthly', notes, templateCycleById, todayKey);

  const templateCountLabel = `${templates.length} template${templates.length === 1 ? '' : 's'}`;
  const noteCountLabel = `${notes.length} transient note${notes.length === 1 ? '' : 's'} for today`;
  const incompleteGroups = useMemo(
    () =>
      notes
        .map((note) => ({
          noteId: note.id,
          title: note.title,
          items: note.items.filter((item) => !item.checked),
        }))
        .filter((group) => group.items.length > 0),
    [notes]
  );
  const completedGroups = useMemo(
    () =>
      notes
        .map((note) => ({
          noteId: note.id,
          title: note.title,
          items: note.items.filter((item) => item.checked),
        }))
        .filter((group) => group.items.length > 0),
    [notes]
  );
  const completedCount = useMemo(
    () => completedGroups.reduce((sum, group) => sum + group.items.length, 0),
    [completedGroups]
  );

  const toggleNoteCollapse = (noteId: string) => {
    setNoteCollapsed((current) => {
      const next = { ...current, [noteId]: !current[noteId] };
      saveNoteCollapse(storageKeys, next);
      return next;
    });
  };

  const resetTemplateForm = () => {
    setEditingTemplateId(null);
    setTemplateName('');
    setTemplateSummary('');
    setTemplateItemsText('');
    setTemplateCycle('daily');
  };

  const handleSaveTemplate = () => {
    const items = templateItemsText
      .split('\n')
      .map((line) => line.trim())
      .filter(Boolean);

    if (!templateName.trim() || items.length === 0) {
      return;
    }

    const nextTemplate: Template = {
      id: editingTemplateId ?? createId('template'),
      name: templateName.trim(),
      summary: templateSummary.trim() || '思い出すためだけのテンプレート',
      items,
      cycle: templateCycle,
      order:
        editingTemplateId
          ? templates.find((template) => template.id === editingTemplateId)?.order ??
            getNextTemplateOrder(templates)
          : getNextTemplateOrder(templates),
    };

    const updatedTemplates = sortTemplates(
      editingTemplateId
      ? templates.map((template) => (template.id === editingTemplateId ? nextTemplate : template))
      : [...templates, nextTemplate]
    );

    setTemplates(updatedTemplates);
    saveTemplates(storageKeys, updatedTemplates);
    setSelectedTemplateId(nextTemplate.id);
    resetTemplateForm();
  };

  const handleEditTemplate = (template: Template) => {
    setTemplatesOpen(true);
    setSelectedTemplateId(template.id);
    setEditingTemplateId(template.id);
    setTemplateName(template.name);
    setTemplateSummary(template.summary);
    setTemplateItemsText(template.items.join('\n'));
    setTemplateCycle(template.cycle ?? 'daily');
    window.setTimeout(() => {
      templateNameInputRef.current?.focus();
    }, 0);
  };

  const handleDeleteTemplate = (templateId: string) => {
    const updatedTemplates = reindexTemplates(
      sortTemplates(templates.filter((template) => template.id !== templateId))
    );
    setTemplates(updatedTemplates);
    saveTemplates(storageKeys, updatedTemplates);

    const updatedNotes = notes.filter((note) => note.templateId !== templateId);
    setNotes(updatedNotes);

    if (editingTemplateId === templateId) {
      resetTemplateForm();
    }
  };

  const handleMoveTemplate = (templateId: string, direction: 'up' | 'down') => {
    const updatedTemplates = moveTemplate(templates, templateId, direction);
    setTemplates(updatedTemplates);
    saveTemplates(storageKeys, updatedTemplates);
  };

  const handleCreateNote = () => {
    if (!activeTemplate) {
      return;
    }

    const nextNote = createNoteFromTemplate(activeTemplate);
    const updatedNotes = notes.some((note) => note.templateId === activeTemplate.id)
      ? notes.map((note) => (note.templateId === activeTemplate.id ? nextNote : note))
      : [nextNote, ...notes];

    setDeletedTemplateIds((current) =>
      current.filter((templateId) => templateId !== activeTemplate.id)
    );
    setNotes(updatedNotes);
  };

  const handleToggleItem = (noteId: string, itemId: string) => {
    setNotes(toggleNoteItem(notes, noteId, itemId));
  };

  const handleChangeMemo = (noteId: string, memo: string) => {
    setNotes(changeNoteMemo(notes, noteId, memo));
  };

  const handleDeleteNote = (noteId: string) => {
    const nextState = deleteNote(notes, deletedTemplateIds, noteId);
    setDeletedTemplateIds(nextState.deletedTemplateIds);
    setNotes(nextState.notes);
  };

  const handleDeleteNoteItem = (noteId: string, itemId: string) => {
    setNotes(deleteNoteItem(notes, noteId, itemId));
  };

  const handleAddNoteItem = (noteId: string) => {
    const text = noteItemDrafts[noteId]?.trim();
    if (!text) {
      return;
    }

    setNotes((currentNotes) => addNoteItem(currentNotes, noteId, text));
    setNoteItemDrafts((current) => ({ ...current, [noteId]: '' }));
  };

  const handleCopyToday = async () => {
    await navigator.clipboard.writeText(createCopyText(notes));
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1500);
  };

  const handleAddTomorrowTodo = () => {
    const updatedTodos = addPersistentTodo(tomorrowTodos, tomorrowTodoDraft);
    if (updatedTodos === tomorrowTodos) {
      return;
    }

    setTomorrowTodos(updatedTodos);
    setTomorrowTodoDraft('');
  };

  const handleToggleTomorrowTodo = (todoId: string) => {
    setTomorrowTodos((current) => togglePersistentTodo(current, todoId));
  };

  const handleDeleteTomorrowTodo = (todoId: string) => {
    setTomorrowTodos((current) => deletePersistentTodo(current, todoId));
  };

  return (
    <div className="space-y-8">
      <motion.section
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ duration: 0.3, ease: [0.2, 0.8, 0.2, 1] }}
        className="space-y-6"
      >
        <motion.div layout="position" className="rounded-panel border border-accent/20 bg-surface p-6 shadow-lg shadow-accent/5">
          <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
            <div>
              <p className="text-sm font-semibold uppercase tracking-[0.28em] text-accent">Today</p>
              <p className="mt-1 text-xs text-muted">{noteCountLabel}</p>
            </div>
            <button
              onClick={handleCopyToday}
              disabled={notes.length === 0}
              type="button"
              className="rounded-full border border-border px-4 py-2 text-sm text-text transition-colors hover:border-accent/30 hover:text-text disabled:cursor-not-allowed disabled:opacity-40"
            >
              {copied ? 'コピーしました' : '当日内容をコピー'}
            </button>
          </div>

          <AnimatePresence mode="wait">
            {notes.length === 0 ? (
              <motion.div
                key="notes-empty"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={fadeTransition}
                className="rounded-ui border border-dashed border-border bg-bg/30 px-6 py-12 text-center"
              >
                <p className="text-sm text-muted">当日ノートなし</p>
              </motion.div>
            ) : (
              <motion.div
                key="notes-list"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={fadeTransition}
                className="space-y-4"
              >
                <AnimatePresence initial={false}>
                  {notes.map((note) => (
                    <motion.article
                      key={note.id}
                      id={`transient-note-${note.id}`}
                      layout="position"
                      initial={{ opacity: 0 }}
                      animate={{ opacity: 1 }}
                      exit={{ opacity: 0 }}
                      transition={fadeTransition}
                      className="rounded-ui border border-border bg-surface p-5"
                    >
                  <div className="sticky top-[65px] z-10 -mx-5 -mt-5 mb-4 flex flex-wrap items-start justify-between gap-3 overflow-hidden border-b border-border bg-bg px-5 py-4">
                    <div className="pointer-events-none absolute inset-y-0 left-0 w-16 bg-gradient-to-r from-bg via-bg/85 to-transparent blur-xl opacity-95" />
                    <div className="pointer-events-none absolute inset-y-0 right-0 w-16 bg-gradient-to-l from-bg via-bg/85 to-transparent blur-xl opacity-95" />
                    <div className="pointer-events-none absolute inset-0 bg-gradient-to-b from-surface/4 via-transparent to-transparent opacity-70" />
                    <button onClick={() => toggleNoteCollapse(note.id)} type="button" className="relative z-10 text-left">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-xs text-muted">{noteCollapsed[note.id] ? '▶' : '▼'}</span>
                        <p className="text-lg font-semibold text-text">{note.title}</p>
                        {templateCycleById.get(note.templateId) === 'weekly' && (
                          <CycleBadge cycle="weekly" remaining={weeklyRoutine.remaining} />
                        )}
                        {templateCycleById.get(note.templateId) === 'monthly' && (
                          <CycleBadge cycle="monthly" remaining={monthlyRoutine.remaining} />
                        )}
                      </div>
                      <p className="mt-1 text-xs uppercase tracking-[0.2em] text-muted">
                        created {formatDateTime(note.createdAt)}
                      </p>
                    </button>
                    <button
                      onClick={() => handleDeleteNote(note.id)}
                      type="button"
                      className="relative z-10 rounded-full border border-danger/25 bg-surface px-3 py-1 text-xs text-danger transition-colors hover:bg-danger/10"
                    >
                      破棄
                    </button>
                  </div>

                  {!noteCollapsed[note.id] && (
                    <>
                      <ul className="mt-4 space-y-3">
                        {note.items.map((item) => (
                          <li key={item.id}>
                            <div className="flex items-center gap-3 rounded-ui border border-border bg-surface-2 px-4 py-3 transition-colors hover:border-accent/20">
                              <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-3">
                                <input
                                  type="checkbox"
                                  checked={item.checked}
                                  onChange={() => handleToggleItem(note.id, item.id)}
                                  className="h-4 w-4 accent-accent"
                                />
                                <span
                                  className={`text-sm ${
                                    item.checked ? 'text-muted line-through' : 'text-text'
                                  }`}
                                >
                                  {item.text}
                                </span>
                                {item.source === 'extra' && (
                                  <span className="rounded-full border border-accent/20 bg-accent-soft px-2 py-0.5 text-[10px] uppercase tracking-[0.16em] text-accent/80">
                                    today only
                                  </span>
                                )}
                              </label>
                              <button
                                onClick={() => handleDeleteNoteItem(note.id, item.id)}
                                type="button"
                                className="rounded-full border border-danger/25 bg-danger/10 px-3 py-1 text-xs text-danger transition-colors hover:bg-danger/20"
                              >
                                削除
                              </button>
                            </div>
                          </li>
                        ))}
                      </ul>

                      <div className="mt-4 flex flex-wrap items-end gap-3">
                        <label className="grid min-w-[220px] flex-1 gap-2 text-sm text-text">
                          <span>今日だけ追加するTODO</span>
                          <input
                            type="text"
                            value={noteItemDrafts[note.id] ?? ''}
                            onChange={(event) =>
                              setNoteItemDrafts((current) => ({
                                ...current,
                                [note.id]: event.target.value,
                              }))
                            }
                            onKeyDown={(event) => {
                              if (event.key === 'Enter') {
                                event.preventDefault();
                                handleAddNoteItem(note.id);
                              }
                            }}
                            placeholder="今日だけ必要なことを追加"
                            className="rounded-ui border border-border bg-surface-2 px-4 py-3 text-text outline-none transition-colors focus:border-accent/50"
                          />
                        </label>
                        <button
                          onClick={() => handleAddNoteItem(note.id)}
                          type="button"
                          className="rounded-full bg-accent/15 px-4 py-2 text-sm font-medium text-accent transition-colors hover:bg-accent/25"
                        >
                          追加
                        </button>
                      </div>

                      <label className="mt-4 grid gap-2 text-sm text-text">
                        <span>一時メモ</span>
                        <textarea
                          value={note.memo}
                          onChange={(event) => handleChangeMemo(note.id, event.target.value)}
                          rows={4}
                          placeholder="当日だけ残せばいい補助メモ"
                          className="rounded-ui border border-border bg-surface-2 px-4 py-3 text-text outline-none transition-colors focus:border-accent/50"
                        />
                      </label>
                    </>
                  )}
                    </motion.article>
                  ))}
                </AnimatePresence>
              </motion.div>
            )}
          </AnimatePresence>

          <motion.div layout="position" className="mt-6 rounded-ui border border-border bg-surface p-5">
            <button onClick={() => setNextOpen((c) => !c)} type="button" className="flex w-full items-center justify-between gap-3">
              <h3 className="text-xs font-semibold uppercase tracking-[0.28em] text-accent/70">
                <span className="text-muted">{nextOpen ? '▼' : '▶'}</span> Next / 明日用TODO
              </h3>
              <p className="text-xs uppercase tracking-[0.2em] text-muted">
                {tomorrowTodos.length} persistent
              </p>
            </button>

            {nextOpen && (
              <>
                <div className="mt-4 flex flex-wrap items-end gap-3">
                  <label className="grid min-w-[220px] flex-1 gap-2 text-sm text-text">
                    <span>追加するTODO</span>
                    <input
                      type="text"
                      value={tomorrowTodoDraft}
                      onChange={(event) => setTomorrowTodoDraft(event.target.value)}
                      onKeyDown={(event) => {
                        if (event.key === 'Enter') {
                          event.preventDefault();
                          handleAddTomorrowTodo();
                        }
                      }}
                      placeholder="明日へ残しておきたいこと"
                      className="rounded-ui border border-border bg-surface-2 px-4 py-3 text-text outline-none transition-colors focus:border-accent/50"
                    />
                  </label>
                  <button
                    onClick={handleAddTomorrowTodo}
                    type="button"
                    className="rounded-full bg-accent/15 px-4 py-2 text-sm font-medium text-accent transition-colors hover:bg-accent/25"
                  >
                    追加
                  </button>
                </div>

                {tomorrowTodos.length === 0 ? (
                  <div className="mt-4 rounded-ui border border-dashed border-border bg-bg/30 px-6 py-6 text-center">
                    <p className="text-sm text-muted">持ち越しTODOなし</p>
                  </div>
                ) : (
                  <ul className="mt-4 space-y-3">
                    {tomorrowTodos.map((todo) => (
                      <li
                        key={todo.id}
                        className="flex items-center justify-between gap-3 rounded-ui border border-border bg-surface-2 px-4 py-3"
                      >
                        <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-3">
                          <input
                            type="checkbox"
                            checked={todo.checked}
                            onChange={() => handleToggleTomorrowTodo(todo.id)}
                            className="h-4 w-4 accent-accent"
                          />
                          <span
                            className={`truncate text-sm ${
                              todo.checked ? 'text-muted line-through' : 'text-text'
                            }`}
                          >
                            {todo.text}
                          </span>
                        </label>
                        <button
                          onClick={() => handleDeleteTomorrowTodo(todo.id)}
                          type="button"
                          className="rounded-full border border-danger/25 bg-danger/10 px-3 py-1 text-xs text-danger transition-colors hover:bg-danger/20"
                        >
                          削除
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </>
            )}
          </motion.div>

          <motion.div layout="position" className="mt-6 rounded-ui border border-border bg-surface p-5">
            <div className="flex flex-wrap items-end gap-3">
              <label className="grid flex-1 gap-2 text-sm text-text min-w-[220px]">
                <span>再生成するテンプレート</span>
                <select
                  value={selectedTemplateId}
                  onChange={(event) => setSelectedTemplateId(event.target.value)}
                  className="rounded-ui border border-border bg-surface-2 px-4 py-3 text-text outline-none transition-colors focus:border-accent/50"
                >
                  {templates.map((template) => (
                    <option key={template.id} value={template.id}>
                      {template.name}
                    </option>
                  ))}
                </select>
              </label>
              <button
                onClick={handleCreateNote}
                disabled={!activeTemplate}
                type="button"
                className="rounded-full bg-accent/15 px-4 py-2 text-sm font-medium text-accent transition-colors hover:bg-accent/25 disabled:cursor-not-allowed disabled:opacity-40"
              >
                再生成
              </button>
            </div>

            {activeTemplate && (
              <div className="mt-4 rounded-ui border border-accent/15 bg-accent-soft/50 p-4">
                <p className="text-sm font-medium text-text">{activeTemplate.name}</p>
                <p className="mt-1 text-sm text-muted">{activeTemplate.summary}</p>
              </div>
            )}
          </motion.div>

          <div className="mt-6 rounded-ui border border-border bg-surface-2 p-5">
            <button onClick={() => setTriageOpen((c) => !c)} type="button" className="flex w-full items-center justify-between gap-3">
              <h3 className="text-xs font-semibold uppercase tracking-[0.28em] text-muted">
                <span className="text-muted">{triageOpen ? '▼' : '▶'}</span> Triage / 未完了
              </h3>
              <p className="text-xs uppercase tracking-[0.2em] text-muted">
                {incompleteGroups.reduce((sum, g) => sum + g.items.length, 0)} incomplete
              </p>
            </button>

            {triageOpen && (
              incompleteGroups.length === 0 ? (
                <div className="mt-4 rounded-ui border border-dashed border-border bg-bg/30 px-6 py-6 text-center">
                  <p className="text-sm text-muted">未完了なし</p>
                </div>
              ) : (
                <div className="mt-4 space-y-4">
                  {incompleteGroups.map((group) => (
                    <div key={group.noteId} className="rounded-ui border border-border bg-surface p-5">
                      <div className="mb-4 flex items-center justify-between gap-3">
                        <p className="text-sm font-semibold text-text">{group.title}</p>
                        <p className="text-xs uppercase tracking-[0.2em] text-muted">
                          {group.items.length} incomplete
                        </p>
                      </div>
                      <ul className="space-y-3">
                        {group.items.map((item) => (
                          <li
                            key={item.id}
                            className="flex items-center justify-between gap-3 rounded-ui border border-border bg-surface-2 px-4 py-3"
                          >
                            <span className="text-sm text-text">{item.text}</span>
                            <button
                              onClick={() => handleDeleteNoteItem(group.noteId, item.id)}
                              type="button"
                              className="rounded-full border border-border bg-surface-2 px-3 py-1 text-xs text-muted transition-colors hover:bg-accent-soft"
                            >
                              削除
                            </button>
                          </li>
                        ))}
                      </ul>
                    </div>
                  ))}
                </div>
              )
            )}
          </div>
        </motion.div>

      </motion.section>

      <motion.div layout="position" className="rounded-ui border border-border bg-surface p-5">
        <div className="mb-4 flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="text-xs uppercase tracking-[0.28em] text-accent/70">Templates</p>
            <p className="mt-1 text-xs text-muted">{templateCountLabel}</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              onClick={() => setTemplatesOpen((current) => !current)}
              type="button"
              className="rounded-full border border-border px-4 py-2 text-sm text-text transition-colors hover:border-accent/40 hover:text-text"
            >
              {templatesOpen ? '閉じる' : '開く'}
            </button>
            <button
              onClick={() => {
                setTemplatesOpen(true);
                resetTemplateForm();
              }}
              type="button"
              className="rounded-full border border-border px-4 py-2 text-sm text-text transition-colors hover:border-accent/40 hover:text-text"
            >
              新規作成
            </button>
          </div>
        </div>

        <AnimatePresence mode="wait" initial={false}>
          {templatesOpen ? (
            <motion.div
              key="templates-open"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={fadeTransition}
            >
              <div className="mb-6 space-y-3">
                <AnimatePresence initial={false}>
                  {templates.map((template) => (
                    <motion.div
                      key={template.id}
                      layout="position"
                      initial={{ opacity: 0 }}
                      animate={{ opacity: 1 }}
                      exit={{ opacity: 0 }}
                      transition={fadeTransition}
                      className={`rounded-ui border p-4 transition-colors ${
                        selectedTemplateId === template.id
                          ? 'border-accent/50 bg-accent-soft'
                          : 'border-border bg-surface'
                      }`}
                    >
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div className="flex-1 min-w-0">
                          <button
                            onClick={() => setSelectedTemplateId(template.id)}
                            type="button"
                            className="text-left"
                          >
                            <p className="text-lg font-semibold text-text">
                              {template.name}
                              <span className="ml-2 align-middle rounded-full border border-border px-2 py-0.5 text-xs text-muted">
                                {CYCLE_LABELS[template.cycle ?? 'daily']}
                              </span>
                            </p>
                            <p className="mt-1 text-sm text-muted">{template.summary}</p>
                          </button>
                        </div>
                        <div className="flex gap-2">
                          <button
                            onClick={() => handleMoveTemplate(template.id, 'up')}
                            disabled={template.order === 1}
                            type="button"
                            aria-label="上に移動"
                            className="flex h-8 w-8 items-center justify-center rounded-full border border-border text-text transition-colors hover:border-accent/40 hover:text-text disabled:cursor-not-allowed disabled:opacity-35"
                          >
                            <svg
                              aria-hidden="true"
                              viewBox="0 0 16 16"
                              className="h-3.5 w-3.5"
                              fill="none"
                              stroke="currentColor"
                              strokeWidth="1.8"
                              strokeLinecap="round"
                              strokeLinejoin="round"
                            >
                              <path d="M3.5 9.5 8 5l4.5 4.5" />
                            </svg>
                          </button>
                          <button
                            onClick={() => handleMoveTemplate(template.id, 'down')}
                            disabled={template.order === templates.length}
                            type="button"
                            aria-label="下に移動"
                            className="flex h-8 w-8 items-center justify-center rounded-full border border-border text-text transition-colors hover:border-accent/40 hover:text-text disabled:cursor-not-allowed disabled:opacity-35"
                          >
                            <svg
                              aria-hidden="true"
                              viewBox="0 0 16 16"
                              className="h-3.5 w-3.5"
                              fill="none"
                              stroke="currentColor"
                              strokeWidth="1.8"
                              strokeLinecap="round"
                              strokeLinejoin="round"
                            >
                              <path d="M3.5 6.5 8 11l4.5-4.5" />
                            </svg>
                          </button>
                          <button
                            onClick={() => handleEditTemplate(template)}
                            type="button"
                            className="rounded-full border border-border px-3 py-1 text-xs text-text transition-colors hover:border-accent/40 hover:text-text"
                          >
                            編集
                          </button>
                          <button
                            onClick={() => handleDeleteTemplate(template.id)}
                            type="button"
                            className="rounded-full border border-danger/30 px-3 py-1 text-xs text-danger transition-colors hover:bg-danger/10"
                          >
                            削除
                          </button>
                        </div>
                      </div>
                      <ul className="mt-4 space-y-2">
                        {template.items.map((item) => (
                          <li key={item} className="flex items-center gap-3 text-sm text-text">
                            <span className="h-2 w-2 rounded-full bg-accent/70" />
                            {item}
                          </li>
                        ))}
                      </ul>
                    </motion.div>
                  ))}
                </AnimatePresence>
              </div>

              <motion.div layout="position" className="rounded-ui border border-border bg-surface p-5">
                <h4 className="text-lg font-semibold text-text">
                  {editingTemplateId ? 'テンプレートを編集' : 'テンプレートを追加'}
                </h4>
                <div className="mt-4 grid gap-4">
                  <label className="grid gap-2 text-sm text-text">
                    <span>テンプレート名</span>
                    <input
                      ref={templateNameInputRef}
                      type="text"
                      value={templateName}
                      onChange={(event) => setTemplateName(event.target.value)}
                      placeholder="例: 外出前チェック"
                      className="rounded-ui border border-border bg-surface-2 px-4 py-3 text-text outline-none transition-colors focus:border-accent/50"
                    />
                  </label>
                  <label className="grid gap-2 text-sm text-text">
                    <span>概要</span>
                    <input
                      type="text"
                      value={templateSummary}
                      onChange={(event) => setTemplateSummary(event.target.value)}
                      placeholder="例: その瞬間だけ確認したい内容"
                      className="rounded-ui border border-border bg-surface-2 px-4 py-3 text-text outline-none transition-colors focus:border-accent/50"
                    />
                  </label>
                  <label className="grid gap-2 text-sm text-text">
                    <span>周期</span>
                    <select
                      value={templateCycle}
                      onChange={(event) => setTemplateCycle(event.target.value as Cycle)}
                      className="rounded-ui border border-border bg-surface-2 px-4 py-3 text-text outline-none transition-colors focus:border-accent/50"
                    >
                      {(['daily', 'weekly', 'monthly'] as Cycle[]).map((cycle) => (
                        <option key={cycle} value={cycle}>
                          {CYCLE_LABELS[cycle]}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="grid gap-2 text-sm text-text">
                    <span>チェック項目</span>
                    <textarea
                      value={templateItemsText}
                      onChange={(event) => setTemplateItemsText(event.target.value)}
                      rows={6}
                      placeholder={'1行に1項目\n鍵を持った\n財布を持った\nスマホを持った'}
                      className="rounded-ui border border-border bg-surface-2 px-4 py-3 text-text outline-none transition-colors focus:border-accent/50"
                    />
                  </label>
                  <div className="flex flex-wrap gap-3">
                    <button
                      onClick={handleSaveTemplate}
                      type="button"
                      className="rounded-full bg-accent/15 px-5 py-2.5 text-sm font-medium text-accent transition-colors hover:bg-accent/25"
                    >
                      {editingTemplateId ? '更新する' : '追加する'}
                    </button>
                    {editingTemplateId && (
                      <button
                        onClick={resetTemplateForm}
                        type="button"
                        className="rounded-full border border-border px-5 py-2.5 text-sm text-text transition-colors hover:border-border hover:text-text"
                      >
                        キャンセル
                      </button>
                    )}
                  </div>
                </div>
              </motion.div>
            </motion.div>
          ) : (
            <motion.p
              key="templates-closed"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={fadeTransition}
              className="text-sm text-muted"
            >
              テンプレートは閉じています。
            </motion.p>
          )}
        </AnimatePresence>
      </motion.div>

      <motion.section
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ duration: 0.3, delay: 0.12, ease: [0.2, 0.8, 0.2, 1] }}
        className="flex justify-center pt-2"
      >
        <button
          onClick={() => setShowDoneSummary(true)}
          type="button"
          className="rounded-full border border-accent/25 bg-accent-soft px-6 py-3 text-sm font-medium text-accent transition-colors hover:bg-accent/20"
        >
          今日やったこと
        </button>
      </motion.section>

      {/* 残日数の常時表示チップ */}
      {isHydrated && (
        <RemainingDaysChip
          weeklyRemaining={weeklyRoutine.remaining}
          monthlyRemaining={monthlyRoutine.remaining}
        />
      )}

      {/* 週次・月次の未完了スナックバー(週次は残り1日以内、月次は残り7日以内) */}
      {isHydrated && (
        <div className="fixed bottom-16 left-1/2 z-50 flex -translate-x-1/2 flex-col items-center gap-2">
          <CycleSnackbar routine={weeklyRoutine} threshold={1} />
          <CycleSnackbar routine={monthlyRoutine} threshold={7} />
        </div>
      )}

      <AnimatePresence>
        {showDoneSummary && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={fadeTransition}
            className="fixed inset-0 z-[60] flex items-center justify-center bg-bg/70 px-4 backdrop-blur-sm"
            onClick={() => setShowDoneSummary(false)}
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.96 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.98 }}
              transition={fadeTransition}
              className="relative w-full max-w-lg overflow-hidden rounded-panel border border-accent/20 bg-surface p-5 shadow-2xl shadow-accent/10"
              onClick={(event) => event.stopPropagation()}
            >
              <CelebrationConfetti />

              <div className="mb-5 flex items-start justify-between gap-4">
                <div className="min-w-0">
                  <p className="text-xs uppercase tracking-[0.28em] text-accent/70">Today</p>
                  <h3 className="mt-2 text-lg font-semibold leading-snug text-text">
                    今日達成したTODOは… {completedCount}件でした！おつかれさまでした 🎉
                  </h3>
                </div>
                <button
                  onClick={() => setShowDoneSummary(false)}
                  type="button"
                  className="shrink-0 whitespace-nowrap rounded-full border border-border px-3 py-1 text-sm text-text transition-colors hover:border-border hover:text-text"
                >
                  閉じる
                </button>
              </div>

              {completedGroups.length === 0 ? (
                <div className="rounded-ui border border-dashed border-border bg-bg/35 px-5 py-8 text-center">
                  <p className="text-sm text-muted">完了したTODOはまだありません</p>
                </div>
              ) : (
                <div className="space-y-4 text-sm text-text">
                  {completedGroups.map((group) => (
                    <div key={group.noteId}>
                      <p className="font-medium text-text">{group.title}</p>
                      <ul className="mt-2 list-disc space-y-1 pl-5">
                        {group.items.map((item) => (
                          <li key={item.id}>{item.text}</li>
                        ))}
                      </ul>
                    </div>
                  ))}
                </div>
              )}
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
