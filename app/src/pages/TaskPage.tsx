import {useState} from 'react';
import {Button} from '@astryxdesign/core/Button';
import {IconButton} from '@astryxdesign/core/IconButton';
import {Icon} from '@astryxdesign/core/Icon';
import {Text} from '@astryxdesign/core/Text';
import {TextInput} from '@astryxdesign/core/TextInput';
import {Selector} from '@astryxdesign/core/Selector';
import {Dialog, DialogHeader} from '@astryxdesign/core/Dialog';
import {Layout, LayoutContent, LayoutFooter} from '@astryxdesign/core/Layout';
import {List, ListItem} from '@astryxdesign/core/List';
import {HStack, VStack} from '@astryxdesign/core/Stack';
import {EmptyState} from '@astryxdesign/core/EmptyState';
import {Banner} from '@astryxdesign/core/Banner';
import {Popover} from '@astryxdesign/core/Popover';
import {DEFAULT_SCHEDULE, NOT_SCHEDULED, RUNS_WHEN_STARTED, isoMinute, nextRunOf, scheduleText, type Schedule} from '../schedule';
import {DateInput} from '@astryxdesign/core/DateInput';
import {Tokenizer} from '@astryxdesign/core/Tokenizer';
import {useToast} from '@astryxdesign/core/Toast';
import {ArrowLeftRight, ArrowUpRight, CalendarCheck, CalendarClock, Inbox, ChevronRight, Database, FilePlus, History, Play, Plug, RotateCcw, Send, Upload, Workflow as WorkflowIcon, X} from 'lucide-react';
import {OverviewDetails, OverviewFrame, OverviewHeading, OverviewSection, overviewMarkdown} from '@workspace/astryx-workflows/components/WorkflowOverview';
import {StatusText, STATUSES} from '@workspace/astryx-workflows/components/StatusText';
import {tileText, type WorkflowTileContent} from '@workspace/astryx-workflows/components/WorkflowTile';
import {TASK_STATUS, hasRun, isOverdue, sendToChanged, taskDue, type WorkTask} from '../workTasks';
import {shortDate, shortDateTime} from '../dates';
import {InputPanel, SEND_SOURCE, ScheduleFields, blankInput, isScheduleComplete, inputContent, inputReady, type InputStep} from './WorkflowBuilder';
import {personName, sharedById, sharedFrom, sharedHref} from '../sharedData';

/** A workflow a task can run, with its input tiles, as the task page needs it. */
export type TaskWorkflow = {id: number; name: string; isDraft?: boolean; schedule: string; inputs: {id: string; content: WorkflowTileContent}[]; sendTo: string[]};

/** A workflow as tasks see it, read from its saved tiles: its inputs, and who its Handoffs send to. */
export function taskWorkflow(id: number, name: string, schedule: string, tiles: {id: string; content: WorkflowTileContent}[], isDraft?: boolean): TaskWorkflow {
  const sendTo = [...new Set(tiles.flatMap(t => (t.content.kind === 'output' ? t.content.sendTo : [])))];
  return {id, name, isDraft, schedule, inputs: tiles.filter(t => t.content.kind === 'input'), sendTo};
}

/** What a task stuck on someone else's data says: only that, never why. */
export const ERROR_FROM_PREVIOUS_OWNER = 'Error from previous owner';

/** Which icon a task's data shows, by where it comes from: the same three choices as an Input tile. */
const SOURCE_ICON = {upload: Upload, mcp: Plug, shared: Inbox, workflow: WorkflowIcon} as const;
/** A task's data in the words its Input tile would use: its Name and Data type. */
function describe(step: InputStep): {name: string; type: string} {
  const {details} = tileText(inputContent(step));
  return {name: details.find(x => x.label === 'Name')?.value ?? '', type: details.find(x => x.label === 'Data type')?.value ?? ''};
}

/** "Runs Dec 1, 08:00", "Finished Nov 9, 10:05": when the task runs, or when its run ended. */
export function taskWhen(t: WorkTask): string {
  if (!t.at) return '';
  const at = shortDateTime(t.at);
  return t.state === 'scheduled' ? `Runs ${at}` : t.state === 'done' ? `Finished ${at}` : t.state === 'needsApproval' ? `Notified ${at}` : t.state === 'upstreamFailed' ? `Waiting since ${at}` : `Failed ${at}`;
}

