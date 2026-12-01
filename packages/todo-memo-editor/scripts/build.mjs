import { cp, mkdir, rename, rm, stat } from 'node:fs/promises';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const lock = resolve(root, '.build-lock');
const stage = resolve(root, `.dist-stage-${process.pid}`);
const backup = resolve(root, `.dist-backup-${process.pid}`);

async function acquireLock() {
  const deadline = Date.now() + 60_000;
  while (true) {
    try {
      await mkdir(lock);
      return;
    } catch (error) {
      if (error?.code !== 'EEXIST') throw error;
      const info = await stat(lock).catch(() => null);
      if (info && Date.now() - info.mtimeMs > 120_000) {
        await rm(lock, { recursive: true, force: true });
        continue;
      }
      if (Date.now() >= deadline) throw new Error('Timed out waiting for the editor package build lock');
      await new Promise((resolvePromise) => setTimeout(resolvePromise, 100));
    }
  }
}

await acquireLock();
await rm(stage, { recursive: true, force: true });
await rm(backup, { recursive: true, force: true });

try {
  await new Promise((resolvePromise, reject) => {
    const child = spawn(process.platform === 'win32' ? 'npx.cmd' : 'npx', [
      'tsc', '-p', resolve(root, 'tsconfig.json'), '--outDir', stage,
    ], { cwd: root, stdio: 'inherit' });
    child.on('error', reject);
    child.on('exit', (code) => code === 0
      ? resolvePromise()
      : reject(new Error(`TypeScript build failed with exit code ${code}`)));
  });

  await cp(resolve(root, 'src/styles.css'), resolve(stage, 'styles.css'));
  const dist = resolve(root, 'dist');
  await rename(dist, backup).catch((error) => {
    if (error?.code !== 'ENOENT') throw error;
  });
  try {
    await rename(stage, dist);
  } catch (error) {
    await rename(backup, dist).catch(() => undefined);
    throw error;
  }
  await rm(backup, { recursive: true, force: true });
} finally {
  await rm(stage, { recursive: true, force: true });
  await rm(lock, { recursive: true, force: true });
}
