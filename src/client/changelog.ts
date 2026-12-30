export interface Change {
  kind: 'New' | 'Improved' | 'Fixed';
  text: string;
}
export interface Release {
  version: string;
  date: string;
  changes: Change[];
}

/** Official launch. Before this date the app shows 1.0.0 and hides the update log. */
export const LAUNCH_DATE = '2027-01-01';

/**
 * After launch, add one entry per day of changes.
 * A minor update that covers that day's changes uses the next patch version, such as 1.0.1.
 * Use the real release date.
 */
export const CHANGELOG: Release[] = [
  {
    version: '1.0.0',
    date: LAUNCH_DATE,
    changes: [{ kind: 'New', text: 'Khoi Points opens for the family.' }],
  },
];
