#!/usr/bin/env node
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const script = fileURLToPath(new URL('../report.py', import.meta.url));
const flags = ['-E', '-B', '-X', 'utf8'];
// Probe without importing anything from the caller's working directory.
// Prefer an interpreter that can also read compressed sessions.
const probe = `
import sys
if sys.version_info < (3, 11):
    sys.exit(1)
import sqlite3
try:
    from compression import zstd
except ImportError:
    try:
        import zstandard
    except ImportError:
        sys.exit(42)
`;

function findPython() {
  const candidates = [
    ['python3'], ['python3.14'], ['python3.13'], ['python3.12'], ['python3.11'], ['python'],
  ];
  if (process.platform === 'win32') candidates.unshift(['py', '-3']);
  let fallback;
  for (const [cmd, ...prefix] of candidates) {
    const args = [...prefix, ...flags];
    const result = spawnSync(cmd, [...args, '-P', '-c', probe], {
      stdio: 'ignore',
      timeout: 5000,
    });
    if (result.status === 0) return [cmd, ...args];
    if (result.status === 42) fallback ??= [cmd, ...args];
  }
  return fallback;
}

const python = findPython();
if (!python) {
  console.error('未找到 Python 3.11 或更高版本。请安装 Python 3.14 并将其加入 PATH，然后重试。');
  process.exitCode = 1;
} else {
  const [cmd, ...prefix] = python;
  const result = spawnSync(cmd, [...prefix, script, ...process.argv.slice(2)], {
    stdio: 'inherit',
    env: { ...process.env, AI_ANNUAL_REPORT_NPX: '1' },
  });
  if (result.error) console.error('无法启动 Python。请检查本机 Python 安装。');
  process.exitCode = result.status ?? 1;
}
