import type { Profile } from '../domain/types';
import { isArtPicture, isUploadPicture } from '../shared/pictures';
import { useApp } from './ui';

const PATHS = {
  today:
    'M12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6l1.4 1.4M17 17l1.4 1.4M5.6 18.4 7 17M17 7l1.4-1.4M16 12a4 4 0 1 1-8 0 4 4 0 0 1 8 0Z',
  progress: 'M4 20V10M10 20V4M16 20v-7M22 20H2',
  log: 'M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01',
  rewards: 'M4 11h16v9H4zM3 7h18v4H3zM12 7v13M12 7c-2-4-6-3-5 0M12 7c2-4 6-3 5 0',
  family: 'M3 11l9-7 9 7M5 10v10h14V10M10 20v-6h4v6',
  habits: 'M9 6h11M9 12h11M9 18h11M3.5 6l1.2 1.2L7 5M3.5 12l1.2 1.2L7 11M3.5 18l1.2 1.2L7 17',
  plus: 'M12 5v14M5 12h14',
  check: 'M5 12.5l4.5 4.5L19 7.5',
  more: 'M5 12h.01M12 12h.01M19 12h.01',
  left: 'M15 5l-7 7 7 7',
  right: 'M9 5l7 7-7 7',
  down: 'M5 9l7 7 7-7',
  moon: 'M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5Z',
  sun: 'M12 2v2M12 20v2M2 12h2M20 12h2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4M16 12a4 4 0 1 1-8 0 4 4 0 0 1 8 0Z',
  calendar: 'M4 6h16v14H4zM4 10h16M8 3v4M16 3v4',
  task: 'M5 4h14v16H5zM9 12l2 2 4-4',
  target: 'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0ZM16 12a4 4 0 1 1-8 0 4 4 0 0 1 8 0Z',
  note: 'M5 4h14v11l-5 5H5zM14 20v-5h5',
  star: 'M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9z',
  refund: 'M9 14 4 9l5-5M4 9h11a5 5 0 0 1 0 10h-3',
  sync: 'M20 11a8 8 0 0 0-14.5-4.5L4 8M4 4v4h4M4 13a8 8 0 0 0 14.5 4.5L20 16M20 20v-4h-4',
};

export type IconName = keyof typeof PATHS;

export function Icon({ name, size = 20 }: { name: IconName; size?: number }) {
  return (
    <svg
      className="icon"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={name === 'more' ? 3.2 : 2}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      <path d={PATHS[name]} />
    </svg>
  );
}

const PICTURES: [RegExp, string][] = [
  [/dessert|sweet|ice cream/i, 'dessert'],
  [/movie|film|cinema/i, 'movie'],
  [/game|screen|console|privilege/i, 'game'],
  [/outing|shared activity|experience|trip|park/i, 'outing'],
  [/treat|snack|item/i, 'treat'],
  [/trophy|milestone|bigger agreed/i, 'trophy'],
  [/tidy|clean|prepare/i, 'tidy'],
  [/help at home|chore|life skill/i, 'help'],
  [/read|book/i, 'reading'],
  [/math|number/i, 'math'],
  [/cod|program|tech/i, 'coding'],
  [/design|art|draw|creat|sketch/i, 'design'],
  [/school|study|homework|learn/i, 'school'],
  [/health|move|sport|exercis|active|fitness/i, 'health'],
  [/music|piano|instrument/i, 'music'],
  [/writ/i, 'writing'],
  [/science/i, 'science'],
  [/choice/i, 'choice'],
  [/home|help/i, 'help'],
];

export function pictureFor(name?: string | null, category?: string | null) {
  const text = `${name ?? ''} ${category ?? ''}`.trim();
  return PICTURES.find(([re]) => re.test(text))?.[1] ?? 'general';
}

export function pictureSrc(
  picture: string | null | undefined,
  name?: string | null,
  category?: string | null,
  profile?: Profile,
) {
  if (picture && isUploadPicture(picture) && profile)
    return `/api/workspaces/${profile}/pictures/${picture.slice(7)}`;
  if (picture && isArtPicture(picture)) return `/art/${picture.slice(4)}.svg`;
  return `/art/${pictureFor(name, category)}.svg`;
}

export function CategoryIcon({
  category,
  name,
  picture,
  large,
}: {
  category: string | null | undefined;
  name?: string | null;
  picture?: string | null;
  large?: boolean;
}) {
  const { profile } = useApp();
  return (
    <span className={`cat-icon ${large ? 'large' : ''}`} aria-hidden="true">
      <img
        src={pictureSrc(picture, name, category, profile)}
        alt=""
        width={large ? 56 : 40}
        height={large ? 56 : 40}
      />
    </span>
  );
}
