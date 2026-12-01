import { afterEach, describe, expect, it } from 'bun:test';
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { ESLintAdapter } from '../../../src/linters/eslint.js';
import { BiomeAdapter } from '../../../src/linters/biome.js';
import { OxlintAdapter } from '../../../src/linters/oxlint.js';
import type { Linter } from '../../../src/linters/interface.js';

let cwd: string;
afterEach(async () => { if (cwd) await rm(cwd, { recursive: true, force: true }); });

async function runChild(body: string, adapter: Linter = new OxlintAdapter(), timeout = 5000) {
  cwd = await mkdtemp(path.join(tmpdir(), 'lintmesh-native-'));
  await mkdir(path.join(cwd, 'node_modules/.bin'), { recursive: true });
  await writeFile(path.join(cwd, `node_modules/.bin/${adapter.name}`), `#!/bin/sh\n${body}`, { mode: 0o755 });
  return adapter.run({ cwd, files: ['input.ts'], timeout, fix: false });
}

for (const adapter of [new OxlintAdapter(), new ESLintAdapter(), new BiomeAdapter()]) {
  describe(`${adapter.name} native failures`, () => {
    // Non-JSON startup failures must retain the diagnostic needed to repair the gate.
    it('reports both streams and exit code when JSON parsing fails', async () => {
      const result = await runChild('echo "Error running type-check: stdout"\necho "Error running type-check: stderr" >&2\nexit 2', adapter);
      expect(result.success).toBe(false);
      expect(result.error?.message).toContain('exit code 2');
      expect(result.error?.message).toContain('Error running type-check: stdout');
      expect(result.error?.message).toContain('Error running type-check: stderr');
    });

    it('fails closed with stderr and exit code when stdout is empty', async () => {
      const result = await runChild('echo "native startup failure" >&2\nexit 2', adapter);
      expect(result.success).toBe(false);
      expect(result.error?.message).toContain('exit code 2');
      expect(result.error?.message).toContain('native startup failure');
    });
    it('reports a timed-out child with empty stdout and native stderr', async () => {
      const result = await runChild('echo "timeout diagnostic" >&2\nexec sleep 5', adapter, 100);
      expect(result.success).toBe(false);
      expect(result.error?.message).toContain('exit code');
      expect(result.error?.message).toContain('timeout diagnostic');
    });

    it('trims and bounds both native streams', async () => {
      const result = await runChild('printf "  first\\nsecond\\nthird\\nfourth\\nfifth\\nsixth\\n"; printf "  stderr detail  " >&2; exit 2', adapter);
      expect(result.error?.message).toContain('stdout: first');
      expect(result.error?.message).toContain('[truncated]');
      expect(result.error?.message).not.toContain('sixth');
      expect(result.error?.message).toContain('stderr: stderr detail');
    });
    it('bounds a single long line from each stream', async () => {
      const result = await runChild(`printf '${'x'.repeat(1500)}'; printf '${'y'.repeat(1500)}' >&2; exit 2`, adapter);
      expect(result.error?.message).toContain('x'.repeat(1000));
      expect(result.error?.message).not.toContain('x'.repeat(1001));
      expect(result.error?.message).toContain('y'.repeat(1000));
      expect(result.error?.message).not.toContain('y'.repeat(1001));
    });
  });
}
