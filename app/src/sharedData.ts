// Data other people's workflows hand to you. Their workflows aren't yours, so they aren't in your sidebar:
// you only see what they produce. Home's "New data ready for use" lane, each data's own page (#data-<id>)
// and the board's Input tile ("Data shared with you") all read this list, so a shared output looks the same
// everywhere.

import {PEOPLE, PREFILLED_WORKFLOWS} from './workflow';
import {scheduleText} from './schedule';
import type {WorkflowDataFormat} from '@workspace/astryx-workflows/components/WorkflowTile';


export type SharedData = {
  id: string;
  /** What the other workflow produces, such as "Regional targets". */
  name: string;
  /** The other person's workflow that produces it. */
  workflow: string;
  /** Who owns that workflow. One of PEOPLE, never you. */
  owner: string;
  /** File type of what it hands over. */
  format: WorkflowDataFormat;
  /** Runs of the workflow that makes it, newest first: ready, or failed before it made the output. */
  runs: {started: string; finished: string; result: 'ready' | 'failed'}[];
  /** The newest run, from `runs`: how it went and when it finished. */
  lastRun: {result: 'ready' | 'failed'; at: string};
  /** One or two sentences on what it holds, as its owner describes it. */
  description: string;
  /** When the other workflow runs, so you know how fresh it is. */
  updates: string;
  /**
   * The rows it holds. After a failed run this is the last version that worked (`asOf` says when), so you can
   * still see what to expect.
   */
  preview: {asOf: string; columns: string[]; rows: string[][]};
};

