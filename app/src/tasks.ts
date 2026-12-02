import {STATUSES, type StatusTone} from '@workspace/astryx-workflows/components/StatusText';
import type {WorkflowBoardItem} from '@workspace/astryx-workflows/components/WorkflowBoard';
import {TICKETS, ticketCondition, type TicketCondition} from './data';
export type {TicketCondition};
import type {WorkTask} from './workTasks';
import {PEOPLE, samePerson, stepPosition} from './workflow';
import {shortDateTime} from './dates';
import {scheduleText} from './schedule';
import {personName, type SharedData} from './sharedData';

export {shortDateTime};

/** A workflow as Home's board needs it: its name and schedule, whether it's a draft, and the shared data it reads. */
export type BoardWorkflow = {
  id: number; name: string; schedule: string; isDraft?: boolean;
  /** Names of the shared data (SHARED_DATA) its inputs read. */
  sharedInputs: string[];
  /** Who approves its output, from its Output tile. Unset when it needs no approval. */
  approver?: string;
  /** Who owns the other person's workflow whose output it reads, if any: a stuck task names them. */
  upstreamOwner?: string;
};

/**
 * Everything on Home's board, from tasks only: every task (one run of a workflow on its own data,
 * src/workTasks.ts) in the lane its state puts it in. A task made from data someone shared with you
 * (origin 'shared') sits in New data ready for use until it runs, or in Needs attention when their workflow
 * failed. Each card opens the task (#task-<id>); its title is the task and its workflow sits under it, so two
 * tasks on one workflow are two cards. A task that needs approval reads its step from its step page, and an
 * approved one is Done.
 */
export function boardItems(tasks: WorkTask[], approved: number[], workflows: BoardWorkflow[], shared: SharedData[], viewer: string = PEOPLE[0]): WorkflowBoardItem[] {
  const byId = new Map(workflows.map(w => [w.id, w]));
  return [...tasks]
    .sort((a, b) => (a.at ?? a.createdAt).localeCompare(b.at ?? b.createdAt))
    .map(t => {
      const w = t.workflowId === null ? undefined : byId.get(t.workflowId);
      const base = {id: `task-${t.id}`, title: t.title, workflow: w?.name ?? '', href: `#task-${t.id}`};
      const step = t.ticketId !== undefined && TICKETS[t.ticketId] ? stepPosition(TICKETS[t.ticketId].workflow, TICKETS[t.ticketId].step) : null;
      const steps = step ? {stepNumber: step.number, stepCount: step.count} : {};
      const at = t.at ? shortDateTime(t.at) : undefined;
      const fromData = t.sharedDataId ? shared.find(d => d.id === t.sharedDataId) : undefined;
      if (fromData && t.state === 'notStarted') {
        const source = {owner: personName(fromData.owner), at: shortDateTime(fromData.lastRun.at)};
        return {...base, ...source, state: fromData.lastRun.result === 'ready' ? 'dataReady' as const : 'dataFailed' as const};
      }
      if (t.state === 'scheduled') return {...base, state: 'scheduled' as const, schedule: t.repeat ? scheduleText(t.repeat) : 'Runs once', at};
      if (t.state === 'notStarted') return w?.isDraft ? {...base, state: 'draft' as const, schedule: t.repeat ? scheduleText(t.repeat) : undefined} : {...base, state: 'unscheduled' as const};
      if (t.state === 'done' || (t.ticketId !== undefined && approved.includes(t.ticketId))) return {...base, state: 'complete' as const, at};
      // Waiting on someone else's approval: it stays in Needs attention, saying who it waits for.
      const waitingFor = w?.approver && !samePerson(w.approver, viewer) ? personName(w.approver) : undefined;
      if (t.state === 'needsApproval') return {...base, state: 'needsApproval' as const, ...steps, at, waitingFor};
      if (t.state === 'failed') return {...base, state: 'failed' as const, ...steps, at};
      const failedData = shared.find(d => w?.sharedInputs.includes(d.name) && d.lastRun.result === 'failed');
      return {...base, state: 'upstreamFailed' as const, owner: failedData ? personName(failedData.owner) : w?.upstreamOwner, at};
    });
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
