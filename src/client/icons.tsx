import { isIconoirId, IconoirIcon } from './iconoir';

const PATHS = {
  today:
    'M12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6l1.4 1.4M17 17l1.4 1.4M5.6 18.4 7 17M17 7l1.4-1.4M16 12a4 4 0 1 1-8 0 4 4 0 0 1 8 0Z',
  progress: 'M4 20V10M10 20V4M16 20v-7M22 20H2',
  log: 'M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01',
  rewards: 'M4 11h16v9H4zM3 7h18v4H3zM12 7v13M12 7c-2-4-6-3-5 0M12 7c2-4 6-3 5 0',
  family: 'M3 11l9-7 9 7M5 10v10h14V10M10 20v-6h4v6',
  inbox: 'M4 6h16v12H4zM4 13h4l2 3h4l2-3h4',
  habits: 'M9 6h11M9 12h11M9 18h11M3.5 6l1.2 1.2L7 5M3.5 12l1.2 1.2L7 11M3.5 18l1.2 1.2L7 17',
  plus: 'M12 5v14M5 12h14',
  check: 'M5 12.5l4.5 4.5L19 7.5',
  x: 'M7 7l10 10M17 7 7 17',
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

const CATEGORY: [RegExp, string][] = [
  [/read|book/i, 'M2 5Q7 3 12 6Q17 3 22 5V20Q17 18 12 21Q7 18 2 20ZM12 6V21'],
  [/math|number/i, 'M4 7H10M7 4V10M15 7H21M4 15L10 21M4 21L10 15M15 16H21M15 20H21'],
  [/cod|program|tech/i, 'M8 8L4 12L8 16M16 8L20 12L16 16M13 6L11 18'],
  [/design|art|draw|creat|sketch/i, 'M4 20L9 8L14 16L20 4'],
  [/school|study|homework|learn/i, 'M8 6V3H16V6M5 9Q5 6 9 6H15Q19 6 19 9V21H5ZM5 12H19M10 15H14'],
  [/health|move|sport|exercis|active|fitness/i, 'M2 16L7 6L12 15L16 9L22 19H2ZM5 10H9M16 5h.1'],
  [/life|home|chore|help|tidy/i, 'M3 11L12 3L21 11M5 10V21H19V10M10 21V14H14V21'],
  [
    /music|piano|instrument/i,
    'M9 17V6L20 3V15M9 17a3 3 0 1 1-3-3q3 0 3 3ZM20 15a3 3 0 1 1-3-3q3 0 3 3ZM9 9L20 6',
  ],
  [/writ/i, 'M4 20L8 16L18 6L20 8L10 18L4 20Z'],
  [/science/i, 'M9 3H15M10 3V9L5 19H19L14 9V3'],
  [/language/i, 'M4 6H14M9 6V4M6 10C8 14 12 16 16 16M8 16C10 12 14 10 18 10'],
  [
    /kind|social|friend/i,
    'M8 11A3 3 0 1 0 8 5A3 3 0 0 0 8 11ZM16 12A2.5 2.5 0 1 0 16 7A2.5 2.5 0 0 0 16 12ZM3 20C3 16 6 14 8 14C10 14 13 16 13 20M13 20C13 17 15 15.5 17 15.5C19 15.5 21 17 21 20',
  ],
  [/sleep|rest/i, 'M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5Z'],
  [/choice/i, 'M3 4H21V20H3ZM7 4V20M17 4V20M3 9H7M17 9H21M3 15H7M17 15H21'],
  [/privilege|screen|game/i, 'M4 8H20V18H4ZM8 12H10M14 11V13M16 12H18'],
  [
    /experience|outing|activity|trip/i,
    'M12 21S5 14 5 9A7 7 0 0 1 19 9C19 14 12 21 12 21ZM12 11A2 2 0 1 0 12 7A2 2 0 0 0 12 11',
  ],
  [/item|treat|food/i, 'M4 11h16v9H4zM3 7h18v4H3zM12 7v13M12 7c-2-4-6-3-5 0M12 7c2-4 6-3 5 0'],
  [/milestone/i, 'M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9z'],
];

export function CategoryIcon({
  category,
  large,
  icon,
  photo,
}: {
  category: string | null | undefined;
  large?: boolean;
  icon?: string | null;
  photo?: string | null;
}) {
  const size = large ? 28 : 20;
  if (photo)
    return (
      <span className={`cat-icon photo ${large ? 'large' : ''}`} aria-hidden="true">
        <img src={photo} alt="" width={size} height={size} />
      </span>
    );
  if (icon && icon in PATHS) {
    return (
      <span className={`cat-icon ${large ? 'large' : ''}`} aria-hidden="true">
        <Icon name={icon as IconName} size={size} />
      </span>
    );
  }
  if (isIconoirId(icon)) {
    return (
      <span className={`cat-icon ${large ? 'large' : ''}`} aria-hidden="true">
        <IconoirIcon name={icon} size={size} />
      </span>
    );
  }
  const c = category?.trim() || 'General';
  const path = CATEGORY.find(([re]) => re.test(c))?.[1];
  return (
    <span className={`cat-icon ${large ? 'large' : ''} ${path ? '' : 'letter'}`} aria-hidden="true">
      {path ? (
        <svg
          viewBox="0 0 24 24"
          width={size}
          height={size}
          fill="none"
          stroke="currentColor"
          strokeWidth="1.85"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path d={path} />
        </svg>
      ) : (
        c[0].toUpperCase()
      )}
    </span>
  );
}
