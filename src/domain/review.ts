import { addDays, monthOf, weekIndex, type IsoDate } from './dates';

export const MEETING_MONTH = '2026-12';

export interface ReviewState {
  /** null follows the real calendar. */
  month: string | null;
  view: 'week' | 'month' | 'year';
  /** Start of the reviewed week; null follows the real calendar. */
  week?: IsoDate | null;
  meeting: boolean;
}

export const initialReview: ReviewState = { month: null, view: 'month', meeting: false };

export const meetingAvailable = (today: IsoDate) => monthOf(today) === MEETING_MONTH;

export const weekStart = (d: IsoDate) => addDays(d, -weekIndex(d));

export function resolveReview(state: ReviewState, today: IsoDate) {
  const meeting = state.meeting && meetingAvailable(today);
  const month = meeting ? MEETING_MONTH : (state.month ?? monthOf(today));
  const view = meeting && state.view === 'week' ? 'month' : state.view;
  return {
    month,
    year: Number(month.slice(0, 4)),
    week: state.week ?? weekStart(today),
    view,
    meeting,
    following: !meeting && (view === 'week' ? !state.week : state.month === null),
  };
}

export const enterMeeting = (s: ReviewState, today: IsoDate): ReviewState =>
  meetingAvailable(today) ? { ...s, meeting: true } : s;
export const exitMeeting = (s: ReviewState): ReviewState => ({ ...s, meeting: false });
