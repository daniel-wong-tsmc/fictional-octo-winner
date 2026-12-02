// Example data for the UI prototype. Nothing here is real or saved anywhere.

import type {StatusKey} from '@workspace/astryx-workflows/components/StatusText';

export type Status = 'failed' | 'review' | 'stale' | 'draft' | 'done';
/** person: someone a Handoff sends the result to, by name or email. */
export type RefKind = 'workflow' | 'step' | 'dataset' | 'file' | 'connection' | 'person';

/** A step page's status, as one of the shared statuses (STATUSES), so it reads the same as everywhere else. */
export const STATUS: Record<Status, StatusKey> = {
  failed: 'failed',
  review: 'needsApproval',
  stale: 'stale',
  draft: 'draft',
  done: 'done',
};

/** A task on Home points at a ticket. Everything the row says is read from that ticket. */

export type DataSet = {
  name: string;
  source?: [RefKind, string];
  stats?: string[];
  warning?: string;
  isWarningStale?: boolean;
  emptyNote?: string;
  feedsInto?: [RefKind, string, string][];
  sheet: string;
  /** Set when this input is a handoff from another workflow. */
  handoffId?: string;
};

export type Sheet = {
  kind: 'Input' | 'Output';
  columns?: string[];
  rows?: string[][];
  addedColumns?: number[];
  missingColumns?: number[];
  signedColumns?: number[];
  isEmpty?: boolean;
  /** File the sheet came from, when the user uploaded it. */
  fromFile?: string;
  emptyNote?: string;
  /**
   * A file with more than one sheet: every sheet in the file's order, shown as tabs under the preview. The
   * step reads the ones with isRead. When set, the entry is keyed by the file name and its own rows are unused.
   */
  workbookSheets?: {name: string; sheet: Omit<Sheet, 'kind' | 'workbookSheets'>; isRead?: boolean}[];
};

export type Ticket = {
  workflow: string;
  step: string;
  status: Status;
  ran: string;
  /** When the step finished and the person was notified, as an ISO date and time. */
  finishedAt?: string;
  banner?: {status: 'error' | 'warning'; title: string; description: string};
  inputs: DataSet[];
  instructions: string;
  agentSummary?: string[];
  python: string;
  outputs: DataSet[];
  sheets: Record<string, Sheet>;
  canApprove?: boolean;
  isDraft?: boolean;
};


/** October's orders in USD: the Monthly sales close input, and what a try on last month (October) shows. */
export const ORDERS_USD_OCTOBER: Sheet = {
  kind: 'Output',
  columns: ['Order ID', 'Date', 'Region', 'Currency', 'Amount', 'Amount (USD)'],
  addedColumns: [5],
  rows: [
    ['SO-47102', '2026-10-01', 'Europe', 'EUR', '1,240.00', '1,344.28'],
    ['SO-47118', '2026-10-02', 'Japan', 'JPY', '182,500', '1,208.15'],
    ['SO-47240', '2026-10-06', 'UK', 'GBP', '860.50', '1,111.34'],
    ['SO-47311', '2026-10-09', 'Europe', 'EUR', '312.00', '337.96'],
    ['SO-47506', '2026-10-15', 'Canada', 'CAD', '2,045.75', '1,487.46'],
    ['SO-47622', '2026-10-20', 'US', 'USD', '975.00', '975.00'],
    ['SO-47815', '2026-10-27', 'UK', 'GBP', '4,120.00', '5,327.16'],
    ['SO-47930', '2026-10-31', 'Europe', 'EUR', '58.90', '64.00'],
  ],
};

/** The October summary a try on last month shows: sales by region against target. */
export const OCTOBER_SUMMARY: Sheet = {kind: 'Output', columns: ['Region', 'Sales (USD)', 'Target', 'Gap', 'Gap %'], addedColumns: [1, 3, 4], signedColumns: [3, 4], rows: [
  ['Europe', '1,121,480', '1,240,000', '-118,520', '-9.6%'], ['US', '1,792,300', '1,850,000', '-57,700', '-3.1%'], ['Japan', '401,950', '420,000', '-18,050', '-4.3%'],
  ['Canada', '311,200', '300,000', '+11,200', '+3.7%'], ['UK', '655,870', '610,000', '+45,870', '+7.5%']]};

