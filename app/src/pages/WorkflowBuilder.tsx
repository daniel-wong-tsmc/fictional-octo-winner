import {useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode} from 'react';
import {
  Background, BackgroundVariant, BaseEdge, EdgeLabelRenderer, Handle, Panel, Position, ReactFlow, ReactFlowProvider,
  applyNodeChanges, getBezierPath, useReactFlow, useUpdateNodeInternals, useViewport,
  type Connection, type Edge, type EdgeChange, type EdgeProps, type Node, type NodeChange, type NodeProps,
} from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import {Layout, LayoutContent, LayoutFooter, LayoutHeader, LayoutPanel} from '@astryxdesign/core/Layout';
import {HStack, VStack} from '@astryxdesign/core/Stack';
import {Heading, Text} from '@astryxdesign/core/Text';
import {Link as TextLink} from '@astryxdesign/core/Link';
import {Button} from '@astryxdesign/core/Button';
import {Breadcrumbs, BreadcrumbItem} from '@astryxdesign/core/Breadcrumbs';
import {Banner} from '@astryxdesign/core/Banner';
import {Card} from '@astryxdesign/core/Card';
import {ClickableCard} from '@astryxdesign/core/ClickableCard';
import {TextArea} from '@astryxdesign/core/TextArea';
import {TextInput} from '@astryxdesign/core/TextInput';
import {FileInput} from '@astryxdesign/core/FileInput';
import {Selector} from '@astryxdesign/core/Selector';
import {Tokenizer} from '@astryxdesign/core/Tokenizer';
import {createStaticSource} from '@astryxdesign/core/Typeahead';
import {Switch} from '@astryxdesign/core/Switch';
import {Slider} from '@astryxdesign/core/Slider';
import {Collapsible} from '@astryxdesign/core/Collapsible';
import {CodeBlock} from '@astryxdesign/core/CodeBlock';
import {Token} from '@astryxdesign/core/Token';
import {EmptyState} from '@astryxdesign/core/EmptyState';
import {Toolbar} from '@astryxdesign/core/Toolbar';
import {Popover} from '@astryxdesign/core/Popover';
import {IconButton} from '@astryxdesign/core/IconButton';
import {Divider} from '@astryxdesign/core/Divider';
import {Dialog, DialogHeader} from '@astryxdesign/core/Dialog';
import {SegmentedControl, SegmentedControlItem} from '@astryxdesign/core/SegmentedControl';
import {ToggleButton} from '@astryxdesign/core/ToggleButton';
import {TimeInput, type ISOTimeString} from '@astryxdesign/core/TimeInput';
import {DEFAULT_SCHEDULE, NOT_SCHEDULED, RUNS_WHEN_STARTED, WEEKDAYS, monthDayLabel, nextRunOf, nextRunText, scheduleText, type MonthDay, type Schedule} from '../schedule';
import {AlertDialog} from '@astryxdesign/core/AlertDialog';
import {Icon} from '@astryxdesign/core/Icon';
import {useMediaQuery} from '@astryxdesign/core/hooks';
import {ResizeHandle, useResizable} from '@astryxdesign/core/Resizable';
import {useToast} from '@astryxdesign/core/Toast';
import {SHARED_DATA, failedMessage, personName, sharedByName, sharedFrom, type SharedData} from '../sharedData';
import {shortDateTime} from '../tasks';
import {CalendarClock, ScrollText, Inbox, Eye, Maximize, X, Minus, Play, Plug, ArrowUpRight, Library, Pencil, Plus, Save, Trash2, Upload, Workflow as WorkflowIcon} from 'lucide-react';
import {MCP_APPS, PEOPLE, PREFILLED_WORKFLOWS, type BuiltStage, type Workflow} from '../workflow';
import {ORDERS_USD_OCTOBER, TICKETS, type Sheet} from '../data';
import type {TileRun} from '../tasks';
import {TILE_RUN_STATUS, type TileRunDetail} from '../runs';
import {AgentDidList, ShowCode} from './runParts';
import {STATUSES, StatusText} from '@workspace/astryx-workflows/components/StatusText';
import {MetadataList, MetadataListItem} from '@astryxdesign/core/MetadataList';
import {WorkflowSheetTable} from '@workspace/astryx-workflows/components/WorkflowSheetTable';
import {WORKFLOW_DATA_FORMATS, WORKFLOW_TILE_KINDS, WorkflowTile, tileText, type WorkflowDataFormat, type WorkflowTileContent, type WorkflowTileKind} from '@workspace/astryx-workflows/components/WorkflowTile';

/* ---------- Steps ---------- */

type StepKind = 'input' | 'instructions' | 'output';

/**
 * source 'workflow' reads a value another of your workflows hands over: app is that workflow, resource the value.
 * source 'shared' reads data someone else's workflow shares with you (SHARED_DATA): app is their workflow,
 * resource the data.
 */
/** An Input tile's settings: where its data comes from. Tasks use the same shape for data they add or replace. */
export type InputStep = {
  kind: 'input'; source: 'upload' | 'mcp' | 'workflow' | 'shared' | null; fileName: string; sheets: string[]; app: string; resource: string;
  /** The name people give it, shown on its tile and on tasks in place of the file or data name. Empty: that name. */
  name?: string;
};
/**
 * An LLM step. python is the code it runs: written by the AI on its last run (empty until it runs), or by the
 * person when isCodeEdited. topP and temperature are its advanced settings.
 */
type InstructionsStep = {kind: 'instructions'; name: string; text: string; python: string; isCodeEdited: boolean; topP: number; temperature: number};
/** Settings a new LLM step starts with: no code yet, and low temperature, since these steps work on numbers. */
const LLM_DEFAULTS = {python: '', isCodeEdited: false, topP: 1, temperature: 0.2};
type OutputStep = {kind: 'output'; name: string; format: WorkflowDataFormat; needsOk: boolean; approver: string; sendTo: string[]};
type Step = InputStep | InstructionsStep | OutputStep;

/** The board's step kinds, named and drawn from the shared WORKFLOW_TILE_KINDS. */
const KIND_INFO: Record<StepKind, (typeof WORKFLOW_TILE_KINDS)[WorkflowTileKind]> = {
  input: WORKFLOW_TILE_KINDS.input,
  instructions: WORKFLOW_TILE_KINDS.step,
  output: WORKFLOW_TILE_KINDS.output,
};
const KINDS: StepKind[] = ['input', 'instructions', 'output'];
/** Drag type used when a node is dragged from the toolbar onto the board. */
const DRAG_TYPE = 'application/x-workflow-node';
/** Drag type used when a saved workflow is dragged from the Library onto the board. */
const DRAG_WORKFLOW = 'application/x-saved-workflow';

const appInfo = (name: string) => MCP_APPS.find(a => a.name === name);

const INSTRUCTION_EXAMPLES: [string, string][] = [
  ['Convert to USD', 'Convert every order to US dollars using the exchange rate on its order date.'],
  ['Total vs target', 'Total sales by region. Show each region’s target and the gap in dollars and percent. Biggest miss first.'],
  ['Flag misses', 'Flag any region more than 5% below target.'],
];
/**
 * People a Handoff can send to, offered as you type. Results go only to people, by name or email; anyone not
 * listed is added as typed.
 */
/** Who a Handoff can send to: the people, by name, and the finance inbox. The task page suggests the same. */
export const SEND_SOURCE = createStaticSource(
  [...PEOPLE.slice(1).map(personName), 'finance@company.com'].map(p => ({id: p, label: p})),
);
const UPLOAD_EXAMPLE = {fileName: 'Sales close – Oct 2026.xlsx', sheets: ['Orders', 'Rates']};

function blankStep(kind: StepKind, n: number): Step {
  if (kind === 'input') return {kind, source: null, fileName: '', sheets: [], app: '', resource: ''};
  if (kind === 'instructions') return {kind, name: '', text: INSTRUCTION_EXAMPLES[n % INSTRUCTION_EXAMPLES.length][1], ...LLM_DEFAULTS};
  return {kind, name: 'October summary', format: 'Excel sheet', needsOk: true, approver: PEOPLE[0], sendTo: []};
}

function isReady(s: Step): boolean {
  if (s.kind === 'input') return s.source === 'upload' ? !!s.fileName : s.source ? !!s.app && !!s.resource : false;
  if (s.kind === 'instructions') return !!s.text.trim();
  return !!s.name.trim() && (!s.needsOk || !!s.approver.trim());
}

/* ---------- Trial run (prefilled) ---------- */

/** "Try on last month" runs on the last full month. Today is in November 2026. */
const TRIAL_MONTH = 'October 2026';
const TRIAL_SUMMARY: Sheet = TICKETS[3].sheets['October summary'];

type TrialResult = {line: string; sheet?: Sheet; rowsShown?: string};

/** What each tile produced on the trial. The last LLM step and every Handoff tile end with the summary. */
function trialFor(node: BoardNode, board: BoardNode[], links: Link[]): TrialResult {
  if (node.step.kind === 'input') return {line: node.step.source === 'workflow' ? '1 value read' : node.step.source === 'shared' ? '5 rows read' : node.step.source === 'mcp' ? '60 rows read' : '5,402 rows read'};
  if (node.step.kind === 'instructions') {
    const feedsOutput = links.some(l => l.source === node.id && board.find(n => n.id === l.target)?.step.kind === 'output');
    return feedsOutput
      ? {line: '5 rows: sales by region against target', sheet: TRIAL_SUMMARY}
      : {line: '5,402 rows, 1 column added', sheet: ORDERS_USD_OCTOBER, rowsShown: `First ${ORDERS_USD_OCTOBER.rows!.length} of 5,402 rows`};
  }
  return {line: `${node.step.name || 'Output'}, 5 rows`, sheet: TRIAL_SUMMARY};
}

/** The button that opens a tile's trial output. Same words on the tile and in the side panel. */
const trialButtonLabel = (_step: Step) => 'See output';

function sendSentence(s: OutputStep): string {
  const to = s.sendTo.length ? s.sendTo.join(', ') : 'nobody yet (type who gets it in the tile)';
  return s.needsOk ? `On a real run this waits for approval from ${s.approver}, then goes to ${to}.` : `On a real run this goes straight to ${to}.`;
}

/* ---------- Tile (a node on the board) ---------- */

type TileData = {
  step: Step;
  /** With another workflow on the board, a Handoff gets a dot on its right so its result can feed that workflow. */
  canFeedOtherWorkflow: boolean;
  content: WorkflowTileContent;
  trial: TrialResult | null;
  /** Has the lines it needs: inputs lead somewhere, LLM steps have both sides, Handoff has something coming in. */
  isLinked: boolean;
  /** Handoff tile whose trial output nobody has opened yet. */
  isUnchecked: boolean;
  onOpenTrial: (id: string) => void;
  /** When the board shows a past run: how this tile did in it. */
  run?: TileRunDetail;
  /**
   * Running only this LLM step, from its play button: running, done, or failed because an LLM step before it
   * hasn't run yet.
   */
  stepTrial?: StepTrial;
  /** Runs only this LLM step. Left out on a past run, which can't run anything. */
  onRunStep?: (id: string) => void;
};
type TileNode = Node<TileData, 'tile'>;
type StepTrial = 'running' | 'done' | 'failed';

