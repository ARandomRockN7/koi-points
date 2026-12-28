import { spawn } from 'node:child_process';
import './build-server.mjs';

const server = spawn(
  process.execPath,
  ['--env-file-if-exists=.env.local', '--disable-warning=ExperimentalWarning', 'dist/server/main.js'],
  { stdio: 'inherit' },
);
const vite = spawn(process.execPath, ['node_modules/vite/bin/vite.js'], { stdio: 'inherit' });
const stop = () => {
  server.kill();
  vite.kill();
};
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
