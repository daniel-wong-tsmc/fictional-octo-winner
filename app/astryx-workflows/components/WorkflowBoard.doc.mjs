/** @type {import('@astryxdesign/cli/authoring').ComponentDoc} */
export default {
  type: 'component',
  name: 'WorkflowBoard',
  displayName: 'Workflow Board',
  import: '@workspace/astryx-workflows/components/WorkflowBoard',
  keywords: ['board', 'kanban', 'swimlanes', 'lanes', 'home board', 'to do', 'todo', 'runs', 'workflow runs', 'needs attention', 'new data ready for use', 'data ready for use', 'shared data'],
  usage: {
    description:
      'Home’s board of tasks in four lanes. Every card is a task: one run of a workflow on its own data, so one workflow can have several cards. Every card shows the same lines in the same order: a status dot and the task’s title, its workflow with a workflow icon (or No workflow yet), one line ("Step 3 of 3 needs approval", the schedule, or who sent the data) and one time line ("Notified Nov 2, 08:30"). The one exception is a card in New data ready for use: until a workflow is picked it leaves out the workflow line, so it reads title, sender, time. Lanes: To-run (with Scheduled and Unscheduled groups; drafts that aren’t turned on sit in Unscheduled and show the schedule they’ll use once on; a workflow with no schedule says Not scheduled and Runs when you press Run now, from the exported NOT_SCHEDULED and RUNS_WHEN_STARTED, which the workflow page reuses; tasks that haven’t run take the Not run yet tone), New data ready for use, Needs attention and Done. New data ready for use holds tasks made from outputs other people’s workflows share with the person that none of their workflows reads yet (state dataReady, with owner): the card reads "From YH H." and "Shared Nov 18, 07:20". If that other workflow failed, the task is in Needs attention instead (state dataFailed), amber Waiting for data, and reads "Missing input from Marco Ruiz" and "Waiting since …" Each lane shows its name and count. The board picks the lane and the wording from each card’s state, so tasks from any workflow look the same. Needs attention holds everything that needs the person, including a step that failed (state failed, red, the same Failed its step page shows): approvals (a step that waits for someone else’s approval stays here and says so: set waitingFor, and the line reads "Step 3 of 3 waits for YF C.’s approval"), missing data, and their own task stuck because data it reads from someone else wasn’t produced (state upstreamFailed, with owner: amber Waiting for data, never red, reading "Missing input from Daniel" and "Waiting since …"). The failure sentence comes from the exported upstreamFailedLine(owner), which other screens reuse so the wording stays the same. Lanes sit side by side and stack on narrow screens; an empty lane says so.',
    bestPractices: [
      {guidance: true, description: 'Work out each item’s state, step and time from its ticket or workflow, not from typed text.'},
      {guidance: true, description: 'Link each card with href to its task’s page. The task page links on to its step page, workflow and shared data.'},
      {guidance: true, description: 'For a task made from shared data, set owner (their name). The board writes the line, including the failure message. Never show shared data as a card of its own.'},
      {guidance: false, description: 'Add extra lanes or wording per workflow. The lanes and lines are fixed so every workflow reads the same.'},
    ],
  },
  props: [
    {name: 'items', type: 'WorkflowBoardItem[]', description: 'Cards, one per task: id, title (the task’s name), workflow (empty when none is picked yet), state, and optionally owner, waitingFor, workflowOwner (someone else’s workflow: the card then reads title, workflow, Owner, time), stepNumber and stepCount, schedule, at (date and time) and href.', required: true},
  ],
  examples: [
    {
      label: 'Tasks, including ones made from data shared with you',
      code: `<WorkflowBoard
  items={[
    {id: 'a', title: 'Week of Nov 16', workflow: 'Weekly revenue report', state: 'scheduled', schedule: 'Every Monday, 8:00', at: 'Nov 23, 08:00', href: '#task-wk-nov16'},
    {id: 'b', title: 'October close', workflow: 'Monthly sales close', state: 'needsApproval', stepNumber: 3, stepCount: 3, at: 'Nov 2, 08:30', href: '#task-oct-close'},
    {id: 'c', title: 'Week of Nov 9', workflow: 'Weekly revenue report', state: 'failed', stepNumber: 1, stepCount: 4, at: 'Nov 16, 09:12', href: '#task-wk-nov9'},
    {id: 'd', title: 'NA Target adjustment', workflow: '', owner: 'YH H.', state: 'dataReady', at: 'Nov 18, 07:20', href: '#task-na-target-adjustment'},
    {id: 'e', title: 'Follow-ups, week of Nov 9', workflow: 'At-risk account follow-ups', owner: 'Marco Ruiz', state: 'upstreamFailed', at: 'Nov 16, 08:00', href: '#task-fu-nov9'},
  ]}
/>`,
    },
  ],
};