/** A tile on the board: the shared WorkflowTile, plus the dots that lines attach to. */
function Tile({id, data, selected}: NodeProps<TileNode>) {
  const {step} = data;
  const ready = isReady(step);
  // A past run shows how each tile did in it, and its first number under the tile. While editing, a tile only
  // shows a status when it needs something (Needs setup, Not connected) or after a trial; a ready tile shows
  // none. A shared input whose workflow failed says so in its side panel.
  const stepFailed = !data.run && data.stepTrial === 'failed';
  const status = data.run
    ? STATUSES[TILE_RUN_STATUS[data.run.status]]
    : stepFailed
    ? STATUSES.failed
    : data.isUnchecked
    ? {tone: 'info' as const, label: 'Check output'}
    : data.trial
    ? {tone: 'success' as const, label: 'Tried'}
    : !ready
    ? {tone: 'warning' as const, label: 'Needs setup'}
    : !data.isLinked
    ? {tone: 'warning' as const, label: 'Not connected'}
    : undefined;
  // While building or editing, each LLM step has a play button that runs only that step.
  const canRunStep = ready && data.isLinked;
  const action = step.kind === 'instructions' && data.onRunStep ? (
    <Button
      className="nodrag"
      label="Try this step"
      tooltip={canRunStep ? `Try this step: runs only this step on ${TRIAL_MONTH} data, without sending anything` : 'Try this step: give it instructions and connect both sides first'}
      variant="ghost"
      size="sm"
      isIconOnly
      icon={<Icon icon={Play} />}
      isDisabled={!canRunStep}
      isLoading={data.stepTrial === 'running'}
      onClick={e => {
        e.stopPropagation();
        data.onRunStep?.(id);
      }}
    />
  ) : undefined;
  const runLine = data.run?.numbers?.[0];
  // In a past run every tile shows its status at the top and its first number below, the same for each tile.
  // The tile where it failed is also red, and tiles that didn't run are greyed out; the side panel says why.
  const isFailedHere = data.run?.status === 'failed';
  const footer = stepFailed ? (
    <Text type="supporting">Please run previous step.</Text>
  ) : runLine ? (
    <Text type="supporting">{`${runLine[0]}: ${runLine[1]}`}</Text>
  ) : data.trial ? (
    <VStack gap={1}>
      <Text weight="medium">{data.trial.line}</Text>
      {data.trial.sheet && (
        <HStack>
          <Button
            className="nodrag"
            label={trialButtonLabel(step)}
            size="sm"
            variant={data.isUnchecked ? 'primary' : 'secondary'}
            icon={<Icon icon={Eye} />}
            onClick={e => {
              e.stopPropagation();
              data.onOpenTrial(id);
            }}
          />
        </HStack>
      )}
    </VStack>
  ) : undefined;
  return (
    <>
      {step.kind !== 'input' && <Handle type="target" position={Position.Left} style={HANDLE_STYLE} />}
      <WorkflowTile
        content={data.content}
        detailMaxLines={2}
        detailLayout="inline"
        status={status}
        action={action}
        footer={footer}
        width={250}
        elevation={selected ? 'high' : 'low'}
        emphasis={isFailedHere || stepFailed ? 'failed' : data.run?.status === 'notRun' ? 'muted' : undefined}
      />
      {(step.kind !== 'output' || data.canFeedOtherWorkflow) && <Handle type="source" position={Position.Right} style={HANDLE_STYLE} />}
    </>
  );
}
type SectionData = {title: string; summary: string};
type SectionNode = Node<SectionData, 'section'>;
type BoardFlowNode = TileNode | SectionNode;

/** The frame of a section. Dragging it moves every tile inside. */
function SectionFrame({data, selected}: NodeProps<SectionNode>) {
  return (
    <Card variant="muted" width="100%" height="100%" padding={4} elevation={selected ? 'low' : 'none'}>
      <HStack gap={2} vAlign="center" wrap="wrap">
        <Icon icon={WorkflowIcon} size="sm" color="secondary" />
        <Text weight="semibold">{data.title}</Text>
        <Text type="supporting">{data.summary}</Text>
      </HStack>
    </Card>
  );
}
const nodeTypes = {tile: Tile, section: SectionFrame};
/** Dots big enough to grab with a mouse or a finger. */
const HANDLE_STYLE: CSSProperties = {
  width: 'var(--spacing-5)',
  height: 'var(--spacing-5)',
  borderWidth: 'var(--spacing-0-5)',
};

/* ---------- Connection (a line between tiles) ---------- */

type LinkEdge = Edge<{onRemove: (id: string) => void}, 'link'>;

/** A line that shows a delete button at its middle once it's selected. */
function LinkLine({id, sourceX, sourceY, targetX, targetY, sourcePosition, targetPosition, selected, data, style}: EdgeProps<LinkEdge>) {
  const [path, midX, midY] = getBezierPath({sourceX, sourceY, targetX, targetY, sourcePosition, targetPosition});
  return (
    <>
      <BaseEdge id={id} path={path} style={style} interactionWidth={24} />
      {selected && data && (
        <EdgeLabelRenderer>
          <IconButton
            className="nodrag nopan"
            label="Delete connection"
            tooltip="Delete connection"
            size="sm"
            variant="primary"
            elevation="med"
            icon={<Icon icon={X} />}
            style={{position: 'absolute', transform: `translate(-50%, -50%) translate(${midX}px, ${midY}px)`, pointerEvents: 'all'}}
            onClick={() => data.onRemove(id)}
          />
        </EdgeLabelRenderer>
      )}
    </>
  );
}
const edgeTypes = {link: LinkLine};

/* ---------- Side panel ---------- */

/** One way to give an Input its data: an icon, a title and a line of help, as a button. Used twice in the input panel. */
function SourceChoice({icon, label, title, description, onClick}: {icon: typeof Upload; label: string; title: string; description: string; onClick: () => void}) {
  return (
    <ClickableCard label={label} padding={3} onClick={onClick}>
      <VStack gap={1}>
        <HStack gap={2} vAlign="center">
          <Icon icon={icon} size="sm" />
          <Text weight="semibold">{title}</Text>
        </HStack>
        <Text type="supporting">{description}</Text>
      </VStack>
    </ClickableCard>
  );
}

/** An Input step that reads data someone else's workflow shares with you. */
const sharedInput = (d: SharedData): InputStep => ({kind: 'input', source: 'shared', fileName: '', sheets: [], app: d.workflow, resource: d.name});

/** An Input with no source picked yet. */
export const blankInput = (): InputStep => ({kind: 'input', source: null, fileName: '', sheets: [], app: '', resource: ''});
/** Whether an Input has everything it needs: a file, or an app and what to read, or shared data. */
export const inputReady = (s: InputStep) => isReady(s);
/** What an Input tile shows (Data type, Name), so a task's data reads the same as the tile. */
export function inputContent(s: InputStep): WorkflowTileContent {
  return {
    kind: 'input',
    source: s.source === 'upload' ? s.fileName : s.source ? s.app : '',
    via: s.source,
    label: s.name?.trim() || undefined,
    reads: s.source === 'upload' ? s.sheets.join(', ') : s.source ? s.resource : '',
    // Data another workflow passes on says what form it comes in: that workflow's Output format.
    format: s.source === 'shared' ? sharedByName(s.resource)?.format
      : s.source === 'workflow' ? PREFILLED_WORKFLOWS.find(w => w.name === s.app)?.outputFormat
      : undefined,
  };
}

/**
 * Where an Input's data comes from: Upload Excel, Connect an app (MCP) or Data shared with you, then that
 * source's settings. The board's tile panel and a task's Add data and Replace data dialogs all use this, so
 * both offer the same choices.
 */
export function InputPanel({step, onChange}: {step: InputStep; onChange: (s: InputStep) => void}) {
  const toast = useToast();
  const chooseUpload = () => onChange({...step, source: 'upload', ...UPLOAD_EXAMPLE});
  const chooseApp = () => onChange({...step, source: 'mcp', app: 'Google Drive', resource: 'FY26 targets.xlsx'});
  const chooseShared = () => onChange({...step, ...sharedInput(SHARED_DATA.find(d => d.lastRun.result === 'ready') ?? SHARED_DATA[0])});

  if (step.source === null) {
    return (
      <VStack gap={3}>
        <Text>Where does the data come from?</Text>
        <SourceChoice icon={Upload} label="Upload Excel" title="Upload Excel" description="Drop an Excel or CSV file. You can upload a new one each run." onClick={chooseUpload} />
        <SourceChoice icon={Plug} label="Connect an app through MCP" title="Connect an app (MCP)" description="Read straight from Google Drive, SharePoint, Shopify and other apps your admin connected." onClick={chooseApp} />
        <SourceChoice icon={Inbox} label="Use data shared with you" title="Data shared with you" description="Use the output of someone else’s workflow. You get the new version each time it runs." onClick={chooseShared} />
      </VStack>
    );
  }

  if (step.source === 'shared') {
    const d = sharedByName(step.resource);
    return (
      <VStack gap={4}>
        <Selector
          label="Shared data"
          description="Outputs other people’s workflows share with you."
          options={SHARED_DATA.map(x => ({value: x.name, label: x.name, description: `${sharedFrom(x)}${x.lastRun.result === 'failed' ? ', last run failed' : ''}`}))}
          value={step.resource}
          onChange={name => {
            const next = sharedByName(name);
            if (next) onChange({...step, ...sharedInput(next)});
          }}
        />
        {d && (
          <VStack gap={2}>
            <Text type="supporting">{`${sharedFrom(d)}. ${d.format}.`}</Text>
            {d.lastRun.result === 'ready' ? (
              <StatusText status="ready" note={`${shortDateTime(d.lastRun.at)}. You get the new version each time it runs.`} />
            ) : (
              <VStack gap={2}>
                <StatusText status="failed" note={failedMessage(d)} />
                <HStack>
                  <Button
                    label={`Ask ${personName(d.owner)}`}
                    size="sm"
                    onClick={() => toast({body: `Asked ${personName(d.owner)} to check ${d.workflow}. Your step can’t run until it produces an output.`})}
                  />
                </HStack>
              </VStack>
            )}
          </VStack>
        )}
        <HStack>
          <Button label="Use a different source" variant="ghost" onClick={() => onChange({...step, source: null, app: '', resource: ''})} />
        </HStack>
      </VStack>
    );
  }

  if (step.source === 'workflow') {
    return (
      <VStack gap={3}>
        <VStack gap={1}>
          <Text type="label">From another workflow</Text>
          <Text>{`${step.resource}, from ${step.app}`}</Text>
          <Text type="supporting">That workflow hands this value over each time it runs. Change it from that workflow’s output.</Text>
        </VStack>
        <HStack>
          <Button label="Use a different source" variant="ghost" onClick={() => onChange({...step, source: null, app: '', resource: ''})} />
        </HStack>
      </VStack>
    );
  }

  if (step.source === 'upload') {
    return (
      <VStack gap={4}>
        <FileInput
          label="Excel file"
          description="Excel or CSV. Upload a new one each run, or keep this one."
          mode="dropzone"
          accept=".xlsx,.xls,.csv"
          value={step.fileName ? new File([''], step.fileName) : null}
          onChange={files => {
            const f = Array.isArray(files) ? files[0] : files;
            onChange({...step, fileName: f?.name ?? '', sheets: f ? ['Sheet1', 'Sheet2'] : []});
          }}
        />
        {step.sheets.length > 0 && (
          <VStack gap={1.5}>
            <Text type="label">Sheets the AI will read</Text>
            <HStack gap={1.5} wrap="wrap">
              {step.sheets.map(s => (
                <Token key={s} label={s} onRemove={() => onChange({...step, sheets: step.sheets.filter(x => x !== s)})} />
              ))}
            </HStack>
          </VStack>
        )}
        <HStack>
          <Button label="Use a different source" variant="ghost" onClick={() => onChange({...step, source: null, app: '', resource: ''})} />
        </HStack>
      </VStack>
    );
  }

  const app = appInfo(step.app);
  return (
    <VStack gap={4}>
      <Selector
        label="App"
        description="Apps your workspace admin connected through MCP."
        options={MCP_APPS.map(a => ({value: a.name, label: a.name, description: a.isConnected ? 'Connected' : 'App not connected yet'}))}
        value={step.app}
        onChange={appName => onChange({...step, app: appName, resource: appInfo(appName)?.reads[0] ?? ''})}
      />
      {app && (
        <HStack gap={1.5} vAlign="center" hAlign="between" wrap="wrap">
          <StatusText
            status={app.isConnected ? {tone: 'success', label: 'Connected'} : {tone: 'warning', label: 'App not connected'}}
            note={app.isConnected ? 'through MCP. Read only.' : 'This app isn’t connected yet. The step can’t run until it is.'}
          />
          {!app.isConnected && (
            <Button label="Request access" size="sm" onClick={() => toast({body: `Asked your workspace admin to connect ${app.name}. You can keep building meanwhile.`})} />
          )}
        </HStack>
      )}
      {app && <Selector label="What to read" options={app.reads} value={step.resource} onChange={resource => onChange({...step, resource})} />}
      <HStack>
        <Button label="Use a different source" variant="ghost" onClick={() => onChange({...step, source: null, app: '', resource: ''})} />
      </HStack>
    </VStack>
  );
}

