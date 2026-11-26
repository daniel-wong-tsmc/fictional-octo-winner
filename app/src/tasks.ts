import {STATUSES, type StatusTone} from '@workspace/astryx-workflows/components/StatusText';
import type {WorkflowBoardItem} from '@workspace/astryx-workflows/components/WorkflowBoard';
import {TICKETS, ticketCondition, type TicketCondition} from './data';
export type {TicketCondition};
import type {WorkTask} from './workTasks';
import {stepPosition} from './workflow';
import {shortDateTime} from './dates';
import {NOT_SCHEDULED} from './schedule';
import {personName, sharedHref, type SharedData} from './sharedData';

export {shortDateTime};

/** A workflow as Home's board needs it: its name and schedule, whether it's a draft, and the shared data it reads. */
export type BoardWorkflow = {
  id: number; name: string; schedule: string; isDraft?: boolean;
  /** Names of the shared data (SHARED_DATA) its inputs read. */
  sharedInputs: string[];
};

/**
 * Everything on Home's board, from data only: every task (one run of a workflow on its own data, src/workTasks.ts)
 * in the lane its state puts it in, and data other people's workflows hand you that none of your workflows
 * reads yet (New data ready for use, or a failed run). Each task card opens the task (#task-<id>); its title is
 * the task and its workflow sits under it, so two tasks on one workflow are two cards. A task that needs
 * approval reads its step from its step page, and an approved one is Done.
 */
export function boardItems(tasks: WorkTask[], approved: number[], workflows: BoardWorkflow[], shared: SharedData[]): WorkflowBoardItem[] {
  const byId = new Map(workflows.map(w => [w.id, w]));
  const fromTasks: WorkflowBoardItem[] = [...tasks]
    .sort((a, b) => (a.at ?? a.createdAt).localeCompare(b.at ?? b.createdAt))
    .map(t => {
      const w = t.workflowId === null ? undefined : byId.get(t.workflowId);
      const base = {id: `task-${t.id}`, title: t.title, workflow: w?.name ?? '', href: `#task-${t.id}`};
      const step = t.ticketId !== undefined && TICKETS[t.ticketId] ? stepPosition(TICKETS[t.ticketId].workflow, TICKETS[t.ticketId].step) : null;
      const steps = step ? {stepNumber: step.number, stepCount: step.count} : {};
      const at = t.at ? shortDateTime(t.at) : undefined;
      if (t.state === 'scheduled') return {...base, state: 'scheduled' as const, schedule: w?.schedule, at};
      if (t.state === 'notStarted') return w?.isDraft ? {...base, state: 'draft' as const, schedule: w.schedule === NOT_SCHEDULED ? undefined : w.schedule} : {...base, state: 'unscheduled' as const};
      if (t.state === 'done' || (t.ticketId !== undefined && approved.includes(t.ticketId))) return {...base, state: 'complete' as const, at};
      if (t.state === 'needsApproval') return {...base, state: 'needsApproval' as const, ...steps, at};
      if (t.state === 'failed') return {...base, state: 'failed' as const, ...steps, at};
      const failedData = shared.find(d => w?.sharedInputs.includes(d.name) && d.lastRun.result === 'failed');
      return {...base, state: 'upstreamFailed' as const, owner: failedData ? personName(failedData.owner) : undefined, at};
    });
  const read = new Set(workflows.flatMap(w => w.sharedInputs));
  const data: WorkflowBoardItem[] = shared.filter(d => !read.has(d.name)).map(d => ({
    id: `data-${d.id}`,
    workflow: d.workflow,
    data: d.name,
    owner: personName(d.owner),
    state: d.lastRun.result === 'ready' ? 'dataReady' : 'dataFailed',
    at: shortDateTime(d.lastRun.at),
    href: sharedHref(d),
  }));
  return [...fromTasks, ...data];
}

/** How many cards are in Needs attention: the number Home shows in the sidebar. */
export const attentionCount = (items: WorkflowBoardItem[]) =>
  items.filter(i => i.state === 'failed' || i.state === 'needsApproval' || i.state === 'missingData' || i.state === 'upstreamFailed').length;

/** The last run of a tile that has a ticket, as the board's side panel shows it. */
export type TileRun = {
  ticketId: number;
  tone: StatusTone;
  label: string;
  /** When it ran, or who approved it. */
  ran: string;
  /** What the agent did, in its own short lines. */
  summary: string[];
};

// A step's last run, in the shared statuses: a step that has never run is "Not run yet".
const RUN_STATUS = {
  needsApproval: STATUSES.needsApproval,
  failed: STATUSES.failed,
  complete: STATUSES.done,
  missingData: STATUSES.missingData,
  notRun: STATUSES.neverRun,
} as const;

/** Reads a ticket's last run: its condition, when it ran, and what the agent did. */
export function ticketRun(ticketId: number, approved: number[]): TileRun {
  const t = TICKETS[ticketId];
  const isApproved = approved.includes(ticketId);
  const condition = ticketCondition(t, isApproved);
  // A step that hasn't run has no time to add; its label already says so.
  const ran = isApproved ? 'Approved just now' : condition === 'notRun' ? '' : t.ran;
  return {ticketId, ...RUN_STATUS[condition], ran, summary: t.agentSummary ?? []};
}
