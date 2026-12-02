// What happened on each tile in each past run of a prefilled workflow: how it went, the numbers it worked
// with, what the agent did, and a few rows of what it made. A workflow page's Recent runs opens a run on the
// board (#workflow-N-run-K, K counting from the newest run, 0), and the board reads it from here.
// Keyed by workflow id, then by run period, then by tile id as boardFromWorkflow names tiles:
// a step's id (s1), its inputs (s1-in-0) and the Handoff ('out').

import type {StatusKey} from '@workspace/astryx-workflows/components/StatusText';

export type TileRunStatus = 'done' | 'review' | 'failed' | 'notRun' | 'sent' | 'waiting';

export type TileRunDetail = {
  status: TileRunStatus;
  /** The numbers it worked with, label then value, such as ['Rows in', '5,402']. */
  numbers?: [string, string][];
  /** What the agent did, in its own short lines. */
  did?: string[];
  /** Why it failed, or why it didn't run. */
  problem?: string;
  /** A few rows of what it made. */
  output?: {columns: string[]; rows: string[][]; total: string};
  /**
   * The step page for this run, when this is the run the page shows (each LLM step's latest run). On a failed
   * input it is the page of the step the input feeds, so you can go straight to it.
   */
  ticketId?: number;
};

/** How a tile did in a past run, in the shared statuses. A Handoff waiting on a step's approval needs approval too. */
export const TILE_RUN_STATUS: Record<TileRunStatus, StatusKey> = {
  done: 'done',
  review: 'needsApproval',
  failed: 'failed',
  notRun: 'notRun',
  sent: 'sent',
  waiting: 'needsApproval',
};

const notRun = (problem: string): TileRunDetail => ({status: 'notRun', problem});

// NA Target Adjustment: the week of Nov 16 run finished and Step 3 waits for YF C.'s approval; the week of Nov 9
// run failed at Step 1 on a data issue.
const NA_TARGET_ADJUSTMENT: Record<string, Record<string, TileRunDetail>> = {
  'Week of Nov 16': {
    'n1-in-0': {status: 'done', numbers: [['Rows read', '412'], ['Columns', '8'], ['Uploaded', 'Nov 18, 07:25']]},
    n1: {
      status: 'done',
      numbers: [['Rows in', '412'], ['Gaps flagged', '4']],
      did: ['Worked out the O-B and B-F gap for each customer, node and part number', 'Flagged 4 gaps over 500 units'],
      output: {columns: ['Customer', 'Node', 'Part number', 'O-B gap', 'B-F gap'], rows: [['Customer A', 'N3', 'PN-30412', '+1,300', '-700'], ['Customer C', 'N7', 'PN-70933', '+1,100', '-200'], ['Customer E', 'N5', 'PN-51104', '+550', '-700']], total: '4 rows'},
      ticketId: 11,
    },
    'n2-in-0': {status: 'done', numbers: [['Rows read', '96'], ['Columns', '5']]},
    'n2-in-1': {status: 'done', numbers: [['Rows read', '120'], ['Columns', '5']]},
    n2: {
      status: 'done',
      numbers: [['Gaps in', '4'], ['Constrained', '3']],
      did: ['Matched each flagged gap to its CASD and MPS rows', 'Found capacity constraints on N3 and N5 in MPS'],
      output: {columns: ['Customer', 'Node', 'Driver', 'Constrained'], rows: [['Customer A', 'N3', 'N3 capacity below plan in MPS', 'Yes'], ['Customer C', 'N7', 'CASD committed date 16 days late', 'No'], ['Customer B', 'N5', 'N5 capacity below plan in MPS', 'Yes']], total: '4 rows'},
      ticketId: 12,
    },
    n3: {
      status: 'review',
      numbers: [['Pairs with a constraint', '3'], ['New targets', '3']],
      did: ['Subtracted what each customer requires from the expected output', 'Halved the difference and set it as the new billing target'],
      output: {columns: ['Customer', 'Node', 'New billing target'], rows: [['Customer A', 'N3', '-700'], ['Customer B', 'N5', '-300'], ['Customer E', 'N5', '-175']], total: '3 rows'},
      ticketId: 13,
    },
    out: {status: 'waiting', numbers: [['Rows', '3']], problem: 'Needs approval from YF C. on Step 3 before it is sent to WH H.'},
  },
  'Week of Nov 9': {
    'n1-in-0': {status: 'failed', numbers: [['Rows read', '398'], ['Columns', '5 of 6']], problem: 'The Daily Monitor Tool uploaded for this run has no Forecast (F) column.', ticketId: 14},
    n1: {status: 'failed', problem: 'Couldn’t work out the B-F gap without the Forecast (F) column.', ticketId: 14},
    'n2-in-0': notRun('Not read: Step 1 failed before Step 2 could run.'),
    'n2-in-1': notRun('Not read: Step 1 failed before Step 2 could run.'),
    n2: notRun('Step 1 failed, so this step didn’t run.'),
    n3: notRun('Step 1 failed, so this step didn’t run.'),
    out: notRun('Nothing was sent: Step 1 failed.'),
  },
};

export const RUN_DETAILS: Record<number, Record<string, Record<string, TileRunDetail>>> = {
  5: NA_TARGET_ADJUSTMENT,
};

/**
 * Why a run failed, in a few words: where the first failed tile sits. An Input means the data coming in was
 * wrong or missing, an LLM step means the agent couldn't process it, a Handoff means the result couldn't be
 * sent. The tile itself says exactly what went wrong.
 */
export function failureKind(tiles: Record<string, TileRunDetail>): string | undefined {
  const first = firstFailedTile(tiles);
  if (!first) return undefined;
  return first.includes('-in-') ? 'Data input error' : first === 'out' ? 'Output error' : 'LLM processing error';
}

/**
 * The red tile where a run first broke, in run order: a failed Input before a failed LLM step, and those
 * before the Handoff. A failed run opens on it, and failureKind names it.
 */
export function firstFailedTile(tiles: Record<string, TileRunDetail>): string | undefined {
  const failed = Object.keys(tiles).filter(id => tiles[id].status === 'failed');
  return failed.find(id => id.includes('-in-')) ?? failed.find(id => id !== 'out') ?? failed.find(id => id === 'out');
}

/**
 * "Nov 16, 08:00 to 09:12", with both dates when it ran into the next day, or one time when it stopped at once.
 * Both arguments are display strings already formatted as "Nov 16, 08:00" (RunRecord started/finished), not ISO dates,
 * so this splits them on ", " rather than parsing them.
 */
export const ranBetween = (started: string, finished: string) => {
  const [startDay] = started.split(', ');
  const [endDay, endTime] = finished.split(', ');
  if (started === finished) return started;
  return startDay === endDay ? `${started} to ${endTime}` : `${started} to ${finished}`;
};

/** #workflow-1-run-0: the newest run of workflow 1. */
export const runHref = (workflowId: number, index: number) => `#workflow-${workflowId}-run-${index}`;