/**
 * An LLM step's Python. It shows the code with an Edit button; editing swaps in a text box with Save code and
 * Cancel. A step with no code yet can have code written by hand. Saved code is marked as edited by you.
 */
function PythonCode({code, isEdited, onSave}: {code: string; isEdited: boolean; onSave: (code: string) => void}) {
  const [draft, setDraft] = useState<string | null>(null);
  if (draft !== null) {
    return (
      <VStack gap={2}>
        <TextArea label="Python code" value={draft} onChange={setDraft} rows={12} hasSpellCheck={false} hasAutoFocus />
        <HStack gap={2}>
          <Button
            label="Save code"
            variant="primary"
            size="sm"
            isDisabled={draft === code}
            onClick={() => {
              onSave(draft);
              setDraft(null);
            }}
          />
          <Button label="Cancel" variant="ghost" size="sm" onClick={() => setDraft(null)} />
        </HStack>
        <Text type="supporting">Saved code runs instead of the AI’s on the next run.</Text>
      </VStack>
    );
  }
  return (
    <VStack gap={1.5}>
      <Text type="label">Python code</Text>
      {code ? (
        <>
          <CodeBlock
            code={code}
            language="python"
            width="100%"
            size="sm"
            isWrapped
            endContent={<Button label="Edit" variant="ghost" size="sm" icon={<Icon icon={Pencil} />} onClick={() => setDraft(code)} />}
          />
          <Text type="supporting">{isEdited ? 'Edited by you. It runs instead of the AI’s code.' : 'Written by the AI on the last run.'}</Text>
        </>
      ) : (
        <>
          <Text type="supporting">No code yet. The AI writes it the first time this step runs.</Text>
          <HStack>
            <Button label="Write code yourself" variant="ghost" size="sm" icon={<Icon icon={Pencil} />} onClick={() => setDraft('')} />
          </HStack>
        </>
      )}
    </VStack>
  );
}

/**
 * The top of a side panel: the tile's kind (icon and name), its title, and an optional row below, such as a
 * status or a summary. With `stepHref` (a tile whose step has run) the title, with an up-right arrow after it,
 * opens the step page: there is no separate Open step page button.
 */
function TileHeading({icon, kind, title, stepHref, children}: {icon: typeof Upload; kind: string; title: string; stepHref?: string; children?: ReactNode}) {
  return (
    <VStack gap={1}>
      <HStack gap={2} vAlign="center">
        <Icon icon={icon} size="sm" color="secondary" />
        <Text type="supporting" weight="medium">{kind}</Text>
      </HStack>
      <Heading level={3}>
        {stepHref ? (
          <TextLink href={stepHref} type="inherit" color="inherit" tooltip="Open step page">
            <HStack gap={1.5} vAlign="center" wrap="wrap">
              {title}
              <Icon icon={ArrowUpRight} size="sm" color="secondary" />
            </HStack>
          </TextLink>
        ) : title}
      </Heading>
      {children}
    </VStack>
  );
}

/** The side panel for a selected section: which workflow it is, and how to open or remove it. */
function SectionPanel({section, openHref, onOpen, onRemove}: {section: Section; openHref?: string; onOpen: (href: string) => void; onRemove: () => void}) {
  return (
    <VStack gap={4}>
      <TileHeading icon={WorkflowIcon} kind="Saved workflow" title={section.title}>
        <Text type="supporting">{section.summary}</Text>
      </TileHeading>
      <Text type="supporting">
        Drag the section to move everything in it. Draw a line from its Output into an LLM step of this workflow to use its result.
      </Text>
      <HStack gap={2} wrap="wrap">
        {openHref && <Button label="Open this workflow" icon={<Icon icon={ArrowUpRight} />} onClick={() => onOpen(openHref)} />}
        <Button label="Remove section" variant="ghost" icon={<Icon icon={Trash2} />} onClick={onRemove} />
      </HStack>
    </VStack>
  );
}

/** A tile's details under the same labels the tile uses, such as Data type and Name, so tile and panel agree. */
/** The tile's own labeled details. `skip` leaves out ones the panel already edits, such as an Input's Name. */
function TileDetails({content, skip = []}: {content: WorkflowTileContent; skip?: string[]}) {
  return (
    <MetadataList>
      {tileText(content).details.filter(d => !skip.includes(d.label)).map(d => <MetadataListItem key={d.label} label={d.label}>{d.value}</MetadataListItem>)}
    </MetadataList>
  );
}

/**
 * The side panel for a tile when the board shows a past run: how it went, the numbers it worked with, what the
 * agent did and why it stopped, a few rows of what it made, and the code it ran. Nothing here can be edited.
 */
function RunTilePanel({step, title, content, run}: {step: Step | null; title: string; content?: WorkflowTileContent; run?: TileRunDetail}) {
  if (!step) {
    return <EmptyState isCompact title="Select a tile" description="Click a tile to see how it did in this run." />;
  }
  const info = KIND_INFO[step.kind];
  const status = run ? STATUSES[TILE_RUN_STATUS[run.status]] : null;
  return (
    <VStack gap={4}>
      {/* The title opens the step page: on an input, the page of the step it feeds, which the note names. */}
      <TileHeading icon={info.icon} kind={info.label} title={title} stepHref={run?.ticketId !== undefined && TICKETS[run.ticketId] ? `#ticket-${run.ticketId}` : undefined}>
        {status && <StatusText status={status} />}
        {step.kind === 'input' && run?.ticketId !== undefined && TICKETS[run.ticketId] && (
          <Text type="supporting">{`Its step page is for the step it feeds: ${TICKETS[run.ticketId].step}`}</Text>
        )}
      </TileHeading>

      {content && <TileDetails content={content} />}
      {!run && <Text type="supporting">This tile wasn’t part of this run.</Text>}
      {run?.problem && (
        <Banner
          status={run.status === 'failed' ? 'error' : 'info'}
          title={run.status === 'failed' ? 'Why it failed' : run.status === 'notRun' ? 'Why it didn’t run' : STATUSES[TILE_RUN_STATUS[run.status]].label}
          description={run.problem}
          collapsible={false}
        />
      )}

      {run?.numbers && run.numbers.length > 0 && (
        <MetadataList title={<Text type="label">Numbers</Text>}>
          {run.numbers.map(([label, value]) => <MetadataListItem key={label} label={label}>{value}</MetadataListItem>)}
        </MetadataList>
      )}

      {run?.did && run.did.length > 0 && (
        <AgentDidList lines={run.did} />
      )}

      {run?.output && (
        <VStack gap={1.5}>
          <Text type="label">What it made</Text>
          <Text type="supporting">{`First ${run.output.rows.length} of ${run.output.total}.`}</Text>
          <WorkflowSheetTable sheet={{columns: run.output.columns, rows: run.output.rows}} />
        </VStack>
      )}

      {step.kind === 'instructions' && step.python && run && run.status !== 'notRun' && (
        <ShowCode code={step.python} />
      )}

    </VStack>
  );
}

/**
 * The side panel for the selected tile: its settings (for an LLM step, the agent's instructions) and its last
 * run when it has a ticket. What it connects to shows on the board as lines, so the panel doesn't list it.
 */
function StepPanel({tileId, step, title, content, stepTrial, sectionTitle, run, trial, onOpenTrial, onChange, onRemove}: {
  /** The selected tile, so per-tile state such as a code edit in progress resets when the selection moves. */
  tileId: string;
  step: Step | null;
  title: string;
  /** What the tile shows, so the panel can show the same details under the same labels. */
  content?: WorkflowTileContent;
  /** How trying only this step went, from its play button. */
  stepTrial?: StepTrial;
  /** Set for a tile inside a saved workflow dropped on the board: it's a copy. */
  sectionTitle?: string;
  run?: TileRun;
  trial: TrialResult | null;
  onOpenTrial: () => void;
  onChange: (s: Step) => void;
  onRemove: () => void;
}) {
  if (!step) {
    return <EmptyState isCompact title="Select a tile" description="Click a tile on the board to set it up." />;
  }
  const info = KIND_INFO[step.kind];
  return (
    <VStack gap={4}>
      <TileHeading icon={info.icon} kind={info.label} title={title} stepHref={run ? `#ticket-${run.ticketId}` : undefined} />
      {sectionTitle && (
        <Text type="supporting">{`A copy of a tile from ${sectionTitle}. Changes here change only this board, not the saved workflow.`}</Text>
      )}
      {stepTrial === 'failed' && (
        <Banner status="error" title={STATUSES.failed.label} description="Please run previous step." collapsible={false} />
      )}

      {trial && (
        <>
          <VStack gap={1.5}>
            <Text type="label">{`Tried on ${TRIAL_MONTH}`}</Text>
            <Text>{trial.line}</Text>
            {step.kind === 'output' && <Text type="supporting">{`Not sent. ${sendSentence(step)}`}</Text>}
            {trial.sheet && (
              <HStack>
                <Button label={trialButtonLabel(step)} icon={<Icon icon={Eye} />} onClick={onOpenTrial} />
              </HStack>
            )}
          </VStack>
          <Divider />
        </>
      )}

      {step.kind === 'input' && (
        <>
          <Text type="label">Data</Text>
          <TextInput
            label="Name"
            description="Optional. Shows on the tile and on tasks. Leave it empty to use the file or data name."
            placeholder={(step.source === 'upload' ? step.fileName : step.resource) || 'Name this input'}
            value={step.name ?? ''}
            onChange={name => onChange({...step, name})}
          />
          {content && step.source && <TileDetails content={content} skip={['Name']} />}
          <InputPanel step={step} onChange={onChange} />
        </>
      )}

      {step.kind === 'instructions' && (
        <>
          <Text type="label">Instructions</Text>
          <TextInput
            label="Step name"
            description="Optional. A short name shows on the tile next to the step number."
            value={step.name}
            onChange={name => onChange({...step, name})}
          />
          <TextArea
            label="What should the agent do?"
            description="Plain words, like you’d tell a colleague. It can use everything that flows into this tile, and it follows the workflow context (top right)."
            value={step.text}
            onChange={text => onChange({...step, text})}
            rows={6}
          />
          <Collapsible defaultIsOpen={false} chevronPosition="start" trigger={<Text weight="medium">Advanced settings</Text>}>
            <VStack gap={4}>
              <PythonCode
                key={tileId}
                code={step.python}
                isEdited={step.isCodeEdited}
                onSave={python => onChange({...step, python, isCodeEdited: true})}
              />
              <VStack gap={1}>
                <Slider label="top_p" value={step.topP} min={0} max={1} step={0.05} valueDisplay="text" formatValue={v => v.toFixed(2)} onChange={(topP: number) => onChange({...step, topP})} />
                <Text type="supporting">How much of the likeliest wording the AI picks from. 1 uses all of it.</Text>
              </VStack>
              <VStack gap={1}>
                <Slider label="Temperature" value={step.temperature} min={0} max={2} step={0.1} valueDisplay="text" formatValue={v => v.toFixed(1)} onChange={(temperature: number) => onChange({...step, temperature})} />
                <Text type="supporting">Lower gives the same answer each run. Keep it low for numbers.</Text>
              </VStack>
            </VStack>
          </Collapsible>
        </>
      )}

      {step.kind === 'output' && (
        <>
          <TextInput label="Name" description="How people and other workflows will see it." value={step.name} onChange={name => onChange({...step, name})} />
          <Selector label="Format" options={[...WORKFLOW_DATA_FORMATS]} value={step.format} onChange={format => onChange({...step, format: format as WorkflowDataFormat})} />
          <Divider />
          <Text type="label">Who gets it</Text>
          <Switch label="Needs approval before it’s sent" value={step.needsOk} onChange={needsOk => onChange({...step, needsOk})} />
          {step.needsOk && <TextInput label="Approver" description="Type a person’s name or email." placeholder="Name or email" value={step.approver} onChange={approver => onChange({...step, approver})} />}
          <Tokenizer
            label="Sends to"
            description="Type a person’s name or email, then press Enter."
            placeholder="Name or email"
            searchSource={SEND_SOURCE}
            hasCreate
            debounceMs={0}
            value={step.sendTo.map(p => ({id: p, label: p}))}
            onChange={people => onChange({...step, sendTo: people.map(p => p.label)})}
            width="100%"
          />
        </>
      )}

      <Divider />
      <HStack>
        <Button label="Remove tile" variant="ghost" icon={<Icon icon={Trash2} />} onClick={onRemove} />
      </HStack>
    </VStack>
  );
}

