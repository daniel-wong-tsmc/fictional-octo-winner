import {timing, type Schedule} from './schedule';
import type {WorkflowDataFormat, WorkflowTileContent} from '@workspace/astryx-workflows/components/WorkflowTile';
// Example workflow for the UI prototype. Nothing here runs.

/** 'shared' reads data someone else's workflow shares with you (SHARED_DATA): source is their workflow, reads the data. */
export type SourceStatus = 'connected' | 'needsConnection' | 'handoff' | 'shared' | 'upload';
export type StepRunStatus = 'done' | 'review' | 'waiting' | 'stopped' | 'draft';

/** Where a step's data comes from: the file, app or workflow (source), and what it reads there. */
export type StepInput = {
  source: string; reads: string; status: SourceStatus;
  /** The name shown on the input's tile, when it should read differently from the file or data name. */
  name?: string;
};

export type WorkflowStep = {
  id: string;
  name: string;
  /** One plain sentence: what the step does. */
  does: string;
  inputs: StepInput[];
  output: string;
  status: StepRunStatus;
  /**
   * The Python the AI wrote on this step's last run. A step with a ticket keeps its code on the ticket instead,
   * and a step that has never run has none.
   */
  python?: string;
  /** What a trial run on last month shows for this step. */
  trialResult: string;
  ticketId?: number;
};

export type Workflow = {
  id: number;
  /** Whose workflow it is: a PEOPLE entry. Unset: yours. Each profile sees only its own workflows and their tasks. */
  owner?: string;
  name: string;
  description: string;
  /** When it was created, as an ISO date and time. The Workflows page lists workflows by it, newest first. */
  createdAt: string;
  /** When it runs. schedule, nextRun and nextRunAt are read from it with timing() in src/schedule.ts. */
  when: Schedule;
  schedule: string;
  nextRun: string;
  /** The next run as an ISO date and time, for Home's board. */
  nextRunAt: string;
  /** A draft hasn't been turned on: it has a schedule but doesn't run yet. */
  isDraft?: boolean;
  /**
   * The workflow context, set from the board's header: what the workflow is for and the rules every LLM step
   * follows, like a system prompt.
   */
  context: string;
  approver: string;
  destinations: string[];
  /** File type of what the last step passes on, such as Excel sheet. */
  outputFormat: WorkflowDataFormat;
  steps: WorkflowStep[];
  /** Handoff ids this workflow uses from other workflows. */
  uses: string[];
  /** Handoff ids this workflow shares with other workflows. */
  shares: string[];
  /** started and finished are the run's date and time, such as "Nov 2, 08:00". */
  runs: {period: string; started: string; result: 'review' | 'approved' | 'rerun' | 'stopped'; detail: string; finished: string}[];
};

