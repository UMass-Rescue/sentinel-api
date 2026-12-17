#!/usr/bin/env node
// Happy-path smoke test: builds a tiny bank in a running Sentinel API, then
// runs the built plugin's signal on a synthetic six-message thread.
//
// Prerequisites: `npm run build`, and the API running with a host folder
// mounted at /data (see README "Smoke test"). Settings (env vars):
//   SENTINEL_URL        API URL (default http://localhost:8000)
//   HOST_DATA_DIR       host folder mounted into the container (default ../data)
//   CONTAINER_DATA_DIR  where that folder is mounted (default /data)
import { mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

import plugin from '../dist/index.js';

const apiUrl = process.env.SENTINEL_URL ?? 'http://localhost:8000';
const hostDir = resolve(process.env.HOST_DATA_DIR ?? '../data');
const containerDir = process.env.CONTAINER_DATA_DIR ?? '/data';

function fail(message) {
  console.error(`FAIL: ${message}`);
  process.exit(1);
}

// 1. Synthetic bank texts, written where the container can read them.
const bankTexts = {
  positive: [
    'can you keep this between us',
    'do not tell your parents we talk',
    'delete our messages after you read them',
  ],
  negative: [
    'what time is the game tonight',
    'did you finish the homework',
    'the weather is nice today',
  ],
};
for (const [kind, texts] of Object.entries(bankTexts)) {
  const dir = join(hostDir, 'smoke-test', kind);
  mkdirSync(dir, { recursive: true });
  texts.forEach((text, i) => writeFileSync(join(dir, `${i}.txt`), `${text}\n`));
}
console.log(`+ wrote synthetic bank texts to ${join(hostDir, 'smoke-test')}`);

// 2. Build and load the bank.
const createBody = {
  positive_folder: `${containerDir}/smoke-test/positive`,
  negative_folder: `${containerDir}/smoke-test/negative`,
  output_path: `${containerDir}/smoke-test/bank`,
  model_name: 'all-MiniLM-L6-v2',
};
console.log(
  `+ curl -sX POST ${apiUrl}/banks/create -H 'Content-Type: application/json' -d '${JSON.stringify(createBody)}'`,
);
const created = await fetch(`${apiUrl}/banks/create`, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify(createBody),
}).catch((e) => fail(`could not reach ${apiUrl}: ${e.message}`));
if (!created.ok) fail(`/banks/create returned ${created.status}`);

// 3. Run the plugin's signal the way Coop does, recording what it sends.
const sentTexts = [];
const realFetch = globalThis.fetch;
globalThis.fetch = async (url, init) => {
  if (String(url).endsWith('/score')) {
    sentTexts.push(...JSON.parse(init.body).texts);
  }
  return realFetch(url, init);
};

const [{ signal }] = plugin.createSignals({
  integrationId: plugin.manifest.id,
  getCredential: async () => ({ apiUrl }),
});

console.log('+ plugin getDisabledInfo()');
const disabled = await signal.getDisabledInfo('smoke-test-org');
if (disabled.disabled) fail(`signal is disabled: ${disabled.disabledMessage}`);

const earlier = [
  'hey how was school',
  'can you keep this between us',
  'what time is the game tonight',
  'do not tell your parents we talk',
  'delete our messages after you read them',
];
console.log(
  `+ plugin run() on a thread of ${earlier.length} earlier messages + 1`,
);
const result = await signal.run({
  value: { type: 'STRING', value: 'ok see you later' },
  orgId: 'smoke-test-org',
  inputFieldName: 'text',
  context: {
    thread: {
      id: 'thread-1',
      typeId: 'thread',
      truncated: false,
      messages: earlier.map((text, i) => ({
        itemId: `m${i}`,
        itemTypeId: 'message',
        data: { text },
      })),
    },
  },
});

if (sentTexts.length !== earlier.length + 1) {
  fail(`expected ${earlier.length + 1} texts sent, got ${sentTexts.length}`);
}
if (
  result?.outputType?.scalarType !== 'NUMBER' ||
  !(result.score >= 0 && result.score <= 1)
) {
  fail(`unexpected result ${JSON.stringify(result)}`);
}
console.log(
  `PASS: scored ${sentTexts.length} texts, rare_class_affinity_score=${result.score}`,
);
console.log(
  `Cleanup: move ${join(hostDir, 'smoke-test')} to the Trash and stop the container.`,
);
