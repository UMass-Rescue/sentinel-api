/**
 * Coop integration plugin for Sentinel: a signal that scores conversations for
 * rare harmful patterns using a self-hosted Sentinel API.
 */
import type {
  CoopIntegrationPlugin,
  IntegrationManifest,
} from '@roostorg/coop-types';

import {
  DEFAULT_THREAD_MESSAGES,
  MAX_THREAD_MESSAGES,
  MAX_TOP_K,
} from './config.js';
import { MODEL_CARD } from './modelCard.js';
import { createSentinelSignal, DOCS_URL, SIGNAL_TYPE } from './signal.js';

export const INTEGRATION_ID = 'SENTINEL';

export const manifest: IntegrationManifest = {
  id: INTEGRATION_ID,
  name: 'Sentinel',
  version: '0.1.0',
  description:
    'Scores conversations for rare harmful patterns, such as grooming, against the example banks loaded into a self-hosted Sentinel API.',
  docsUrl: DOCS_URL,
  // Paths are relative to the package root.
  logoPath: 'assets/logo.png',
  logoWithBackgroundPath: 'assets/logo-with-background.png',
  requiresConfig: true,
  configurationFields: [
    {
      key: 'apiUrl',
      label: 'Sentinel API URL',
      required: true,
      inputType: 'text',
      placeholder: 'http://sentinel-api:8000',
      description:
        'URL of the Sentinel API this organization uses. Must be http:// or https://.',
    },
    {
      key: 'threadMessageLimit',
      label: 'Earlier messages to score',
      required: false,
      inputType: 'text',
      placeholder: String(DEFAULT_THREAD_MESSAGES),
      description: `How many earlier messages in the thread to score with the current one, from 0 to ${MAX_THREAD_MESSAGES}. Default ${DEFAULT_THREAD_MESSAGES}.`,
    },
    {
      key: 'threadWindowMinutes',
      label: 'Thread window (minutes)',
      required: false,
      inputType: 'text',
      description:
        'Only score earlier messages posted within this many minutes of the current one. When blank, only Coop’s thread limits apply.',
    },
    {
      key: 'topK',
      label: 'Top K',
      required: false,
      inputType: 'text',
      placeholder: '5',
      description: `Nearest examples in each bank used to score a message, from 1 to ${MAX_TOP_K}. Blank uses the Sentinel API default (5 unless SENTINEL_DEFAULT_TOP_K is set).`,
    },
    {
      key: 'minScoreToConsider',
      label: 'Minimum score to consider',
      required: false,
      inputType: 'text',
      placeholder: '0.1',
      description:
        'Message scores below this value (0 to 1) count as 0. Blank uses the Sentinel API default (0.1 unless SENTINEL_DEFAULT_MIN_SCORE is set).',
    },
  ],
  signalTypeIds: [SIGNAL_TYPE],
  modelCard: MODEL_CARD,
};

const plugin: CoopIntegrationPlugin = {
  manifest,
  createSignals: (context) => [
    { signalTypeId: SIGNAL_TYPE, signal: createSentinelSignal(context) },
  ],
};

export default plugin;
