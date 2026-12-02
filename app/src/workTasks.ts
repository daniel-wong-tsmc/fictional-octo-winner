// Tasks: one piece of work that runs one workflow, on its own data. A workflow can have many tasks, such as
// each month's close, or a one-off rerun of October with a restated orders file. Home's board shows tasks,
// not workflows. A schedule makes a task for each run; people can also add their own.

import type {StatusKey} from '@workspace/astryx-workflows/components/StatusText';
import {NOW, scheduleText} from './schedule';
import type {TaskWorkflow} from './pages/TaskPage';
import type {InputStep} from './pages/WorkflowBuilder';

/** An uploaded Excel file as task data, in the same shape as an Input tile. */
const uploaded = (fileName: string, sheets: string[]): InputStep => ({kind: 'input', source: 'upload', fileName, sheets, app: '', resource: ''});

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
  // Monthly sales close (workflow 1): each month's close, plus a one-off rerun of October on restated orders.
  {id: 'oct-close', title: 'October close', workflowId: 1, origin: 'schedule', state: 'needsApproval', at: '2026-11-02T08:30', period: 'October 2026', ticketId: 3, imports: {}, feeds: [], createdAt: '2026-10-01T09:12'},
  {id: 'oct-close-restated', title: 'October close, restated EMEA orders', workflowId: 1, origin: 'manual', state: 'notStarted', imports: {'s1-in-0': uploaded('EMEA orders, restated Oct 2026.xlsx', ['Orders'])}, extraInputs: [uploaded('EMEA restatement detail.xlsx', ['Restated orders'])], due: '2026-11-24', sendToRemoved: ['finance@company.com'], feeds: [], createdAt: '2026-11-17T15:20'},
  {id: 'nov-close', title: 'November close', workflowId: 1, origin: 'schedule', state: 'scheduled', at: '2026-12-01T08:00', imports: {}, feeds: [], createdAt: '2026-11-02T08:30'},
  {id: 'sep-close', title: 'September close', workflowId: 1, origin: 'schedule', state: 'done', at: '2026-10-01T09:12', period: 'September 2026', imports: {}, feeds: [], createdAt: '2026-09-02T14:40'},
  // Weekly revenue report (workflow 2): each week's report feeds that month's close its total revenue.
  {id: 'wk-oct26', title: 'Revenue report', workflowId: 2, origin: 'schedule', state: 'done', at: '2026-11-02T09:48', period: 'Week of Oct 26', imports: {}, feeds: ['oct-close'], createdAt: '2026-10-28T14:00'},
  {id: 'wk-nov2', title: 'Revenue report', workflowId: 2, origin: 'schedule', state: 'done', at: '2026-11-09T10:05', period: 'Week of Nov 2', imports: {}, feeds: ['nov-close'], createdAt: '2026-11-02T09:48'},
  {id: 'wk-nov9', title: 'Revenue report', workflowId: 2, origin: 'schedule', state: 'failed', at: '2026-11-16T09:12', period: 'Week of Nov 9', ticketId: 1, imports: {}, feeds: ['nov-close'], createdAt: '2026-11-09T10:05'},
  {id: 'wk-nov16', title: 'Revenue report', workflowId: 2, origin: 'schedule', state: 'scheduled', at: '2026-11-23T08:00', imports: {}, feeds: ['nov-close'], createdAt: '2026-11-16T09:12'},
  // At-risk account follow-ups (workflow 4): reads Marco Ruiz's At-risk accounts.
  {id: 'fu-nov2', title: 'Follow-ups', workflowId: 4, origin: 'schedule', state: 'done', at: '2026-11-09T08:41', period: 'Week of Nov 2', imports: {}, feeds: [], createdAt: '2026-11-04T09:30'},
  {id: 'fu-nov9', title: 'Follow-ups', workflowId: 4, origin: 'schedule', state: 'upstreamFailed', at: '2026-11-16T08:00', period: 'Week of Nov 9', imports: {}, feeds: [], createdAt: '2026-11-09T08:41'},
  {id: 'fu-nov16', title: 'Follow-ups', workflowId: 4, origin: 'schedule', state: 'scheduled', at: '2026-11-23T08:00', imports: {}, feeds: [], createdAt: '2026-11-16T08:00'},
  // NA Target Adjustment (workflow 5): its first run waits at Step 3 for YF C.'s approval, not yours.
  {id: 'na-nov16', title: 'NA targets', workflowId: 5, origin: 'schedule', state: 'needsApproval', at: '2026-11-18T07:52', period: 'Week of Nov 16', ticketId: 13, imports: {}, feeds: [], createdAt: '2026-11-16T10:00'},
  {id: 'na-nov23', title: 'NA targets', workflowId: 5, origin: 'schedule', state: 'scheduled', at: '2026-11-23T08:00', imports: {}, feeds: [], createdAt: '2026-11-18T07:52'},
  // Customer churn list (workflow 3) is a draft: its task waits until it's turned on.
  {id: 'churn-pilot', title: 'Churn list pilot', workflowId: 3, origin: 'manual', state: 'notStarted', imports: {}, feeds: [], createdAt: '2026-11-16T11:30'},
  // Made from data shared with you that none of your workflows reads yet: pick the workflow that uses it.
  {id: 'na-target-adjustment', title: 'NA Target adjustment', workflowId: null, origin: 'shared', sharedDataId: 'd-na-monitor', state: 'notStarted', imports: {}, due: '2026-11-20', feeds: [], createdAt: '2026-11-18T07:20'},
  {id: 'pipeline-review', title: 'Review the open pipeline by region', workflowId: null, origin: 'shared', sharedDataId: 'd-pipeline', state: 'notStarted', imports: {}, feeds: [], createdAt: '2026-11-16T07:15'},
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

