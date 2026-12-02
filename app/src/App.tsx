import {STATUSES} from '@workspace/astryx-workflows/components/StatusText';
import {useEffect, useState, type ComponentProps, type ReactElement} from 'react';
import {AppShell} from '@astryxdesign/core/AppShell';
import {SideNav, SideNavHeading, SideNavItem, SideNavSection} from '@astryxdesign/core/SideNav';
import {NavIcon} from '@astryxdesign/core/NavIcon';
import {Icon} from '@astryxdesign/core/Icon';
import {IconButton} from '@astryxdesign/core/IconButton';
import {Text} from '@astryxdesign/core/Text';
import {
  Check, Home as HomeIcon, Plus, RotateCcw, UserCircle, Workflow,
} from 'lucide-react';
import {TICKETS} from './data';
import {TASK_LIST, taskOwner, upstreamTask, type WorkTask} from './workTasks';
import {TaskPage, taskWorkflow, type TaskWorkflow} from './pages/TaskPage';
import {attentionCount, boardItems, ticketRun, type BoardWorkflow, type TileRun} from './tasks';
import {SEED_HANDOFFS, type Handoff} from './handoffs';
import {SHARED_DATA, sharedById, type SharedData} from './sharedData';
import {SharedDataPage} from './pages/SharedDataPage';
import type {WorkflowBoardItem} from '@workspace/astryx-workflows/components/WorkflowBoard';
import {longDate, shortDate, shortDateTime} from './dates';
import {RUN_DETAILS, failureKind, runHref, firstFailedTile, ranBetween, type TileRunDetail} from './runs';
import {HomePage} from './pages/HomePage';
import {HomePanel} from './pages/HomePanel';
import {TicketPage} from './pages/TicketPage';
import {ChatPage} from './pages/ChatPage';
import {CHATS} from './chats';
import {BuiltWorkflowPage, LiveWorkflowPage} from './pages/WorkflowPages';
import {NOT_SCHEDULED, NOW, isoMinute, nextRunText, scheduleText, timing} from './schedule';
import {WorkflowsPage, type WorkflowListRow} from './pages/WorkflowsPage';
import {PREFILLED_WORKFLOWS, PROFILES, YOU, ownerOf, samePerson, type BuiltStage, type BuiltWorkflow, type Workflow as WorkflowData} from './workflow';
import {useToast} from '@astryxdesign/core/Toast';
import {loadState, saveState, clearState} from './saved';
import {AlertDialog} from '@astryxdesign/core/AlertDialog';
import {DropdownMenu} from '@astryxdesign/core/DropdownMenu';
import {personName} from './sharedData';
import {WorkflowBuilderPage, boardFromWorkflow, sharedInputsOf, toColumns, type LibraryItem, type SavedBoard} from './pages/WorkflowBuilder';

function useHashRoute(): string {
  const read = () => window.location.hash.slice(1) || 'home';
  const [route, setRoute] = useState(read);
  useEffect(() => {
    const onChange = () => setRoute(read());
    window.addEventListener('hashchange', onChange);
    return () => window.removeEventListener('hashchange', onChange);
  }, []);
  return route;
}

/** The tile a run opens on: the red tile where it first broke, or else the step waiting for approval. */
function firstRunTile(tiles: Record<string, TileRunDetail>): string | undefined {
  return firstFailedTile(tiles) ?? Object.entries(tiles).find(([, t]) => t.status === 'review')?.[0];
}