/* ---------- Trial result preview ---------- */

function TrialDialog({title, step, trial, onClose}: {title: string; step: Step; trial: TrialResult; onClose: () => void}) {
  const isOutput = step.kind === 'output';
  return (
    <Dialog isOpen onOpenChange={open => !open && onClose()} width={760} maxHeight="85dvh">
      <Layout
        height="auto"
        header={
          <DialogHeader
            title={`Output: ${title}`}
            subtitle={`Tried on ${TRIAL_MONTH} data. ${trial.rowsShown ?? trial.line}.`}
            onOpenChange={open => !open && onClose()}
          />
        }
        content={
          <LayoutContent padding={4}>
            <VStack gap={3}>
              {isOutput && (
                <Banner status="info" title="Not sent" description={sendSentence(step)} collapsible={false} />
              )}
              {!isOutput && (
                <Text type="supporting">What this step hands to the next one. Columns marked with a dot were added by the AI.</Text>
              )}
              <Card padding={0}>{trial.sheet && <WorkflowSheetTable sheet={trial.sheet} />}</Card>
            </VStack>
          </LayoutContent>
        }
        footer={
          <LayoutFooter padding={4}>
            <HStack gap={2} hAlign="end">
              <Button label={isOutput ? 'Looks right' : 'Close'} variant={isOutput ? 'primary' : 'secondary'} onClick={onClose} />
            </HStack>
          </LayoutFooter>
        }
      />
    </Dialog>
  );
}

/* ---------- Board ---------- */

/** A tile on the board. sectionId puts it inside a section, and then its position is relative to that section. */
type BoardNode = {id: string; step: Step; position: {x: number; y: number}; measured?: {width?: number; height?: number}; sectionId?: string};

/**
 * A saved workflow dropped onto the board: a frame around copies of its tiles that moves them together, like a
 * FigJam section. key is the workflow's Library key.
 */
type Section = {
  id: string; key: string; title: string; summary: string; position: {x: number; y: number}; size: {width: number; height: number};
  /** The size React Flow measured; kept and handed back like a tile's. */
  measured?: {width?: number; height?: number};
};
/** Room inside a section: around its tiles, and above them for its title. */
const SECTION_PAD = 32;
const SECTION_TOP = 72;
const TILE_W = 250;
const TILE_H = 180;

let nextId = 1;
const newId = () => `n${nextId++}`;
const COL = 360;
const ROW = 260;

/** A new board: one Input, already reading shared data when the board was opened from Home's data card. */
function startingBoard(startData?: string): BoardNode[] {
  const d = SHARED_DATA.find(x => x.id === startData);
  return [{id: newId(), step: d ? sharedInput(d) : blankStep('input', 0), position: {x: 0, y: 0}}];
}

/**
 * A workflow's steps laid out as a board: its inputs in the first column, each step in its own column, then
 * the Handoff. Its page and its Edit board both read this, so they always show the same tiles.
 */
export function boardFromWorkflow(w: Workflow): SavedBoard {
  // Each input sits just left of the step it feeds, so its line never runs behind another tile. The first
  // step's inputs stack in the first column, centred on the row of steps; a later step's inputs sit in the
  // column of the step before it, above and below that step (one row up, one down, two up, ...).
  const middle = 0;
  const place = (stepIndex: number, k: number, count: number) =>
    stepIndex === 0
      ? {x: 0, y: middle + (k - (count - 1) / 2) * ROW}
      : {x: COL * stepIndex, y: middle + (k % 2 === 0 ? -1 : 1) * (Math.floor(k / 2) + 1) * ROW};
  const inputs: BoardNode[] = w.steps.flatMap((st, si) => st.inputs.map((input, k) => ({id: `${st.id}-in-${k}`, input, position: place(si, k, st.inputs.length)})))
    .map(({id, input, position}) => ({
      id,
      position,
      step: {
        kind: 'input' as const,
        source: input.status === 'handoff' ? ('workflow' as const) : input.status === 'shared' ? ('shared' as const) : input.status === 'upload' ? ('upload' as const) : ('mcp' as const),
        fileName: input.status === 'upload' ? input.source : '',
        sheets: input.status === 'upload' ? [input.reads] : [],
        app: input.status === 'upload' ? '' : input.source,
        resource: input.status === 'upload' ? '' : input.reads,
        ...(input.name ? {name: input.name} : {}),
      },
    }));
  const steps: BoardNode[] = w.steps.map((st, i) => ({
    id: st.id,
    position: {x: COL * (i + 1), y: middle},
    // The code from the last run: on the step's ticket when it has one, otherwise on the step. Drafts haven't run.
    step: {kind: 'instructions', name: st.name, text: st.does, ...LLM_DEFAULTS, python: w.isDraft ? '' : (st.ticketId ? TICKETS[st.ticketId]?.python : st.python) ?? ''},
  }));
  const output: BoardNode = {
    id: 'out',
    position: {x: COL * (w.steps.length + 1), y: middle},
    step: {kind: 'output', name: w.steps[w.steps.length - 1].output, format: w.outputFormat, needsOk: true, approver: w.approver, sendTo: w.destinations},
  };
  const links = [
    ...w.steps.flatMap(st => st.inputs.map((_, k) => link(`${st.id}-in-${k}`, st.id))),
    ...w.steps.slice(1).map((st, i) => link(w.steps[i].id, st.id)),
    link(w.steps[w.steps.length - 1].id, 'out'),
  ];
  return {board: [...inputs, ...steps, output], links, context: w.context, when: w.when};
}

/** A line between two tiles. People draw these; the app only draws them for tiles added with a click. */
type Link = {id: string; source: string; target: string};
const link = (source: string, target: string): Link => ({id: `${source}-${target}`, source, target});

/** The lines a new or edited workflow starts with: inputs → first LLM step → next … → every Handoff. */
function startingLinks(board: BoardNode[]): Link[] {
  const inputs = board.filter(n => n.step.kind === 'input');
  const steps = board.filter(n => n.step.kind === 'instructions');
  const outputs = board.filter(n => n.step.kind === 'output');
  if (!steps.length) return [];
  return [
    ...inputs.map(i => link(i.id, steps[0].id)),
    ...steps.slice(1).map((st, i) => link(steps[i].id, st.id)),
    ...outputs.map(o => link(steps[steps.length - 1].id, o.id)),
  ];
}

/** Why a line can't be drawn, or null when it can. Keeps the flow input → LLM → Handoff, with no loops. */
function linkProblem(board: BoardNode[], links: Link[], source: string | null, target: string | null): string | null {
  const from = board.find(n => n.id === source);
  const to = board.find(n => n.id === target);
  if (!from || !to || from.id === to.id) return 'Pick two different tiles.';
  // A Handoff ends its workflow. Its only line out goes into a step of another workflow on the board.
  if (from.step.kind === 'output' && !(to.step.kind === 'instructions' && from.sectionId !== to.sectionId)) {
    return 'An Output only connects into an LLM step of another workflow.';
  }
  if (to.step.kind === 'input') return 'Inputs are the first stage. Nothing goes into them.';
  if (from.step.kind === 'input' && to.step.kind === 'output') return 'Data needs an LLM step before it’s passed on.';
  if (links.some(l => l.source === from.id && l.target === to.id)) return 'These tiles are already connected.';
  // A loop would mean a tile waits on its own result.
  const reaches = (a: string, b: string, seen = new Set<string>()): boolean =>
    a === b || links.some(l => l.source === a && !seen.has(l.target) && (seen.add(l.target), reaches(l.target, b, seen)));
  if (reaches(to.id, from.id)) return 'That would make a loop.';
  return null;
}

function isLinked(n: BoardNode, links: Link[]): boolean {
  const out = links.some(l => l.source === n.id);
  const into = links.some(l => l.target === n.id);
  return n.step.kind === 'input' ? out : n.step.kind === 'output' ? into : into && out;
}

/** The LLM step at the end of the chain: no line from it to another LLM step. */
function lastStep(board: BoardNode[], links: Link[]): BoardNode | undefined {
  const steps = board.filter(n => n.step.kind === 'instructions');
  const ends = steps.filter(st => !links.some(l => l.source === st.id && board.find(n => n.id === l.target)?.step.kind === 'instructions'));
  return ends[ends.length - 1] ?? steps[steps.length - 1];
}

/** React Flow's colours, pointed at the Astryx theme tokens. */
const flowTheme = {
  '--xy-edge-stroke-default': 'var(--color-text-secondary)',
  '--xy-edge-stroke-width-default': 1.5,
  '--xy-edge-stroke-selected-default': 'var(--color-text-primary)',
  '--xy-connectionline-stroke-default': 'var(--color-text-primary)',
  '--xy-handle-background-color-default': 'var(--color-text-secondary)',
  '--xy-handle-border-color-default': 'var(--color-background-surface)',
  '--xy-background-color-default': 'transparent',
  '--xy-background-pattern-dots-color-default': 'var(--color-border)',
  '--xy-controls-button-background-color-default': 'var(--color-background-surface)',
  '--xy-controls-button-color-default': 'var(--color-text-primary)',
  '--xy-controls-button-border-color-default': 'var(--color-border)',
  '--xy-attribution-background-color-default': 'transparent',
} as CSSProperties;

/** Keeps every tile in view as tiles are added or removed, without shrinking text past readable. */
/**
 * The tile whose panel is open: a ring in the accent colour, the same one keyboard focus uses, plus the
 * deepest shadow, so it's clear which tile you're editing. It goes on React Flow's own box around the tile.
 */
const SELECTED_TILE: CSSProperties = {
  borderRadius: 'var(--radius-container)',
  // Three times the focus ring and its gap, because the board is usually zoomed out to about half size.
  outline: 'calc(var(--focus-outline-width) * 3) solid var(--color-accent)',
  outlineOffset: 'calc(var(--focus-outline-width) * 2)',
  boxShadow: 'var(--shadow-high)',
};
/** Above every tile and section, including a selected one. */
const DRAWING_LINE_LAYER: CSSProperties = {zIndex: 2000};
/** Fit the whole board on screen. minZoom is low enough for two workflows side by side on a laptop. */
const FIT = {padding: 0.1, maxZoom: 1, minZoom: 0.25, duration: 250};
function FitOnChange({fitKey}: {fitKey: number}) {
  const {fitView} = useReactFlow();
  useEffect(() => {
    const t = window.setTimeout(() => fitView(FIT), 60);
    return () => window.clearTimeout(t);
  }, [fitKey, fitView]);
  return null;
}

/** Where a tile goes when it's added by a click rather than dropped: the flow reads left to right. */
function placeFor(board: BoardNode[], kind: StepKind, fromId?: string): {x: number; y: number} {
  const sameKind = board.filter(n => n.step.kind === kind).length;
  if (kind === 'input') return {x: 0, y: sameKind * ROW};
  const steps = board.filter(n => n.step.kind === 'instructions');
  const anchor = board.find(n => n.id === fromId) ?? steps[steps.length - 1] ?? board.find(n => n.step.kind === 'input');
  if (!anchor) return {x: kind === 'instructions' ? COL : COL * 2, y: 0};
  return {x: anchor.position.x + COL, y: anchor.position.y + (kind === 'output' ? sameKind * ROW : 0)};
}

