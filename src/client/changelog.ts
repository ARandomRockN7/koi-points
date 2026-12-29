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
    version: '1.0',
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
        kind: 'New',
        text: 'Daily check-ins, habits, progress, a daily log, rewards, and bonus tasks.',
      },
      {
        kind: 'New',
        text: 'Plans holds goals, projects with a shared timeline, and core daily tasks. Points for a day stay on hold until that day’s core tasks are done.',
      },
      {
        kind: 'Improved',
        text: 'An Observer who is the family reviewer can still approve points and change habits.',
      },
      {
        kind: 'Improved',
        text: 'The signed-in name and avatar stay visible, Missed is a circle, and family tracking starts January 1, 2027.',
      },
      {
        kind: 'Improved',
        text: 'Habits and rewards use local pictures, and repeated labels were taken off the screens.',
      },
      {
        kind: 'Fixed',
        text: 'On a phone, every point value stays readable, and the version badge sits above the bottom bar.',
      },
      {
        kind: 'Improved',
        text: 'The phone bar has five buttons. Plans, habits, and review sit under More.',
      },
      {
        kind: 'Improved',
        text: 'Today shows the perfect-day bonus, and Point values opens the full list when you want it.',
      },
      {
        kind: 'Improved',
        text: 'The app opens on Khoi’s record. Review holds requests and settings.',
      },
      {
        kind: 'Improved',
        text: 'Progress, the log, rewards, plans, and review show a short summary first. Longer lists open when you ask for them.',
      },
      {
        kind: 'Improved',
        text: 'Progress shows the current streak, best streak, and completion rate. Extra numbers stay behind More numbers.',
      },
      {
        kind: 'New',
        text: 'Progress charts show points and habit completion over time. Days before tracking stay empty.',
      },
      {
        kind: 'New',
        text: 'Progress shows a simple habit history. Weeks run Monday through Sunday.',
      },
      {
        kind: 'Improved',
        text: 'Progress charts and stats have visible labels, larger tap targets, keyboard controls, and clearer contrast.',
      },
      {
        kind: 'New',
        text: 'Habits, tasks, goals, projects, and rewards can use a picture from a grouped gallery, or a custom upload. The picker uses labelled controls, 44px targets, and keyboard group tabs.',
      },
      {
        kind: 'Improved',
        text: 'Goals is a named page. Add can create a habit, bonus task, reward, goal, project, or core task.',
      },
      {
        kind: 'Improved',
        text: 'The daily log shows points, who acted, and why. Streaks stay on Progress.',
      },
      {
        kind: 'Improved',
        text: 'Goals, Add, and the log keep visible labels, 44-pixel targets, and a clear keyboard focus ring.',
      },
      {
        kind: 'Improved',
        text: 'Create forms use Title instead of Name, and Live and Testing stay on separate records.',
      },
      {
        kind: 'Improved',
        text: 'Settings can export the workspace, import a snapshot, and restore a backup.',
      },
      {
        kind: 'Improved',
        text: 'Title forms, the Live and Testing switch, More options, and Settings export use larger tap targets and clearer keyboard and loading states.',
      },
      {
        kind: 'Improved',
        text: 'Today, Progress, the log, rewards, plans, habits, and review show more of the numbers already in the record.',
      },
    ],
  },
];
