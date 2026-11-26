import {useState} from 'react';
import {Button} from '@astryxdesign/core/Button';
import {Icon} from '@astryxdesign/core/Icon';
import {Text} from '@astryxdesign/core/Text';
import {TextInput} from '@astryxdesign/core/TextInput';
import {Selector} from '@astryxdesign/core/Selector';
import {FileInput} from '@astryxdesign/core/FileInput';
import {List, ListItem} from '@astryxdesign/core/List';
import {HStack, VStack} from '@astryxdesign/core/Stack';
import {EmptyState} from '@astryxdesign/core/EmptyState';
import {DateInput} from '@astryxdesign/core/DateInput';
import {Tokenizer} from '@astryxdesign/core/Tokenizer';
import {useToast} from '@astryxdesign/core/Toast';
import {ArrowUpRight, CalendarCheck, CalendarRange, ChevronRight, CircleArrowRight, Database, FilePlus, History, Paperclip, Play, Send, Upload, User} from 'lucide-react';
import {OverviewDetails, OverviewFrame, OverviewHeading, OverviewSection, overviewMarkdown} from '@workspace/astryx-workflows/components/WorkflowOverview';
import {StatusText, STATUSES, type StatusKey} from '@workspace/astryx-workflows/components/StatusText';
import {tileText, type WorkflowTileContent} from '@workspace/astryx-workflows/components/WorkflowTile';
import {TASK_STATUS, hasRun, isOverdue, sendToChanged, taskCovers, taskDue, taskOwner, taskSendTo, type WorkTask} from '../workTasks';
import {shortDate, shortDateTime} from '../dates';
import {PEOPLE} from '../workflow';
import {SEND_SOURCE} from './WorkflowBuilder';

/** A workflow a task can run, with its input tiles, as the task page needs it. */
export type TaskWorkflow = {id: number; name: string; isDraft?: boolean; schedule: string; inputs: {id: string; content: WorkflowTileContent}[]; sendTo: string[]};

/** A workflow as tasks see it, read from its saved tiles: its inputs, and who its Handoffs send to. */
export function taskWorkflow(id: number, name: string, schedule: string, tiles: {id: string; content: WorkflowTileContent}[], isDraft?: boolean): TaskWorkflow {
  const sendTo = [...new Set(tiles.flatMap(t => (t.content.kind === 'output' ? t.content.sendTo : [])))];
  return {id, name, isDraft, schedule, inputs: tiles.filter(t => t.content.kind === 'input'), sendTo};
}

/** A task, shared data or someone else's workflow linked to this task, with its status. href opens it. */
export type TaskLink = {key: string; title: string; kind: 'task' | 'shared' | 'colleague'; note: string; status: StatusKey | {tone: 'success' | 'info' | 'warning' | 'error' | 'neutral'; label: string}; href?: string};

/** "Runs Dec 1, 08:00", "Finished Nov 9, 10:05": when the task runs, or when its run ended. */
export function taskWhen(t: WorkTask): string {
  if (!t.at) return '';
  const at = shortDateTime(t.at);
  return t.state === 'scheduled' ? `Runs ${at}` : t.state === 'done' ? `Finished ${at}` : t.state === 'needsApproval' ? `Notified ${at}` : `Failed ${at}`;
}

/**
 * One task: the workflow it runs (pick or change it until the task has run), its input data (import a file
 * for this task only, in place of an input's usual source), and the tasks linked to it upstream and
 * downstream, each with its status. Opens in the side panel from Home, like every page there.
 */
/** What the task waits on next, in a few words. */
function nextStep(t: WorkTask, workflow: TaskWorkflow | null, upstream: TaskLink[]): string {
  if (!workflow) return 'Pick a workflow';
  if (workflow.isDraft && !hasRun(t)) return 'Turn on its workflow';
  if (t.state === 'scheduled') return t.at ? `Runs ${shortDateTime(t.at)}` : 'Its next run';
  if (t.state === 'notStarted') return 'Run it when its data is ready';
  if (t.state === 'needsApproval') return 'Approval on its step page';
  if (t.state === 'failed') return 'Fix the failed step on its step page';
  if (t.state === 'upstreamFailed') {
    const broken = upstream.find(u => u.status === 'failed');
    return broken ? `Waiting on ${broken.title} to run again` : 'Waiting on its upstream data';
  }
  return 'Nothing, it’s done';
}