export default function App() {
  // A route can carry ?tile=<id>, which opens the board with that tile selected.
  const [hashRoute, hashQuery = ''] = useHashRoute().split('?');
  // There is no full workflow page: #workflow-N opens the Workflows page with that workflow slid out, so every
  // link to a workflow (breadcrumbs, step pages, Save, Copy link) still lands on it.
  const oldWorkflowId = hashRoute.match(/^workflow-(\d+)$/)?.[1];
  const route = oldWorkflowId ? 'workflows' : hashRoute;
  const query = oldWorkflowId ? `panel=workflow-${oldWorkflowId}` : hashQuery;
  useEffect(() => {
    if (oldWorkflowId) window.history.replaceState(null, '', `#workflows?panel=workflow-${oldWorkflowId}`);
  }, [oldWorkflowId]);
  const selectTile = new URLSearchParams(query).get('tile') ?? undefined;
  // #home?panel=<page> opens that page in the side panel over Home, such as #home?panel=workflow-1; the
  // Workflows page does the same for its workflows (#workflows?panel=workflow-1).
  const panelRoute = route === 'home' || route === 'workflows' ? new URLSearchParams(query).get('panel') : null;
  // #workflow-new?data=<id> starts a new workflow with data someone shared as its first input.
  const startData = new URLSearchParams(query).get('data') ?? undefined;
  const openChat = CHATS.find(c => route === `chat-${c.id}`) ?? null;
  // What this browser saved last (src/saved.ts), read once: a reload keeps the person's workflows, tasks and approvals.
  const [stored] = useState(loadState);
  // Tasks: each one run of a workflow on its own data. Home's board shows these.
  const [tasks, setTasks] = useState<WorkTask[]>(stored?.tasks ?? TASK_LIST);
  const updateTask = (id: string, change: Partial<WorkTask>) => setTasks(prev => prev.map(t => (t.id === id ? {...t, ...change} : t)));
  // Tickets the person approved here. A ticket's condition is read from the ticket plus this.
  const [approved, setApproved] = useState<number[]>(stored?.approved ?? []);
  const [handoffs] = useState<Handoff[]>(SEED_HANDOFFS);
  // Workflows that come with the prototype, each stored as a board like a built one: its page and its Edit
  // board both read that board. Any of them can be deleted.
  const examplePrefilled = () => PREFILLED_WORKFLOWS.map(w => ({workflow: w, name: w.name, saved: boardFromWorkflow(w)}));
  const [prefilled, setPrefilled] = useState(() =>
    stored
      ? stored.prefilled.flatMap(s => {
          const w = PREFILLED_WORKFLOWS.find(x => x.id === s.id);
          return w ? [{workflow: w, name: s.name, saved: s.saved}] : [];
        })
      : examplePrefilled(),
  );
  // Workflows saved from the board.
  const [built, setBuilt] = useState<BuiltWorkflow[]>(stored?.built ?? []);
  // Every change is kept in this browser right away.
  useEffect(() => {
    saveState({tasks, approved, prefilled: prefilled.map(p => ({id: p.workflow.id, name: p.name, saved: p.saved})), built});
  }, [tasks, approved, prefilled, built]);
  const [isResetting, setIsResetting] = useState(false);
  // Who is using the app: you, or another profile (YF C.) who only sees what waits for their approval.
  const [profile, setProfile] = useState(() => {
    try {
      const v = window.localStorage.getItem('workspace-profile');
      return v && PROFILES.includes(v) ? v : PROFILES[0];
    } catch {
      return PROFILES[0];
    }
  });
  const switchProfile = (p: string) => {
    setProfile(p);
    try {
      window.localStorage.setItem('workspace-profile', p);
    } catch {
      // Storage blocked: the switch lasts until a reload.
    }
    window.location.hash = 'home';
  };
  const isYou = profile === PROFILES[0];
  /** Back to the example data: drops everything this browser saved. */
  const resetData = () => {
    clearState();
    setTasks(TASK_LIST);
    setApproved([]);
    setPrefilled(examplePrefilled());
    setBuilt([]);
    window.location.hash = 'home';
    toast({body: 'Back to the example data.'});
  };
  const toast = useToast();
  const editId = Number(route.match(/^workflow-edit-(\d+)$/)?.[1] ?? NaN);
  /**
   * A prefilled workflow's schedule as last saved from its board. A draft keeps its schedule but has no next
   * run until it's turned on.
   */
  const scheduleOf = (p: {workflow: {id: number}} | {id: number}) => nextRunOfWorkflow('workflow' in p ? p.workflow.id : p.id);
  /**
   * A workflow's next run, from its tasks: workflows have no schedule of their own, so this is the earliest
   * scheduled task that runs it, with that task's schedule in words. Without one it says Not scheduled.
   */
  const nextRunOfWorkflow = (id: number) => {
    const next = tasks.filter(t => t.workflowId === id && t.state === 'scheduled' && t.at).sort((a, b) => a.at!.localeCompare(b.at!))[0];
    return next
      ? {schedule: next.repeat ? scheduleText(next.repeat) : 'Runs once', nextRun: nextRunText(new Date(next.at!)), nextRunAt: next.at!}
      : {schedule: NOT_SCHEDULED, nextRun: NOT_SCHEDULED, nextRunAt: ''};
  };
  const editingPrefilled = prefilled.find(p => p.workflow.id === editId) ?? null;
  const editingBuilt = built.find(w => w.id === editId) ?? null;
  // #workflow-N-run-K: run K (0 is the newest) of a prefilled workflow, shown on its board.
  const runMatch = route.match(/^workflow-(\d+)-run-(\d+)$/);
  const runOf = runMatch ? prefilled.find(p => p.workflow.id === Number(runMatch[1])) ?? null : null;
  const runIndex = runMatch ? Number(runMatch[2]) : -1;
  const runData = runOf?.workflow.runs[runIndex];
  const runTiles = runOf && runData ? RUN_DETAILS[runOf.workflow.id]?.[runData.period] : undefined;

  const turnOn = (name: string, columns: BuiltStage[][], saved: SavedBoard) => {
    if (editingPrefilled) {
      setPrefilled(prev => prev.map(p => (p === editingPrefilled ? {...p, name, saved} : p)));
      window.location.hash = `workflow-${editingPrefilled.workflow.id}`;
      return;
    }
    if (editingBuilt) {
      setBuilt(prev => prev.map(w => (w.id === editingBuilt.id ? {...w, name, columns, saved, ...timing(saved.when)} : w)));
      window.location.hash = `workflow-${editingBuilt.id}`;
      return;
    }
    const id = Math.max(...PREFILLED_WORKFLOWS.map(w => w.id), ...built.map(w => w.id)) + 1;
    const createdOn = longDate(NOW);
    const made = timing(saved.when);
    setBuilt(prev => [...prev, {id, owner: profile, name, columns, saved, ...made, createdOn, createdAt: isoMinute(NOW)}]);
    // Its schedule makes its first task; without a schedule it gets one to start by hand.
    // Its first task, not scheduled yet: set when it runs, and how it repeats, on that task.
    setTasks(prev => [...prev, {id: `w${id}-first`, title: name, workflowId: id, origin: 'manual', state: 'notStarted', imports: {}, feeds: [], createdAt: isoMinute(NOW)}]);
    window.location.hash = `workflow-${id}`;
  };
  const deleteBuilt = (w: BuiltWorkflow) => {
    setBuilt(prev => prev.filter(x => x.id !== w.id));
    setTasks(prev => prev.filter(t => t.workflowId !== w.id));
    window.location.hash = route === 'workflows' ? 'workflows' : 'home';
    toast({body: `${w.name} is deleted.`});
  };
  const deletePrefilled = (p: (typeof prefilled)[number]) => {
    setPrefilled(prev => prev.filter(x => x !== p));
    setTasks(prev => prev.filter(t => t.workflowId !== p.workflow.id));
    window.location.hash = route === 'workflows' ? 'workflows' : 'home';
    toast({body: `${p.name} is deleted.`});
  };

  // A prefilled workflow's tiles that have a ticket: each step with one, and the Handoff after a last step with one.
  const runsFor = (w: WorkflowData): Record<string, TileRun> => {
    const lastStep = w.steps[w.steps.length - 1];
    return Object.fromEntries([
      ...w.steps.flatMap(st => (st.ticketId ? [[st.id, ticketRun(st.ticketId, approved)]] : [])),
      ...(lastStep.ticketId ? [['out', ticketRun(lastStep.ticketId, approved)]] : []),
    ]);
  };

  // Saved workflows, as the board's Library lists them: Monthly sales close first, then the ones built here.
  /** Whether a workflow belongs to the profile in use: each profile sees and edits only its own. */
  const isMine = (w: {owner?: string}) => samePerson(ownerOf(w), profile);
  const library: LibraryItem[] = [
    ...prefilled.filter(p => isMine(p.workflow)).map(p => ({key: `workflow-${p.workflow.id}`, name: p.name, href: `#workflow-edit-${p.workflow.id}`, saved: p.saved, isCurrent: editId === p.workflow.id})),
    ...built.filter(isMine).map(w => ({key: `workflow-${w.id}`, name: w.name, href: `#workflow-edit-${w.id}`, saved: w.saved as SavedBoard, isCurrent: route === `workflow-edit-${w.id}`})),
  ];

  // Each ticket's code as its workflow's saved board has it, so an edit on the board shows on the ticket too.
  const ticketCode = new Map(
    prefilled.flatMap(p =>
      p.workflow.steps.flatMap(st => {
        const node = p.saved.board.find(n => n.id === st.id);
        return st.ticketId !== undefined && node?.step.kind === 'instructions' && node.step.python ? [[st.ticketId, node.step.python] as const] : [];
      }),
    ),
  );

  /** A workflow's Output tile as last saved: its name, format, approver and who it sends to. */
  const outputOf = (saved: SavedBoard) => {
    const out = saved.board.find(n => n.step.kind === 'output');
    return out?.step.kind === 'output' ? out.step : undefined;
  };
  /** Who approves a workflow's output, from its saved Output tile; undefined when it goes out without approval. */
  const approverOf = (saved: SavedBoard) => {
    const out = outputOf(saved);
    return out?.needsOk ? out.approver.trim() || undefined : undefined;
  };
  /** Who owns the other person's workflow this one reads an output of, for "Missing input from …". */
  const upstreamOwnerOf = (w: WorkflowData) => {
    const u = w.steps.flatMap(st => st.inputs).filter(i => i.status === 'handoff').map(i => PREFILLED_WORKFLOWS.find(x => x.name === i.source)).find(x => x && ownerOf(x) !== ownerOf(w));
    return u ? personName(ownerOf(u)).replace(' (you)', '') : undefined;
  };
  // Home's board: every task, with each workflow's name, schedule, the shared data it reads and its approver.
  const boardWorkflows: BoardWorkflow[] = [
    ...prefilled.map(p => ({id: p.workflow.id, name: p.name, schedule: scheduleOf(p).schedule, isDraft: p.workflow.isDraft, sharedInputs: sharedInputsOf(p.saved), approver: approverOf(p.saved), upstreamOwner: upstreamOwnerOf(p.workflow)})),
    ...built.map(w => ({id: w.id, name: w.name, schedule: scheduleOf(w).schedule, sharedInputs: sharedInputsOf(w.saved as SavedBoard), approver: approverOf(w.saved as SavedBoard)})),
  ];
  /** Every workflow's saved board, by id. */
  const savedOf = (id: number | null) => prefilled.find(p => p.workflow.id === id)?.saved ?? (built.find(w => w.id === id)?.saved as SavedBoard | undefined);
  /**
   * An output this profile received: a task of one of your workflows whose step was approved (or that finished)
   * and whose Output sends to this profile. It arrives as data shared with them, from you.
   */
  const received = tasks.flatMap(t => {
    if (samePerson(taskOwner(t), profile)) return [];
    const saved = savedOf(t.workflowId);
    const out = saved && outputOf(saved);
    const ticket = t.ticketId !== undefined ? TICKETS[t.ticketId] : undefined;
    const isSent = t.state === 'done' || (t.ticketId !== undefined && approved.includes(t.ticketId));
    if (!out || !ticket || !isSent || !out.sendTo.some(p => samePerson(p, profile))) return [];
    const sentAt = approved.includes(t.ticketId!) ? isoMinute(NOW) : t.at ?? isoMinute(NOW);
    const sheet = ticket.sheets[ticket.outputs[0]?.sheet ?? ''];
    const data: SharedData = {
      id: `recv-${t.id}`, name: out.name, workflow: boardWorkflows.find(w => w.id === t.workflowId)?.name ?? '', owner: personName(taskOwner(t)).replace(' (you)', ''), format: out.format,
      runs: [{started: ticket.finishedAt ?? sentAt, finished: sentAt, result: 'ready'}], lastRun: {result: 'ready', at: sentAt},
      description: `${ticket.outputs[0]?.name ?? out.name} from ${YOU}’s ${t.title}, sent once it was approved.`,
      updates: boardWorkflows.find(w => w.id === t.workflowId)?.schedule ?? '',
      preview: {asOf: sentAt, columns: sheet?.columns ?? [], rows: sheet?.rows ?? []},
    };
    return [data];
  });
  /** Whether a task that reads someone else's output still waits for their run of the same period. */
  const isWaiting = (t: WorkTask) => {
    const u = upstreamTask(t, tasks);
    return !u || !(u.state === 'done' || (u.ticketId !== undefined && approved.includes(u.ticketId)));
  };
  /** A task as it stands now: one stuck on someone else's data runs once their run is done (or approved). */
  const viewOf = (t: WorkTask): WorkTask => (t.state === 'upstreamFailed' && !isWaiting(t) ? {...t, state: 'done'} : t);
  /** Whether this profile approves the output of the workflow a step page belongs to. */
  const approvesTicket = (ticketId: number) => {
    const w = boardWorkflows.find(x => x.name === TICKETS[ticketId]?.workflow);
    return samePerson(w?.approver ?? PROFILES[0], profile);
  };
  // What a task page needs of each workflow: its name and its input tiles.
  const taskWorkflows: TaskWorkflow[] = [
    ...prefilled.map(p => taskWorkflow(p.workflow.id, p.name, scheduleOf(p).schedule, toColumns(p.saved.board, p.saved.links, p.saved.sections).flat(), p.workflow.isDraft)),
    ...built.map(w => taskWorkflow(w.id, w.name, scheduleOf(w).schedule, w.columns.flat())),
  ];
  const addTask = () => {
    const id = `new-${tasks.filter(t => t.id.startsWith('new-')).length + 1}`;
    setTasks(prev => [...prev, {id, title: 'New task', workflowId: null, origin: 'manual', state: 'notStarted', imports: {}, feeds: [], createdAt: isoMinute(NOW)}]);
    window.location.hash = `home?panel=task-${id}`;
  };
  // The Workflows page: every workflow with its status, schedule and when it was created.
  const workflowRows: WorkflowListRow[] = [
    ...prefilled.filter(p => isMine(p.workflow)).map(p => ({id: p.workflow.id, name: p.name, status: p.workflow.isDraft ? ('draft' as const) : ('on' as const), ...scheduleOf(p), createdAt: p.workflow.createdAt})),
    ...built.filter(isMine).map(w => ({id: w.id, name: w.name, status: 'on' as const, ...scheduleOf(w), createdAt: w.createdAt})),
  ];
  // Each profile's Home: its own tasks (on its own workflows), steps of someone else's workflow waiting for its
  // approval (or approved, in Done), each opening that step page, and outputs of someone else's sent to it.
  const ownTasks = tasks.filter(t => samePerson(taskOwner(t), profile)).map(viewOf);
  const approvals = tasks.filter(t => {
    const w = boardWorkflows.find(x => x.id === t.workflowId);
    return !samePerson(taskOwner(t), profile) && t.ticketId !== undefined && !!w?.approver && samePerson(w.approver, profile) && (t.state === 'needsApproval' || t.state === 'done');
  });
  const homeItems = [
    ...boardItems(ownTasks, approved, boardWorkflows, SHARED_DATA, profile),
    ...boardItems(approvals, approved, boardWorkflows, SHARED_DATA, profile).map((item): WorkflowBoardItem => {
      const t = approvals.find(x => `task-${x.id}` === item.id)!;
      return {...item, workflowOwner: personName(taskOwner(t)).replace(' (you)', ''), href: `#ticket-${t.ticketId}`};
    }),
    ...received.map((d): WorkflowBoardItem => ({id: d.id, title: d.name, workflow: '', state: 'dataReady', owner: YOU, at: shortDateTime(d.lastRun.at), href: `#data-${d.id}`})),
  ];
  const openCount = attentionCount(homeItems);
  const isHome = route === 'home';

  const markApproved = (id: number) => setApproved(prev => (prev.includes(id) ? prev : [...prev, id]));

  /**
   * The page for a ticket, workflow or shared data route, as a full page or in Home's side panel. Both use
   * this, so the panel always shows exactly the page. Null for any other route.
   */
  const detailPage = (r: string, isInPanel = false): {title: string; page: ReactElement} | null => {
    const task = tasks.find(t => `task-${t.id}` === r);
    if (task) {
      const w = prefilled.find(p => p.workflow.id === task.workflowId)?.workflow;
      const runIndex = w && task.period ? w.runs.findIndex(x => x.period === task.period) : -1;
      return {
        title: 'Task',
        page: (
          <TaskPage
            key={task.id}
            task={viewOf(task)}
            workflows={taskWorkflows.filter(w => samePerson(ownerOf(prefilled.find(p => p.workflow.id === w.id)?.workflow ?? built.find(b => b.id === w.id) ?? {}), taskOwner(task)))}
            runHref={w && runIndex >= 0 && RUN_DETAILS[w.id]?.[task.period!] ? runHref(w.id, runIndex) : undefined}
            onRename={title => updateTask(task.id, {title})}
            onSetWorkflow={workflowId => updateTask(task.id, {workflowId, imports: {}, sendToAdded: undefined, sendToRemoved: undefined})}
            onImport={(inputId, data) => {
              const imports = {...task.imports};
              if (data) imports[inputId] = data;
              else delete imports[inputId];
              updateTask(task.id, {imports});
            }}
            onExtraInputs={extraInputs => updateTask(task.id, {extraInputs})}
            onChange={change => updateTask(task.id, change)}
            waitingOnThis={tasks.filter(t => t.state === 'upstreamFailed' && upstreamTask(t, tasks)?.id === task.id && isWaiting(t)).map(t => `${personName(taskOwner(t))}’s ${boardWorkflows.find(w => w.id === t.workflowId)?.name ?? 'workflow'}`)}
            isInPanel={isInPanel}
            fullPageHref={`#${r}`}
          />
        ),
      };
    }
    const tid = Number(r.match(/^ticket-(\d+)$/)?.[1] ?? NaN);
    if (TICKETS[tid]) {
      return {
        title: 'Step page',
        page: (
          <TicketPage
            key={tid}
            id={tid}
            code={ticketCode.get(tid)}
            handoffs={handoffs}
            onApprove={markApproved}
            canApprove={approvesTicket(tid)}
            approver={personName(boardWorkflows.find(x => x.name === TICKETS[tid]?.workflow)?.approver ?? PROFILES[0])}
            onUndoApprove={id => setApproved(prev => prev.filter(x => x !== id))}
            isInPanel={isInPanel} fullPageHref={`#${r}`}
          />
        ),
      };
    }
    const wid = Number(r.match(/^workflow-(\d+)$/)?.[1] ?? NaN);
    const p = prefilled.find(x => x.workflow.id === wid);
    if (p) {
      return {
        title: 'Workflow',
        page: <LiveWorkflowPage key={wid} workflow={{...p.workflow, ...scheduleOf(p)}} name={p.name} saved={p.saved} approved={approved} onDelete={() => deletePrefilled(p)} isInPanel={isInPanel} fullPageHref={`#${r}`} />,
      };
    }
    const b = built.find(x => x.id === wid);
    if (b) return {title: 'Workflow', page: <BuiltWorkflowPage key={wid} workflow={{...b, ...scheduleOf(b)}} onDelete={() => deleteBuilt(b)} isInPanel={isInPanel} fullPageHref={`#${r}`} />};
    const dataId = r.match(/^data-(.+)$/)?.[1] ?? '';
    const d = sharedById(dataId) ?? received.find(x => x.id === dataId);
    if (d) return {title: 'Shared data', page: <SharedDataPage key={d.id} data={d} isInPanel={isInPanel} fullPageHref={`#${r}`} />};
    return null;
  };
  const fullPage = detailPage(route);
  const panel = panelRoute ? detailPage(panelRoute, true) : null;
  // Home's cards open their page in the side panel instead of leaving Home.
  const panelItems = homeItems.map(item => (item.href?.startsWith('#') ? {...item, href: `#home?panel=${item.href.slice(1)}`} : item));

  return (
    <AppShell
      variant="elevated"
      contentPadding={0}
      sideNav={
        <SideNav
          collapsible
          header={
            <SideNavHeading
              heading="Workspace"
              headingHref="#home"
              icon={<NavIcon icon={<Icon icon={Workflow} size="sm" />} />}
            />
          }
          footer={
            <SideNavSection title="Account" isHeaderHidden>
              <DropdownMenu
                placement="above"
                renderTrigger={props => <SideNavItem {...(props as unknown as Partial<ComponentProps<typeof SideNavItem>>)} label={personName(profile).replace(' (you)', '')} icon={UserCircle} />}
                items={[{
                  type: 'section',
                  title: 'Switch profile',
                  items: PROFILES.map(p => ({
                    label: personName(p).replace(' (you)', ''),
                    icon: UserCircle,
                    endContent: p === profile ? <Icon icon={Check} size="sm" /> : undefined,
                    onClick: () => switchProfile(p),
                  })),
                }]}
              />
              <SideNavItem label="Reset example data" icon={RotateCcw} onClick={() => setIsResetting(true)} />
            </SideNavSection>
          }>
          <SideNavSection title="Main" isHeaderHidden>
            <SideNavItem
              label="Home"
              icon={HomeIcon}
              href="#home"
              isSelected={isHome}
              endContent={<Text type="supporting" hasTabularNumbers>{String(openCount)}</Text>}
            />
            <SideNavItem
              label="Workflows"
              icon={Workflow}
              href="#workflows"
              isSelected={route === 'workflows' || route === 'workflow-new' || !Number.isNaN(editId) || !!runOf}
              actions={<IconButton label="New workflow" tooltip="New workflow" icon={<Icon icon={Plus} />} href="#workflow-new" variant="ghost" size="sm" />}
            />
          </SideNavSection>
          {/* The lower part of the sidebar: past conversations with the agent, newest first. */}
          {/* Chats are yours; another profile has none. */}
          {isYou && (
            <SideNavSection title="Chat history">
              {CHATS.map(c => (
                <SideNavItem
                  key={c.id}
                  label={c.title}
                  href={`#chat-${c.id}`}
                  isSelected={route === `chat-${c.id}`}
                  endContent={<Text type="supporting" hasTabularNumbers>{shortDate(c.updatedAt)}</Text>}
                />
              ))}
            </SideNavSection>
          )}
          <AlertDialog
            isOpen={isResetting}
            onOpenChange={setIsResetting}
            title="Reset to the example data?"
            description="This browser keeps every workflow, task and approval you change, so a reload doesn't lose them. Resetting drops all of that, including workflows you built, and brings back the examples."
            actionLabel="Reset example data"
            onAction={() => {
              setIsResetting(false);
              resetData();
            }}
          />
        </SideNav>
      }>
      {fullPage ? (
        fullPage.page
      ) : runOf && runData && runTiles ? (
        <WorkflowBuilderPage
          key={route}
          editing={{name: runOf.name, href: `#workflow-${runOf.workflow.id}`, saved: runOf.saved}}
          // Opens, zoomed in, on the red tile where the run first broke, or else the step waiting for approval.
          selectTile={firstRunTile(runTiles)}
          viewRun={{
            title: `Run of ${runData.started}`,
            status: STATUSES[runData.result === 'stopped' ? 'failed' : runData.result === 'review' ? 'needsApproval' : 'done'],
            ran: ranBetween(runData.started, runData.finished),
            why: runData.result === 'stopped' ? failureKind(runTiles) : undefined,
            tiles: runTiles,
            editHref: `#workflow-edit-${runOf.workflow.id}`,
          }}
          library={library}
          onTurnOn={turnOn}
        />
      ) : route === 'workflow-new' || editingPrefilled || editingBuilt ? (
        <WorkflowBuilderPage
          // A different ?tile= opens the board fresh with that tile selected.
          key={`${route}?${query}`}
          editing={
            editingBuilt
              ? {name: editingBuilt.name, href: `#workflow-${editingBuilt.id}`, saved: editingBuilt.saved as SavedBoard}
              : editingPrefilled
                ? {name: editingPrefilled.name, href: `#workflow-${editingPrefilled.workflow.id}`, saved: editingPrefilled.saved, runs: runsFor(editingPrefilled.workflow)}
                : undefined
          }
          selectTile={selectTile}
          startData={route === 'workflow-new' ? startData : undefined}
          library={library}
          onTurnOn={turnOn}
        />
      ) : route === 'workflows' ? (
        <>
          <WorkflowsPage rows={workflowRows} openId={Number(panelRoute?.match(/^workflow-(\d+)$/)?.[1] ?? NaN)} />
          <HomePanel route={panel ? panelRoute : null} title={panel?.title ?? ''} page={panel?.page} onClose={() => (window.location.hash = 'workflows')} />
        </>
      ) : openChat ? (
        <ChatPage key={openChat.id} chat={openChat} />
      ) : (
        <>
          <HomePage items={panelItems} onNewTask={isYou ? addTask : undefined} />
          <HomePanel route={panel ? panelRoute : null} title={panel?.title ?? ''} page={panel?.page} onClose={() => (window.location.hash = 'home')} />
        </>
      )}
    </AppShell>
  );
}
