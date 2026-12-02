// Tasks: one piece of work that runs one workflow, on its own data. A workflow can have many tasks, such as
// each month's close, or a one-off rerun of October with a restated orders file. Home's board shows tasks,
// not workflows. A schedule makes a task for each run; people can also add their own.

import type {StatusKey} from '@workspace/astryx-workflows/components/StatusText';
import {NOW, type Schedule} from './schedule';
import {PEOPLE, PREFILLED_WORKFLOWS, ownerOf} from './workflow';
import type {InputStep} from './pages/WorkflowBuilder';


/**
 * Where a task stands. scheduled: waits for its workflow's next run. notStarted: added by someone and not run
 * yet (it may not have a workflow yet). needsApproval, failed and done: how its run went. upstreamFailed: it
 * couldn't run because the data it reads from someone else's workflow failed.
 */
export type TaskState = 'scheduled' | 'notStarted' | 'needsApproval' | 'failed' | 'upstreamFailed' | 'done';

export type WorkTask = {
  id: string;
  title: string;
  /** The workflow it runs. Null until someone picks one. It can change only before the task has run. */
  workflowId: number | null;
  /**
   * schedule: made by its workflow's schedule. manual: added by someone. shared: made when someone else's
   * workflow shares new data with you that none of your workflows reads yet (`sharedDataId`).
   */
  origin: 'schedule' | 'manual' | 'shared';
  /** For a task made from shared data: which shared data (SHARED_DATA id) it is about. Its first input. */
  sharedDataId?: string;
  state: TaskState;
  /**
   * How it repeats: when it runs, the next task is made for the next time this says. Set on the task (its
   * Details' Schedule), never on the workflow, so two tasks can run one workflow on different schedules.
   * Unset: it runs once, when someone presses Run now.
   */
  repeat?: Schedule;
  /** When it runs (scheduled), or when its run finished, failed or asked for approval, as an ISO date and time. */
  at?: string;
  /** The run of its workflow it is, matching that workflow's runs, for tasks that have run. */
  period?: string;
  /** The step page that needs the person, for a task that needs approval or failed at a step. */
  ticketId?: number;
  /**
   * Data for this task only, by input tile id, in place of that input's usual source. Picked with the same
   * choices as an Input tile (Upload Excel, Connect an app, Data shared with you).
   */
  imports: Record<string, InputStep>;
  /** More data added for this task only, beyond the workflow's inputs, with the same choices. Its AI steps can read it. */
  extraInputs?: InputStep[];
  /** When its output is needed, "YYYY-MM-DD". Unset: two business days after it runs. */
  due?: string;
  /**
   * Who gets its output, as changes to its workflow's Sends to for this task only. Everything else follows
   * the workflow, so a recipient added to the workflow later reaches this task too.
   */
  sendToAdded?: string[];
  sendToRemoved?: string[];
  /** Tasks of other workflows that use this task's output. */
  feeds: string[];
  createdAt: string;
};

