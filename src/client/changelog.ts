export interface Change {
  kind: 'New' | 'Improved' | 'Fixed';
  text: string;
}
export interface Release {
  version: string;
  date: string;
  changes: Change[];
}

export const CHANGELOG: Release[] = [
  {
    version: '1.00',
    date: '2026-12-28',
    changes: [
      {
        kind: 'New',
        text: 'Sign-in starts with two choices: I am Khoi, or I am Observer.',
      },
      {
        kind: 'New',
        text: 'After choosing a role, sign in with email and password. Accounts are created by the family.',
      },
      {
        kind: 'Improved',
        text: 'Screens fade in, and habit checks and progress feel a little more alive.',
      },
      {
        kind: 'Improved',
        text: 'An Observer who is the family reviewer can still approve points and change habits.',
      },
      {
        kind: 'Improved',
        text: 'The signed-in name and avatar stay visible, Missed is a circle, and family tracking starts January 1, 2027.',
      },
    ],
  },
  {
    version: '1.4.0',
    date: '2026-12-28',
    changes: [
      {
        kind: 'Improved',
        text: 'Habits sit in one grouped list, so more of the day fits on a phone.',
      },
      {
        kind: 'Improved',
        text: 'Log days keep the date on one line, with the day’s points on the right.',
      },
      {
        kind: 'Improved',
        text: 'Reward request steps stay on one row.',
      },
    ],
  },
  {
    version: '1.3.0',
    date: '2026-12-28',
    changes: [
      {
        kind: 'Improved',
        text: 'On phones, lists, calendars and reward cards leave a clear column for the Add button.',
      },
      {
        kind: 'Improved',
        text: 'The selected day in the week strip is a circle, and the day totals read as a quiet metric row.',
      },
      {
        kind: 'Improved',
        text: 'Log search sits beside the month filter, and Progress period controls stay on fewer rows.',
      },
    ],
  },
  {
    version: '1.2.0',
    date: '2026-12-28',
    changes: [
      {
        kind: 'Improved',
        text: 'On phones, the Add button stays clear of habit checks, reward requests and day links.',
      },
      {
        kind: 'Improved',
        text: 'Today’s date and week strip take less room, so more habits fit on a phone screen.',
      },
    ],
  },
  {
    version: '1.1.1',
    date: '2026-12-28',
    changes: [
      {
        kind: 'Improved',
        text: 'TickTick problems now appear in Family’s Needs you list and on the Family badge.',
      },
      { kind: 'Improved', text: 'The Missed button shows its name on phones.' },
      { kind: 'Improved', text: 'CSV exports keep notes that look like spreadsheet formulas as plain text.' },
      { kind: 'Fixed', text: 'Retrying a failed save from the message now finishes and closes the window.' },
      { kind: 'Fixed', text: 'A check-in tapped while something else is saving waits its turn.' },
      { kind: 'Fixed', text: 'Forms open More options when a hidden field needs attention.' },
      {
        kind: 'Fixed',
        text: 'Reward records with an unreadable approver or approval date are flagged for repair.',
      },
      { kind: 'Fixed', text: 'Changing TickTick sync settings only counts tasks finished from that day on.' },
      { kind: 'Fixed', text: 'TickTick sync no longer rechecks cancelled or finished bonus tasks.' },
    ],
  },
  {
    version: '1.1.0',
    date: '2026-12-28',
    changes: [
      { kind: 'New', text: 'An Add button for quick actions, with choices that fit your account.' },
      { kind: 'New', text: 'Dark mode that follows your device and remembers your choice.' },
      { kind: 'New', text: 'A Week view and a calendar for each habit in Progress.' },
      { kind: 'New', text: 'Optional TickTick sync that checks off a habit when school tasks are finished.' },
      { kind: 'New', text: 'This version history, in the corner of the app.' },
      {
        kind: 'Improved',
        text: 'Habits are quicker to check off, and a week strip makes changing days easy.',
      },
      {
        kind: 'Improved',
        text: 'Rewards are grouped by what you can afford and show each step of a request.',
      },
      { kind: 'Improved', text: 'The daily log has search and quick filters.' },
      { kind: 'Improved', text: 'Family puts approvals first and keeps settings in their own section.' },
      { kind: 'Improved', text: 'Bonus tasks can go back to in progress and have their own history.' },
      {
        kind: 'Fixed',
        text: 'Trying again after a dropped connection no longer saves the same thing twice.',
      },
      { kind: 'Fixed', text: 'Undo and messages now appear above open windows.' },
      { kind: 'Fixed', text: 'Unclear reward payments pause the wallet until a reviewer checks them.' },
      { kind: 'Fixed', text: 'Adding a habit today warns you before it removes a perfect-day bonus.' },
      { kind: 'Fixed', text: 'Import previews show exactly what will change.' },
    ],
  },
  {
    version: '1.0.0',
    date: '2026-12-28',
    changes: [
      { kind: 'New', text: 'Daily check-ins, habits, monthly and yearly progress, and a daily log.' },
      { kind: 'New', text: 'Rewards, approvals, deliveries, refunds and bonus tasks.' },
      { kind: 'New', text: 'Invite-only family accounts with reviewer, Khoi and viewer roles.' },
      { kind: 'New', text: 'Workbook import, backups and CSV exports.' },
    ],
  },
];