/* ---------- Bottom toolbar (like a FigJam toolbar) ---------- */

/** "4 inputs, 3 LLM steps, 1 handoff": what a saved workflow holds, for the Library list. */
function boardSummary(saved: SavedBoard): string {
  const n = (k: StepKind) => saved.board.filter(b => b.step.kind === k).length;
  const plural = (c: number, one: string, many: string) => `${c} ${c === 1 ? one : many}`;
  return `${plural(n('input'), 'input', 'inputs')}, ${plural(n('instructions'), 'LLM step', 'LLM steps')}, ${plural(n('output'), 'output', 'outputs')}`;
}

/**
 * The workflow context button in the board's header, beside Try and Save: what the workflow is for and the
 * rules every LLM step follows, like a system prompt. Its box opens below it. On a past run it only shows the
 * context.
 */
function ContextButton({context, onChange}: {context: string; onChange?: (context: string) => void}) {
  const [isOpen, setIsOpen] = useState(false);
  // Like the Schedule box: changes stay in the box until Save, and closing it drops them.
  const [draft, setDraft] = useState(context);
  const open = (next: boolean) => {
    if (next) setDraft(context);
    setIsOpen(next);
  };
  const isEmpty = !context.trim();
  return (
    <Popover
      isOpen={isOpen}
      onOpenChange={open}
      placement="below"
      width={420}
      label="Workflow context"
      content={
        onChange ? (
          <VStack gap={3}>
            <TextArea
              label="Workflow context"
              description="Optional. Like a system prompt: what this workflow is for, who it’s for, and rules every LLM step should follow."
              placeholder="For example: This prepares the monthly sales close for Finance. Report amounts in US dollars and keep regions as Sales names them."
              value={draft}
              onChange={setDraft}
              rows={8}
            />
            <HStack gap={2} hAlign="end">
              <Button label="Cancel" variant="ghost" size="sm" onClick={() => open(false)} />
              <Button
                label="Save"
                variant="primary"
                size="sm"
                onClick={() => {
                  onChange(draft);
                  open(false);
                }}
              />
            </HStack>
          </VStack>
        ) : (
          <VStack gap={1.5}>
            <Text type="label">Workflow context</Text>
            <Text type="supporting">{isEmpty ? 'No context was given.' : context}</Text>
          </VStack>
        )
      }>
      <Button
        label="Workflow context"
        tooltip={isEmpty ? 'Workflow context (optional): not set yet' : 'Workflow context (optional)'}
        isIconOnly
        icon={<Icon icon={ScrollText} />}
      />
    </Popover>
  );
}

const REPEATS = [
  {value: 'daily', label: 'Every day'},
  {value: 'weekly', label: 'Every week'},
  {value: 'monthly', label: 'Every month'},
] as const;
const MONTH_DAYS: MonthDay[] = ['firstBusinessDay', ...Array.from({length: 28}, (_, i) => i + 1), 'lastDay'];

/**
 * When a workflow runs: how often, on which days of the week or which date of the month, and at what time.
 * The line under it says the schedule in words and when the next run is. The Schedule button and the prompt
 * on Save both use it.
 */
function ScheduleFields({value, onChange}: {value: Schedule; onChange: (s: Schedule) => void}) {
  const {time} = value;
  const setRepeat = (repeat: string) =>
    onChange(
      repeat === 'daily' ? {repeat, time}
      : repeat === 'weekly' ? {repeat, time, days: value.repeat === 'weekly' ? value.days : ['Monday']}
      : {repeat: 'monthly', time, day: value.repeat === 'monthly' ? value.day : 1},
    );
  const next = nextRunOf(value);
  const noDays = value.repeat === 'weekly' && !value.days.length;
  return (
    <VStack gap={3}>
      <VStack gap={1}>
        <Text type="label">Repeats</Text>
        <SegmentedControl label="Repeats" value={value.repeat} onChange={setRepeat} size="sm">
          {REPEATS.map(r => <SegmentedControlItem key={r.value} value={r.value} label={r.label} />)}
        </SegmentedControl>
      </VStack>
      {value.repeat === 'weekly' && (
        <VStack gap={1}>
          <Text type="label">On these days</Text>
          <HStack gap={1} wrap="wrap">
            {WEEKDAYS.map(d => (
              <ToggleButton
                key={d}
                label={d.slice(0, 3)}
                tooltip={d}
                size="sm"
                isPressed={value.days.includes(d)}
                onPressedChange={on => onChange({...value, days: on ? [...value.days, d] : value.days.filter(x => x !== d)})}
              />
            ))}
          </HStack>
        </VStack>
      )}
      {value.repeat === 'monthly' && (
        <Selector
          label="On this date"
          options={MONTH_DAYS.map(d => ({value: String(d), label: monthDayLabel(d)}))}
          value={String(value.day)}
          onChange={d => onChange({...value, day: /^\d+$/.test(d) ? Number(d) : (d as MonthDay)})}
        />
      )}
      <TimeInput label="At" value={value.time as ISOTimeString} hourFormat="24h" increment={15} onChange={t => t && onChange({...value, time: t.slice(0, 5)})} />
      <Text type="supporting">
        {noDays
          ? 'Pick at least one day.'
          : `${scheduleText(value)}. Next run: ${next ? nextRunText(next) : 'none'}.`}
      </Text>
    </VStack>
  );
}

/** A schedule that can be saved: a weekly one needs at least one day. */
const isScheduleComplete = (s: Schedule) => !(s.repeat === 'weekly' && !s.days.length);

/**
 * The Schedule button in the board's header, beside the workflow context: when the workflow runs. On a past
 * run it only shows the schedule.
 */
function ScheduleButton({when, onChange}: {when?: Schedule; onChange?: (s: Schedule) => void}) {
  const [isOpen, setIsOpen] = useState(false);
  // Changes stay in the box until Save; closing it without saving drops them.
  const [draft, setDraft] = useState<Schedule>(when ?? DEFAULT_SCHEDULE);
  const open = (next: boolean) => {
    if (next) setDraft(when ?? DEFAULT_SCHEDULE);
    setIsOpen(next);
  };
  return (
    <Popover
      isOpen={isOpen}
      onOpenChange={open}
      placement="below"
      width={420}
      label="Schedule"
      content={
        onChange ? (
          <VStack gap={3}>
            <Text type="label">When should it run?</Text>
            <ScheduleFields value={draft} onChange={setDraft} />
            <HStack gap={2} hAlign="end">
              <Button label="Cancel" variant="ghost" size="sm" onClick={() => open(false)} />
              <Button
                label="Save"
                variant="primary"
                size="sm"
                isDisabled={!isScheduleComplete(draft)}
                onClick={() => {
                  onChange(draft);
                  open(false);
                }}
              />
            </HStack>
          </VStack>
        ) : (
          <VStack gap={1.5}>
            <Text type="label">Schedule</Text>
            <Text type="supporting">{when ? scheduleText(when) : NOT_SCHEDULED}</Text>
          </VStack>
        )
      }>
      <Button
        label="Schedule"
        tooltip={when ? `Schedule (optional): ${scheduleText(when)}` : 'Schedule (optional): not set yet'}
        isIconOnly
        icon={<Icon icon={CalendarClock} />}
      />
    </Popover>
  );
}

/**
 * Asks when a new workflow should run, the first time it is saved. A schedule is optional: Skip for now saves
 * it without one, and it runs only when someone starts it until it has one.
 */
function ScheduleDialog({name, initial, onSave, onClose}: {name: string; initial: Schedule; onSave: (s?: Schedule) => void; onClose: () => void}) {
  const [value, setValue] = useState(initial);
  return (
    <Dialog isOpen onOpenChange={open => !open && onClose()} width={480} purpose="form">
      <Layout
        height="auto"
        header={<DialogHeader title="When should it run?" subtitle={`Optional. Pick a schedule for ${name}, or skip it and set one later from the Schedule button.`} onOpenChange={open => !open && onClose()} />}
        content={<LayoutContent padding={4}><ScheduleFields value={value} onChange={setValue} /></LayoutContent>}
        footer={
          <LayoutFooter padding={4}>
            <HStack gap={2} hAlign="end">
              <Button label="Cancel" variant="ghost" onClick={onClose} />
              <Button label="Skip for now" onClick={() => onSave(undefined)} />
              <Button label="Save" variant="primary" isDisabled={!isScheduleComplete(value)} onClick={() => onSave(value)} />
            </HStack>
          </LayoutFooter>
        }
      />
    </Dialog>
  );
}

/**
 * The bar at the bottom of the board. Nodes on the left add tiles; Library, set apart by a divider, lists
 * saved workflows to drop onto the board as sections, or open. Data shared with you is added from an Input
 * tile instead. Zoom controls on the right.
 */
function BoardToolbar({onAdd, library, onAddWorkflow, onOpen}: {
  onAdd: (kind: StepKind) => void;
  /** Saved workflows. The one on the board now is shown but can't be added or reopened. */
  library: LibraryItem[];
  /** Adds a saved workflow to the board as a section. */
  onAddWorkflow: (item: LibraryItem) => void;
  onOpen: (href: string) => void;
}) {
  const [isLibraryOpen, setIsLibraryOpen] = useState(false);
  const {zoomIn, zoomOut, fitView} = useReactFlow();
  const {zoom} = useViewport();
  // On a phone the node buttons drop their words so the bar fits; tooltips and labels still name them.
  const isSmall = useMediaQuery('(max-width: 640px)');
  return (
    <Card padding={1.5} elevation="high">
      <Toolbar
        label="Board tools"
        size="sm"
        gap={2}
        startContent={
          <HStack gap={2} vAlign="center">
            {!isSmall && <Text type="supporting" weight="medium">Tiles</Text>}
            <HStack gap={1}>
              {KINDS.map(kind => {
                const info = KIND_INFO[kind];
                return (
                  <Button
                    key={kind}
                    label={info.label}
                    variant="ghost"
                    isIconOnly={isSmall}
                    icon={<Icon icon={info.icon} />}
                    tooltip={`${info.hint}. Drag onto the board, or click to add.`}
                    draggable
                    onDragStart={e => {
                      e.dataTransfer.setData(DRAG_TYPE, kind);
                      e.dataTransfer.effectAllowed = 'copy';
                    }}
                    onClick={() => onAdd(kind)}
                  />
                );
              })}
            </HStack>
            <Divider orientation="vertical" />
            <Popover
              isOpen={isLibraryOpen}
              onOpenChange={setIsLibraryOpen}
              placement="above"
              width={340}
              isModal={false}
              label="Library"
              content={
                <VStack gap={2}>
                  <Text type="supporting">Saved workflows. Drag one onto the board, or click to add it.</Text>
                  {library.length === 0 && <EmptyState isCompact title="No saved workflows yet." />}
                  {library.map(w => (
                    <HStack key={w.key} gap={1} vAlign="center">
                      <ClickableCard
                        label={w.isCurrent ? `${w.name} is open now` : `Add ${w.name} to the board`}
                        padding={2}
                        width="100%"
                        isDisabled={w.isCurrent}
                        draggable={!w.isCurrent}
                        onDragStart={e => {
                          e.dataTransfer.setData(DRAG_WORKFLOW, w.key);
                          e.dataTransfer.effectAllowed = 'copy';
                        }}
                        onClick={() => {
                          onAddWorkflow(w);
                          setIsLibraryOpen(false);
                        }}>
                        <VStack gap={0.5}>
                          <HStack gap={1.5} vAlign="center">
                            <Icon icon={WorkflowIcon} size="sm" color="secondary" />
                            <Text weight="medium">{w.name}</Text>
                          </HStack>
                          <Text type="supporting">{w.isCurrent ? `${boardSummary(w.saved)} · Open now` : boardSummary(w.saved)}</Text>
                        </VStack>
                      </ClickableCard>
                      <IconButton
                        label={`Open ${w.name}`}
                        tooltip="Open its board"
                        variant="ghost"
                        size="sm"
                        icon={<Icon icon={ArrowUpRight} />}
                        isDisabled={w.isCurrent}
                        onClick={() => {
                          setIsLibraryOpen(false);
                          onOpen(w.href);
                        }}
                      />
                    </HStack>
                  ))}
                </VStack>
              }>
              <Button label="Library" variant="ghost" icon={<Icon icon={Library} />} isIconOnly={isSmall} tooltip="Saved workflows" />
            </Popover>
          </HStack>
        }
        endContent={
          <HStack gap={1} vAlign="center">
            <Divider orientation="vertical" />
            <IconButton label="Zoom out" tooltip="Zoom out" variant="ghost" icon={<Icon icon={Minus} />} onClick={() => zoomOut({duration: 150})} />
            {!isSmall && <Text type="supporting" hasTabularNumbers>{`${Math.round(zoom * 100)}%`}</Text>}
            <IconButton label="Zoom in" tooltip="Zoom in" variant="ghost" icon={<Icon icon={Plus} />} onClick={() => zoomIn({duration: 150})} />
            <IconButton label="Fit board to screen" tooltip="Fit to screen" variant="ghost" icon={<Icon icon={Maximize} />} onClick={() => fitView(FIT)} />
          </HStack>
        }
      />
    </Card>
  );
}