export const TICKETS: Record<number, Ticket> = {
  // NA Target Adjustment, run of Nov 18 (week of Nov 16). Steps 1 and 2 finished; Step 3 waits for YF C.'s approval.
  11: {
    workflow: 'NA Target Adjustment', step: 'Gap Identification', status: 'done', ran: 'Finished Nov 18 at 07:38', finishedAt: '2026-11-18T07:38',
    inputs: [
      {name: 'Daily Monitor Tool', source: ['file', 'Uploaded: Daily Monitor Tool.xlsx'], stats: ['412 rows', '8 columns'], sheet: 'Daily Monitor'},
    ],
    instructions: 'From the excel sheet, you need to help me identify the gaps. Primarily focus on O-B, B-F, etc. For the gaps that are flagged, help me drill down the customer/technology/part number.',
    agentSummary: ['Worked out the O-B and B-F gap for each customer, node and part number', 'Flagged 4 gaps over 500 units', 'Drilled each flagged gap down to customer, technology and part number'],
    python: `monitor = read_sheet("Daily Monitor")\nmonitor["O-B gap"] = monitor["Orders (O)"] - monitor["Billing (B)"]\nmonitor["B-F gap"] = monitor["Billing (B)"] - monitor["Forecast (F)"]\nflagged = monitor[(monitor["O-B gap"].abs() > 500) | (monitor["B-F gap"].abs() > 500)]\nwrite_sheet("Flagged gaps", flagged[["Customer", "Node", "Part number", "O-B gap", "B-F gap"]])`,
    outputs: [{name: 'Flagged gaps', stats: ['4 rows', '5 columns'], feedsInto: [['step', 'Root Cause Identification', '#ticket-12']], sheet: 'Flagged gaps'}],
    sheets: {
      'Daily Monitor': {kind: 'Input', fromFile: 'Daily Monitor Tool.xlsx', columns: ['Customer', 'Node', 'Part number', 'Orders (O)', 'Billing (B)', 'Forecast (F)'], rows: [
        ['Customer A', 'N3', 'PN-30412', '12,400', '11,100', '11,800'], ['Customer B', 'N5', 'PN-50218', '8,600', '8,550', '9,200'], ['Customer C', 'N7', 'PN-70933', '5,200', '4,100', '4,300'],
        ['Customer D', 'N3', 'PN-30877', '3,900', '3,880', '3,850'], ['Customer E', 'N5', 'PN-51104', '2,750', '2,200', '2,900']]},
      'Flagged gaps': {kind: 'Output', columns: ['Customer', 'Node', 'Part number', 'O-B gap', 'B-F gap'], addedColumns: [3, 4], signedColumns: [3, 4], rows: [
        ['Customer A', 'N3', 'PN-30412', '+1,300', '-700'], ['Customer C', 'N7', 'PN-70933', '+1,100', '-200'], ['Customer B', 'N5', 'PN-50218', '+50', '-650'], ['Customer E', 'N5', 'PN-51104', '+550', '-700']]},
    },
  },
  12: {
    workflow: 'NA Target Adjustment', step: 'Root Cause Identification', status: 'done', ran: 'Finished Nov 18 at 07:46', finishedAt: '2026-11-18T07:46',
    inputs: [
      {name: 'Flagged gaps', source: ['step', 'From step: Gap Identification'], stats: ['4 rows', '5 columns'], sheet: 'Flagged gaps'},
      {name: 'CASD', source: ['file', 'Uploaded: CASD.xlsx'], stats: ['96 rows', '5 columns'], sheet: 'CASD'},
      {name: 'MPS', source: ['file', 'Uploaded: MPS.xlsx'], stats: ['120 rows', '5 columns'], sheet: 'MPS'},
    ],
    instructions: 'Help me go over my emails and see what might be the drivers of the gaps that you have identified in the last step. Help me look at the CASD sheet and also the MPS table to see if the discrepancy originates from them.',
    agentSummary: ['Matched each flagged gap to its CASD and MPS rows', 'Found capacity constraints on N3 and N5 in MPS', 'Found a late CASD date for Customer C on N7'],
    python: `gaps = read_sheet("Flagged gaps")\ncasd = read_sheet("CASD")\nmps = read_sheet("MPS")\nout = gaps.merge(casd, on=["Customer", "Part number"], how="left").merge(mps, on=["Node", "Part number"], how="left")\nout["Driver"] = out.apply(explain_gap, axis=1)\nwrite_sheet("Gap drivers", out[["Customer", "Node", "Part number", "Driver", "Constrained"]])`,
    outputs: [{name: 'Gap drivers', stats: ['4 rows', '5 columns'], feedsInto: [['step', 'Target Adjustment Logic', '#ticket-13']], sheet: 'Gap drivers'}],
    sheets: {
      'Flagged gaps': {kind: 'Input', columns: ['Customer', 'Node', 'Part number', 'O-B gap', 'B-F gap'], signedColumns: [3, 4], rows: [
        ['Customer A', 'N3', 'PN-30412', '+1,300', '-700'], ['Customer C', 'N7', 'PN-70933', '+1,100', '-200'], ['Customer B', 'N5', 'PN-50218', '+50', '-650'], ['Customer E', 'N5', 'PN-51104', '+550', '-700']]},
      'CASD': {kind: 'Input', fromFile: 'CASD.xlsx', columns: ['Customer', 'Part number', 'Requested date', 'Committed date', 'Units'], rows: [
        ['Customer A', 'PN-30412', '2026-11-20', '2026-11-27', '12,400'], ['Customer C', 'PN-70933', '2026-11-18', '2026-12-04', '5,200'], ['Customer E', 'PN-51104', '2026-11-25', '2026-11-25', '2,750']]},
      'MPS': {kind: 'Input', fromFile: 'MPS.xlsx', columns: ['Node', 'Part number', 'Week', 'Planned units', 'Capacity'], rows: [
        ['N3', 'PN-30412', 'Nov 16', '11,200', '11,000'], ['N5', 'PN-50218', 'Nov 16', '8,600', '8,000'], ['N5', 'PN-51104', 'Nov 16', '2,750', '2,400'], ['N7', 'PN-70933', 'Nov 16', '5,000', '5,600']]},
      'Gap drivers': {kind: 'Output', columns: ['Customer', 'Node', 'Part number', 'Driver', 'Constrained'], addedColumns: [3, 4], rows: [
        ['Customer A', 'N3', 'PN-30412', 'N3 capacity below plan in MPS', 'Yes'], ['Customer C', 'N7', 'PN-70933', 'CASD committed date 16 days late', 'No'],
        ['Customer B', 'N5', 'PN-50218', 'N5 capacity below plan in MPS', 'Yes'], ['Customer E', 'N5', 'PN-51104', 'N5 capacity below plan in MPS', 'Yes']]},
    },
  },
  13: {
    workflow: 'NA Target Adjustment', step: 'Target Adjustment Logic', status: 'review', ran: 'Agent finished at 07:52', finishedAt: '2026-11-18T07:52',
    inputs: [
      {name: 'Gap drivers', source: ['step', 'From step: Root Cause Identification'], stats: ['4 rows', '5 columns'], sheet: 'Gap drivers'},
    ],
    instructions: 'For [customer] [node], if there are constraints, then look at the total number that we are expecting in the output and subtract it by how much the customer requires. Divide that number in half and set this as the new billing target.',
    agentSummary: ['Took the 3 customer and node pairs with a constraint', 'Subtracted what each customer requires from the expected output', 'Halved the difference and set it as the new billing target'],
    python: `drivers = read_sheet("Gap drivers").query("Constrained == 'Yes'")\ndrivers["New billing target"] = (drivers["Expected output"] - drivers["Customer requires"]) / 2\nwrite_sheet("NA billing targets", drivers[["Customer", "Node", "Expected output", "Customer requires", "New billing target"]])`,
    outputs: [{name: 'NA billing targets', stats: ['3 rows', '5 columns'], feedsInto: [['person', 'WH H.', '#home']], sheet: 'NA billing targets'}],
    sheets: {
      'Gap drivers': {kind: 'Input', columns: ['Customer', 'Node', 'Part number', 'Driver', 'Constrained'], rows: [
        ['Customer A', 'N3', 'PN-30412', 'N3 capacity below plan in MPS', 'Yes'], ['Customer C', 'N7', 'PN-70933', 'CASD committed date 16 days late', 'No'],
        ['Customer B', 'N5', 'PN-50218', 'N5 capacity below plan in MPS', 'Yes'], ['Customer E', 'N5', 'PN-51104', 'N5 capacity below plan in MPS', 'Yes']]},
      'NA billing targets': {kind: 'Output', columns: ['Customer', 'Node', 'Expected output', 'Customer requires', 'New billing target'], addedColumns: [4], rows: [
        ['Customer A', 'N3', '11,000', '12,400', '-700'], ['Customer B', 'N5', '8,000', '8,600', '-300'], ['Customer E', 'N5', '2,400', '2,750', '-175']]},
    },
    canApprove: true,
  },
  // NA Target Adjustment, run of Nov 9 (week of Nov 9). Step 1 failed: the Daily Monitor Tool uploaded that
  // week had no Forecast (F) column, so nothing after it ran. A newer run of this step is on ticket 11.
  14: {
    workflow: 'NA Target Adjustment', step: 'Gap Identification', status: 'failed', ran: 'Failed Nov 9 at 08:04', finishedAt: '2026-11-09T08:04',
    banner: {status: 'error', title: 'This step couldn’t run.', description: 'The Daily Monitor Tool uploaded for this run has no Forecast (F) column, so the B-F gap can’t be worked out. Upload a file with that column, then run this step again.'},
    inputs: [
      {name: 'Daily Monitor Tool', source: ['file', 'Uploaded: Daily Monitor Tool.xlsx'], stats: ['398 rows', '5 columns'], warning: 'No Forecast (F) column', sheet: 'Daily Monitor'},
    ],
    instructions: 'From the excel sheet, you need to help me identify the gaps. Primarily focus on O-B, B-F, etc. For the gaps that are flagged, help me drill down the customer/technology/part number.',
    agentSummary: ['Read the Daily Monitor Tool', 'Stopped: it has no Forecast (F) column, so the B-F gap can’t be worked out'],
    python: `monitor = read_sheet("Daily Monitor")\nmonitor["O-B gap"] = monitor["Orders (O)"] - monitor["Billing (B)"]\nmonitor["B-F gap"] = monitor["Billing (B)"] - monitor["Forecast (F)"]\nflagged = monitor[(monitor["O-B gap"].abs() > 500) | (monitor["B-F gap"].abs() > 500)]\nwrite_sheet("Flagged gaps", flagged[["Customer", "Node", "Part number", "O-B gap", "B-F gap"]])`,
    outputs: [{name: 'Flagged gaps', emptyNote: 'Not produced. This step couldn’t run without the Forecast (F) column.', feedsInto: [['step', 'Root Cause Identification', '#ticket-12']], sheet: 'Flagged gaps'}],
    sheets: {
      'Daily Monitor': {kind: 'Input', fromFile: 'Daily Monitor Tool.xlsx', columns: ['Customer', 'Node', 'Part number', 'Orders (O)', 'Billing (B)', 'Forecast (F)'], missingColumns: [5], rows: [
        ['Customer A', 'N3', 'PN-30412', '12,100', '10,900', ''], ['Customer B', 'N5', 'PN-50218', '8,450', '8,400', ''], ['Customer C', 'N7', 'PN-70933', '5,050', '4,050', '']]},
      'Flagged gaps': {kind: 'Output', isEmpty: true},
    },
  },
};


/** The condition of a ticket. Home's board turns it into a lane and wording. */
export type TicketCondition = 'failed' | 'needsApproval' | 'complete' | 'missingData' | 'notRun';

/**
 * Reads a ticket's condition from its own contents, in this order: a failed step failed (the same word its
 * step page and runs use); an input with a warning, a missing column or no rows means missing data; an approved step ran completely;
 * a step waiting for approval needs approval; anything else has not run yet.
 */
export function ticketCondition(t: Ticket, isApproved: boolean): TicketCondition {
  const inputGap = t.inputs.some(i => {
    const sheet = t.sheets[i.sheet];
    return !!i.warning || !!sheet?.isEmpty || !!sheet?.missingColumns?.length;
  });
  if (t.status === 'failed') return 'failed';
  if (inputGap) return 'missingData';
  if (isApproved || t.status === 'done') return 'complete';
  if (t.canApprove) return 'needsApproval';
  return 'notRun';
}