/** Another profile's own workflow, as its task page needs it. Theirs, so never in PREFILLED_WORKFLOWS. */
export type TheirWorkflow = TaskWorkflow & {owner: string};

/**
 * Tasks of other profiles' own workflows that read an output of yours. Only their owner sees them. Each is an
 * ordinary task (same card, same task page) plus who owns it and which workflow of yours it reads. Its state
 * comes from your run of the same period: until that's done it is upstreamFailed, Waiting for data (it always
 * waits, and runs by itself once your data arrives), and its owner sees only that it's stuck on your side.
 */
export type TheirTask = WorkTask & {
  /** Whose task it is: a PEOPLE entry, never you. */
  owner: string;
  /** Your workflow whose output it reads, by id. */
  readsFrom: number;
};

export const THEIR_WORKFLOWS: TheirWorkflow[] = [
  {
    id: 101, owner: 'WH H.', name: 'Revenue variance check', schedule: scheduleText({repeat: 'weekly', days: ['Monday'], time: '09:00'}),
    inputs: [
      {id: 'v1-in-0', content: {kind: 'input', source: 'Weekly revenue report', via: 'shared', reads: 'Total revenue (USD)', format: 'Single value'}},
      {id: 'v1-in-1', content: {kind: 'input', source: 'Revenue plan FY26.xlsx', via: 'upload', reads: 'Plan'}},
    ],
    sendTo: ['Priya Shah'],
  },
];

export const THEIR_TASKS: TheirTask[] = [
  // WH H.'s Revenue variance check reads your Weekly revenue report, whose week of Nov 9 run failed at Step 1.
  {id: 'wh-revenue-check', owner: 'WH H.', readsFrom: 2, title: 'Revenue Check', workflowId: 101, origin: 'schedule', state: 'upstreamFailed', at: '2026-11-16T09:12', period: 'Week of Nov 9', imports: {}, feeds: [], createdAt: '2026-11-09T09:00'},
];

/** Your task that a task of theirs waits for: your workflow's run of the same period. */
export const blockingTask = (t: TheirTask, all: WorkTask[]) => all.find(x => x.workflowId === t.readsFrom && x.period === t.period);
