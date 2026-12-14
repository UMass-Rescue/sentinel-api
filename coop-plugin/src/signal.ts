import type {
  PluginSignalContext,
  PluginSignalDescriptor,
  PluginSignalRunInput,
} from '@roostorg/coop-types';

import { makeSentinelClient, type SentinelClient } from './client.js';
import {
  MAX_THREAD_MESSAGES,
  parseConfig,
  type SentinelConfig,
} from './config.js';

export const SIGNAL_TYPE = 'SENTINEL_RARE_CLASS_AFFINITY';

/** Field read from earlier messages when Coop doesn't name the scored field. */
const DEFAULT_TEXT_FIELD = 'text';

export const DOCS_URL =
  'https://github.com/UMass-Rescue/sentinel-api/tree/main/coop-plugin#readme';

const outputType = { scalarType: 'NUMBER' } as const;

type MakeClient = (apiUrl: string) => SentinelClient;

export function createSentinelSignal(
  { integrationId, getCredential }: PluginSignalContext,
  makeClient: MakeClient = makeSentinelClient,
): PluginSignalDescriptor {
  async function loadConfig(orgId: string) {
    return parseConfig((await getCredential(orgId)) ?? {});
  }

  return {
    id: { type: SIGNAL_TYPE },
    displayName: 'Sentinel Rare Class Affinity',
    description:
      'Scores a conversation for rare harmful patterns, such as grooming, by comparing it with the example banks loaded into the organization’s Sentinel API. ' +
      'Earlier messages in the thread are scored together with the current one. Returns a score from -1 to 1: a positive score means some messages resemble the harmful examples, and a negative score means more than half of the scored messages do.',
    docsUrl: DOCS_URL,
    recommendedThresholds: null,
    supportedLanguages: 'ALL',
    pricingStructure: { type: 'FREE' },
    eligibleInputs: ['STRING'],
    outputType,
    getCost: () => 50,
    needsMatchingValues: false,
    eligibleSubcategories: [],
    needsActionPenalties: false,
    integration: integrationId,
    allowedInAutomatedRules: true,
    contextNeeds: {
      includeThread: true,
      maxThreadMessages: MAX_THREAD_MESSAGES,
    },

    async run(input) {
      const parsed = await loadConfig(input.orgId);
      if (!parsed.ok) {
        throw new Error(`Sentinel is not configured: ${parsed.error}`);
      }
      const { apiUrl, topK, minScoreToConsider } = parsed.config;
      const score = await makeClient(apiUrl).score({
        texts: collectTexts(input, parsed.config),
        topK,
        minScoreToConsider,
      });
      return { outputType, score };
    },

    async getDisabledInfo(orgId) {
      const parsed = await loadConfig(orgId);
      if (!parsed.ok) {
        return { disabled: true, disabledMessage: parsed.error };
      }
      try {
        const health = await makeClient(parsed.config.apiUrl).health();
        if (!health.banksLoaded) {
          return {
            disabled: true,
            disabledMessage:
              'The Sentinel API has no banks loaded. Load banks before using this signal.',
          };
        }
        return { disabled: false };
      } catch {
        return {
          disabled: true,
          disabledMessage:
            'The Sentinel API is unreachable. Check that it is running and that the URL is correct.',
        };
      }
    },
  };
}

/**
 * Returns the texts to score, oldest first: the org's allowed number of
 * earlier thread messages, then the message being evaluated.
 */
export function collectTexts(
  input: PluginSignalRunInput,
  config: Pick<SentinelConfig, 'threadMessageLimit' | 'threadWindowMinutes'>,
): string[] {
  const current = String((input.value as { value?: unknown })?.value ?? '');
  const limit = config.threadMessageLimit;
  if (limit === 0) return [current];

  // `inputFieldName` arrives in @roostorg/coop-types 3.1.0.
  const field =
    (input as { inputFieldName?: unknown }).inputFieldName ??
    DEFAULT_TEXT_FIELD;
  if (typeof field !== 'string') return [current];

  let messages = input.context?.thread?.messages ?? [];
  // Without the current item's time, measure from the newest earlier message,
  // so rules that run long after posting (reports, appeals) keep the thread.
  const anchor =
    parseTime(input.context?.item?.createdAt) ?? newestTime(messages);
  if (config.threadWindowMinutes !== undefined && anchor !== undefined) {
    const oldest = anchor - config.threadWindowMinutes * 60_000;
    // Messages without a creation time can't be placed, so they are kept.
    messages = messages.filter(
      (m) => (parseTime(m.createdAt) ?? oldest) >= oldest,
    );
  }

  const earlier = messages
    .map((m) => (Object.hasOwn(m.data, field) ? m.data[field] : undefined))
    .filter((t): t is string => typeof t === 'string' && t.trim() !== '')
    .slice(-limit);
  return [...earlier, current];
}

function newestTime(
  messages: readonly { createdAt?: string }[],
): number | undefined {
  const times = messages.flatMap((m) => parseTime(m.createdAt) ?? []);
  return times.length > 0 ? Math.max(...times) : undefined;
}

function parseTime(value: string | undefined): number | undefined {
  if (value === undefined) return undefined;
  const time = Date.parse(value);
  return Number.isNaN(time) ? undefined : time;
}