export const TASK_LIST: WorkTask[] = [
  // NA Target Adjustment (workflow 5): the week of Nov 9 run failed at Step 1 on a data issue; the week of Nov 16
  // run waits at Step 3 for YF C.'s approval, not yours; the next one is scheduled.
  {id: 'na-nov9', title: 'NA targets', workflowId: 5, repeat: {repeat: 'weekly', days: ['Monday'], time: '08:00'}, origin: 'schedule', state: 'failed', at: '2026-11-09T08:04', period: 'Week of Nov 9', ticketId: 14, imports: {}, feeds: [], createdAt: '2026-11-02T10:00'},
  {id: 'na-nov16', title: 'NA targets', workflowId: 5, repeat: {repeat: 'weekly', days: ['Monday'], time: '08:00'}, origin: 'schedule', state: 'needsApproval', at: '2026-11-18T07:52', period: 'Week of Nov 16', ticketId: 13, imports: {}, feeds: [], createdAt: '2026-11-09T08:04'},
  {id: 'na-nov23', title: 'NA targets', workflowId: 5, repeat: {repeat: 'weekly', days: ['Monday'], time: '08:00'}, origin: 'schedule', state: 'scheduled', at: '2026-11-23T08:00', imports: {}, feeds: [], createdAt: '2026-11-18T07:52'},
  // Monthly shipment plan (workflow 7): its first run, on Nov 25, sends December's shipments to the warehouse team.
  {id: 'ship-dec', title: 'Shipment plan', workflowId: 7, repeat: {repeat: 'monthly', day: 25, time: '10:00'}, origin: 'schedule', state: 'scheduled', at: '2026-11-25T10:00', imports: {}, feeds: [], createdAt: '2026-11-18T08:30'},
  // Made from data shared with you that none of your workflows reads yet: pick the workflow that uses it.
  {id: 'na-target-adjustment', title: 'NA Target adjustment', workflowId: null, origin: 'shared', sharedDataId: 'd-na-monitor', state: 'notStarted', imports: {}, due: '2026-11-20', feeds: [], createdAt: '2026-11-18T07:20'},
  // WH H.'s Revenue variance check (workflow 6) reads NA Target Adjustment's output: her week of Nov 9 run waits
  // for yours, which failed. Only she sees these.
  {id: 'wh-revenue-check', title: 'Revenue Check', workflowId: 6, repeat: {repeat: 'weekly', days: ['Monday'], time: '09:00'}, origin: 'schedule', state: 'upstreamFailed', at: '2026-11-09T09:00', period: 'Week of Nov 9', imports: {}, feeds: [], createdAt: '2026-11-03T10:00'},
  {id: 'wh-revenue-next', title: 'Revenue Check', workflowId: 6, repeat: {repeat: 'weekly', days: ['Monday'], time: '09:00'}, origin: 'schedule', state: 'scheduled', at: '2026-11-23T09:00', imports: {}, feeds: [], createdAt: '2026-11-09T09:00'},
];

/** A task's state in the shared status words. A task stuck on someone else's data is Waiting for data, never Failed. */
export const TASK_STATUS: Record<TaskState, StatusKey> = {
  scheduled: 'neverRun',
  notStarted: 'neverRun',
  needsApproval: 'needsApproval',
  failed: 'failed',
  upstreamFailed: 'waitingForData',
  done: 'done',
};

/** Whether the task has run: then its workflow is locked, because its runs, step pages and outputs belong to it. */
export const hasRun = (t: WorkTask) => t.state === 'needsApproval' || t.state === 'failed' || t.state === 'upstreamFailed' || t.state === 'done';


const isoDate = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

/** When a task's output is needed: its own due date, else two business days after it runs. */
export function taskDue(t: WorkTask): string | undefined {
  if (t.due) return t.due;
  if (!t.at) return undefined;
  const d = new Date(t.at);
  for (let left = 2; left > 0; ) {
    d.setDate(d.getDate() + 1);
    if (d.getDay() !== 0 && d.getDay() !== 6) left--;
  }
  return isoDate(d);
}

/** Whether it's past due and not done. */
export const isOverdue = (t: WorkTask) => {
  const due = taskDue(t);
  return !!due && t.state !== 'done' && due < isoDate(NOW);
};

/** Who gets a task's output: its workflow's Sends to, with this task's own changes. */
export const taskSendTo = (t: WorkTask, workflowSendTo: string[]) => [
  ...workflowSendTo.filter(p => !(t.sendToRemoved ?? []).includes(p)),
  ...(t.sendToAdded ?? []).filter(p => !workflowSendTo.includes(p)),
];

/** Whether a task sends to different people than its workflow. */
export const sendToChanged = (t: WorkTask) => !!(t.sendToAdded?.length || t.sendToRemoved?.length);

/** Whose task it is: its workflow's owner, or you for a task with no workflow (or a workflow built here). */
export const taskOwner = (t: WorkTask) => {
  const w = PREFILLED_WORKFLOWS.find(x => x.id === t.workflowId);
  return w ? ownerOf(w) : PEOPLE[0];
};

/**
 * The task a task waits for: when its workflow reads another person's workflow output (an input from that
 * workflow), that workflow's task for the same run period. Undefined when it reads nobody else's output.
 */
export function upstreamTask(t: WorkTask, all: WorkTask[]): WorkTask | undefined {
  const w = PREFILLED_WORKFLOWS.find(x => x.id === t.workflowId);
  const from = w?.steps.flatMap(st => st.inputs).filter(i => i.status === 'handoff').map(i => PREFILLED_WORKFLOWS.find(x => x.name === i.source)).find(u => u && ownerOf(u) !== ownerOf(w!));
  return from && t.period ? all.find(x => x.workflowId === from.id && x.period === t.period) : undefined;
}
