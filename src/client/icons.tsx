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

const CATEGORY: [RegExp, string][] = [
  [/read|book/i, 'M5 5h6a2 2 0 0 1 2 2v12H7a2 2 0 0 0-2 2V5Zm14 0h-6a2 2 0 0 0-2 2v12h6a2 2 0 0 1 2 2V5Z'],
  [/math|number/i, 'M6 8h12M6 16h12M9 5v6M15 13v6'],
  [/cod|program|tech/i, 'M8 8 4 12l4 4M16 8l4 4-4 4M13 6l-2 12'],
  [/design|art|draw|creat|sketch/i, 'M4 16c4-8 6-8 8-4s4 4 8-4M5 19h14'],
  [/school|study|homework|learn/i, 'M4 10 12 6l8 4-8 4-8-4Zm2 2v5c2 1.5 8 1.5 10 0v-5'],
  [/health|move|sport|exercis|active|fitness/i, 'M12 5a2 2 0 1 0 0-0.1M8 21l2-6 2 2 2-2 2 6M7 11h10'],
  [/life|home|chore|help|tidy/i, 'M4 11 12 5l8 6v8H4v-8Zm6 8v-5h4v5'],
  [
    /music|piano|instrument/i,
    'M9 18a2 2 0 1 1-4 0 2 2 0 0 1 4 0Zm10-2a2 2 0 1 1-4 0 2 2 0 0 1 4 0ZM9 18V7l10-2v11',
  ],
  [/writ/i, 'M5 19h4L19 9l-4-4L5 15v4Zm10-12 4 4'],
  [/science/i, 'M9 4h6M10 4v6l-5 8h14l-5-8V4'],
  [/language/i, 'M5 6h9M9 6c0 6-2 9-5 11M8 10c2 3 5 5 8 6M14 18l3-8 3 8'],
  [
    /kind|social|friend/i,
    'M8 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6Zm8 0a3 3 0 1 0 0-6 3 3 0 0 0 0 6ZM4 19c.5-3 2.5-5 4-5s3.5 2 4 5m4 0c.5-3 2.5-5 4-5s3.5 2 4 5',
  ],
  [/sleep|rest/i, 'M16 4a7 7 0 1 0 4 12 8 8 0 0 1-4-12Z'],
  [/choice/i, 'M5 7h14v10H5zM9 7V5h6v2'],
  [/privilege|screen|game/i, 'M7 9h10v7H7zM9 12h.01M15 12h2M15 14h2'],
  [
    /experience|outing|activity|trip/i,
    'M12 21s7-5.2 7-11a7 7 0 1 0-14 0c0 5.8 7 11 7 11Zm0-8a3 3 0 1 0 0-6 3 3 0 0 0 0 6Z',
  ],
  [/item|treat|food/i, 'M12 4v3M7 10h10l-1 9H8L7 10Zm2-3c0 2 6 2 6 0'],
  [/milestone/i, 'M8 20h8M12 16v4M7 5h10l-1 7a4 4 0 0 1-8 0L7 5Z'],
];

export function CategoryIcon({ category, large }: { category: string | null | undefined; large?: boolean }) {
  const c = category?.trim() || 'General';
  const path = CATEGORY.find(([re]) => re.test(c))?.[1];
  return (
    <span className={`cat-icon ${large ? 'large' : ''} ${path ? '' : 'letter'}`} aria-hidden="true">
      {path ? (
        <svg
          viewBox="0 0 24 24"
          width={large ? 28 : 22}
          height={large ? 28 : 22}
          fill="none"
          stroke="currentColor"
          strokeWidth="1.8"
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
