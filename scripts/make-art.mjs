import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const dir = join(dirname(fileURLToPath(import.meta.url)), '..', 'public', 'art');
mkdirSync(dir, { recursive: true });

const tile = (bg, body) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128" role="img">
  <rect width="128" height="128" rx="28" fill="${bg}"/>
  ${body}
</svg>
`;

const art = {
  apple: tile(
    '#FFE0D6',
    `<ellipse cx="64" cy="74" rx="28" ry="30" fill="#E25B45"/>
  <ellipse cx="54" cy="66" rx="8" ry="12" fill="#F08A78"/>
  <path d="M64 46c0-12 10-18 18-16-2 10-10 16-18 16Z" fill="#3E9B62"/>
  <rect x="61" y="40" width="6" height="12" rx="2" fill="#8A5A32"/>`,
  ),
  banana: tile(
    '#FFF3C4',
    `<path d="M34 78c8 22 52 28 66 4 2-4-2-8-6-6-16 12-42 8-50-8-2-4-8-2-10 10Z" fill="#F0C43A"/>
  <path d="M36 76c10 16 42 22 58 6" fill="none" stroke="#E0A820" stroke-width="3"/>
  <rect x="92" y="70" width="8" height="8" rx="2" fill="#8A5A32"/>`,
  ),
  pizza: tile(
    '#FFE8C8',
    `<path d="M64 22 104 104H24Z" fill="#F0C43A"/>
  <path d="M64 34 94 98H34Z" fill="#F4D56A"/>
  <circle cx="58" cy="62" r="6" fill="#E25B45"/>
  <circle cx="74" cy="78" r="6" fill="#E25B45"/>
  <circle cx="52" cy="84" r="5" fill="#C44536"/>
  <path d="M24 104h80" stroke="#D9A441" stroke-width="6" stroke-linecap="round"/>`,
  ),
  sandwich: tile(
    '#F8E6C8',
    `<rect x="28" y="40" width="72" height="16" rx="8" fill="#E8B86A"/>
  <rect x="30" y="54" width="68" height="10" rx="3" fill="#7FBF6A"/>
  <rect x="30" y="64" width="68" height="10" rx="3" fill="#E25B45"/>
  <rect x="30" y="74" width="68" height="10" rx="3" fill="#F4D56A"/>
  <rect x="28" y="82" width="72" height="16" rx="8" fill="#D9A05A"/>`,
  ),
  soup: tile(
    '#FDE8D0',
    `<ellipse cx="64" cy="86" rx="36" ry="16" fill="#E8B86A"/>
  <path d="M28 70c0 18 16 30 36 30s36-12 36-30Z" fill="#F0C43A"/>
  <ellipse cx="64" cy="70" rx="36" ry="12" fill="#F6D98A"/>
  <path d="M50 48c0 8 6 8 6 16M64 44c0 8 6 8 6 16M78 48c0 8 6 8 6 16" fill="none" stroke="#C9A36A" stroke-width="3" stroke-linecap="round"/>`,
  ),
  rice: tile(
    '#F4F0E4',
    `<ellipse cx="64" cy="90" rx="34" ry="12" fill="#D9C7A0"/>
  <path d="M30 70c0 16 15 28 34 28s34-12 34-28Z" fill="#F7F1DE"/>
  <ellipse cx="64" cy="70" rx="34" ry="12" fill="#FFFDF6"/>
  <circle cx="52" cy="68" r="3" fill="#E8D7B0"/>
  <circle cx="66" cy="64" r="3" fill="#E8D7B0"/>
  <circle cx="76" cy="70" r="3" fill="#E8D7B0"/>`,
  ),
  salad: tile(
    '#E3F3D8',
    `<ellipse cx="64" cy="88" rx="36" ry="14" fill="#C4E6DC"/>
  <path d="M28 72c2 18 16 28 36 28s34-10 36-28Z" fill="#7FBF6A"/>
  <circle cx="50" cy="62" r="12" fill="#3E9B62"/>
  <circle cx="70" cy="58" r="14" fill="#5AAA4A"/>
  <circle cx="82" cy="68" r="10" fill="#E25B45"/>
  <circle cx="58" cy="72" r="6" fill="#F0C43A"/>`,
  ),
  pasta: tile(
    '#FFE8C8',
    `<ellipse cx="64" cy="90" rx="36" ry="12" fill="#E8B86A"/>
  <path d="M28 68c0 18 16 30 36 30s36-12 36-30Z" fill="#F4D56A"/>
  <path d="M40 62c8 10 16-8 24 2s16-8 24 2" fill="none" stroke="#E0A820" stroke-width="4"/>
  <path d="M42 74c8 10 16-8 24 2s16-8 22 2" fill="none" stroke="#D9A441" stroke-width="4"/>
  <circle cx="70" cy="58" r="7" fill="#E25B45"/>`,
  ),
  eggs: tile(
    '#FFF6D8',
    `<ellipse cx="50" cy="74" rx="18" ry="24" fill="#FFFDF6"/>
  <ellipse cx="78" cy="70" rx="18" ry="24" fill="#FFF8EA"/>
  <circle cx="50" cy="78" r="8" fill="#F0C43A"/>
  <circle cx="78" cy="74" r="8" fill="#E8B86A"/>`,
  ),
  bread: tile(
    '#F8E6C8',
    `<path d="M28 78c0-24 16-40 36-40s36 16 36 40v12H28Z" fill="#E8B86A"/>
  <path d="M36 78c0-18 12-30 28-30s28 12 28 30" fill="#F0C98A"/>
  <path d="M48 58c4 8 4 16 0 24M64 54c4 8 4 18 0 26M80 58c4 8 4 16 0 24" fill="none" stroke="#D9A05A" stroke-width="3"/>`,
  ),
  'ice-cream': tile(
    '#FFE4F0',
    `<path d="M46 70h36l-8 40H54Z" fill="#E8B86A"/>
  <circle cx="64" cy="52" r="22" fill="#F7A8C4"/>
  <circle cx="50" cy="58" r="12" fill="#FFF4F7"/>
  <circle cx="78" cy="56" r="12" fill="#E25B45"/>
  <circle cx="64" cy="40" r="8" fill="#C44536"/>`,
  ),
  cookie: tile(
    '#F8E6C8',
    `<circle cx="64" cy="66" r="32" fill="#D9A05A"/>
  <circle cx="52" cy="56" r="5" fill="#6B3E22"/>
  <circle cx="74" cy="60" r="4" fill="#6B3E22"/>
  <circle cx="60" cy="76" r="5" fill="#6B3E22"/>
  <circle cx="78" cy="78" r="4" fill="#6B3E22"/>
  <circle cx="48" cy="74" r="3" fill="#6B3E22"/>`,
  ),
  cake: tile(
    '#FFE4F0',
    `<rect x="30" y="70" width="68" height="28" rx="6" fill="#F7A8C4"/>
  <rect x="30" y="58" width="68" height="16" rx="4" fill="#FFF4F7"/>
  <rect x="36" y="46" width="56" height="16" rx="4" fill="#E25B45"/>
  <rect x="60" y="30" width="8" height="18" rx="2" fill="#F0C43A"/>
  <circle cx="64" cy="28" r="5" fill="#E25B45"/>`,
  ),
  candy: tile(
    '#F3E4FF',
    `<circle cx="64" cy="64" r="18" fill="#E25B45"/>
  <path d="M46 64 28 50v28Z" fill="#6A58C9"/>
  <path d="M82 64 100 50v28Z" fill="#6A58C9"/>
  <circle cx="58" cy="58" r="4" fill="#F7A8C4"/>`,
  ),
  chocolate: tile(
    '#F3E0D0',
    `<rect x="30" y="36" width="68" height="60" rx="8" fill="#6B3E22"/>
  <path d="M30 56h68M30 76h68M52 36v60M76 36v60" stroke="#8A5A32" stroke-width="3"/>
  <rect x="36" y="42" width="12" height="10" rx="2" fill="#8A5A32"/>`,
  ),
  cupcake: tile(
    '#FFE4F0',
    `<path d="M40 70h48l-6 34H46Z" fill="#E8B86A"/>
  <path d="M36 70c0-18 12-30 28-30s28 12 28 30Z" fill="#F7A8C4"/>
  <circle cx="64" cy="40" r="8" fill="#E25B45"/>
  <path d="M46 78h36M48 88h32" stroke="#D9A05A" stroke-width="3"/>`,
  ),
  donut: tile(
    '#FFE8C8',
    `<circle cx="64" cy="66" r="32" fill="#E8B86A"/>
  <circle cx="64" cy="66" r="32" fill="none" stroke="#F7A8C4" stroke-width="10"/>
  <circle cx="64" cy="66" r="12" fill="#FFF6E8"/>
  <circle cx="50" cy="50" r="3" fill="#6A58C9"/>
  <circle cx="78" cy="54" r="3" fill="#3E9B62"/>
  <circle cx="74" cy="80" r="3" fill="#E25B45"/>`,
  ),
  popsicle: tile(
    '#D9F0FF',
    `<rect x="46" y="24" width="36" height="64" rx="18" fill="#5AA7E0"/>
  <rect x="46" y="24" width="36" height="28" rx="14" fill="#E25B45"/>
  <rect x="60" y="86" width="8" height="22" rx="3" fill="#E8B86A"/>`,
  ),
  controller: tile(
    '#E4ECFF',
    `<rect x="22" y="48" width="84" height="40" rx="18" fill="#3D4F73"/>
  <circle cx="44" cy="68" r="8" fill="#8FA4C8"/>
  <circle cx="86" cy="62" r="5" fill="#E25B45"/>
  <circle cx="96" cy="72" r="5" fill="#F0C43A"/>
  <rect x="40" y="64" width="8" height="8" fill="#D9E4F5"/>`,
  ),
  'board-game': tile(
    '#E8F0D8',
    `<rect x="28" y="28" width="72" height="72" rx="8" fill="#F7F1DE"/>
  <path d="M28 52h72M28 76h72M52 28v72M76 28v72" stroke="#C4B48A" stroke-width="3"/>
  <circle cx="40" cy="40" r="6" fill="#E25B45"/>
  <circle cx="88" cy="88" r="6" fill="#3E9B62"/>
  <rect x="58" y="58" width="12" height="12" rx="2" fill="#5AA7E0"/>`,
  ),
  puzzle: tile(
    '#E4F3FF',
    `<path d="M30 40h28c0-8 12-8 12 0h28v28c8 0 8 12 0 12v28H70c0-8-12-8-12 0H30V80c-8 0-8-12 0-12Z" fill="#5AA7E0"/>
  <path d="M70 40h28v28c8 0 8 12 0 12v28H70" fill="#3E7FBF"/>`,
  ),
  cards: tile(
    '#F3E4FF',
    `<rect x="30" y="34" width="40" height="58" rx="6" fill="#FFFDF6" transform="rotate(-12 50 63)"/>
  <rect x="54" y="32" width="40" height="58" rx="6" fill="#FFFFFF" stroke="#C9D5DE"/>
  <path d="M74 50c6 8 6 8 0 16-6-8-6-8 0-16Z" fill="#E25B45"/>`,
  ),
  dice: tile(
    '#FFE8C8',
    `<rect x="30" y="34" width="48" height="48" rx="8" fill="#FFFDF6" stroke="#C9D5DE"/>
  <rect x="54" y="50" width="44" height="44" rx="8" fill="#3D4F73"/>
  <circle cx="46" cy="50" r="4" fill="#17243A"/>
  <circle cx="62" cy="66" r="4" fill="#17243A"/>
  <circle cx="68" cy="64" r="4" fill="#F0C43A"/>
  <circle cx="84" cy="80" r="4" fill="#F0C43A"/>`,
  ),
  blocks: tile(
    '#E8F0D8',
    `<rect x="28" y="68" width="32" height="32" rx="4" fill="#E25B45"/>
  <rect x="64" y="68" width="32" height="32" rx="4" fill="#5AA7E0"/>
  <rect x="46" y="32" width="32" height="32" rx="4" fill="#F0C43A"/>
  <rect x="50" y="40" width="10" height="10" rx="2" fill="#FFF6D8"/>`,
  ),
  chess: tile(
    '#E8EDF4',
    `<path d="M50 96h28l-4-16H54Z" fill="#3D4F73"/>
  <rect x="46" y="96" width="36" height="8" rx="2" fill="#233D68"/>
  <circle cx="64" cy="40" r="10" fill="#3D4F73"/>
  <path d="M52 52h24l6 28H46Z" fill="#3D4F73"/>`,
  ),
  yoyo: tile(
    '#FFE0D6',
    `<circle cx="64" cy="70" r="28" fill="#E25B45"/>
  <circle cx="64" cy="70" r="12" fill="#F7A8C4"/>
  <path d="M64 42V22" stroke="#3D4F73" stroke-width="3"/>
  <circle cx="64" cy="20" r="5" fill="#3D4F73"/>`,
  ),
  tv: tile(
    '#E4ECFF',
    `<rect x="22" y="30" width="84" height="56" rx="8" fill="#3D4F73"/>
  <rect x="28" y="36" width="72" height="44" rx="4" fill="#7EC8E8"/>
  <rect x="54" y="86" width="20" height="8" fill="#3D4F73"/>
  <rect x="42" y="94" width="44" height="6" rx="2" fill="#233D68"/>`,
  ),
  tablet: tile(
    '#E4F3FF',
    `<rect x="34" y="20" width="60" height="88" rx="10" fill="#3D4F73"/>
  <rect x="40" y="30" width="48" height="64" rx="3" fill="#7EC8E8"/>
  <circle cx="64" cy="100" r="3" fill="#8FA4C8"/>`,
  ),
  laptop: tile(
    '#E8EDF4',
    `<rect x="28" y="30" width="72" height="48" rx="6" fill="#3D4F73"/>
  <rect x="34" y="36" width="60" height="36" rx="2" fill="#7EC8E8"/>
  <path d="M18 86h92l-8 12H26Z" fill="#8FA4C8"/>`,
  ),
  phone: tile(
    '#E4ECFF',
    `<rect x="42" y="18" width="44" height="92" rx="10" fill="#3D4F73"/>
  <rect x="48" y="30" width="32" height="64" rx="2" fill="#7EC8E8"/>
  <rect x="56" y="22" width="16" height="4" rx="2" fill="#8FA4C8"/>`,
  ),
  monitor: tile(
    '#E8EDF4',
    `<rect x="20" y="26" width="88" height="58" rx="8" fill="#3D4F73"/>
  <rect x="26" y="32" width="76" height="46" rx="3" fill="#7EC8E8"/>
  <rect x="58" y="84" width="12" height="12" fill="#3D4F73"/>
  <rect x="44" y="96" width="40" height="6" rx="2" fill="#233D68"/>`,
  ),
  headphones: tile(
    '#F3E4FF',
    `<path d="M32 70c0-22 14-38 32-38s32 16 32 38" fill="none" stroke="#3D4F73" stroke-width="8"/>
  <rect x="24" y="64" width="18" height="28" rx="8" fill="#6A58C9"/>
  <rect x="86" y="64" width="18" height="28" rx="8" fill="#6A58C9"/>`,
  ),
  park: tile(
    '#DFF3D8',
    `<rect x="0" y="88" width="128" height="40" fill="#7FBF6A"/>
  <circle cx="40" cy="62" r="20" fill="#3E9B62"/>
  <rect x="36" y="74" width="8" height="22" fill="#8A5A32"/>
  <circle cx="86" cy="70" r="16" fill="#5AAA4A"/>
  <rect x="82" y="80" width="8" height="16" fill="#8A5A32"/>
  <circle cx="64" cy="36" r="12" fill="#F0C43A"/>`,
  ),
  zoo: tile(
    '#F8E6C8',
    `<ellipse cx="64" cy="78" rx="30" ry="24" fill="#E8B86A"/>
  <circle cx="50" cy="70" r="5" fill="#3D2A1A"/>
  <circle cx="78" cy="70" r="5" fill="#3D2A1A"/>
  <ellipse cx="64" cy="84" rx="8" ry="6" fill="#C4894A"/>
  <circle cx="40" cy="52" r="10" fill="#E8B86A"/>
  <circle cx="88" cy="52" r="10" fill="#E8B86A"/>`,
  ),
  beach: tile(
    '#D9F0FF',
    `<rect x="0" y="84" width="128" height="44" fill="#F0C43A"/>
  <path d="M0 84c20-10 40 8 64 0s44 8 64 0v12H0Z" fill="#5AA7E0"/>
  <circle cx="96" cy="36" r="12" fill="#F0C43A"/>
  <path d="M40 84 52 48h6L50 84Z" fill="#8A5A32"/>
  <path d="M54 50c16-4 28 8 22 16-10-4-16-8-22-16Z" fill="#E25B45"/>`,
  ),
  museum: tile(
    '#E8EDF4',
    `<path d="M20 52 64 24l44 28Z" fill="#8FA4C8"/>
  <rect x="28" y="52" width="72" height="48" fill="#D9E4F5"/>
  <rect x="36" y="60" width="10" height="40" fill="#3D4F73"/>
  <rect x="58" y="60" width="10" height="40" fill="#3D4F73"/>
  <rect x="80" y="60" width="10" height="40" fill="#3D4F73"/>
  <rect x="24" y="100" width="80" height="8" fill="#3D4F73"/>`,
  ),
  picnic: tile(
    '#E3F3D8',
    `<rect x="24" y="70" width="80" height="28" rx="4" fill="#E25B45"/>
  <path d="M24 70h80v10H24Z" fill="#FFFDF6"/>
  <path d="M34 70v28M54 70v28M74 70v28M94 70v28" stroke="#FFFDF6" stroke-width="4"/>
  <circle cx="50" cy="52" r="12" fill="#F0C43A"/>
  <rect x="70" y="44" width="22" height="16" rx="3" fill="#E8B86A"/>`,
  ),
  camping: tile(
    '#DFF3D8',
    `<path d="M20 100 64 28l44 72Z" fill="#3E9B62"/>
  <path d="M64 28 84 100H44Z" fill="#5AAA4A"/>
  <path d="M64 70 76 100H52Z" fill="#F8E6C8"/>
  <circle cx="28" cy="36" r="8" fill="#F0C43A"/>`,
  ),
  playground: tile(
    '#FFE8C8',
    `<rect x="24" y="40" width="8" height="64" fill="#8A5A32"/>
  <rect x="96" y="40" width="8" height="64" fill="#8A5A32"/>
  <rect x="24" y="40" width="80" height="8" fill="#E25B45"/>
  <path d="M48 48v28" stroke="#3D4F73" stroke-width="3"/>
  <rect x="40" y="74" width="20" height="8" rx="2" fill="#5AA7E0"/>
  <path d="M78 48 70 96h16Z" fill="#F0C43A"/>`,
  ),
  soccer: tile(
    '#E3F3D8',
    `<circle cx="64" cy="66" r="32" fill="#FFFDF6" stroke="#3D4F73" stroke-width="3"/>
  <polygon points="64,46 76,56 72,70 56,70 52,56" fill="#3D4F73"/>
  <path d="M64 34v12M40 54l12 2M88 54l-12 2M46 86l10-16M82 86l-10-16" stroke="#3D4F73" stroke-width="3"/>`,
  ),
  basketball: tile(
    '#FFE0D6',
    `<circle cx="64" cy="66" r="32" fill="#E08A3C"/>
  <path d="M32 66h64M64 34v64M40 44c16 12 32 12 48 0M40 88c16-12 32-12 48 0" fill="none" stroke="#6B3E22" stroke-width="3"/>`,
  ),
  swim: tile(
    '#D9F0FF',
    `<circle cx="78" cy="40" r="10" fill="#E8B86A"/>
  <path d="M30 78c12-10 20 8 34 0s22 8 34 0" fill="none" stroke="#5AA7E0" stroke-width="5"/>
  <path d="M28 94c12-10 20 8 34 0s22 8 34 0" fill="none" stroke="#3E7FBF" stroke-width="5"/>
  <path d="M50 70c8-16 20-22 34-18" fill="none" stroke="#E8B86A" stroke-width="6" stroke-linecap="round"/>`,
  ),
  tennis: tile(
    '#E3F3D8',
    `<circle cx="64" cy="66" r="30" fill="#C6E05A"/>
  <path d="M40 50c16 8 32 8 48 0M40 82c16-8 32-8 48 0" fill="none" stroke="#FFFDF6" stroke-width="4"/>`,
  ),
  skate: tile(
    '#E4ECFF',
    `<rect x="24" y="58" width="80" height="16" rx="8" fill="#E25B45"/>
  <circle cx="42" cy="86" r="10" fill="#3D4F73"/>
  <circle cx="86" cy="86" r="10" fill="#3D4F73"/>
  <circle cx="42" cy="86" r="4" fill="#8FA4C8"/>
  <circle cx="86" cy="86" r="4" fill="#8FA4C8"/>`,
  ),
  run: tile(
    '#FFE8C8',
    `<circle cx="78" cy="32" r="10" fill="#E8B86A"/>
  <path d="M70 46 52 70l18 8 8 24" fill="none" stroke="#3D4F73" stroke-width="6" stroke-linecap="round"/>
  <path d="M58 62 36 54M70 78l22 6" fill="none" stroke="#3D4F73" stroke-width="6" stroke-linecap="round"/>`,
  ),
  yoga: tile(
    '#F3E4FF',
    `<circle cx="64" cy="32" r="10" fill="#E8B86A"/>
  <path d="M64 44v24M40 86c8-16 16-18 24-18s16 2 24 18" fill="none" stroke="#6A58C9" stroke-width="6" stroke-linecap="round"/>
  <path d="M48 62h32" stroke="#6A58C9" stroke-width="6" stroke-linecap="round"/>`,
  ),
  baseball: tile(
    '#FFF6D8',
    `<circle cx="64" cy="66" r="30" fill="#FFFDF6" stroke="#C9D5DE" stroke-width="3"/>
  <path d="M46 42c8 16 8 32 0 48M82 42c-8 16-8 32 0 48" fill="none" stroke="#E25B45" stroke-width="3"/>`,
  ),
  backpack: tile(
    '#E4ECFF',
    `<rect x="34" y="40" width="60" height="64" rx="14" fill="#3E7FBF"/>
  <rect x="46" y="28" width="36" height="18" rx="8" fill="#5AA7E0"/>
  <rect x="46" y="62" width="36" height="22" rx="6" fill="#7EC8E8"/>
  <rect x="58" y="70" width="12" height="6" rx="2" fill="#F0C43A"/>`,
  ),
  pencil: tile(
    '#FFF3C4',
    `<path d="M36 96 84 28l16 12-48 68H36Z" fill="#F0C43A"/>
  <path d="M84 28 100 40 92 48 76 36Z" fill="#E8B86A"/>
  <path d="M36 96h16l-8 12Z" fill="#E25B45"/>
  <path d="M44 88 88 32" stroke="#E0A820" stroke-width="3"/>`,
  ),
  calculator: tile(
    '#E8EDF4',
    `<rect x="36" y="22" width="56" height="84" rx="8" fill="#3D4F73"/>
  <rect x="44" y="30" width="40" height="16" rx="3" fill="#7EC8E8"/>
  <circle cx="50" cy="60" r="5" fill="#8FA4C8"/>
  <circle cx="64" cy="60" r="5" fill="#8FA4C8"/>
  <circle cx="78" cy="60" r="5" fill="#F0C43A"/>
  <circle cx="50" cy="76" r="5" fill="#8FA4C8"/>
  <circle cx="64" cy="76" r="5" fill="#8FA4C8"/>
  <circle cx="78" cy="76" r="5" fill="#8FA4C8"/>
  <circle cx="50" cy="92" r="5" fill="#8FA4C8"/>
  <circle cx="64" cy="92" r="5" fill="#8FA4C8"/>
  <circle cx="78" cy="92" r="5" fill="#E25B45"/>`,
  ),
  globe: tile(
    '#D9F0FF',
    `<circle cx="64" cy="62" r="30" fill="#5AA7E0"/>
  <ellipse cx="64" cy="62" rx="14" ry="30" fill="none" stroke="#D9F0FF" stroke-width="3"/>
  <path d="M34 62h60M40 46h48M40 78h48" stroke="#D9F0FF" stroke-width="3"/>
  <path d="M48 50c8 6 10 4 16 10 8-8 14-4 20 2" fill="#3E9B62"/>
  <rect x="60" y="92" width="8" height="12" fill="#3D4F73"/>
  <rect x="48" y="102" width="32" height="6" rx="2" fill="#3D4F73"/>`,
  ),
  notebook: tile(
    '#FFE8C8',
    `<rect x="34" y="24" width="64" height="84" rx="6" fill="#FFFDF6" stroke="#C9D5DE"/>
  <rect x="34" y="24" width="12" height="84" fill="#E25B45"/>
  <path d="M56 44h32M56 58h32M56 72h24" stroke="#8FA4C8" stroke-width="3"/>`,
  ),
  ruler: tile(
    '#FFF3C4',
    `<rect x="22" y="52" width="84" height="24" rx="4" fill="#F0C43A" transform="rotate(-18 64 64)"/>
  <path d="M36 58v8M48 54v12M60 58v8M72 54v12M84 58v8" stroke="#8A5A32" stroke-width="2"/>`,
  ),
  scissors: tile(
    '#FFE0D6',
    `<circle cx="42" cy="86" r="12" fill="none" stroke="#3D4F73" stroke-width="5"/>
  <circle cx="70" cy="86" r="12" fill="none" stroke="#3D4F73" stroke-width="5"/>
  <path d="M50 76 86 28M62 76 40 30" stroke="#8FA4C8" stroke-width="5" stroke-linecap="round"/>
  <circle cx="56" cy="70" r="4" fill="#E25B45"/>`,
  ),
  graduation: tile(
    '#E4ECFF',
    `<path d="M16 58 64 36l48 22-48 22Z" fill="#3D4F73"/>
  <path d="M40 70v16c8 8 40 8 48 0V70" fill="#233D68"/>
  <path d="M104 60v28" stroke="#F0C43A" stroke-width="4"/>
  <circle cx="104" cy="90" r="5" fill="#F0C43A"/>`,
  ),
  broom: tile(
    '#F8E6C8',
    `<rect x="60" y="18" width="8" height="58" rx="3" fill="#8A5A32"/>
  <path d="M40 74h48l8 32H32Z" fill="#E0A820"/>
  <path d="M44 86h40M42 96h44" stroke="#C4894A" stroke-width="3"/>`,
  ),
  dishes: tile(
    '#D9F0FF',
    `<ellipse cx="64" cy="86" rx="36" ry="12" fill="#8FA4C8"/>
  <ellipse cx="64" cy="74" rx="32" ry="12" fill="#D9E4F5"/>
  <ellipse cx="64" cy="62" rx="28" ry="10" fill="#FFFDF6"/>
  <ellipse cx="64" cy="62" rx="16" ry="5" fill="#E8EDF4"/>`,
  ),
  laundry: tile(
    '#E4F3FF',
    `<rect x="30" y="28" width="68" height="76" rx="10" fill="#5AA7E0"/>
  <circle cx="64" cy="70" r="20" fill="#D9F0FF"/>
  <circle cx="64" cy="70" r="12" fill="#7EC8E8"/>
  <circle cx="44" cy="40" r="4" fill="#F0C43A"/>
  <rect x="78" y="36" width="12" height="8" rx="2" fill="#D9F0FF"/>`,
  ),
  trash: tile(
    '#E8EDF4',
    `<rect x="36" y="40" width="56" height="64" rx="6" fill="#8FA4C8"/>
  <rect x="30" y="32" width="68" height="12" rx="3" fill="#3D4F73"/>
  <rect x="54" y="24" width="20" height="10" rx="3" fill="#3D4F73"/>
  <path d="M52 54v36M64 54v36M76 54v36" stroke="#D9E4F5" stroke-width="3"/>`,
  ),
  'make-bed': tile(
    '#F3E4FF',
    `<rect x="22" y="58" width="84" height="36" rx="6" fill="#6A58C9"/>
  <rect x="22" y="48" width="84" height="18" rx="6" fill="#C9B6F0"/>
  <rect x="30" y="40" width="28" height="16" rx="6" fill="#FFFDF6"/>
  <rect x="22" y="90" width="10" height="14" fill="#3D4F73"/>
  <rect x="96" y="90" width="10" height="14" fill="#3D4F73"/>`,
  ),
  plants: tile(
    '#E3F3D8',
    `<path d="M48 78h32l-4 28H52Z" fill="#E8B86A"/>
  <path d="M64 78c0-24-20-28-24-16 12 2 18 8 24 16Z" fill="#3E9B62"/>
  <path d="M64 78c0-28 22-30 26-16-12 2-20 8-26 16Z" fill="#5AAA4A"/>
  <path d="M64 70c-2-18 8-30 8-30s8 16-8 30Z" fill="#7FBF6A"/>`,
  ),
  vacuum: tile(
    '#E8EDF4',
    `<rect x="28" y="70" width="52" height="24" rx="8" fill="#3D4F73"/>
  <circle cx="40" cy="94" r="8" fill="#8FA4C8"/>
  <circle cx="68" cy="94" r="8" fill="#8FA4C8"/>
  <path d="M76 78c16-4 24-20 20-36" fill="none" stroke="#E25B45" stroke-width="6"/>
  <rect x="88" y="28" width="16" height="12" rx="3" fill="#E25B45"/>`,
  ),
  recycle: tile(
    '#E3F3D8',
    `<path d="M64 28 78 52H50Z" fill="#3E9B62"/>
  <path d="M92 78 70 70l8 24Z" fill="#3E9B62"/>
  <path d="M36 78l22-8-8 24Z" fill="#3E9B62"/>
  <path d="M50 52h28M78 62l8 20M42 82l16-20" fill="none" stroke="#3E9B62" stroke-width="6"/>`,
  ),
  'open-book': tile(
    '#FFE8C8',
    `<path d="M20 40c16-8 28-4 44 6 16-10 28-14 44-6v56c-16-8-28-4-44 6-16-10-28-14-44-6Z" fill="#FFFDF6"/>
  <path d="M64 46v56" stroke="#C9D5DE" stroke-width="3"/>
  <path d="M32 56h22M32 68h22M74 56h22M74 68h22" stroke="#8FA4C8" stroke-width="3"/>`,
  ),
  bookmark: tile(
    '#FFE0D6',
    `<rect x="40" y="22" width="48" height="84" rx="4" fill="#E25B45"/>
  <path d="M40 86 64 70l24 16v20H40Z" fill="#C44536"/>
  <path d="M52 40h24M52 52h18" stroke="#FFF4F7" stroke-width="3"/>`,
  ),
  library: tile(
    '#F8E6C8',
    `<rect x="24" y="30" width="16" height="72" rx="2" fill="#E25B45"/>
  <rect x="44" y="38" width="16" height="64" rx="2" fill="#5AA7E0"/>
  <rect x="64" y="26" width="16" height="76" rx="2" fill="#F0C43A"/>
  <rect x="84" y="42" width="18" height="60" rx="2" fill="#3E9B62"/>
  <rect x="22" y="102" width="84" height="8" fill="#8A5A32"/>`,
  ),
  comic: tile(
    '#FFF3C4',
    `<rect x="28" y="24" width="72" height="84" rx="6" fill="#FFFDF6" stroke="#3D4F73" stroke-width="3"/>
  <rect x="36" y="34" width="56" height="28" rx="3" fill="#7EC8E8"/>
  <rect x="36" y="68" width="26" height="28" rx="3" fill="#F7A8C4"/>
  <rect x="66" y="68" width="26" height="28" rx="3" fill="#F0C43A"/>`,
  ),
  piano: tile(
    '#E8EDF4',
    `<rect x="20" y="40" width="88" height="52" rx="6" fill="#3D4F73"/>
  <rect x="26" y="58" width="76" height="28" fill="#FFFDF6"/>
  <rect x="36" y="58" width="8" height="18" fill="#17243A"/>
  <rect x="52" y="58" width="8" height="18" fill="#17243A"/>
  <rect x="76" y="58" width="8" height="18" fill="#17243A"/>
  <rect x="90" y="58" width="8" height="18" fill="#17243A"/>`,
  ),
  guitar: tile(
    '#F8E6C8',
    `<ellipse cx="58" cy="82" rx="24" ry="22" fill="#E8B86A"/>
  <circle cx="58" cy="82" r="8" fill="#6B3E22"/>
  <rect x="72" y="28" width="10" height="48" rx="3" fill="#8A5A32" transform="rotate(20 77 52)"/>
  <rect x="84" y="18" width="18" height="12" rx="2" fill="#3D4F73" transform="rotate(20 93 24)"/>`,
  ),
  drums: tile(
    '#FFE0D6',
    `<ellipse cx="64" cy="58" rx="32" ry="12" fill="#E25B45"/>
  <path d="M32 58v28c0 8 14 14 32 14s32-6 32-14V58" fill="#C44536"/>
  <ellipse cx="64" cy="86" rx="32" ry="12" fill="#E25B45"/>
  <path d="M40 30 56 54M88 30 72 54" stroke="#8A5A32" stroke-width="4"/>`,
  ),
  microphone: tile(
    '#E4ECFF',
    `<rect x="52" y="22" width="24" height="44" rx="12" fill="#3D4F73"/>
  <path d="M42 58c0 16 10 26 22 26s22-10 22-26" fill="none" stroke="#8FA4C8" stroke-width="5"/>
  <rect x="60" y="84" width="8" height="16" fill="#3D4F73"/>
  <rect x="48" y="100" width="32" height="6" rx="2" fill="#3D4F73"/>`,
  ),
  violin: tile(
    '#F3E0D0',
    `<ellipse cx="64" cy="86" rx="20" ry="18" fill="#C4894A"/>
  <ellipse cx="64" cy="62" rx="16" ry="14" fill="#E8B86A"/>
  <rect x="60" y="22" width="8" height="36" fill="#8A5A32"/>
  <circle cx="64" cy="74" r="5" fill="#6B3E22"/>`,
  ),
  sleep: tile(
    '#E4ECFF',
    `<path d="M78 34a28 28 0 1 0 16 48 24 24 0 1 1-16-48Z" fill="#F0C43A"/>
  <path d="M36 86h56" stroke="#8FA4C8" stroke-width="4" stroke-linecap="round"/>
  <circle cx="40" cy="40" r="3" fill="#FFFDF6"/>
  <circle cx="52" cy="28" r="2" fill="#FFFDF6"/>`,
  ),
  moon: tile(
    '#E8EDF4',
    `<path d="M76 28a32 32 0 1 0 20 56 26 26 0 1 1-20-56Z" fill="#F0C43A"/>
  <circle cx="40" cy="40" r="3" fill="#8FA4C8"/>
  <circle cx="96" cy="88" r="2" fill="#8FA4C8"/>`,
  ),
  bath: tile(
    '#D9F0FF',
    `<path d="M24 64h80v16c0 12-10 20-22 20H46c-12 0-22-8-22-20Z" fill="#5AA7E0"/>
  <rect x="24" y="56" width="80" height="12" rx="4" fill="#7EC8E8"/>
  <path d="M40 40c0 8 6 8 6 16M58 36c0 8 6 8 6 16" fill="none" stroke="#8FA4C8" stroke-width="3"/>
  <rect x="30" y="100" width="8" height="8" fill="#3D4F73"/>
  <rect x="90" y="100" width="8" height="8" fill="#3D4F73"/>`,
  ),
  tea: tile(
    '#F8E6C8',
    `<path d="M34 52h52v28c0 14-10 24-26 24s-26-10-26-24Z" fill="#FFFDF6"/>
  <path d="M86 60h12c8 0 12 8 8 16-4 6-12 6-20 4" fill="none" stroke="#E8B86A" stroke-width="5"/>
  <ellipse cx="60" cy="52" rx="26" ry="8" fill="#C4894A"/>
  <path d="M50 36c0 6 4 6 4 12M64 32c0 6 4 6 4 12" fill="none" stroke="#C9A36A" stroke-width="3"/>`,
  ),
  pillow: tile(
    '#F3E4FF',
    `<rect x="24" y="44" width="80" height="44" rx="18" fill="#C9B6F0"/>
  <rect x="32" y="52" width="64" height="28" rx="12" fill="#E8DEFF"/>`,
  ),
  stretch: tile(
    '#E3F3D8',
    `<circle cx="64" cy="30" r="10" fill="#E8B86A"/>
  <path d="M64 42v28M40 54l24 8 24-8M48 96l16-26 16 26" fill="none" stroke="#3E9B62" stroke-width="6" stroke-linecap="round"/>`,
  ),
  house: tile(
    '#FFE8C8',
    `<path d="M20 62 64 26l44 36Z" fill="#E25B45"/>
  <rect x="32" y="62" width="64" height="42" fill="#F8E6C8"/>
  <rect x="54" y="74" width="20" height="30" fill="#8A5A32"/>
  <rect x="40" y="72" width="12" height="12" fill="#7EC8E8"/>
  <rect x="76" y="72" width="12" height="12" fill="#7EC8E8"/>`,
  ),
  people: tile(
    '#E4F3FF',
    `<circle cx="46" cy="44" r="12" fill="#E8B86A"/>
  <circle cx="82" cy="44" r="12" fill="#C4894A"/>
  <path d="M24 96c2-20 12-30 22-30s20 10 22 30" fill="#5AA7E0"/>
  <path d="M60 96c2-20 12-30 22-30s20 10 22 30" fill="#3E7FBF"/>`,
  ),
  dinner: tile(
    '#FFE8C8',
    `<ellipse cx="64" cy="78" rx="40" ry="16" fill="#E8B86A"/>
  <ellipse cx="64" cy="70" rx="28" ry="12" fill="#FFFDF6"/>
  <circle cx="64" cy="70" r="8" fill="#E25B45"/>
  <rect x="22" y="40" width="6" height="28" rx="2" fill="#8FA4C8"/>
  <rect x="100" y="40" width="6" height="28" rx="2" fill="#8FA4C8"/>`,
  ),
  pet: tile(
    '#F8E6C8',
    `<ellipse cx="64" cy="78" rx="26" ry="22" fill="#E8B86A"/>
  <circle cx="42" cy="52" r="10" fill="#E8B86A"/>
  <circle cx="86" cy="52" r="10" fill="#E8B86A"/>
  <circle cx="54" cy="74" r="4" fill="#3D2A1A"/>
  <circle cx="74" cy="74" r="4" fill="#3D2A1A"/>
  <ellipse cx="64" cy="86" rx="6" ry="4" fill="#C4894A"/>`,
  ),
  hug: tile(
    '#FFE4F0',
    `<circle cx="48" cy="46" r="12" fill="#E8B86A"/>
  <circle cx="80" cy="46" r="12" fill="#C4894A"/>
  <path d="M28 100c4-24 12-34 20-34 10 0 12 10 16 10s6-10 16-10c8 0 16 10 20 34" fill="#F7A8C4"/>
  <path d="M52 70c6 8 18 8 24 0" fill="none" stroke="#E25B45" stroke-width="4"/>`,
  ),
  star: tile(
    '#FFF3C4',
    `<path d="M64 22 74 50h30L80 68l10 30-26-18-26 18 10-30L24 50h30Z" fill="#F0C43A"/>`,
  ),
  ticket: tile(
    '#FFE8C8',
    `<path d="M24 44h80v16c-8 0-8 16 0 16v16H24V76c8 0 8-16 0-16Z" fill="#F0C43A"/>
  <path d="M64 48v40" stroke="#E0A820" stroke-width="3" stroke-dasharray="4 4"/>
  <circle cx="44" cy="64" r="6" fill="#E25B45"/>`,
  ),
  key: tile(
    '#FFF3C4',
    `<circle cx="46" cy="64" r="18" fill="none" stroke="#E0A820" stroke-width="8"/>
  <rect x="60" y="58" width="44" height="12" rx="3" fill="#E0A820"/>
  <rect x="88" y="70" width="8" height="12" fill="#E0A820"/>
  <rect x="76" y="70" width="8" height="8" fill="#E0A820"/>`,
  ),
  crown: tile(
    '#FFF3C4',
    `<path d="M24 84 32 40l20 22 12-30 12 30 20-22 8 44Z" fill="#F0C43A"/>
  <rect x="24" y="84" width="80" height="14" rx="3" fill="#E0A820"/>
  <circle cx="32" cy="40" r="5" fill="#E25B45"/>
  <circle cx="64" cy="32" r="5" fill="#E25B45"/>
  <circle cx="96" cy="40" r="5" fill="#E25B45"/>`,
  ),
  'late-night': tile(
    '#E4ECFF',
    `<circle cx="64" cy="66" r="30" fill="#3D4F73"/>
  <circle cx="64" cy="66" r="24" fill="#1B2F52"/>
  <path d="M64 66V48M64 66l14 8" stroke="#F0C43A" stroke-width="4" stroke-linecap="round"/>
  <path d="M92 28a14 14 0 1 0 8 24 12 12 0 1 1-8-24Z" fill="#F0C43A"/>`,
  ),
  'extra-time': tile(
    '#E8F0D8',
    `<circle cx="58" cy="68" r="28" fill="#FFFDF6" stroke="#3E9B62" stroke-width="5"/>
  <path d="M58 68V52M58 68l12 8" stroke="#3E9B62" stroke-width="4" stroke-linecap="round"/>
  <circle cx="92" cy="40" r="16" fill="#F0C43A"/>
  <path d="M92 32v16M84 40h16" stroke="#6B4A00" stroke-width="3"/>`,
  ),
  gift: tile(
    '#FFE4F0',
    `<rect x="28" y="56" width="72" height="48" rx="6" fill="#E25B45"/>
  <rect x="24" y="44" width="80" height="16" rx="4" fill="#C44536"/>
  <rect x="58" y="44" width="12" height="60" fill="#F0C43A"/>
  <path d="M64 44c-12-16-28-8-20 0 8-2 14 0 20 0 6 0 12-2 20 0 8-8-8-16-20 0Z" fill="#F0C43A"/>`,
  ),
  paint: tile(
    '#F3E4FF',
    `<ellipse cx="64" cy="78" rx="34" ry="22" fill="#FFFDF6"/>
  <circle cx="48" cy="74" r="8" fill="#E25B45"/>
  <circle cx="66" cy="68" r="8" fill="#5AA7E0"/>
  <circle cx="80" cy="80" r="8" fill="#F0C43A"/>
  <circle cx="58" cy="88" r="7" fill="#3E9B62"/>
  <path d="M86 36c8 10 4 22-6 24" fill="none" stroke="#8A5A32" stroke-width="5"/>`,
  ),
  camera: tile(
    '#E8EDF4',
    `<rect x="22" y="42" width="84" height="52" rx="10" fill="#3D4F73"/>
  <circle cx="64" cy="68" r="16" fill="#7EC8E8"/>
  <circle cx="64" cy="68" r="8" fill="#3D4F73"/>
  <rect x="48" y="32" width="24" height="12" rx="3" fill="#3D4F73"/>
  <circle cx="90" cy="54" r="4" fill="#F0C43A"/>`,
  ),
  bike: tile(
    '#E3F3D8',
    `<circle cx="38" cy="82" r="16" fill="none" stroke="#3D4F73" stroke-width="5"/>
  <circle cx="90" cy="82" r="16" fill="none" stroke="#3D4F73" stroke-width="5"/>
  <path d="M38 82 58 50h22l10 32M58 50 50 82h40" fill="none" stroke="#E25B45" stroke-width="5"/>
  <path d="M78 50h12" stroke="#3D4F73" stroke-width="5"/>`,
  ),
  shopping: tile(
    '#FFE8C8',
    `<path d="M36 48h56l-6 56H42Z" fill="#E8B86A"/>
  <path d="M48 48c0-12 8-20 16-20s16 8 16 20" fill="none" stroke="#8A5A32" stroke-width="5"/>
  <circle cx="54" cy="72" r="4" fill="#E25B45"/>
  <circle cx="74" cy="72" r="4" fill="#5AA7E0"/>`,
  ),
  weather: tile(
    '#D9F0FF',
    `<circle cx="50" cy="50" r="16" fill="#F0C43A"/>
  <ellipse cx="70" cy="74" rx="28" ry="16" fill="#FFFDF6"/>
  <ellipse cx="52" cy="78" rx="18" ry="12" fill="#E8EDF4"/>`,
  ),
};

for (const [name, svg] of Object.entries(art)) {
  writeFileSync(join(dir, `${name}.svg`), svg);
}
console.log(`Wrote ${Object.keys(art).length} pictures`);
