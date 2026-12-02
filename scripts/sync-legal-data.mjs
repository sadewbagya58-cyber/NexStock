/* global process */
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const rootDir = resolve(import.meta.dirname, '..');
const compiledUiPath = resolve(rootDir, 'packages/ui/dist/src/legal-center.js');
const webOutputPath = resolve(rootDir, 'apps/web/public/legal-center-data.js');

if (!existsSync(compiledUiPath)) {
  throw new Error(
    `Compiled legal-center bundle missing at ${compiledUiPath}. Run "corepack pnpm --filter @nexstock/ui run build" first.`,
  );
}

const mod = await import(pathToFileURL(compiledUiPath).href);
const bundle = mod.LEGAL_CENTER_BUNDLE;
if (!bundle || !Array.isArray(bundle.documents) || bundle.documents.length !== 15) {
  throw new Error(
    `Expected 15 legal documents in LEGAL_CENTER_BUNDLE, got ${bundle?.documents?.length ?? 0}.`,
  );
}

const serialized = JSON.stringify(bundle);
const output = `/* global window, module */
/* Auto-generated from @nexstock/ui/src/legal-center.ts via scripts/sync-legal-data.mjs. Do not edit manually. */
(function (root) {
  'use strict';
  var bundle = ${serialized};
  if (typeof module === 'object' && module.exports) {
    module.exports = bundle;
  }
  if (root && typeof root === 'object') {
    root.NEXSTOCK_LEGAL_CENTER = bundle;
  }
  if (typeof window !== 'undefined' && window && typeof window === 'object') {
    window.NEXSTOCK_LEGAL_CENTER = bundle;
  }
})(typeof globalThis !== 'undefined' ? globalThis : typeof window !== 'undefined' ? window : this);
`;

mkdirSync(dirname(webOutputPath), { recursive: true });
writeFileSync(webOutputPath, output, 'utf8');
process.stdout.write(
  `Synced ${bundle.documents.length} legal documents (${bundle.version}) to ${webOutputPath}\n`,
);
