// Example conversations with the agent for the UI prototype. Nothing here is real or saved anywhere.

export type ChatTurn = {sender: 'user' | 'assistant'; text: string};

export type Chat = {
  id: number;
  title: string;
  /** When the last message was sent, as an ISO date and time. */
  updatedAt: string;
  turns: ChatTurn[];
};

/** Newest first, as the sidebar lists them. */
export const CHATS: Chat[] = [
  {
    id: 1,
    title: 'Why are the new targets negative?',
    updatedAt: '2026-11-18T08:10',
    turns: [
      {sender: 'user', text: 'Why is Customer A’s new billing target -700 in NA billing targets?'},
      {sender: 'assistant', text: 'Step 3 takes the expected output on N3 (11,000), subtracts what Customer A requires (12,400) and halves it: (11,000 - 12,400) / 2 = -700. When a customer needs more than the node can make, the result is negative.'},
      {sender: 'user', text: 'So the instruction needs a floor?'},
      {sender: 'assistant', text: 'Either a floor at zero, or treat a negative result as “cut the target by this much”. Tell me which and I’ll update Step 3’s instructions.'},
    ],
  },
  {
    id: 2,
    title: 'Why did the Nov 9 run fail?',
    updatedAt: '2026-11-09T08:20',
    turns: [
      {sender: 'user', text: 'Why did NA Target Adjustment fail this morning?'},
      {sender: 'assistant', text: 'The Daily Monitor Tool uploaded for this run has no Forecast (F) column, so Gap Identification couldn’t work out the B-F gap. Upload a file with that column and run Step 1 again.'},
    ],
  },
];