const ENTRIES: Omit<SharedData, 'lastRun'>[] = [
  {
    id: 'd-targets',
    name: 'Regional targets, Q4',
    workflow: 'Quarterly targets update',
    owner: PEOPLE[1],
    format: 'Excel sheet',
    runs: [
      {started: '2026-11-17T09:00', finished: '2026-11-17T09:30', result: 'ready'},
      {started: '2026-08-18T09:00', finished: '2026-08-18T09:24', result: 'ready'},
    ],
    description: 'This quarter’s sales target for each region, set by Finance after the Q3 close, next to what each region sold in Q3.',
    updates: 'Every quarter, after the close',
    preview: {
      asOf: '2026-11-17T09:30',
      columns: ['Region', 'Q4 target (USD)', 'Q3 actual (USD)', 'Change'],
      rows: [
        ['US', '5,600,000', '5,420,000', '+3.3%'],
        ['Europe', '3,750,000', '3,520,000', '+6.5%'],
        ['UK', '1,850,000', '1,760,000', '+5.1%'],
        ['Japan', '1,270,000', '1,170,000', '+8.5%'],
        ['Canada', '920,000', '880,000', '+4.5%'],
      ],
    },
  },
  {
    id: 'd-pipeline',
    name: 'Open pipeline by region',
    workflow: 'Weekly pipeline export',
    owner: PEOPLE[2],
    format: 'CSV file',
    runs: [
      {started: '2026-11-16T07:00', finished: '2026-11-16T07:15', result: 'ready'},
      {started: '2026-11-09T07:00', finished: '2026-11-09T07:12', result: 'ready'},
      {started: '2026-11-02T07:00', finished: '2026-11-02T07:14', result: 'ready'},
    ],
    description: 'Every open sales deal in the CRM, totalled by region, with the value expected to close this quarter.',
    updates: scheduleText({repeat: 'weekly', days: ['Monday'], time: '07:00'}),
    preview: {
      asOf: '2026-11-16T07:15',
      columns: ['Region', 'Open deals', 'Pipeline (USD)', 'Closing this quarter (USD)'],
      rows: [
        ['US', '142', '6,850,000', '2,310,000'],
        ['Europe', '118', '4,920,000', '1,480,000'],
        ['UK', '64', '2,140,000', '720,000'],
        ['Japan', '39', '1,620,000', '540,000'],
        ['Canada', '35', '1,180,000', '390,000'],
      ],
    },
  },
  {
    id: 'd-accounts',
    name: 'At-risk accounts',
    workflow: 'Pipeline health check',
    owner: PEOPLE[2],
    format: 'Excel sheet',
    runs: [
      {started: '2026-11-16T07:30', finished: '2026-11-16T07:40', result: 'failed'},
      {started: '2026-11-09T07:30', finished: '2026-11-09T07:40', result: 'ready'},
      {started: '2026-11-02T07:30', finished: '2026-11-02T07:38', result: 'ready'},
    ],
    description: 'Customer accounts likely to cancel or not renew, with the reason they were flagged and who owns each account.',
    updates: scheduleText({repeat: 'weekly', days: ['Monday'], time: '07:30'}),
    preview: {
      asOf: '2026-11-09T07:40',
      columns: ['Account', 'Account owner', 'Risk', 'Reason'],
      rows: [
        ['Northwind Traders', 'Ana Lopez', 'High', 'Usage down 60% in 30 days'],
        ['Bluefin Logistics', 'Sam Okafor', 'High', 'Renewal in 14 days, no reply'],
        ['Cedar & Pine Co.', 'Ana Lopez', 'Medium', 'Two support escalations'],
        ['Harbor Health', 'Lee Tanaka', 'Medium', 'Invoice 45 days overdue'],
        ['Kite Studio', 'Sam Okafor', 'Low', 'Seats cut from 40 to 25'],
      ],
    },
  },
  {
    id: 'd-na-monitor',
    name: 'Daily Monitor Tool',
    workflow: 'NA daily monitor export',
    owner: PEOPLE[3],
    format: 'Excel sheet',
    runs: [
      {started: '2026-11-18T07:00', finished: '2026-11-18T07:20', result: 'ready'},
      {started: '2026-11-17T07:00', finished: '2026-11-17T07:18', result: 'ready'},
      {started: '2026-11-16T07:00', finished: '2026-11-16T07:19', result: 'ready'},
    ],
    description: 'North America orders, billing and forecast by customer, node and part number, with the O-B and B-F gaps for each.',
    updates: scheduleText({repeat: 'daily', time: '07:00'}),
    preview: {
      asOf: '2026-11-18T07:20',
      columns: ['Customer', 'Node', 'Part number', 'Orders (O)', 'Billing (B)', 'Forecast (F)', 'O-B gap', 'B-F gap'],
      rows: [
        ['Customer A', 'N3', 'PN-30412', '12,400', '11,100', '11,800', '1,300', '-700'],
        ['Customer B', 'N5', 'PN-50218', '8,600', '8,550', '9,200', '50', '-650'],
        ['Customer C', 'N7', 'PN-70933', '5,200', '4,100', '4,300', '1,100', '-200'],
        ['Customer D', 'N3', 'PN-30877', '3,900', '3,880', '3,850', '20', '30'],
        ['Customer E', 'N5', 'PN-51104', '2,750', '2,200', '2,900', '550', '-700'],
      ],
    },
  },
];

export const SHARED_DATA: SharedData[] = ENTRIES.map(d => ({...d, lastRun: {result: d.runs[0].result, at: d.runs[0].finished}}));

/** "Marco Ruiz" from "Marco Ruiz, Sales ops". */
export const personName = (person: string) => person.split(',')[0];

/** What the receiver sees when the other workflow didn't produce its output. */
export const failedMessage = (d: SharedData) => `Error from previous owner. Please ask ${personName(d.owner)} to check their workflow.`;

/** "From Marco Ruiz’s Pipeline health check". */
export const sharedFrom = (d: SharedData) => `From ${personName(d.owner)}’s ${d.workflow}`;

export const sharedByName = (name: string) => SHARED_DATA.find(d => d.name === name);

export const sharedById = (id: string) => SHARED_DATA.find(d => d.id === id);

/**
 * Who a workflow belongs to: you for your own workflows, otherwise the person whose workflow shares data with
 * you. Undefined for a name that is no known workflow.
 */
export const workflowOwner = (name: string): string | undefined =>
  PREFILLED_WORKFLOWS.find(w => w.name === name)?.owner ?? (PREFILLED_WORKFLOWS.some(w => w.name === name) ? PEOPLE[0] : SHARED_DATA.find(d => d.workflow === name)?.owner);

/** Each shared data's page. */
export const sharedHref = (d: SharedData) => `#data-${d.id}`;
