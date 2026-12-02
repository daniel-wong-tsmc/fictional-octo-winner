// What the person changes in the prototype, kept in this browser so a reload doesn't lose it: workflows they
// built or edited or deleted, tasks, and approvals. It lives only in this browser (localStorage), never on a
// server, so other people and other browsers still see the example data. "Reset example data" clears it.

import type {WorkTask} from './workTasks';
import type {BuiltWorkflow} from './workflow';
import type {SavedBoard} from './pages/WorkflowBuilder';

/** Bump when the shape of what's saved changes, so an old save is dropped instead of breaking the app. */
const VERSION = 10;
const KEY = 'workspace-state';

export type SavedState = {
  tasks: WorkTask[];
  approved: number[];
  /** The example workflows still there, by id, each with its name and board as last saved. */
  prefilled: {id: number; name: string; saved: SavedBoard}[];
  built: BuiltWorkflow[];
};

/** What this browser saved last, or null when nothing is saved, it can't be read, or it's from an older version. */
export function loadState(): SavedState | null {
  try {
    const raw = window.localStorage.getItem(KEY);
    if (!raw) return null;
    const v = JSON.parse(raw);
    if (v?.version !== VERSION || !Array.isArray(v.tasks) || !Array.isArray(v.prefilled) || !Array.isArray(v.built) || !Array.isArray(v.approved)) return null;
    return v as SavedState;
  } catch {
    return null;
  }
}

export function saveState(state: SavedState) {
  try {
    window.localStorage.setItem(KEY, JSON.stringify({version: VERSION, ...state}));
  } catch {
    // Storage can be blocked or full; the app then works as before and starts from the example data on reload.
  }
}

export function clearState() {
  try {
    window.localStorage.removeItem(KEY);
  } catch {
    // Nothing saved to clear.
  }
}