/* ---------- Saving ---------- */

/**
 * The board in run order. A tile's column is how many tiles come before it on its longest path from an
 * input; tiles in a column are ordered top to bottom.
 */
function runOrder(board: BoardNode[], links: Link[]): BoardNode[][] {
  const depth = new Map<string, number>();
  const depthOf = (id: string): number => {
    const known = depth.get(id);
    if (known !== undefined) return known;
    const before = links.filter(l => l.target === id).map(l => depthOf(l.source));
    const d = before.length ? Math.max(...before) + 1 : 0;
    depth.set(id, d);
    return d;
  };
  board.forEach(n => depthOf(n.id));
  const columns: BoardNode[][] = [];
  board.forEach(n => (columns[depth.get(n.id)!] ??= []).push(n));
  return columns.filter(Boolean).map(col => [...col].sort((a, b) => a.position.y - b.position.y));
}

/**
 * What every tile says, read from its own settings and its lines. The board tiles and the saved workflow
 * page both use this, so a tile reads the same in both places. LLM steps are numbered in run order.
 */
function tileContents(board: BoardNode[], links: Link[]): Map<string, WorkflowTileContent> {
  const number = new Map<string, number>();
  // Each workflow on the board counts its own steps, so a section keeps its Step 1.
  const counts = new Map<string, number>();
  runOrder(board, links).flat().filter(n => n.step.kind === 'instructions').forEach(n => {
    const k = (counts.get(n.sectionId ?? '') ?? 0) + 1;
    counts.set(n.sectionId ?? '', k);
    number.set(n.id, k);
  });
  const contents = new Map<string, WorkflowTileContent>();
  for (const n of board) {
    const s = n.step;
    if (s.kind === 'input') {
      contents.set(n.id, inputContent(s));
    } else if (s.kind === 'instructions') {
      contents.set(n.id, {kind: 'step', number: number.get(n.id) ?? 0, name: s.name.trim() || undefined, instructions: s.text});
    } else {
      contents.set(n.id, {kind: 'output', name: s.name, format: s.format, approver: s.needsOk ? s.approver : '', sendTo: s.sendTo});
    }
  }
  return contents;
}

/**
 * The board as saved workflow columns: this workflow's own tiles in run order, with the same content the board
 * shows. A workflow saved from the board keeps these, and its page reads who approves and where it sends from
 * them. Another workflow dropped in as a section isn't copied; each of its Handoffs that feeds this workflow
 * counts as one input from that workflow instead.
 */
export function toColumns(board: BoardNode[], links: Link[], sections: Section[] = []): BuiltStage[][] {
  const own = board.filter(n => !n.sectionId);
  const isOwn = (id: string) => own.some(n => n.id === id);
  const contents = tileContents(board, links);
  const columns: BuiltStage[][] = runOrder(own, links.filter(l => isOwn(l.source) && isOwn(l.target))).map(col =>
    col.map(n => ({id: n.id, content: contents.get(n.id)!})),
  );
  const feeds: BuiltStage[] = board
    .filter(n => n.sectionId && n.step.kind === 'output' && links.some(l => l.source === n.id && isOwn(l.target)))
    .map(n => {
      const name = n.step.kind === 'output' ? n.step.name : '';
      const format = n.step.kind === 'output' ? n.step.format : undefined;
      const title = sections.find(x => x.id === n.sectionId)?.title ?? 'Another workflow';
      return {id: n.id, content: {kind: 'input', source: title, via: 'workflow', reads: name, format}};
    });
  if (!feeds.length) return columns;
  // Inputs run first, so these join the first column when it holds inputs, or start a new one.
  return columns[0]?.every(st => st.content.kind === 'input') ? [[...columns[0], ...feeds], ...columns.slice(1)] : [feeds, ...columns];
}

/* ---------- Page ---------- */

/** The board as it was when the workflow was turned on, so Edit can reopen it. */
/** context is the workflow context: what it's for and the rules every LLM step follows, like a system prompt. */
/** when: the schedule picked from the board's Schedule button. A new workflow is saved only once it has one. */
export type SavedBoard = {board: BoardNode[]; links: Link[]; sections?: Section[]; context?: string; when?: Schedule};

/** Names of the shared data a saved board's own Input tiles read (tiles inside a dropped section don't count). */
export const sharedInputsOf = (saved: SavedBoard): string[] =>
  saved.board.flatMap(n => (!n.sectionId && n.step.kind === 'input' && n.step.source === 'shared' ? [n.step.resource] : []));

type TurnOn = (name: string, columns: BuiltStage[][], saved: SavedBoard) => void;
/** The workflow being edited: its name, its page, and its saved board when it was built here. */
/**
 * The workflow being edited: its name, its page, its saved board when it has one, and the last run of each
 * tile that has a ticket (by tile id), for the side panel.
 */
export type Editing = {name: string; href: string; saved?: SavedBoard; runs?: Record<string, TileRun>};
/** selectTile opens the board with that tile selected, so its side panel is open. */
/** A saved workflow in the toolbar's Library: its name, where its board opens, and its saved board. */
export type LibraryItem = {key: string; name: string; href: string; saved: SavedBoard; isCurrent: boolean};
/** startData opens a new board whose first Input reads that shared data (an id in SHARED_DATA). */
/**
 * A past run shown on the board: its name and how it went, and how each tile did (by tile id). The board is
 * read only while it shows a run.
 */
export type RunView = {
  title: string;
  status: {tone: 'success' | 'info' | 'error' | 'neutral'; label: string};
  /** When it ran, such as "Nov 16, 08:00 to 09:12". */
  ran: string;
  /** Why it failed, in a few words, such as "Data input error". The failed tile has the details. */
  why?: string;
  tiles: Record<string, TileRunDetail>;
  editHref: string;
};
type BuilderProps = {editing?: Editing; selectTile?: string; startData?: string; viewRun?: RunView; library: LibraryItem[]; onTurnOn: TurnOn};

export function WorkflowBuilderPage(props: BuilderProps) {
  return (
    <ReactFlowProvider>
      <Builder {...props} />
    </ReactFlowProvider>
  );
}

