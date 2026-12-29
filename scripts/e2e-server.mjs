// Starts the built app against a throwaway database for browser tests.
import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const dir = mkdtempSync(join(tmpdir(), 'khoi-e2e-'));
const fixtureDir = resolve('fixtures');
const child = spawn(process.execPath, ['--disable-warning=ExperimentalWarning', 'dist/server/main.js'], {
  stdio: 'inherit',
  env: {
    ...process.env,
    SUPABASE_URL: '',
    KHOI_HANDOFF_DIR:
      process.env.KHOI_HANDOFF_DIR ??
      (existsSync(join(fixtureDir, 'practice.json')) ? fixtureDir : process.env.KHOI_HANDOFF_DIR),
    KHOI_DATA_DIR: dir,
    KHOI_SETUP_CODE: 'e2e-setup-code',
    KHOI_CLOCK: '2026-12-05T20:00:00Z',
    KHOI_FAMILY_START: '2026-08-20',
    KHOI_E2E_SEED: '1',
    KHOI_E2E_PASSWORD: 'family-test-password',
  },
});
child.on('exit', (code) => {
  rmSync(dir, { recursive: true, force: true });
  process.exit(code ?? 0);
});
for (const s of ['SIGINT', 'SIGTERM']) process.on(s, () => child.kill(s));
