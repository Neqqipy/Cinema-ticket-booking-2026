import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { generateOpenApiDocument } from '../src/openapi/document.js';

const scriptDir = fileURLToPath(new URL('.', import.meta.url));
const repoRoot = resolve(scriptDir, '..', '..', '..');
const redoclyCli = resolve(repoRoot, 'node_modules', '@redocly', 'cli', 'bin', 'cli.js');
const redoclyConfig = resolve(repoRoot, 'redocly.yaml');

const tempDir = mkdtempSync(join(tmpdir(), 'cinema-openapi-'));
const specPath = join(tempDir, 'openapi.json');

try {
  const document = generateOpenApiDocument();
  writeFileSync(specPath, JSON.stringify(document, null, 2), 'utf8');

  const result = spawnSync(process.execPath, [redoclyCli, 'lint', specPath, '--config', redoclyConfig], {
    stdio: 'inherit',
  });

  if (result.error) {
    throw result.error;
  }

  process.exitCode = result.status ?? 1;
} finally {
  rmSync(tempDir, { recursive: true, force: true });
}