function Builder({editing, selectTile, startData, viewRun, library, onTurnOn}: BuilderProps) {
  const isEditing = !!editing;
  const isRun = !!viewRun;
  const {screenToFlowPosition, setCenter} = useReactFlow();
  const toast = useToast();
  const isNarrow = useMediaQuery('(max-width: 1100px)');
  const isPhone = useMediaQuery('(max-width: 640px)');
  // The tile panel on the right can be dragged wider or narrower by its left edge, like Home's side panel.
  // The board keeps room for its toolbar (about 640 wide, next to the 260 sidebar), and the width is remembered.
  const panelSize = useResizable({
    defaultSize: 360,
    minSize: 320,
    maxSize: Math.max(360, window.innerWidth - 260 - 640),
    autoSaveId: 'board-panel-width',
  });
  const [name, setName] = useState(editing?.name ?? 'Untitled workflow');
  // The workflow context, set from the header's context button. Every LLM step follows it.
  const [context, setContext] = useState(editing?.saved?.context ?? '');
  // When it runs, set from the header's Schedule button. A new workflow has none until it's picked.
  const [when, setWhen] = useState<Schedule | undefined>(editing?.saved?.when);
  // Set while Save asks a new workflow when it should run.
  const [isAskingSchedule, setIsAskingSchedule] = useState(false);
  const [board, setBoard] = useState<BoardNode[]>(() => editing?.saved?.board ?? startingBoard(startData));
  const [sections, setSections] = useState<Section[]>(() => editing?.saved?.sections ?? []);
  // A Handoff's right dot comes and goes with other workflows on the board. React Flow only learns a tile's
  // dots when it measures it, so ask it to measure the Handoffs again whenever that changes.
  const updateNodeInternals = useUpdateNodeInternals();
  const hasOtherWorkflows = sections.length > 0;
  useEffect(() => {
    updateNodeInternals(board.filter(n => n.step.kind === 'output').map(n => n.id));
    // Only the dot's presence matters here, not every board change.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hasOtherWorkflows]);
  const [links, setLinks] = useState<Link[]>(() => editing?.saved?.links ?? startingLinks(board));
  // What the workflow looked like when editing started. Tile sizes are left out: the board measures them itself.
  const snapshot = (n: string, c: string, b: BoardNode[], l: Link[], sec: Section[], s?: Schedule) =>
    JSON.stringify([n.trim(), c.trim(), s ?? null, b.map(({id, step, position}) => ({id, step, position})), l, sec.map(({id, position}) => ({id, position}))]);
  const [original] = useState(() => snapshot(name, context, board, links, sections, when));
  const isDirty = snapshot(name, context, board, links, sections, when) !== original;
  // Where the person asked to go while the board has unsaved changes. Set, it opens the discard check.
  const [leavingTo, setLeavingTo] = useState<string | null>(null);
  const leaveTo = (href: string) => (isDirty ? setLeavingTo(href) : (window.location.hash = href.slice(1)));
  // Every link that leaves the board (breadcrumbs, the sidebar, Open step page) asks first while there are
  // unsaved changes, the same as Cancel.
  useEffect(() => {
    if (!isDirty || isRun) return;
    const onClick = (e: MouseEvent) => {
      const a = (e.target as HTMLElement | null)?.closest?.('a[href^="#"]');
      const href = a?.getAttribute('href');
      if (!href || href === window.location.hash) return;
      e.preventDefault();
      e.stopPropagation();
      setLeavingTo(href);
    };
    document.addEventListener('click', onClick, true);
    return () => document.removeEventListener('click', onClick, true);
  }, [isDirty, isRun]);
  const [selectedId, setSelectedId] = useState<string | null>(() => (selectTile && board.some(n => n.id === selectTile) ? selectTile : null));
  const [selectedLinkId, setSelectedLinkId] = useState<string | null>(null);
  const [trial, setTrial] = useState<'none' | 'running' | 'done'>('none');
  // LLM steps run on their own from their play button. Any change to the board clears them, like a full trial.
  // A step needs the LLM steps that feed it to have run (on their own or in a full trial); if one hasn't, it
  // fails and asks for it. Inputs are data, so they don't need running.
  const [stepTrials, setStepTrials] = useState<Record<string, StepTrial>>({});
  const runStep = useCallback((id: string) => {
    const before = links.filter(l => l.target === id).map(l => board.find(n => n.id === l.source)).filter(n => n?.step.kind === 'instructions');
    const outcome: StepTrial = before.every(n => trial === 'done' || stepTrials[n!.id] === 'done') ? 'done' : 'failed';
    setStepTrials(prev => ({...prev, [id]: 'running'}));
    window.setTimeout(() => setStepTrials(prev => (prev[id] === 'running' ? {...prev, [id]: outcome} : prev)), 1100);
  }, [board, links, trial, stepTrials]);
  /** Has a trial result: from a full trial, or from running only this step. */
  const isTileTried = (id: string) => trial === 'done' || stepTrials[id] === 'done';
  // Bumped when a click adds a tile, so the board refits. A dropped tile stays where it was put.
  const [fitKey, setFitKey] = useState(0);
  // Trial output the user is looking at, and the Handoff tiles they've opened since the last trial.
  const [viewingId, setViewingId] = useState<string | null>(null);
  const [checked, setChecked] = useState<string[]>([]);
  const finalName = name.trim() || 'Untitled workflow';
  const saveNew = (s?: Schedule) => {
    setWhen(s);
    setIsAskingSchedule(false);
    onTurnOn(finalName, toColumns(board, links, sections), {board, links, sections, context, when: s});
    toast({body: `${finalName} is saved to your library. ${s ? `Schedule: ${scheduleText(s)}.` : `${NOT_SCHEDULED}. ${RUNS_WHEN_STARTED}.`}`});
  };
  useEffect(() => {
    if (trial !== 'done') setChecked([]);
  }, [trial]);

  const selected = board.find(n => n.id === selectedId) ?? null;
  const selectedSection = sections.find(sec => sec.id === selectedId) ?? null;
  // A past run that failed opens zoomed in on the tile where it failed, after the board has fitted itself.
  useEffect(() => {
    const failed = viewRun && board.find(n => n.id === selectTile && viewRun.tiles[n.id]?.status === 'failed');
    if (!failed || failed.sectionId) return;
    const t = window.setTimeout(() => setCenter(failed.position.x + TILE_W / 2, failed.position.y + TILE_H / 2, {zoom: 0.7, duration: 500}), 350);
    return () => window.clearTimeout(t);
    // Only when the run opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const count = (k: StepKind) => board.filter(n => n.step.kind === k).length;
  const outputs = board.filter(n => n.step.kind === 'output');
  const allChecked = outputs.every(o => checked.includes(o.id));
  const allLinked = board.every(n => isLinked(n, links));
  const allReady = board.every(n => isReady(n.step)) && allLinked && count('input') > 0 && count('instructions') > 0 && count('output') > 0;
  const nextHint = !board.some(n => n.step.kind === 'input' && isReady(n.step))
    ? 'Start here: select the Input tile and add your data.'
    : !count('instructions')
      ? 'Next: drag an LLM tile from the toolbar.'
      : !count('output')
        ? 'Next: drag an Output node from the toolbar, or click it there to add one after the last LLM step.'
        : !allLinked
          ? 'Connect the tiles marked Not connected: drag from the dot on a tile’s right edge to the next tile. Click a line to delete it.'
          : 'Finish the tiles marked Needs setup.';

  /**
   * Adds a tile. A dropped tile (`at`) lands unconnected where it was dropped. A clicked one is placed
   * in the flow and wired in: after the tile it came from, or after the last LLM step.
   */
  const place = (kind: StepKind, at?: {x: number; y: number}, fromId?: string) => {
    const id = newId();
    // Tiles inside sections belong to other workflows; new tiles attach only to this workflow's own.
    const own = board.filter(n => !n.sectionId);
    const end = lastStep(own, links);
    const from = at ? undefined : own.find(n => n.id === fromId) ?? (kind === 'input' ? undefined : end);
    // A new LLM step slots in after `from` and takes over its lines onward, so nothing gets left behind.
    const isInsert = kind === 'instructions' && !!from && from.step.kind === 'instructions';
    const firstStep = own.find(n => n.step.kind === 'instructions');
    let nextLinks = links;
    if (!at) {
      if (kind === 'input') nextLinks = firstStep ? [...links, link(id, firstStep.id)] : links;
      else if (from) {
        nextLinks = isInsert
          ? [...links.map(l => (l.source === from.id ? link(id, l.target) : l)), link(from.id, id)]
          : [...links, link(from.id, id)];
      } else if (kind === 'instructions') {
        nextLinks = [...links, ...own.filter(n => n.step.kind === 'input').map(n => link(n.id, id))];
      }
    }
    const position = at ?? placeFor(own, kind, from?.id);
    setBoard(prev => {
      const sameKind = prev.filter(n => n.step.kind === kind).length;
      // Make room: when a step slots in, everything to its right moves one column over.
      const shifted = isInsert ? prev.map(n => (!n.sectionId && n.position.x >= position.x ? {...n, position: {...n.position, x: n.position.x + COL}} : n)) : prev;
      return [...shifted, {id, step: blankStep(kind, sameKind), position}];
    });
    setLinks(nextLinks);
    if (!at) setFitKey(k => k + 1);
    setSelectedId(id);
    setSelectedLinkId(null);
    setTrial('none');
    setStepTrials({});
  };

  /**
   * Drops a saved workflow onto the board as a section: copies of all its tiles and lines inside one frame.
   * At `at` when dropped; otherwise to the left of everything, since a workflow you add usually feeds this one.
   */
  const addWorkflow = (item: LibraryItem, at?: {x: number; y: number}) => {
    // Its own prefix, so it can't clash with a tile id such as a prefilled workflow's s1.
    const sid = `section-${newId().slice(1)}`;
    // Absolute positions in the saved board, so a workflow that itself has sections still lays out right.
    const abs = (n: BoardNode) => {
      const parent = item.saved.sections?.find(x => x.id === n.sectionId);
      return parent ? {x: parent.position.x + n.position.x, y: parent.position.y + n.position.y} : n.position;
    };
    const src = item.saved.board;
    const minX = Math.min(...src.map(n => abs(n).x));
    const minY = Math.min(...src.map(n => abs(n).y));
    const idOf = (id: string) => `${sid}-${id}`;
    const tiles: BoardNode[] = src.map(n => ({
      id: idOf(n.id), step: n.step, sectionId: sid, measured: n.measured,
      position: {x: abs(n).x - minX + SECTION_PAD, y: abs(n).y - minY + SECTION_TOP},
    }));
    const size = {
      width: Math.max(...tiles.map(t => t.position.x + (t.measured?.width ?? TILE_W))) + SECTION_PAD,
      height: Math.max(...tiles.map(t => t.position.y + (t.measured?.height ?? TILE_H))) + SECTION_PAD,
    };
    const left = Math.min(0, ...board.filter(n => !n.sectionId).map(n => n.position.x), ...sections.map(x => x.position.x));
    const top = Math.min(0, ...board.filter(n => !n.sectionId).map(n => n.position.y), ...sections.map(x => x.position.y));
    const position = at ?? {x: left - size.width - COL / 2, y: top};
    setSections(prev => [...prev, {id: sid, key: item.key, title: item.name, summary: boardSummary(item.saved), position, size}]);
    setBoard(prev => [...prev, ...tiles]);
    setLinks(prev => [...prev, ...item.saved.links.map(l => link(idOf(l.source), idOf(l.target)))]);
    if (!at) setFitKey(k => k + 1);
    setSelectedId(null);
    setSelectedLinkId(null);
    setTrial('none');
    setStepTrials({});
  };
  /** Takes a section off the board, with its tiles and every line touching them. */
  const removeSection = (sid: string) => {
    const gone = new Set(board.filter(n => n.sectionId === sid).map(n => n.id));
    setBoard(prev => prev.filter(n => n.sectionId !== sid));
    setLinks(prev => prev.filter(l => !gone.has(l.source) && !gone.has(l.target)));
    setSections(prev => prev.filter(x => x.id !== sid));
    setSelectedId(null);
    setTrial('none');
    setStepTrials({});
  };

  const changeLinks = (next: Link[]) => {
    setLinks(next);
    setTrial('none');
    setStepTrials({});
  };
  const removeLink = (id: string) => {
    changeLinks(links.filter(l => l.id !== id));
    setSelectedLinkId(null);
  };
  const connect = (c: Connection) => {
    const problem = linkProblem(board, links, c.source, c.target);
    if (problem) return toast({body: problem});
    changeLinks([...links, link(c.source, c.target)]);
  };
  // Dragging the end of a line: drop it on another tile to move it, or on empty board to delete it.
  const reconnected = useRef(false);
  const reconnect = (old: Edge, c: Connection) => {
    reconnected.current = true;
    const rest = links.filter(l => l.id !== old.id);
    const problem = linkProblem(board, rest, c.source, c.target);
    if (problem) return toast({body: problem});
    changeLinks([...rest, link(c.source, c.target)]);
  };

  const update = (id: string, step: Step) => {
    setBoard(prev => prev.map(n => (n.id === id ? {...n, step} : n)));
    setTrial('none');
    setStepTrials({});
  };
  const openTrial = useCallback(
    (id: string) => {
      setViewingId(id);
      setChecked(c => (c.includes(id) ? c : [...c, id]));
      // On small screens the tile panel is itself a full-screen dialog; close it so dialogs don't stack.
      if (isNarrow) setSelectedId(null);
    },
    [isNarrow],
  );
  const remove = (id: string) => {
    setBoard(prev => prev.filter(n => n.id !== id));
    setLinks(prev => prev.filter(l => l.source !== id && l.target !== id));
    setSelectedId(null);
    setTrial('none');
    setStepTrials({});
  };

  const tileNodes: TileNode[] = useMemo(() => {
    const contents = tileContents(board, links);
    return board.map(n => {
      const result = isTileTried(n.id) ? trialFor(n, board, links) : null;
      const isUnchecked = !!result && n.step.kind === 'output' && !checked.includes(n.id);
      return {
        id: n.id, type: 'tile' as const, position: n.position, measured: n.measured, selected: n.id === selectedId, parentId: n.sectionId,
        style: n.id === selectedId ? SELECTED_TILE : undefined,
        data: {step: n.step, canFeedOtherWorkflow: sections.length > 0, content: contents.get(n.id)!, trial: result, isLinked: isLinked(n, links), isUnchecked, onOpenTrial: openTrial, run: viewRun?.tiles[n.id], stepTrial: stepTrials[n.id], onRunStep: viewRun ? undefined : runStep},
      };
    });
    // `add` is rebuilt each render; the tiles only need the latest board and links, which are deps.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [board, links, sections.length, selectedId, trial, stepTrials, checked, openTrial, viewRun, runStep]);
  // Sections come first: React Flow needs a parent before the tiles inside it.
  const nodes: BoardFlowNode[] = [
    ...sections.map((sec): SectionNode => ({
      // Below the lines layer, so lines inside and between sections stay visible over the grey frame.
      zIndex: -1,
      id: sec.id, type: 'section', position: sec.position, width: sec.size.width, height: sec.size.height, measured: sec.measured,
      selected: sec.id === selectedId, data: {title: sec.title, summary: sec.summary},
    })),
    ...tileNodes,
  ];
  const contentOf = (id: string) => tileNodes.find(n => n.id === id)?.data.content;
  const titleOf = (id: string) => {
    const content = contentOf(id);
    return content ? tileText(content).title : '';
  };
  const viewing = board.find(n => n.id === viewingId) ?? null;
  const edges: LinkEdge[] = links.map(l => ({...l, type: 'link', selected: l.id === selectedLinkId, data: {onRemove: removeLink}}));
  // Delete or Backspace removes a selected line. Selection itself lives in our own state.
  const onEdgesChange = (changes: EdgeChange<LinkEdge>[]) => {
    const gone = changes.filter(c => c.type === 'remove').map(c => c.id);
    if (gone.length) {
      changeLinks(links.filter(l => !gone.includes(l.id)));
      setSelectedLinkId(null);
    }
  };

  // React Flow reports drags (position), measured tile sizes (dimensions) and the Delete or Backspace key
  // (remove). We keep the first two and remove the selected tile or section; selection and content live in
  // our own state.
  const onNodesChange = (changes: NodeChange<BoardFlowNode>[]) => {
    for (const c of changes) {
      if (c.type !== 'remove') continue;
      if (sections.some(sec => sec.id === c.id)) removeSection(c.id);
      else remove(c.id);
    }
    const kept = changes.filter(c => c.type === 'position' || c.type === 'dimensions');
    if (!kept.length) return;
    const next = applyNodeChanges(kept, nodes);
    setBoard(prev =>
      prev.map(n => {
        const m = next.find(x => x.id === n.id);
        return m ? {...n, position: m.position, measured: m.measured} : n;
      }),
    );
    // A dragged section moves; its tiles follow because their positions are relative to it.
    setSections(prev =>
      prev.map(sec => {
        const m = next.find(x => x.id === sec.id);
        return m ? {...sec, position: m.position, measured: m.measured} : sec;
      }),
    );
  };

  const canvas = (
    <ReactFlow<BoardFlowNode, LinkEdge>
      nodes={nodes}
      edges={edges}
      nodeTypes={nodeTypes}
      edgeTypes={edgeTypes}
      onNodesChange={onNodesChange}
      onEdgesChange={onEdgesChange}
      onNodeClick={(_, node) => {
        setSelectedId(node.id);
        setSelectedLinkId(null);
      }}
      onEdgeClick={(_, edge) => {
        if (isRun) return;
        setSelectedLinkId(edge.id);
        setSelectedId(null);
      }}
      onPaneClick={() => {
        setSelectedId(null);
        setSelectedLinkId(null);
      }}
      onConnect={isRun ? undefined : connect}
      // A past run is read only: tiles stay put and lines can't be drawn, moved or deleted.
      nodesDraggable={!isRun}
      nodesConnectable={!isRun}
      onReconnectStart={() => {
        reconnected.current = false;
      }}
      onReconnect={reconnect}
      onReconnectEnd={(_, edge) => {
        if (!reconnected.current) removeLink(edge.id);
        reconnected.current = false;
      }}
      edgesReconnectable={!isRun}
      // A selected section would otherwise jump above the lines and hide them again.
      elevateNodesOnSelect={false}
      // The line being drawn shows above tiles and sections, so you can see where it is going.
      connectionLineContainerStyle={DRAWING_LINE_LAYER}
      deleteKeyCode={isRun ? null : ['Backspace', 'Delete']}
      onDragOver={e => {
        if (isRun) return;
        if (![DRAG_TYPE, DRAG_WORKFLOW].some(t => e.dataTransfer.types.includes(t))) return;
        e.preventDefault();
        e.dataTransfer.dropEffect = 'copy';
      }}
      onDrop={e => {
        const workflowKey = e.dataTransfer.getData(DRAG_WORKFLOW);
        const item = library.find(w => w.key === workflowKey && !w.isCurrent);
        if (item) {
          e.preventDefault();
          const p = screenToFlowPosition({x: e.clientX, y: e.clientY});
          addWorkflow(item, {x: p.x - SECTION_PAD, y: p.y - SECTION_PAD});
          return;
        }
        const kind = e.dataTransfer.getData(DRAG_TYPE) as StepKind;
        if (!KINDS.includes(kind)) return;
        e.preventDefault();
        const p = screenToFlowPosition({x: e.clientX, y: e.clientY});
        // Centre the tile on the pointer (tiles are 250 wide, about 130 tall).
        place(kind, {x: p.x - 125, y: p.y - 60});
      }}
      connectionRadius={48}
      fitView
      fitViewOptions={FIT}
      minZoom={0.2}
      maxZoom={1.5}
      colorMode="system"
      style={flowTheme}
      aria-label="Workflow board">
      <FitOnChange fitKey={fitKey} />
      <Background variant={BackgroundVariant.Dots} gap={20} size={1.5} />
      <Panel position="top-left">
        <VStack gap={2} maxWidth={420}>
          {viewRun && (
            <Banner
              status={viewRun.status.tone === 'neutral' ? 'info' : viewRun.status.tone}
              title={viewRun.status.label}
              description={
                <MetadataList orientation="horizontal">
                  <MetadataListItem label="Ran">{viewRun.ran}</MetadataListItem>
                  {viewRun.why && <MetadataListItem label="Why it failed">{viewRun.why}</MetadataListItem>}
                </MetadataList>
              }
              collapsible={false}
            />
          )}
          {trial === 'done' && (
            <Banner
              status={allChecked ? 'success' : 'info'}
              title={`Tried on ${TRIAL_MONTH}`}
              description={
                allChecked
                  ? 'You checked the output. Nothing was sent. If it looks right, turn it on.'
                  : 'Nothing was sent. Click “See output” on the Output tile and check it before you turn this on.'
              }
              collapsible={false}
            />
          )}
          {!allReady && !isRun && <Text type="supporting" weight="medium">{nextHint}</Text>}
          {allReady && !isRun && !context.trim() && (
            <Text type="supporting" weight="medium">Tip: add the workflow context with the button at the top right, so every LLM step knows what this workflow is for.</Text>
          )}
        </VStack>
      </Panel>
      <Panel position="bottom-center">
        {isRun ? null : <BoardToolbar onAdd={kind => place(kind)} library={library} onAddWorkflow={item => addWorkflow(item)} onOpen={leaveTo} />}
      </Panel>
    </ReactFlow>
  );

  const titleBlock = (
    <VStack gap={1}>
      <Breadcrumbs>
        <BreadcrumbItem href="#home">Home</BreadcrumbItem>
        {editing && <BreadcrumbItem href={editing.href}>{editing.name}</BreadcrumbItem>}
        <BreadcrumbItem isCurrent>{viewRun ? viewRun.title : isEditing ? 'Edit' : 'New workflow'}</BreadcrumbItem>
      </Breadcrumbs>
      {viewRun ? (
        <Heading level={5} accessibilityLevel={1}>{`${name}: ${viewRun.title}`}</Heading>
      ) : (
        <TextInput label="Workflow name" isLabelHidden value={name} onChange={setName} width={isPhone ? '100%' : 320} />
      )}
    </VStack>
  );
  const actions = viewRun ? (
    <HStack gap={2} wrap="wrap">
      <ScheduleButton when={when} />
      <ContextButton context={context} />
      <Button label="Edit workflow" tooltip="Edit workflow" isIconOnly icon={<Icon icon={Pencil} />} href={viewRun.editHref} />
    </HStack>
  ) : (
    <HStack gap={2} wrap="wrap">
      <Button
        label="Cancel"
        variant="ghost"
        onClick={() => leaveTo(editing?.href ?? '#home')}
      />
      <ScheduleButton when={when} onChange={setWhen} />
      <ContextButton context={context} onChange={setContext} />
      <Button
        label={trial === 'done' ? 'Try again' : 'Try on last month'}
        icon={<Icon icon={Play} />}
        isIconOnly
        isDisabled={!allReady}
        tooltip={allReady ? `${trial === 'done' ? 'Try again' : 'Try on last month'}: runs every tile on ${TRIAL_MONTH} data, without sending anything` : 'Try on last month: finish the tiles first'}
        isLoading={trial === 'running'}
        onClick={() => {
          setTrial('running');
          window.setTimeout(() => setTrial('done'), 1400);
        }}
      />
      {isEditing ? (
        <Button
          label="Save changes"
          variant="primary"
          icon={<Icon icon={Save} />}
          // On a phone there are no tooltips, so the main Save shows its word.
          isIconOnly={!isPhone}
          isDisabled={!isDirty || !allReady}
          tooltip={!isDirty ? 'Save changes: nothing has changed yet' : !allReady ? 'Save changes: finish the tiles first' : 'Save changes'}
          onClick={() => {
            onTurnOn(finalName, toColumns(board, links, sections), {board, links, sections, context, when});
            toast({body: `Changes to ${finalName} are saved.`});
          }}
        />
      ) : (
        <Button
          label="Save"
          variant="primary"
          icon={<Icon icon={Save} />}
          isIconOnly={!isPhone}
          isDisabled={!allReady}
          tooltip={allReady ? 'Save: adds it to your library' : 'Save: finish the tiles first'}
          // A new workflow is saved once it knows when to run: without a schedule, Save asks first.
          onClick={() => (when && isScheduleComplete(when) ? saveNew(when) : setIsAskingSchedule(true))}
        />
      )}
    </HStack>
  );
  // On a phone the name and the buttons stack, so neither gets cut off.
  const header = (
    <LayoutHeader hasDivider padding={4}>
      {isPhone ? (
        <VStack gap={3}>
          {titleBlock}
          {actions}
        </VStack>
      ) : (
        <Toolbar label="Workflow" gap={3} startContent={titleBlock} endContent={actions} />
      )}
    </LayoutHeader>
  );

  const sectionItem = selectedSection ? library.find(w => w.key === selectedSection.key) : undefined;
  const panel = isRun ? (
    <RunTilePanel
      step={selected?.step ?? null}
      title={selected ? titleOf(selected.id) : ''}
      content={selectedId ? contentOf(selectedId) : undefined}
      run={selectedId ? viewRun?.tiles[selectedId] : undefined}
    />
  ) : selectedSection ? (
    <SectionPanel section={selectedSection} openHref={sectionItem?.href} onOpen={leaveTo} onRemove={() => removeSection(selectedSection.id)} />
  ) : (
    <StepPanel
      tileId={selectedId ?? ''}
      step={selected?.step ?? null}
      title={selected ? titleOf(selected.id) : ''}
      content={selectedId ? contentOf(selectedId) : undefined}
      stepTrial={selectedId ? stepTrials[selectedId] : undefined}
      sectionTitle={selected?.sectionId ? sections.find(x => x.id === selected.sectionId)?.title : undefined}
      run={selectedId ? editing?.runs?.[selectedId] : undefined}
      trial={selected && isTileTried(selected.id) ? trialFor(selected, board, links) : null}
      onOpenTrial={() => selected && openTrial(selected.id)}
      onChange={s => selected && update(selected.id, s)} onRemove={() => selected && remove(selected.id)} />
  );

  return (
    <>
      <Layout
        height="fill"
        header={header}
        content={
          <LayoutContent padding={0} isScrollable={false} label="Workflow board">
            <VStack height="100%">{canvas}</VStack>
          </LayoutContent>
        }
        end={
          // The side panel only opens for a selected tile, so the board gets the full width otherwise.
          isNarrow || (!selected && !selectedSection) ? undefined : (
            <>
              <ResizeHandle resizable={panelSize.props} isReversed hasDivider label="Drag to resize the panel" />
              <LayoutPanel padding={4} width={panelSize.size} label="Selected tile">
                {panel}
              </LayoutPanel>
            </>
          )
        }
      />
      {isAskingSchedule && (
        <ScheduleDialog name={finalName} initial={when ?? DEFAULT_SCHEDULE} onSave={saveNew} onClose={() => setIsAskingSchedule(false)} />
      )}
      <AlertDialog
        isOpen={leavingTo !== null}
        onOpenChange={open => !open && setLeavingTo(null)}
        title="Discard your changes?"
        description={editing ? `Your changes to ${editing.name} won’t be saved. The workflow stays as it was.` : 'This new workflow hasn’t been saved. It will be lost.'}
        actionLabel="Discard changes"
        cancelLabel="Keep editing"
        onAction={() => {
          const href = leavingTo;
          setLeavingTo(null);
          if (href) window.location.hash = href.slice(1);
        }}
      />
      {viewing && isTileTried(viewing.id) && (
        <TrialDialog title={titleOf(viewing.id)} step={viewing.step} trial={trialFor(viewing, board, links)} onClose={() => setViewingId(null)} />
      )}
      {isNarrow && (
        <Dialog isOpen={!!selected || !!selectedSection} onOpenChange={open => !open && setSelectedId(null)} variant="fullscreen" purpose="form" padding={0}>
          <Layout
            height="fill"
            header={<DialogHeader title={isRun ? 'How this tile did' : 'Set up tile'} onOpenChange={open => !open && setSelectedId(null)} />}
            content={<LayoutContent padding={4}>{panel}</LayoutContent>}
          />
        </Dialog>
      )}
    </>
  );
}
