import { existsSync, readdirSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const TESTS_DIR = resolve(dirname(fileURLToPath(import.meta.url)), '..');

const ALLOWED_DIRS = ['unit/', 'contract/', 'smoke/'] as const;
const ALLOWED_ROOT_FILES = ['escrow-tools.test.ts', 'trust-boundary.test.ts'] as const;

function collectTestFiles(dir: string): string[] {
  const results: string[] = [];

  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const fullPath = join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...collectTestFiles(fullPath));
    } else if ((entry.isFile() || entry.isSymbolicLink()) && entry.name.endsWith('.test.ts')) {
      results.push(relative(TESTS_DIR, fullPath).replaceAll('\\', '/'));
    }
  }

  return results.sort();
}

function isCoveredByScript(relativePath: string): boolean {
  return (
    ALLOWED_DIRS.some((prefix) => relativePath.startsWith(prefix)) ||
    (ALLOWED_ROOT_FILES as readonly string[]).includes(relativePath)
  );
}

describe('mcp/tests layout', () => {
  it('places every *.test.ts file in a directory or path covered by a package.json test script', () => {
    const testFiles = collectTestFiles(TESTS_DIR);
    expect(testFiles.length).toBeGreaterThan(0);

    const uncovered = testFiles.filter((file) => !isCoveredByScript(file));

    expect(
      uncovered,
      `Orphaned test file(s) under mcp/tests/ not covered by any package.json script: ${uncovered
        .map((file) => `tests/${file}`)
        .join(', ')}. Move them into tests/unit/, tests/contract/, or tests/smoke/.`,
    ).toEqual([]);
  });

  it('keeps the two explicitly wired node:test files in mcp/tests/', () => {
    for (const file of ALLOWED_ROOT_FILES) {
      expect(existsSync(join(TESTS_DIR, file)), `Expected tests/${file} to exist`).toBe(true);
    }
  });
});
