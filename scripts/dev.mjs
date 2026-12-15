import { spawn } from 'node:child_process';
import path from 'node:path';

const env = { ...process.env };
delete env.ELECTRON_RUN_AS_NODE;

const electronViteBin = path.resolve(
  process.cwd(),
  'node_modules',
  'electron-vite',
  'bin',
  'electron-vite.js'
);

const child = spawn(process.execPath, [electronViteBin, 'dev', ...process.argv.slice(2)], {
  stdio: 'inherit',
  env
});

child.on('exit', (code, signal) => {
  if (signal) process.kill(process.pid, signal);
  process.exit(code ?? 0);
});
