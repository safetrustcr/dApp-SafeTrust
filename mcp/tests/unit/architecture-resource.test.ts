import { readdirSync, readFileSync } from 'node:fs';
import { afterEach, describe, expect, it } from 'vitest';

import { ESCROW_TRANSITIONS } from '../../../apps/api/src/domain/escrow-state.js';
import { bootTestClient } from '../helpers/boot.js';
import { restoreEnv } from '../helpers/env.js';
import type { TestClient } from '../helpers/mcp.js';

let open: TestClient | undefined;

afterEach(async () => {
  await open?.close();
  open = undefined;
  restoreEnv();
});

async function readArchitectureResource(): Promise<string> {
  open = await bootTestClient();
  const result = await open.client.readResource({ uri: 'safetrust://docs/architecture' });
  return result.contents.map((content) => String(content.text ?? '')).join('\n');
}

function escrowWritePaths(): string[] {
  const directory = new URL('../../../apps/api/src/routes/escrow/', import.meta.url);
  const paths = readdirSync(directory)
    .filter((file) => file.endsWith('.route.ts'))
    .flatMap((file) => {
      const source = readFileSync(new URL(file, directory), 'utf-8');
      return Array.from(
        source.matchAll(/\brouter\s*\.\s*post\s*\(\s*(['"`])([^'"`]+)\1/g),
        (match) => match[2],
      );
    });

  // Submission, recovery and wallet readiness are not escrow build actions.
  return [...new Set(paths)].filter(
    (path) =>
      path !== '/send-transaction' &&
      path !== '/recover-from-txhash' &&
      path !== '/readiness' &&
      !path.startsWith('/readiness/'),
  ).sort();
}

describe('architecture resource matches apps/api', () => {
  it('names every escrow status apps/api knows', async () => {
    const text = await readArchitectureResource();
    const statuses = Object.keys(ESCROW_TRANSITIONS);

    expect(statuses.length).toBeGreaterThan(0);
    for (const status of statuses) {
      // Whole words prevent created_at or another status from masking an omission.
      expect(text, `Missing escrow status: ${status}`).toMatch(new RegExp(`\\b${status}\\b`));
    }
  });

  it('names every escrow build POST route declared by apps/api', async () => {
    const text = await readArchitectureResource();
    const paths = escrowWritePaths();
    // The appended role reference must not hide an omission in the lifecycle list.
    const lifecycle = text.match(/## Escrow lifecycle\n([\s\S]*?)(?=\n## |$)/)?.[1];
    expect(lifecycle).toBeDefined();
    const documentedPaths = Array.from(
      (lifecycle ?? '').matchAll(/`(?:POST\s+)?(?:\/api\/escrow)?(\/[^`\s]+)`/g),
      (match) => match[1],
    );

    expect(paths.length).toBeGreaterThan(0);
    for (const path of paths) {
      expect(documentedPaths, `Missing escrow build route: ${path}`).toContain(path);
    }
  });
});