/**
 * One task: the workflow it runs (pick or change it until the task has run), its input data (import a file
 * for this task only, in place of an input's usual source) and who gets its output. Opens in the side panel
 * from Home, like every page there.
 */
export function TaskPage({task, workflows, runHref, onRename, onSetWorkflow, onImport, onExtraInputs, onChange, waitingOnThis = [], isInPanel, fullPageHref}: {
  task: WorkTask;
  workflows: TaskWorkflow[];
  /** The task's run on the board, when it has one. */
  runHref?: string;
  onRename: (title: string) => void;
  onSetWorkflow: (workflowId: number) => void;
  /** Data for one input, for this task only; null goes back to the input's usual source. */
  onImport: (inputId: string, data: InputStep | null) => void;
  /** The task's added data, beyond its workflow's inputs: the whole new list. */
  onExtraInputs: (data: InputStep[]) => void;
  /** Owner, due date, what it covers, and who it sends to for this task only. */
  onChange: (change: Partial<WorkTask>) => void;
  /** Other people's workflows waiting on this task's output, such as "WH H.’s Revenue variance check". */
  waitingOnThis?: string[];
  isInPanel?: boolean;
  fullPageHref?: string;
}) {
  const toast = useToast();
  // The Add data or Replace data dialog: which input it replaces (or 'new', or an added one by index) and the
  // data being picked, with the same choices as an Input tile on the board.
  const [editing, setEditing] = useState<{target: string; index?: number; step: InputStep} | null>(null);
  // A task made from shared data: that data is its first input, whatever workflow it runs.
  const shared = task.sharedDataId ? sharedById(task.sharedDataId) : undefined;
  const sharedRow = shared && (
    <ListItem
      key="shared"
      align="first-line"
      startContent={<Icon icon={Inbox} color="secondary" />}
      label={<Text weight="medium">{shared.name}</Text>}
      description={
        <StatusText
          status={shared.lastRun.result === 'ready' ? 'ready' : 'failed'}
          note={shared.lastRun.result === 'ready' ? `${sharedFrom(shared)}, shared ${shortDateTime(shared.lastRun.at)}` : `Please ask ${personName(shared.owner)} to check ${shared.workflow}.`}
        />
      }
      href={sharedHref(shared)}
      endContent={<Icon icon={ChevronRight} color="secondary" />}
    />
  );
  const workflow = workflows.find(w => w.id === task.workflowId) ?? null;
  const locked = hasRun(task);
  const extra = task.extraInputs ?? [];
  const importedCount = Object.keys(task.imports).length;
  const dataCount = importedCount + extra.length;
  const status = workflow?.isDraft && !locked ? 'draft' : TASK_STATUS[task.state];
  const when = taskWhen(task);
  const isDone = task.state === 'done';
  const due = taskDue(task);
  const overdue = isOverdue(task);
  const usual = workflow?.sendTo ?? [];
  const changed = sendToChanged(task);
  const removed = task.sendToRemoved ?? [];
  const added = (task.sendToAdded ?? []).filter(p => !usual.includes(p));
  const dueText = due ? `${shortDate(due)}${overdue ? ', overdue' : ''}` : 'Not set';
  const [isScheduling, setIsScheduling] = useState(false);
  const [scheduleDraft, setScheduleDraft] = useState<Schedule>(task.repeat ?? DEFAULT_SCHEDULE);
  const scheduleWords = task.repeat ? scheduleText(task.repeat) : NOT_SCHEDULED;
  const scheduleNote = task.state === 'scheduled' && task.at ? `Next run ${shortDateTime(task.at)}` : !locked ? RUNS_WHEN_STARTED : undefined;
  const details = [
    {label: 'Workflow', icon: WorkflowIcon, value: workflow?.name ?? 'Not picked yet', text: workflow?.name ?? 'Not picked yet'},
    {
      // When it runs and how it repeats: set here, on the task, never on its workflow.
      label: 'Schedule',
      icon: CalendarClock,
      value: (
        <VStack gap={1}>
          <Text>{scheduleWords}</Text>
          {scheduleNote && <Text type="supporting">{scheduleNote}</Text>}
          {!locked && (
            <Popover
              isOpen={isScheduling}
              onOpenChange={open => {
                if (open) setScheduleDraft(task.repeat ?? DEFAULT_SCHEDULE);
                setIsScheduling(open);
              }}
              placement="below"
              width={360}
              label="Schedule"
              content={
                <VStack gap={3}>
                  <Text type="label">When should this task run?</Text>
                  <ScheduleFields value={scheduleDraft} onChange={setScheduleDraft} />
                  <HStack gap={2} hAlign="end" wrap="wrap">
                    {task.repeat && (
                      <Button label="Don’t schedule" variant="ghost" size="sm" onClick={() => { onChange({repeat: undefined, state: 'notStarted', at: undefined}); setIsScheduling(false); }} />
                    )}
                    <Button label="Cancel" variant="ghost" size="sm" onClick={() => setIsScheduling(false)} />
                    <Button
                      label="Save"
                      variant="primary"
                      size="sm"
                      isDisabled={!isScheduleComplete(scheduleDraft)}
                      onClick={() => {
                        const next = nextRunOf(scheduleDraft);
                        onChange({repeat: scheduleDraft, state: 'scheduled', at: next ? isoMinute(next) : undefined});
                        setIsScheduling(false);
                      }}
                    />
                  </HStack>
                </VStack>
              }>
              <Button label={task.repeat ? 'Change schedule' : 'Set a schedule'} size="sm" isDisabled={!workflow} tooltip={!workflow ? 'Pick a workflow first' : undefined} />
            </Popover>
          )}
        </VStack>
      ),
      text: scheduleNote ? `${scheduleWords}. ${scheduleNote}` : scheduleWords,
    },
    {
      label: 'Due',
      icon: CalendarCheck,
      value: isDone ? dueText : (
        <VStack gap={0.5}>
          <DateInput label="Due" isLabelHidden width={200} value={due as Parameters<typeof DateInput>[0]['value']} onChange={v => onChange({due: v})} />
          {overdue && <StatusText status={{tone: 'error', label: 'Overdue'}} />}
        </VStack>
      ),
      text: dueText,
    },
    {
      // Follows its workflow's Output, with this task's own changes: who's left out, and who's added.
      label: 'Sends to',
      icon: Send,
      value: !workflow ? 'Pick a workflow first' : (
        <VStack gap={2}>
          {!usual.length && !added.length && <Text type="supporting">Its workflow sends to nobody yet.</Text>}
          {usual.map(p => {
            const isRemoved = removed.includes(p);
            return (
              <VStack key={p} gap={0}>
                <Text color={isRemoved ? 'secondary' : undefined}>{p}</Text>
                <HStack gap={1} vAlign="center" hAlign="between">
                  <Text type="supporting">{isRemoved ? 'Not sent for this task' : 'From the workflow'}</Text>
                  {!locked && (isRemoved ? (
                    <IconButton label={`Send to ${p} again`} tooltip="Send again" icon={<Icon icon={RotateCcw} />} variant="ghost" size="sm" onClick={() => onChange({sendToRemoved: removed.filter(x => x !== p)})} />
                  ) : (
                    <IconButton label={`Don’t send to ${p}`} tooltip="Don’t send for this task" icon={<Icon icon={X} />} variant="ghost" size="sm" onClick={() => onChange({sendToRemoved: [...removed, p]})} />
                  ))}
                </HStack>
              </VStack>
            );
          })}
          {added.map(p => (
            <VStack key={p} gap={0}>
              <Text>{p}</Text>
              <HStack gap={1} vAlign="center" hAlign="between">
                <Text type="supporting">Added for this task</Text>
                {!locked && <IconButton label={`Remove ${p}`} tooltip="Remove" icon={<Icon icon={X} />} variant="ghost" size="sm" onClick={() => onChange({sendToAdded: added.filter(x => x !== p)})} />}
              </HStack>
            </VStack>
          ))}
          {!locked && (
            <Tokenizer
              label="Add someone for this task"
              isLabelHidden
              placeholder="Add a name or email"
              searchSource={SEND_SOURCE}
              hasCreate
              debounceMs={0}
              value={[]}
              onChange={people => {
                const names = people.map(x => x.label);
                const back = names.filter(n => removed.includes(n));
                const fresh = names.filter(n => !usual.includes(n) && !added.includes(n));
                if (back.length) onChange({sendToRemoved: removed.filter(x => !back.includes(x))});
                if (fresh.length) onChange({sendToAdded: [...added, ...fresh]});
              }}
              width={200}
            />
          )}
          {!locked && changed && (
            <HStack>
              <Button label="Use usual recipients" variant="ghost" size="sm" onClick={() => onChange({sendToAdded: undefined, sendToRemoved: undefined})} />
            </HStack>
          )}
        </VStack>
      ),
      text: workflow ? [...usual.filter(p => !removed.includes(p)), ...added].join(', ') || 'Nobody yet' : 'Pick a workflow first',
    },
  ];
  const summary = (workflow
    ? `Runs ${workflow.name}${dataCount ? ' with data imported for this task' : ' on its usual data'}.`
    : 'Pick the workflow this task runs.') + (waitingOnThis.length ? ` ${waitingOnThis.join(' and ')} ${waitingOnThis.length > 1 ? 'are' : 'is'} waiting on this.` : '');
  return (
    <OverviewFrame crumbs={[{label: task.title}]} isInPanel={isInPanel} aside={<OverviewDetails items={details.map(({label, icon, value}) => ({label, icon, value}))} />}>
      <OverviewHeading
        status={status}
        note={when && task.state !== 'notStarted' ? when : `Added ${shortDateTime(task.createdAt)}`}
        name={task.title}
        share={fullPageHref ? {href: fullPageHref, markdown: overviewMarkdown({
          name: task.title,
          status: (typeof status === 'string' ? STATUSES[status].label : status),
          summary,
          details: details.map(d => ({label: d.label, value: d.text})),
          sections: [],
        })} : undefined}
        summary={summary}
        actions={
          <>
            {!locked && (
              <Button
                label="Run now"
                icon={<Icon icon={Play} />}
                isDisabled={!workflow || workflow.isDraft}
                tooltip={!workflow ? 'Run now: pick a workflow first' : workflow.isDraft ? 'Run now: its workflow is a draft' : undefined}
                onClick={() => toast({body: 'Preview only. Running a task comes with the real build.'})}
              />
            )}
            {task.ticketId !== undefined && <Button label="Open step page" icon={<Icon icon={ArrowUpRight} />} href={`#ticket-${task.ticketId}`} />}
            {runHref && <Button label="Open run" variant="ghost" icon={<Icon icon={History} />} href={runHref} />}
          </>
        }
      />

      {/* Stuck on someone else's data: it says only that, never why, and runs by itself once the data arrives. */}
      {task.state === 'upstreamFailed' && <Banner status="warning" title={ERROR_FROM_PREVIOUS_OWNER} collapsible={false} />}

      <OverviewSection title="Workflow" description={locked ? 'Locked: this task has run, and its runs, step pages and outputs belong to this workflow.' : 'The workflow this task runs. You can change it until the task runs.'}>
        <VStack gap={3}>
          {task.origin !== 'schedule' && !locked && <TextInput label="Task name" value={task.title} onChange={onRename} />}
          <Selector
            label="Workflow"
            placeholder="Pick a workflow"
            options={workflows.map(w => ({value: String(w.id), label: w.isDraft ? `${w.name} (draft)` : w.name}))}
            value={workflow ? String(workflow.id) : ''}
            isDisabled={locked}
            onChange={v => onSetWorkflow(Number(v))}
          />
        </VStack>
      </OverviewSection>

      <OverviewSection title="Input data" description="Each input uses its usual source. Replace one for this task only, or add more data for its AI steps to read, with the same choices as an Input tile. The workflow and its other tasks don’t change.">
        {workflow ? (
          <VStack gap={3}>
            <List hasDividers edge="bleed">
              {sharedRow}
              {workflow.inputs.map(input => {
                const {title, details: d} = tileText(input.content);
                const replaced = task.imports[input.id];
                return (
                  <ListItem
                    key={input.id}
                    align="first-line"
                    startContent={<Icon icon={replaced ? SOURCE_ICON[replaced.source ?? 'upload'] : Database} color="secondary" />}
                    label={<Text weight="medium">{replaced ? describe(replaced).name : title}</Text>}
                    description={
                      <Text type="supporting">
                        {replaced
                          ? `For this task only, in place of ${title}. Data type: ${describe(replaced).type}`
                          : `Usual source. ${d.map(x => `${x.label}: ${x.value}`).filter(x => !x.endsWith(title)).join('. ')}`}
                      </Text>
                    }
                    endContent={
                      locked ? undefined : (
                        <HStack gap={1}>
                          {replaced && <Button label="Use usual source" variant="ghost" size="sm" onClick={() => onImport(input.id, null)} />}
                          <Button label="Replace data" size="sm" icon={<Icon icon={ArrowLeftRight} />} onClick={() => setEditing({target: input.id, step: replaced ?? blankInput()})} />
                        </HStack>
                      )
                    }
                  />
                );
              })}
              {extra.map((step, i) => (
                <ListItem
                  key={`extra-${i}`}
                  align="first-line"
                  startContent={<Icon icon={SOURCE_ICON[step.source ?? 'upload']} color="secondary" />}
                  label={<Text weight="medium">{describe(step).name}</Text>}
                  description={<Text type="supporting">{`Added for this task. Its AI steps can read it. Data type: ${describe(step).type}`}</Text>}
                  endContent={
                    locked ? undefined : (
                      <HStack gap={1}>
                        <Button label="Remove" variant="ghost" size="sm" onClick={() => onExtraInputs(extra.filter((_, k) => k !== i))} />
                        <Button label="Change" size="sm" onClick={() => setEditing({target: 'new', index: i, step})} />
                      </HStack>
                    )
                  }
                />
              ))}
            </List>
            {!locked && (
              <HStack>
                <Button label="Add data" size="sm" icon={<Icon icon={FilePlus} />} onClick={() => setEditing({target: 'new', step: blankInput()})} />
              </HStack>
            )}
          </VStack>
        ) : (
          <VStack gap={3}>
            {sharedRow && <List hasDividers edge="bleed">{sharedRow}</List>}
            <EmptyState isCompact title="No workflow yet" description={shared ? 'Pick a workflow above to run on this data and see its other inputs.' : 'Pick a workflow above to see its inputs.'} />
          </VStack>
        )}
      </OverviewSection>

      {editing && (
        <Dialog isOpen onOpenChange={open => !open && setEditing(null)} width={520} purpose="form">
          <Layout
            height="auto"
            header={
              <DialogHeader
                title={editing.target === 'new' ? (editing.index === undefined ? 'Add data for this task' : 'Change data for this task') : `Replace ${tileText(workflow?.inputs.find(x => x.id === editing.target)?.content ?? inputContent(editing.step)).title} for this task`}
                subtitle="The same choices as an Input tile. Only this task uses it; the workflow and its other tasks don’t change."
                onOpenChange={open => !open && setEditing(null)}
              />
            }
            content={<LayoutContent padding={4}><InputPanel step={editing.step} onChange={step => setEditing({...editing, step})} /></LayoutContent>}
            footer={
              <LayoutFooter padding={4}>
                <HStack gap={2} hAlign="end">
                  <Button label="Cancel" variant="ghost" onClick={() => setEditing(null)} />
                  <Button
                    label={editing.target === 'new' && editing.index === undefined ? 'Add' : 'Use for this task'}
                    variant="primary"
                    isDisabled={!inputReady(editing.step)}
                    onClick={() => {
                      const {target, index, step} = editing;
                      if (target !== 'new') onImport(target, step);
                      else if (index === undefined) onExtraInputs([...extra, step]);
                      else onExtraInputs(extra.map((x, k) => (k === index ? step : x)));
                      setEditing(null);
                      toast({body: `${describe(step).name} is this task’s data.`});
                    }}
                  />
                </HStack>
              </LayoutFooter>
            }
          />
        </Dialog>
      )}


    </OverviewFrame>
  );
}
