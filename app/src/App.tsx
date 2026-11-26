import {STATUSES} from '@workspace/astryx-workflows/components/StatusText';
import {useEffect, useState, type ReactElement} from 'react';
import {AppShell} from '@astryxdesign/core/AppShell';
import {SideNav, SideNavHeading, SideNavItem, SideNavSection} from '@astryxdesign/core/SideNav';
import {NavIcon} from '@astryxdesign/core/NavIcon';
import {Icon} from '@astryxdesign/core/Icon';
import {IconButton} from '@astryxdesign/core/IconButton';
import {Text} from '@astryxdesign/core/Text';
import {
  Home as HomeIcon, Plus, UserCircle, Workflow,
} from 'lucide-react';
import {TICKETS} from './data';
import {TASK_LIST, TASK_STATUS, upstreamOf, type WorkTask} from './workTasks';
import {TaskPage, taskWhen, taskWorkflow, type TaskLink, type TaskWorkflow} from './pages/TaskPage';
import {attentionCount, boardItems, ticketRun, type BoardWorkflow, type TileRun} from './tasks';
import {SEED_HANDOFFS, type Handoff} from './handoffs';
import {SHARED_DATA, personName, sharedById, sharedFrom, workflowOwner} from './sharedData';
import {SharedDataPage} from './pages/SharedDataPage';
import {longDate, shortDate} from './dates';
import {RUN_DETAILS, failureKind, runHref, firstFailedTile, ranBetween, type TileRunDetail} from './runs';
import {HomePage} from './pages/HomePage';
import {HomePanel} from './pages/HomePanel';
import {TicketPage} from './pages/TicketPage';
import {ChatPage} from './pages/ChatPage';
import {CHATS} from './chats';
import {BuiltWorkflowPage, LiveWorkflowPage} from './pages/WorkflowPages';
import {NOW, isoMinute, timing} from './schedule';
import {WorkflowsPage, type WorkflowListRow} from './pages/WorkflowsPage';
import {PEOPLE, PREFILLED_WORKFLOWS, type BuiltStage, type BuiltWorkflow, type Workflow as WorkflowData} from './workflow';
import {useToast} from '@astryxdesign/core/Toast';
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
  // Tasks: each one run of a workflow on its own data. Home's board shows these.
  const [tasks, setTasks] = useState<WorkTask[]>(TASK_LIST);
  const updateTask = (id: string, change: Partial<WorkTask>) => setTasks(prev => prev.map(t => (t.id === id ? {...t, ...change} : t)));
  // Tickets the person approved here. A ticket's condition is read from the ticket plus this.
  const [approved, setApproved] = useState<number[]>([]);
  const [handoffs] = useState<Handoff[]>(SEED_HANDOFFS);
  // Workflows that come with the prototype, each stored as a board like a built one: its page and its Edit
  // board both read that board. Any of them can be deleted.
  const [prefilled, setPrefilled] = useState(() => PREFILLED_WORKFLOWS.map(w => ({workflow: w, name: w.name, saved: boardFromWorkflow(w)})));
  // Workflows saved from the board.
  const [built, setBuilt] = useState<BuiltWorkflow[]>([]);
  const toast = useToast();
  const editId = Number(route.match(/^workflow-edit-(\d+)$/)?.[1] ?? NaN);
  /**
   * A prefilled workflow's schedule as last saved from its board. A draft keeps its schedule but has no next
   * run until it's turned on.
   */
  const scheduleOf = (p: (typeof prefilled)[number]) => {
    const t = timing(p.saved.when ?? p.workflow.when);
    return p.workflow.isDraft ? {...t, nextRun: p.workflow.nextRun, nextRunAt: p.workflow.nextRunAt} : t;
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
    setBuilt(prev => [...prev, {id, name, columns, saved, ...made, createdOn, createdAt: isoMinute(NOW)}]);
    // Its schedule makes its first task; without a schedule it gets one to start by hand.
    setTasks(prev => [...prev, {
      id: `w${id}-first`, title: made.nextRunAt ? `${name}, ${shortDate(made.nextRunAt)}` : name, workflowId: id,
      origin: made.nextRunAt ? 'schedule' : 'manual', state: made.nextRunAt ? 'scheduled' : 'notStarted', at: made.nextRunAt || undefined,
      imports: {}, feeds: [], createdAt: isoMinute(NOW),
    }]);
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
  const library: LibraryItem[] = [
    ...prefilled.map(p => ({key: `workflow-${p.workflow.id}`, name: p.name, href: `#workflow-edit-${p.workflow.id}`, saved: p.saved, isCurrent: editId === p.workflow.id})),
    ...built.map(w => ({key: `workflow-${w.id}`, name: w.name, href: `#workflow-edit-${w.id}`, saved: w.saved as SavedBoard, isCurrent: route === `workflow-edit-${w.id}`})),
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

  // Home's board: every task, with each workflow's name, schedule and the shared data it reads.
  const boardWorkflows: BoardWorkflow[] = [
    ...prefilled.map(p => ({id: p.workflow.id, name: p.name, schedule: scheduleOf(p).schedule, isDraft: p.workflow.isDraft, sharedInputs: sharedInputsOf(p.saved)})),
    ...built.map(w => ({id: w.id, name: w.name, schedule: w.schedule, sharedInputs: sharedInputsOf(w.saved as SavedBoard)})),
  ];
  // What a task page needs of each workflow: its name and its input tiles.
  const taskWorkflows: TaskWorkflow[] = [
    ...prefilled.map(p => taskWorkflow(p.workflow.id, p.name, scheduleOf(p).schedule, toColumns(p.saved.board, p.saved.links, p.saved.sections).flat(), p.workflow.isDraft)),
    ...built.map(w => taskWorkflow(w.id, w.name, w.schedule, w.columns.flat())),
  ];
  const workflowName = (id: number | null) => taskWorkflows.find(w => w.id === id)?.name ?? 'No workflow yet';
  /** A task's linked tasks: upstream (tasks and shared data its data comes from), downstream (what uses its output). */
  const linksOf = (task: WorkTask, inPanel: boolean): {upstream: TaskLink[]; downstream: TaskLink[]} => {
    const open = (page: string) => (inPanel ? `#home?panel=${page}` : `#${page}`);
    const asLink = (t: WorkTask): TaskLink => ({key: t.id, title: t.title, kind: 'task', note: `${workflowName(t.workflowId)}. ${taskWhen(t) || STATUSES.neverRun.label}`, status: TASK_STATUS[t.state], href: open(`task-${t.id}`)});
    const reads = boardWorkflows.find(w => w.id === task.workflowId)?.sharedInputs ?? [];
    const sharedUp: TaskLink[] = SHARED_DATA.filter(d => reads.includes(d.name)).map(d => ({
      key: `data-${d.id}`, title: d.name, kind: 'shared', note: sharedFrom(d), status: d.lastRun.result === 'ready' ? 'ready' : 'failed', href: open(`data-${d.id}`),
    }));
    // Someone else's workflow that reads a shared value this task's workflow makes.
    const theirs = [...new Set(handoffs.filter(h => h.workflow === workflowName(task.workflowId)).flatMap(h => h.usedBy))]
      .filter(name => workflowOwner(name) && workflowOwner(name) !== PEOPLE[0]);
    const colleagueDown: TaskLink[] = theirs.map(name => {
      const d = SHARED_DATA.find(x => x.workflow === name);
      return {key: `their-${name}`, title: name, kind: 'colleague', note: `${personName(workflowOwner(name) ?? '')}’s workflow, its next run uses this task’s output`, status: d ? (d.lastRun.result === 'ready' ? 'ready' : 'failed') : 'neverRun'};
    });
    return {
      upstream: [...upstreamOf(task, tasks).map(asLink), ...sharedUp],
      // Downstream is by workflow: its name and owner. The page says whether it has this task's output yet.
      downstream: [
        ...[...new Set(task.feeds.flatMap(id => tasks.filter(t => t.id === id)).map(t => t.workflowId))].flatMap(id =>
          id === null ? [] : [{key: `wf-${id}`, title: workflowName(id), kind: 'task' as const, note: `Owner: ${personName(PEOPLE[0])}`, status: 'neverRun' as const, href: open(`workflow-${id}`)}],
        ),
        ...colleagueDown.map(c => ({...c, note: `Owner: ${personName(workflowOwner(c.title) ?? '')}`})),
      ],
    };
  };
  const addTask = () => {
    const id = `new-${tasks.filter(t => t.id.startsWith('new-')).length + 1}`;
    setTasks(prev => [...prev, {id, title: 'New task', workflowId: null, origin: 'manual', state: 'notStarted', imports: {}, feeds: [], createdAt: isoMinute(NOW)}]);
    window.location.hash = `home?panel=task-${id}`;
  };
  // The Workflows page: every workflow with its status, schedule and when it was created.
  const workflowRows: WorkflowListRow[] = [
    ...prefilled.map(p => ({id: p.workflow.id, name: p.name, status: p.workflow.isDraft ? ('draft' as const) : ('on' as const), ...scheduleOf(p), createdAt: p.workflow.createdAt})),
    ...built.map(w => ({id: w.id, name: w.name, status: 'on' as const, schedule: w.schedule, nextRunAt: w.nextRunAt, createdAt: w.createdAt})),
  ];
  const homeItems = boardItems(tasks, approved, boardWorkflows, SHARED_DATA);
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
            task={task}
            workflows={taskWorkflows}
            {...linksOf(task, isInPanel)}
            runHref={w && runIndex >= 0 && RUN_DETAILS[w.id]?.[task.period!] ? runHref(w.id, runIndex) : undefined}
            onRename={title => updateTask(task.id, {title})}
            onSetWorkflow={workflowId => updateTask(task.id, {workflowId, imports: {}, sendToAdded: undefined, sendToRemoved: undefined})}
            onImport={(inputId, fileName) => {
              const imports = {...task.imports};
              if (fileName) imports[inputId] = fileName;
              else delete imports[inputId];
              updateTask(task.id, {imports});
            }}
            onExtraFiles={extraFiles => updateTask(task.id, {extraFiles})}
            onChange={change => updateTask(task.id, change)}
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
    if (b) return {title: 'Workflow', page: <BuiltWorkflowPage key={wid} workflow={b} onDelete={() => deleteBuilt(b)} isInPanel={isInPanel} fullPageHref={`#${r}`} />};
    const d = sharedById(r.match(/^data-(.+)$/)?.[1] ?? '');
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
              <SideNavItem label="Daniel" icon={UserCircle} />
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
          <HomePage items={panelItems} onNewTask={addTask} />
          <HomePanel route={panel ? panelRoute : null} title={panel?.title ?? ''} page={panel?.page} onClose={() => (window.location.hash = 'home')} />
        </>
      )}
    </AppShell>
  );
}
