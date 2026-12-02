// Checks that the example data only points at things that exist, so every workflow, step, app and shared
// value shows up the same way everywhere. The app runs this in development and logs each problem as an
// error, which the browser tests treat as a failure.

import {TICKETS} from './data';
import {TASK_LIST, hasRun, upstreamTask} from './workTasks';
import {NOW, isoMinute, nextRunOf} from './schedule';
import {SEED_HANDOFFS} from './handoffs';
import {MCP_APPS, PEOPLE, PREFILLED_WORKFLOWS, stepPosition} from './workflow';
import {SHARED_DATA, workflowOwner} from './sharedData';
import {RUN_DETAILS} from './runs';

export function dataProblems(): string[] {
  const problems: string[] = [];
  const workflows = new Map(PREFILLED_WORKFLOWS.map(w => [w.name, w]));
  const apps = new Map(MCP_APPS.map(a => [a.name, a]));
  const destinations = new Set(PREFILLED_WORKFLOWS.flatMap(w => w.destinations));
  const handoffIds = new Set(SEED_HANDOFFS.map(h => h.id));
  const isStep = (name: string) => PREFILLED_WORKFLOWS.some(w => w.steps.some(s => s.name === name));

  // Workflows: each step's ticket, each input's app or workflow, and each shared value they use or share.
  for (const w of PREFILLED_WORKFLOWS) {
    if (!w.context.trim()) problems.push(`${w.name}: it has no workflow context.`);
    for (const s of w.steps) {
      if (s.ticketId !== undefined) {
        const t = TICKETS[s.ticketId];
        if (!t) problems.push(`${w.name}, ${s.name}: ticket ${s.ticketId} doesn't exist.`);
        else if (t.workflow !== w.name || t.step !== s.name) problems.push(`${w.name}, ${s.name}: ticket ${s.ticketId} is for ${t.workflow}, ${t.step}.`);
      }
      // Code: every step of a workflow that has run shows the AI's code; a draft's steps have none yet.
      const code = s.ticketId !== undefined ? TICKETS[s.ticketId]?.python : s.python;
      if (w.isDraft && s.python) problems.push(`${w.name}, ${s.name}: a draft step has code, but it has never run.`);
      if (!w.isDraft && w.runs.length > 0 && !code?.trim()) problems.push(`${w.name}, ${s.name}: has run, but has no code to show.`);
      if (s.ticketId !== undefined && s.python) problems.push(`${w.name}, ${s.name}: code is on both the step and its ticket; keep it on the ticket.`);
      // Every LLM step that has run has a step page for its latest run; a draft's steps have none yet.
      if (!w.isDraft && w.runs.length > 0 && s.ticketId === undefined) problems.push(`${w.name}, ${s.name}: has run, but has no step page.`);
      if (w.isDraft && s.ticketId !== undefined) problems.push(`${w.name}, ${s.name}: a draft step has a step page, but it has never run.`);
      for (const input of s.inputs) {
        if (input.status === 'handoff') {
          if (!workflows.has(input.source)) problems.push(`${w.name}, ${s.name}: input from workflow "${input.source}", which doesn't exist.`);
        } else if (input.status === 'shared') {
          if (!SHARED_DATA.some(d => d.workflow === input.source && d.name === input.reads)) problems.push(`${w.name}, ${s.name}: reads "${input.reads}" from ${input.source}, which nobody shares with you.`);
        } else if (input.status !== 'upload') {
          const app = apps.get(input.source);
          if (!app) problems.push(`${w.name}, ${s.name}: input from app "${input.source}", which isn't a connected app.`);
          else if (!app.reads.includes(input.reads)) problems.push(`${w.name}, ${s.name}: ${input.source} has nothing called "${input.reads}".`);
        }
      }
    }
    for (const id of [...w.uses, ...w.shares]) {
      if (!handoffIds.has(id)) problems.push(`${w.name}: shared value ${id} doesn't exist.`);
    }
  }

  // Tickets: their workflow and step, where their inputs come from, and where their outputs go.
  for (const [id, t] of Object.entries(TICKETS)) {
    if (!workflows.has(t.workflow)) problems.push(`Ticket ${id}: workflow "${t.workflow}" doesn't exist.`);
    else if (!stepPosition(t.workflow, t.step)) problems.push(`Ticket ${id}: ${t.workflow} has no step "${t.step}".`);
    for (const input of t.inputs) {
      const [kind, text] = input.source ?? ['', ''];
      const named = text.replace(/^From \w+: /, '');
      if (kind === 'workflow' && !workflows.has(named)) problems.push(`Ticket ${id}: input from workflow "${named}", which doesn't exist.`);
      if (kind === 'connection' && !apps.has(named.split(',')[0])) problems.push(`Ticket ${id}: input from app "${named.split(',')[0]}", which isn't a connected app.`);
      if (kind === 'step' && !isStep(named.replace(/ \(.*\)$/, ''))) problems.push(`Ticket ${id}: input from step "${named}", which doesn't exist.`);
      if (input.handoffId && !handoffIds.has(input.handoffId)) problems.push(`Ticket ${id}: shared value ${input.handoffId} doesn't exist.`);
    }
    for (const out of t.outputs) {
      for (const [kind, label, href] of out.feedsInto ?? []) {
        if (kind === 'step' && !isStep(label)) problems.push(`Ticket ${id}: feeds step "${label}", which doesn't exist.`);
        if (kind === 'workflow' && !workflows.has(label)) problems.push(`Ticket ${id}: feeds workflow "${label}", which doesn't exist.`);
        if (kind === 'person' && !destinations.has(label)) problems.push(`Ticket ${id}: sends to "${label}", whom no workflow sends to.`);
        if (kind === 'connection' || kind === 'file') problems.push(`Ticket ${id}: sends to "${label}": results go to people, never to channels or folders.`);
        const ticketLink = href.match(/^#ticket-(\d+)$/);
        const workflowLink = href.match(/^#workflow-(\d+)$/);
        if (ticketLink && !TICKETS[Number(ticketLink[1])]) problems.push(`Ticket ${id}: links to ticket ${ticketLink[1]}, which doesn't exist.`);
        if (workflowLink && !PREFILLED_WORKFLOWS.some(w => w.id === Number(workflowLink[1]))) problems.push(`Ticket ${id}: links to workflow ${workflowLink[1]}, which doesn't exist.`);
      }
    }
  }

  // Shared values: who makes them and who uses them.
  for (const h of SEED_HANDOFFS) {
    if (!workflows.has(h.workflow)) problems.push(`Shared value "${h.name}": workflow "${h.workflow}" doesn't exist.`);
    if (!TICKETS[h.ticketId]) problems.push(`Shared value "${h.name}": ticket ${h.ticketId} doesn't exist.`);
    else if (TICKETS[h.ticketId].workflow !== h.workflow) problems.push(`Shared value "${h.name}": ticket ${h.ticketId} belongs to ${TICKETS[h.ticketId].workflow}.`);
    for (const user of h.usedBy) {
      if (!workflowOwner(user)) problems.push(`Shared value "${h.name}": used by "${user}", which is no known workflow.`);
      if (user === h.workflow) problems.push(`Shared value "${h.name}": used by its own workflow.`);
    }
  }

  // Data shared with you: owned by someone else, from a workflow that isn't yours, each name used once.
  const sharedNames = new Set<string>();
  for (const d of SHARED_DATA) {
    if (!PEOPLE.includes(d.owner)) problems.push(`Shared data "${d.name}": owner "${d.owner}" isn't one of the people.`);
    if (d.owner === PEOPLE[0]) problems.push(`Shared data "${d.name}": it's yours, so it belongs in your workflows, not in data shared with you.`);
    if (workflows.has(d.workflow)) problems.push(`Shared data "${d.name}": "${d.workflow}" is one of your workflows, not someone else's.`);
    if (sharedNames.has(d.name)) problems.push(`Shared data "${d.name}" is listed twice.`);
    // Runs, newest first, each finishing after it starts.
    d.runs.forEach((run, i) => {
      const start = new Date(run.started).getTime(), end = new Date(run.finished).getTime();
      if (Number.isNaN(start) || Number.isNaN(end) || end < start) problems.push(`Shared data "${d.name}": run ${i + 1} has bad times.`);
      if (i > 0 && start >= new Date(d.runs[i - 1].started).getTime()) problems.push(`Shared data "${d.name}": runs aren't newest first.`);
    });
    // Its page shows the rows from the last run that worked.
    const lastGood = d.runs.find(run => run.result === 'ready');
    if (!lastGood) problems.push(`Shared data "${d.name}": no run ever worked, so there are no rows to show.`);
    else if (d.preview.asOf !== lastGood.finished) problems.push(`Shared data "${d.name}": its rows should come from the last run that worked (${lastGood.finished}).`);
    d.preview.rows.forEach((row, i) => {
      if (row.length !== d.preview.columns.length) problems.push(`Shared data "${d.name}": row ${i + 1} has ${row.length} values for ${d.preview.columns.length} columns.`);
    });
    sharedNames.add(d.name);
  }

  // Past runs: each run of a workflow that has run records every tile of its board (each step, each input,
  // the Handoff), and the tiles agree with how the run ended.
  for (const w of PREFILLED_WORKFLOWS) {
    const tileIds = [...w.steps.flatMap(st => [st.id, ...st.inputs.map((_, k) => `${st.id}-in-${k}`)]), 'out'];
    const byPeriod = RUN_DETAILS[w.id] ?? {};
    for (const period of Object.keys(byPeriod)) {
      if (!w.runs.some(r => r.period === period)) problems.push(`${w.name}: run details for "${period}", which isn't one of its runs.`);
    }
    for (const run of w.runs) {
      const tiles = byPeriod[run.period];
      if (!tiles) {
        problems.push(`${w.name}, run ${run.period}: no tile results, so it can't open on the board.`);
        continue;
      }
      const missing = tileIds.filter(id => !tiles[id]);
      const extra = Object.keys(tiles).filter(id => !tileIds.includes(id));
      if (missing.length) problems.push(`${w.name}, run ${run.period}: no result for ${missing.join(', ')}.`);
      if (extra.length) problems.push(`${w.name}, run ${run.period}: results for tiles it doesn't have: ${extra.join(', ')}.`);
      const statuses = Object.values(tiles).map(t => t.status);
      if (run.result === 'stopped' && !statuses.includes('failed')) problems.push(`${w.name}, run ${run.period}: stopped, but no tile failed.`);
      if (run.result !== 'stopped' && statuses.some(st => st === 'failed' || st === 'notRun')) problems.push(`${w.name}, run ${run.period}: finished, but a tile failed or didn't run.`);
      if (run.result === 'review' && !statuses.includes('review')) problems.push(`${w.name}, run ${run.period}: waiting for approval, but no step needs approval.`);
      for (const [id, t] of Object.entries(tiles)) {
        if (t.ticketId !== undefined && !TICKETS[t.ticketId]) problems.push(`${w.name}, run ${run.period}, ${id}: ticket ${t.ticketId} doesn't exist.`);
        // A run links a tile to the step page of the step it is (or, for an input, the step it feeds).
        const stepId = id.includes('-in-') ? id.split('-in-')[0] : id;
        const stepName = w.steps.find(st => st.id === stepId)?.name;
        if (t.ticketId !== undefined && TICKETS[t.ticketId] && TICKETS[t.ticketId].step !== stepName) problems.push(`${w.name}, run ${run.period}, ${id}: links to the step page for ${TICKETS[t.ticketId].step}, not ${stepName ?? 'a step'}.`);
        if (t.output) t.output.rows.forEach((row, i) => row.length !== t.output!.columns.length && problems.push(`${w.name}, run ${run.period}, ${id}: output row ${i + 1} doesn't fill its columns.`));
        if ((t.status === 'failed' || t.status === 'notRun') && !t.problem) problems.push(`${w.name}, run ${run.period}, ${id}: ${t.status === 'failed' ? 'failed' : 'didn’t run'} without saying why.`);
      }
    }
  }

  // Home's tasks: each runs a workflow that exists, on its own data, linked to tasks of other workflows.
  const taskIds = new Set<string>();
  for (const t of TASK_LIST) {
    if (taskIds.has(t.id)) problems.push(`Task ${t.id} is listed twice.`);
    taskIds.add(t.id);
    const w = PREFILLED_WORKFLOWS.find(x => x.id === t.workflowId);
    if (t.workflowId === null && (hasRun(t) || t.origin === 'schedule')) problems.push(`Task ${t.id}: only a task someone added or made from shared data, and not run, can be without a workflow.`);
    if ((t.origin === 'shared') !== (t.sharedDataId !== undefined)) problems.push(`Task ${t.id}: only a task made from shared data names shared data, and it must.`);
    if (t.sharedDataId !== undefined && !SHARED_DATA.some(d => d.id === t.sharedDataId)) problems.push(`Task ${t.id}: shared data ${t.sharedDataId} doesn't exist.`);
    if (t.workflowId !== null && !w) problems.push(`Task ${t.id}: workflow ${t.workflowId} doesn't exist.`);
    if (t.ticketId !== undefined && (!TICKETS[t.ticketId] || TICKETS[t.ticketId].workflow !== w?.name)) problems.push(`Task ${t.id}: step page ${t.ticketId} isn't a step of its workflow.`);
    // A task stuck on someone else's data never ran, so its workflow has no run for it.
    if (hasRun(t) && t.state !== 'upstreamFailed' && w && !w.runs.some(r => r.period === t.period)) problems.push(`Task ${t.id}: ${w.name} has no run "${t.period}".`);
    // A scheduled task runs at a time still to come, and a repeating one at the next time its schedule says.
    if (t.state === 'scheduled' && (!t.at || new Date(t.at) <= NOW)) problems.push(`Task ${t.id}: scheduled for a time that has passed.`);
    if (t.state === 'scheduled' && t.repeat && t.at !== (nextRunOf(t.repeat) ? isoMinute(nextRunOf(t.repeat)!) : undefined)) problems.push(`Task ${t.id}: runs at ${t.at}, not when its schedule next says.`);
    if (hasRun(t) && t.at && new Date(t.at) > NOW) problems.push(`Task ${t.id}: ran after today.`);
    const inputIds = w ? w.steps.flatMap(st => st.inputs.map((_, k) => `${st.id}-in-${k}`)) : [];
    if (t.due && !/^\d{4}-\d{2}-\d{2}$/.test(t.due)) problems.push(`Task ${t.id}: due "${t.due}" isn't a date.`);
    if (!hasRun(t) && t.period) problems.push(`Task ${t.id}: has a run period but hasn't run.`);
    for (const p of t.sendToRemoved ?? []) if (w && !w.destinations.includes(p)) problems.push(`Task ${t.id}: stops sending to ${p}, whom its workflow doesn't send to.`);
    for (const p of t.sendToAdded ?? []) if (w?.destinations.includes(p)) problems.push(`Task ${t.id}: adds ${p}, whom its workflow already sends to.`);
    for (const k of Object.keys(t.imports)) if (!inputIds.includes(k)) problems.push(`Task ${t.id}: imports data for "${k}", which isn't an input of its workflow.`);
  }
  // A task stuck on someone else's data: its workflow reads another person's workflow, which has a task for the same run.
  for (const t of TASK_LIST.filter(x => x.state === 'upstreamFailed')) {
    if (!upstreamTask(t, TASK_LIST)) problems.push(`Task ${t.id}: waits for someone else's run of ${t.period}, but there is none.`);
  }
  for (const w of PREFILLED_WORKFLOWS) if (w.owner !== undefined && (!PEOPLE.includes(w.owner) || w.owner === PEOPLE[0])) problems.push(`${w.name}: owner "${w.owner}" isn't one of the people.`);
  for (const t of TASK_LIST) {
    for (const f of t.feeds) {
      const to = TASK_LIST.find(x => x.id === f);
      if (!to) problems.push(`Task ${t.id}: feeds task ${f}, which doesn't exist.`);
      else if (to.workflowId === t.workflowId) problems.push(`Task ${t.id}: feeds ${f}, a task of its own workflow.`);
    }
  }
  return problems;
}