/** Example schedules: monthly close, weekly report and a daily one. */
export const SCHEDULE_PRESETS: Schedule[] = [
  {repeat: 'monthly', day: 'firstBusinessDay', time: '08:00'},
  {repeat: 'weekly', days: ['Monday'], time: '08:00'},
  {repeat: 'daily', time: '07:00'},
];
export const PEOPLE = ['Daniel (you)', 'Priya Shah, Finance lead', 'Marco Ruiz, Sales ops', 'YH H.', 'YF C.', 'WH H.'];
/** First name of a PEOPLE entry ("Daniel (you)" gives "Daniel"). Defined here because sharedData.ts, which has personName, imports this file. */
export const firstName = (person: string) => person.split(/[ ,(]/)[0];
/** Your first name, as run details say it ("Approved by Daniel"). */
export const YOU = firstName(PEOPLE[0]);
/** Whether two names are the same person, by first name: "Daniel (you)" and "Daniel" are; "YF C." and "YH H." aren't. */
export const samePerson = (a: string, b: string) => firstName(a).toLowerCase() === firstName(b).toLowerCase();
/**
 * Profiles the sidebar can switch between: you; YF C., who approves NA Target Adjustment's output; and WH H.,
 * who receives it once approved.
 */
export const PROFILES = [PEOPLE[0], PEOPLE[4], PEOPLE[5]];

/**
 * Reviews North America billing targets against their gaps and proposes adjusted targets. Its first run (week of
 * Nov 16) finished and waits at Step 3 for YF C.'s approval; once approved, the targets go to WH H. (not YH H., who sends the Daily Monitor Tool).
 */
export const NA_TARGET_ADJUSTMENT: Workflow = {
  id: 5,
  name: 'NA Target Adjustment',
  description: 'Reviews North America billing targets against their gaps, finds why they happened, and proposes adjusted targets for YF C. to approve.',
  context: 'This workflow reviews North America billing targets against their gaps, finds the reasons behind them, and proposes adjusted billing targets.',
  createdAt: '2026-11-02T10:00',
  ...timing(SCHEDULE_PRESETS[1]),
  approver: PEOPLE[4],
  destinations: [PEOPLE[5]],
  outputFormat: 'Excel sheet',
  steps: [
    {
      id: 'n1',
      name: 'Gap Identification',
      does: 'From the excel sheet, you need to help me identify the gaps. Primarily focus on O-B, B-F, etc. For the gaps that are flagged, help me drill down the customer/technology/part number.',
      inputs: [{source: 'Daily Monitor Tool.xlsx', reads: 'Daily Monitor', status: 'upload', name: 'Daily Monitor Tool'}],
      output: 'Flagged gaps',
      status: 'done',
      trialResult: 'Gaps flagged by customer, technology and part number',
      ticketId: 11,
    },
    {
      id: 'n2',
      name: 'Root Cause Identification',
      does: 'Help me go over my emails and see what might be the drivers of the gaps that you have identified in the last step. Help me look at the CASD sheet and also the MPS table to see if the discrepancy originates from them.',
      inputs: [
        {source: 'CASD.xlsx', reads: 'CASD', status: 'upload', name: 'CASD'},
        {source: 'MPS.xlsx', reads: 'MPS', status: 'upload', name: 'MPS'},
      ],
      output: 'Gap drivers',
      status: 'done',
      trialResult: 'Drivers found for each flagged gap',
      ticketId: 12,
    },
    {
      id: 'n3',
      name: 'Target Adjustment Logic',
      does: 'For [customer] [node], if there are constraints, then look at the total number that we are expecting in the output and subtract it by how much the customer requires. Divide that number in half and set this as the new billing target.',
      inputs: [],
      output: 'NA billing targets',
      status: 'review',
      trialResult: 'Adjusted billing targets proposed',
      ticketId: 13,
    },
  ],
  uses: [],
  shares: [],
  runs: [
    {period: 'Week of Nov 16', started: 'Nov 18, 07:30', result: 'review', detail: 'Step 3 of 3 needs approval from YF C.', finished: 'Nov 18, 07:52'},
    {period: 'Week of Nov 9', started: 'Nov 9, 08:00', result: 'stopped', detail: 'Failed at step 1: Daily Monitor Tool had no Forecast (F) column', finished: 'Nov 9, 08:04'},
  ],
};

/**
 * WH H.'s own workflow: each Monday it compares North America's actual revenue with the billing targets your
 * NA Target Adjustment hands her. Her week of Nov 9 run waits, because your run that week failed on a data issue.
 */
export const REVENUE_VARIANCE_CHECK: Workflow = {
  id: 6,
  owner: PEOPLE[5],
  name: 'Revenue variance check',
  description: 'Compares North America’s actual revenue each week with the billing targets from Daniel’s NA Target Adjustment, and flags the customers and nodes furthest off.',
  context: 'This workflow checks North America revenue against its billing targets each week. Amounts are in units billed. Flag anything more than 5% off target, biggest first, and keep the customer and node on every row.',
  createdAt: '2026-11-03T10:00',
  ...timing({repeat: 'weekly', days: ['Monday'], time: '09:00'}),
  approver: PEOPLE[5],
  destinations: ['Priya Shah'],
  outputFormat: 'Excel sheet',
  steps: [
    {
      id: 'v1',
      name: 'Compare to targets',
      does: 'Compare this week’s actual NA revenue with the billing targets from NA Target Adjustment, by customer and node. Show the variance in units and in percent.',
      inputs: [
        {source: 'NA Target Adjustment', reads: 'NA billing targets', status: 'handoff'},
        {source: 'NA actual revenue.xlsx', reads: 'Actuals', status: 'upload', name: 'NA actual revenue'},
      ],
      output: 'Variance by customer and node',
      status: 'waiting',
      trialResult: 'Variance worked out for each customer and node',
    },
    {
      id: 'v2',
      name: 'Flag variances',
      does: 'Flag every customer and node more than 5% off target, biggest first, and write one line on the likely reason.',
      inputs: [],
      output: 'Revenue variance',
      status: 'waiting',
      trialResult: 'Variances over 5% flagged',
    },
  ],
  uses: [],
  shares: [],
  runs: [],
};

/** Workflows that come with the prototype, in sidebar order. Built workflows are numbered after these. */
/**
 * Each month, on the 25th, sends the warehouse team every shipment due next month, grouped by warehouse and
 * week, with the weeks that would go over the stock on hand flagged. It hasn't run yet: its first run is Nov 25.
 */
export const MONTHLY_SHIPMENT_PLAN: Workflow = {
  id: 7,
  name: 'Monthly shipment plan',
  description: 'Sends the warehouse team every shipment due next month, grouped by warehouse and week, with any week short on stock flagged.',
  context: 'This workflow plans next month’s shipments for the warehouse team. Use units, not dollars. Keep the order number, customer, part number and ship-to site on every row, and flag any week where a warehouse ships more than it has in stock.',
  createdAt: '2026-11-18T08:30',
  ...timing({repeat: 'monthly', day: 25, time: '10:00'}),
  approver: PEOPLE[0],
  destinations: ['warehouse@company.com'],
  outputFormat: 'Excel sheet',
  steps: [
    {
      id: 'm1',
      name: 'Collect next month’s shipments',
      does: 'List every open order due to ship next month, with its order number, customer, part number, quantity, ship date and ship-to site.',
      inputs: [{source: 'Shopify', reads: 'Open orders, next month', status: 'connected'}],
      output: 'Shipments next month',
      status: 'waiting',
      trialResult: 'Every shipment due next month listed',
    },
    {
      id: 'm2',
      name: 'Plan by warehouse and week',
      does: 'Group the shipments by warehouse and ship week and total the units. Compare each week with the stock on hand and flag any week a warehouse would run short.',
      inputs: [{source: 'SharePoint', reads: 'stock_levels.xlsx', status: 'connected'}],
      output: 'Shipment plan, next month',
      status: 'waiting',
      trialResult: 'Shipments grouped by warehouse and week, short weeks flagged',
    },
  ],
  uses: [],
  shares: [],
  runs: [],
};

export const PREFILLED_WORKFLOWS: Workflow[] = [NA_TARGET_ADJUSTMENT, REVENUE_VARIANCE_CHECK, MONTHLY_SHIPMENT_PLAN];
/** Whose workflow it is: its owner, or you. */
export const ownerOf = (w: Pick<Workflow, 'owner'>) => w.owner ?? PEOPLE[0];

/**
 * Apps the workspace admin has connected through MCP. Workflow inputs, tickets and the board's Input tiles
 * all read from this list, so an app is named and shown connected the same way everywhere.
 */
export const MCP_APPS: {name: string; isConnected: boolean; reads: string[]}[] = [
  {name: 'Google Drive', isConnected: true, reads: ['FY26 targets.xlsx', 'Finance close pack (folder)']},
  {name: 'SharePoint', isConnected: true, reads: ['Orders this week.xlsx', 'stock_levels.xlsx', 'Close archive (folder)']},
  {name: 'Shopify', isConnected: true, reads: ['Orders, last month', 'Open orders, next month', 'Refunds this week']},
  {name: 'ECB exchange rates', isConnected: true, reads: ['Daily rates']},
  {name: 'Salesforce', isConnected: true, reads: ['Active customers', 'Open opportunities']},
  {name: 'Zendesk', isConnected: true, reads: ['Support tickets, 90 days']},
  {name: 'Snowflake', isConnected: true, reads: ['sales_history', 'inventory_daily']},
  {name: 'HubSpot', isConnected: false, reads: ['Contacts', 'Deals']},
];

/**
 * The steps of every workflow, in order. A task's "Step X of Y" is counted from here, so no ticket
 * carries a typed position. Only real workflows are listed; a ticket for any other workflow is a data problem.
 */
export const STEP_LISTS: Record<string, string[]> = {
  ...Object.fromEntries(PREFILLED_WORKFLOWS.map(w => [w.name, w.steps.map(s => s.name)])),
};

/** Where a step sits in its workflow, or null when the workflow or step isn't on record. */
export function stepPosition(workflow: string, step: string): {number: number; count: number} | null {
  const steps = STEP_LISTS[workflow] ?? [];
  const i = steps.indexOf(step);
  return i < 0 ? null : {number: i + 1, count: steps.length};
}

/* ---------- Workflows built on the board ---------- */

/** One tile of a workflow built on the board, saved with the same content its tile shows. */
export type BuiltStage = {id: string; content: WorkflowTileContent};

export type BuiltWorkflow = {
  id: number;
  /** Who built it: the profile in use then. Unset: you. */
  owner?: string;
  name: string;
  /** Optional: without one it says Not scheduled and runs only when someone starts it. */
  when?: Schedule;
  schedule: string;
  nextRun: string;
  nextRunAt: string;
  createdOn: string;
  /** When it was created, as an ISO date and time, for the Workflows page's order. */
  createdAt: string;
  /** Stages in run order. Each column runs after the one before it; stages in a column run side by side. */
  columns: BuiltStage[][];
  /** The board it was built on, kept so Edit can reopen it. Opaque outside the builder. */
  saved: unknown;
};
