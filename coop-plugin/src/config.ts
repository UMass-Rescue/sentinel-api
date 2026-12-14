/** Most earlier messages the signal asks Coop for; orgs can choose fewer. */
export const MAX_THREAD_MESSAGES = 50;

/** Earlier messages scored when the org sets no limit: all that Coop loads. */
export const DEFAULT_THREAD_MESSAGES = MAX_THREAD_MESSAGES;

/** Largest Top K the Sentinel API accepts. */
export const MAX_TOP_K = 100;

/** One org's Sentinel settings, parsed from its saved integration config. */
export type SentinelConfig = {
  apiUrl: string;
  topK?: number;
  minScoreToConsider?: number;
  threadMessageLimit: number;
  threadWindowMinutes?: number;
};

export type ParsedConfig =
  { ok: true; config: SentinelConfig } | { ok: false; error: string };

/**
 * Parses an org's saved config. Coop saves form fields as strings, so numbers
 * are accepted as numbers or numeric strings; blank optional fields are unset.
 */
export function parseConfig(raw: Record<string, unknown>): ParsedConfig {
  const apiUrl = typeof raw.apiUrl === 'string' ? raw.apiUrl.trim() : '';
  if (!isHttpUrl(apiUrl)) {
    return { ok: false, error: 'Set an http:// or https:// Sentinel API URL.' };
  }

  const topK = readNumber(raw.topK);
  if (
    topK !== undefined &&
    !(Number.isInteger(topK) && topK >= 1 && topK <= MAX_TOP_K)
  ) {
    return {
      ok: false,
      error: `Top K must be a whole number from 1 to ${MAX_TOP_K}.`,
    };
  }

  const minScore = readNumber(raw.minScoreToConsider);
  if (minScore !== undefined && !(minScore >= 0 && minScore <= 1)) {
    return {
      ok: false,
      error: 'Minimum score to consider must be between 0 and 1.',
    };
  }

  const limit = readNumber(raw.threadMessageLimit);
  if (
    limit !== undefined &&
    !(Number.isInteger(limit) && limit >= 0 && limit <= MAX_THREAD_MESSAGES)
  ) {
    return {
      ok: false,
      error: `Earlier messages must be a whole number from 0 to ${MAX_THREAD_MESSAGES}.`,
    };
  }

  const windowMinutes = readNumber(raw.threadWindowMinutes);
  if (windowMinutes !== undefined && !(windowMinutes > 0)) {
    return {
      ok: false,
      error: 'Thread window must be a number of minutes greater than 0.',
    };
  }

  return {
    ok: true,
    config: {
      apiUrl,
      threadMessageLimit: limit ?? DEFAULT_THREAD_MESSAGES,
      ...(topK !== undefined && { topK }),
      ...(minScore !== undefined && { minScoreToConsider: minScore }),
      ...(windowMinutes !== undefined && {
        threadWindowMinutes: windowMinutes,
      }),
    },
  };
}

/** Returns a finite number, undefined when blank, or NaN when not a number. */
function readNumber(value: unknown): number | undefined {
  if (value === undefined || value === null) return undefined;
  if (typeof value === 'string' && value.trim() === '') return undefined;
  const n =
    typeof value === 'number' || typeof value === 'string'
      ? Number(value)
      : NaN;
  return Number.isFinite(n) ? n : NaN;
}

function isHttpUrl(value: string): boolean {
  try {
    const { protocol } = new URL(value);
    return protocol === 'http:' || protocol === 'https:';
  } catch {
    return false;
  }
}
