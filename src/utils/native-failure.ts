import type { ExecResult } from './exec.js';

function excerpt(output: string): string {
  const trimmed = output.trim();
  const lines = trimmed.split(/\r?\n/).slice(0, 5).join('\n');
  const bounded = lines.slice(0, 1000);
  return bounded + (bounded.length < trimmed.length ? '\n[truncated]' : '');
}

export function nativeFailure(message: string, result: ExecResult): Error {
  return new Error([
    `${message} (exit code ${result.exitCode})`,
    `stdout: ${excerpt(result.stdout) || '[empty]'}`,
    `stderr: ${excerpt(result.stderr) || '[empty]'}`,
  ].join('\n'));
}
