import { spawn } from 'node:child_process';

function run(command, args) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { stdio: 'inherit', env: process.env });
    child.once('error', reject);
    child.once('exit', (code, signal) => {
      if (code === 0) resolve();
      else reject(new Error(command + ' ' + args.join(' ') + ' exited with ' + (signal ?? code)));
    });
  });
}

function start(command, args) {
  const child = spawn(command, args, { stdio: 'inherit', env: process.env });
  child.once('error', (error) => {
    console.error('Could not start ' + command + ':', error);
    process.exitCode = 1;
    shutdown();
  });
  child.once('exit', (code, signal) => {
    if (shuttingDown) return;
    process.exitCode = code ?? 1;
    console.error(command + ' exited unexpectedly (' + (signal ?? code) + '); stopping the other process.');
    shutdown();
  });
  return child;
}

let shuttingDown = false;
const children = [];

function shutdown(signal = 'SIGTERM') {
  if (shuttingDown) return;
  shuttingDown = true;
  for (const child of children) {
    if (child.exitCode === null && child.signalCode === null) child.kill(signal);
  }
}

process.once('SIGINT', () => shutdown('SIGINT'));
process.once('SIGTERM', () => shutdown('SIGTERM'));

try {
  // Apply schema changes, then seed only if the required synthetic baseline
  // is absent. The read-only baseline check tolerates extra demo records and
  // does not reset application state every time the free service restarts.
  await run('npm', ['run', 'db:migrate:deploy']);
  try {
    await run('node', ['scripts/verify-preview-baseline.mjs']);
  } catch {
    await run('npm', ['run', 'db:seed']);
    await run('node', ['scripts/verify-preview-baseline.mjs']);
  }

  children.push(start('node', ['apps/api/dist/main.js']));
  children.push(start('node', ['apps/worker/dist/main.js']));
} catch (error) {
  console.error('EDMO startup preparation failed:', error);
  process.exitCode = 1;
  shutdown();
}