export function TaskPage({task, workflows, upstream, downstream, runHref, onRename, onSetWorkflow, onImport, onExtraFiles, onChange, isInPanel, fullPageHref}: {
  task: WorkTask;
  workflows: TaskWorkflow[];
  upstream: TaskLink[];
  downstream: TaskLink[];
  /** The task's run on the board, when it has one. */
  runHref?: string;
  onRename: (title: string) => void;
  onSetWorkflow: (workflowId: number) => void;
  /** A file for one input, for this task only; null goes back to the input's usual source. */
  onImport: (inputId: string, fileName: string | null) => void;
  /** The task's added files, beyond its workflow's inputs: the whole new list. */
  onExtraFiles: (fileNames: string[]) => void;
  /** Owner, due date, what it covers, and who it sends to for this task only. */
  onChange: (change: Partial<WorkTask>) => void;
  isInPanel?: boolean;
  fullPageHref?: string;
}) {
  const toast = useToast();
  const [picking, setPicking] = useState<string | null>(null);
  const workflow = workflows.find(w => w.id === task.workflowId) ?? null;
  const locked = hasRun(task);
  const extra = task.extraFiles ?? [];
  const importedCount = Object.keys(task.imports).length;
  const dataCount = importedCount + extra.length;
  const status = workflow?.isDraft && !locked ? 'draft' : TASK_STATUS[task.state];
  const when = taskWhen(task);
  const isDone = task.state === 'done';
  const covers = taskCovers(task);
  const due = taskDue(task);
  const overdue = isOverdue(task);
  const usual = workflow?.sendTo ?? [];
  const sendTo = taskSendTo(task, usual);
  const changed = sendToChanged(task);
  const removed = task.sendToRemoved ?? [];
  const added = (task.sendToAdded ?? []).filter(p => !usual.includes(p));
  const sendToText = !workflow ? 'Pick a workflow first' : sendTo.length ? sendTo.join(', ') : 'Nobody yet';
  const details = [
    {label: 'Covers', icon: CalendarRange, value: covers ?? 'Not set', text: covers ?? 'Not set'},
    {label: 'Owner', icon: User, value: taskOwner(task), text: taskOwner(task)},
    {label: 'Due', icon: CalendarCheck, value: due ? `${shortDate(due)}${overdue ? ', overdue' : ''}` : 'Not set', text: due ? `${shortDate(due)}${overdue ? ', overdue' : ''}` : 'Not set'},
    {label: 'Next', icon: CircleArrowRight, value: nextStep(task, workflow, upstream), text: nextStep(task, workflow, upstream)},
    {
      label: 'Sends to',
      icon: Send,
      value: changed && workflow ? <VStack gap={0}><Text>{sendToText}</Text><Text type="supporting">Changed for this task</Text></VStack> : sendToText,
      text: `${sendToText}${changed && workflow ? ' (changed for this task)' : ''}`,
    },
  ];
  const summary = workflow
    ? `Runs ${workflow.name}${dataCount ? ' with data imported for this task' : ' on its usual data'}.`
    : 'Pick the workflow this task runs.';
  const links = (rows: TaskLink[], empty: string) =>
    rows.length ? (
      <List hasDividers edge="bleed">
        {rows.map(r => (
          <ListItem
            key={r.key}
            label={<Text weight="medium">{r.title}</Text>}
            description={<StatusText status={r.status} note={r.note} />}
            href={r.href}
            endContent={r.href ? <Icon icon={ChevronRight} color="secondary" /> : undefined}
          />
        ))}
      </List>
    ) : (
      <Text type="supporting">{empty}</Text>
    );

  return (
    <OverviewFrame crumbs={[{label: task.title}]} isInPanel={isInPanel} aside={<OverviewDetails items={details.map(({label, icon, value}) => ({label, icon, value}))} />}>
      <OverviewHeading
        status={status}
        note={when && task.state !== 'notStarted' ? when : `Added ${shortDateTime(task.createdAt)}`}
        name={task.title}
        nameHref={isInPanel ? fullPageHref : undefined}
        share={fullPageHref ? {href: fullPageHref, markdown: overviewMarkdown({
          name: task.title,
          status: (typeof status === 'string' ? STATUSES[status].label : status),
          summary,
          details: [{label: 'Workflow', value: workflow?.name ?? 'Not picked yet'}, ...details.map(d => ({label: d.label, value: d.text}))],
          sections: [
            {title: 'Upstream', body: upstream.map(u => `- ${u.title}: ${typeof u.status === 'string' ? STATUSES[u.status].label : u.status.label}`).join('\n') || 'None'},
            {title: 'Downstream', body: downstream.map(u => `- ${u.title}: ${typeof u.status === 'string' ? STATUSES[u.status].label : u.status.label}`).join('\n') || 'None'},
          ],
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

      <OverviewSection title="Task" description={locked ? 'Its workflow is locked: this task has run, and its runs, step pages and outputs belong to it.' : 'What it covers, who owns it, when it’s due, and the workflow it runs. You can change the workflow until it runs.'}>
        <VStack gap={3}>
          {task.origin === 'manual' && !locked && <TextInput label="Task name" value={task.title} onChange={onRename} />}
          {!locked && (
            <TextInput label="Covers" description="The data period, such as November 2026." value={task.covers ?? ''} onChange={v => onChange({covers: v || undefined})} />
          )}
          <HStack gap={3} wrap="wrap">
            <Selector label="Owner" options={[...PEOPLE]} value={taskOwner(task)} isDisabled={isDone} onChange={owner => onChange({owner})} width={260} />
            <DateInput
              label="Due"
              description={task.due ? 'Set for this task.' : due ? 'Two business days after it runs.' : undefined}
              value={due as Parameters<typeof DateInput>[0]["value"]}
              isDisabled={isDone}
              onChange={v => onChange({due: v})}
            />
          </HStack>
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

      <OverviewSection title="Input data" description="Each input uses its usual source. Import a file to replace one for this task only, or add more files for its AI steps to read. The workflow and its other tasks don’t change.">
        {workflow ? (
          <VStack gap={3}>
          <List hasDividers edge="bleed">
            {workflow.inputs.map(input => {
              const {title, details: d} = tileText(input.content);
              const imported = task.imports[input.id];
              return (
                <ListItem
                  key={input.id}
                  align="first-line"
                  startContent={<Icon icon={imported ? Upload : Database} color="secondary" />}
                  label={<Text weight="medium">{imported ?? title}</Text>}
                  description={
                    <Text type="supporting">
                      {imported ? `Imported for this task, in place of ${title}` : `Usual source. ${d.map(x => `${x.label}: ${x.value}`).filter(x => !x.endsWith(title)).join('. ')}`}
                    </Text>
                  }
                  endContent={
                    locked ? undefined : picking === input.id ? (
                      <FileInput
                        label={`Import data for ${title}`}
                        isLabelHidden
                        accept=".xlsx,.xls,.csv"
                        width={220}
                        value={null}
                        onChange={files => {
                          const f = Array.isArray(files) ? files[0] : files;
                          if (f) {
                            onImport(input.id, f.name);
                            setPicking(null);
                            toast({body: `${f.name} is this task’s data for ${title}.`});
                          }
                        }}
                      />
                    ) : (
                      <HStack gap={1}>
                        {imported && <Button label="Use usual source" variant="ghost" size="sm" onClick={() => onImport(input.id, null)} />}
                        <Button label="Import data" size="sm" icon={<Icon icon={Upload} />} onClick={() => setPicking(input.id)} />
                      </HStack>
                    )
                  }
                />
              );
            })}
            {extra.map(name => (
              <ListItem
                key={`extra-${name}`}
                align="first-line"
                startContent={<Icon icon={Paperclip} color="secondary" />}
                label={<Text weight="medium">{name}</Text>}
                description={<Text type="supporting">Added for this task. Its AI steps can read it.</Text>}
                endContent={locked ? undefined : <Button label="Remove" variant="ghost" size="sm" onClick={() => onExtraFiles(extra.filter(x => x !== name))} />}
              />
            ))}
          </List>
          {!locked && (picking === 'extra' ? (
            <FileInput
              label="Add files for this task"
              isLabelHidden
              isMultiple
              accept=".xlsx,.xls,.csv,.pdf,.docx,.txt"
              value={[]}
              onChange={files => {
                const names = (Array.isArray(files) ? files : files ? [files] : []).map(f => f.name).filter(n => !extra.includes(n));
                if (names.length) {
                  onExtraFiles([...extra, ...names]);
                  setPicking(null);
                  toast({body: names.length === 1 ? `${names[0]} is added to this task.` : `${names.length} files are added to this task.`});
                }
              }}
            />
          ) : (
            <HStack>
              <Button label="Add file" size="sm" icon={<Icon icon={FilePlus} />} onClick={() => setPicking('extra')} />
            </HStack>
          ))}
          </VStack>
        ) : (
          <EmptyState isCompact title="No workflow yet" description="Pick a workflow above to see its inputs." />
        )}
      </OverviewSection>

      <OverviewSection title="Sends to" description="Follows its workflow’s Handoff, so a change there reaches this task too. Change who gets this task’s output here; the workflow and its other tasks don’t change.">
        {workflow ? (
          <VStack gap={3}>
            {usual.length || added.length ? (
              <List hasDividers edge="bleed">
                {usual.map(p => {
                  const isRemoved = removed.includes(p);
                  return (
                    <ListItem
                      key={p}
                      startContent={<Icon icon={User} color="secondary" />}
                      label={<Text weight="medium" color={isRemoved ? 'secondary' : undefined}>{p}</Text>}
                      description={<Text type="supporting">{isRemoved ? 'From the workflow. Not sent for this task' : 'From the workflow'}</Text>}
                      endContent={locked ? undefined : isRemoved ? (
                        <Button label="Send again" variant="ghost" size="sm" onClick={() => onChange({sendToRemoved: removed.filter(x => x !== p)})} />
                      ) : (
                        <Button label="Don’t send" variant="ghost" size="sm" onClick={() => onChange({sendToRemoved: [...removed, p]})} />
                      )}
                    />
                  );
                })}
                {added.map(p => (
                  <ListItem
                    key={p}
                    startContent={<Icon icon={User} color="secondary" />}
                    label={<Text weight="medium">{p}</Text>}
                    description={<Text type="supporting">Added for this task</Text>}
                    endContent={locked ? undefined : <Button label="Remove" variant="ghost" size="sm" onClick={() => onChange({sendToAdded: added.filter(x => x !== p)})} />}
                  />
                ))}
              </List>
            ) : (
              <Text type="supporting">Its workflow sends to nobody yet.</Text>
            )}
            {!locked && (
              <HStack gap={2} vAlign="end" wrap="wrap">
                <Tokenizer
                  label="Add someone for this task"
                  description="Type a person’s name or email, then press Enter."
                  placeholder="Name or email"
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
                  width={360}
                />
                {changed && <Button label="Use usual recipients" variant="ghost" onClick={() => onChange({sendToAdded: undefined, sendToRemoved: undefined})} />}
              </HStack>
            )}
          </VStack>
        ) : (
          <EmptyState isCompact title="No workflow yet" description="Pick a workflow above to see who gets this task’s output." />
        )}
      </OverviewSection>

      <OverviewSection title="Linked tasks" description="Upstream: what this task’s data comes from. Downstream: what uses this task’s output. Each shows its own status.">
        <VStack gap={4}>
          <VStack gap={1.5}>
            <Text type="label">Upstream</Text>
            {links(upstream, workflow ? 'Nothing feeds this task. Its data comes straight from its sources.' : 'Pick a workflow to see what feeds this task.')}
          </VStack>
          <VStack gap={1.5}>
            <Text type="label">Downstream</Text>
            {links(downstream, 'Nothing uses this task’s output yet.')}
          </VStack>
        </VStack>
      </OverviewSection>
    </OverviewFrame>
  );
}
