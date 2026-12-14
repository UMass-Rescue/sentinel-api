/** Total time allowed for a score call, including its retry. */
const SCORE_TIMEOUT_MS = 10_000;

/** Health checks back the UI's disabled message, so they fail fast. */
const HEALTH_TIMEOUT_MS = 3_000;

/** Pause before the single retry of a transient failure. */
const RETRY_DELAY_MS = 250;

const RETRYABLE_STATUSES = new Set([429, 502, 503, 504]);

export type ScoreRequest = {
  texts: readonly string[];
  topK?: number | undefined;
  minScoreToConsider?: number | undefined;
};

export type HealthResponse = { status: string; banksLoaded: boolean };

/**
 * A failed call to the Sentinel API. Messages carry the status only, never the
 * response body, which can echo back the text being scored.
 */
export class SentinelApiError extends Error {
  constructor(
    message: string,
    readonly status?: number,
    options?: ErrorOptions,
  ) {
    super(message, options);
    this.name = 'SentinelApiError';
  }
}

export type SentinelClient = {
  /** Scores texts together and returns the rare class affinity score (-1 to 1). */
  score(request: ScoreRequest): Promise<number>;
  health(): Promise<HealthResponse>;
};

export function makeSentinelClient(
  apiUrl: string,
  fetchImpl: typeof fetch = fetch,
): SentinelClient {
  async function call(
    path: string,
    {
      body,
      timeoutMs,
      retry,
    }: { body?: unknown; timeoutMs: number; retry: boolean },
  ): Promise<unknown> {
    const signal = AbortSignal.timeout(timeoutMs);
    const init: RequestInit = {
      method: body === undefined ? 'GET' : 'POST',
      headers: { 'Content-Type': 'application/json' },
      // A redirect would resend the message text to a host the admin didn't set.
      redirect: 'error',
      signal,
      ...(body !== undefined && { body: JSON.stringify(body) }),
    };
    const url = endpointUrl(apiUrl, path);

    for (let attempt = 1; ; attempt++) {
      let response: Response;
      try {
        response = await fetchImpl(url, init);
      } catch (error) {
        if (retry && attempt === 1 && !signal.aborted) {
          await sleep(RETRY_DELAY_MS);
          continue;
        }
        throw new SentinelApiError(
          signal.aborted
            ? 'Sentinel API timed out'
            : 'Could not reach the Sentinel API',
          undefined,
          { cause: error },
        );
      }
      if (response.ok) {
        try {
          return await response.json();
        } catch {
          // No cause: the parser's message quotes the start of the body.
          throw new SentinelApiError(
            'Sentinel API returned invalid JSON',
            response.status,
          );
        }
      }
      if (
        retry &&
        attempt === 1 &&
        RETRYABLE_STATUSES.has(response.status) &&
        !signal.aborted
      ) {
        await response.body?.cancel();
        await sleep(RETRY_DELAY_MS);
        continue;
      }
      await response.body?.cancel();
      throw new SentinelApiError(
        `Sentinel API error: status=${response.status}`,
        response.status,
      );
    }
  }

  return {
    async score({ texts, topK, minScoreToConsider }) {
      // JSON.stringify drops unset settings, so the API defaults apply.
      const body = (await call('/score', {
        body: { texts, top_k: topK, min_score_to_consider: minScoreToConsider },
        timeoutMs: SCORE_TIMEOUT_MS,
        retry: true,
      })) as { rare_class_affinity_score?: unknown } | null;
      const score = body?.rare_class_affinity_score;
      if (
        typeof score !== 'number' ||
        !Number.isFinite(score) ||
        score < -1 ||
        score > 1
      ) {
        throw new SentinelApiError(
          'Sentinel API returned an invalid rare_class_affinity_score',
        );
      }
      return score;
    },

    async health() {
      const body = (await call('/health', {
        timeoutMs: HEALTH_TIMEOUT_MS,
        retry: false,
      })) as {
        status?: unknown;
        banks_loaded?: unknown;
      } | null;
      if (
        typeof body?.status !== 'string' ||
        typeof body.banks_loaded !== 'boolean'
      ) {
        throw new SentinelApiError(
          'Sentinel API returned an invalid health response',
        );
      }
      return { status: body.status, banksLoaded: body.banks_loaded };
    },
  };
}

/** Appends `path` to the base URL's path, keeping its query string. */
export function endpointUrl(apiUrl: string, path: string): string {
  const url = new URL(apiUrl);
  url.pathname = url.pathname.replace(/\/+$/, '') + path;
  url.hash = '';
  return url.toString();
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
