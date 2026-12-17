import { describe, expect, it, vi } from 'vitest';

import {
  endpointUrl,
  makeSentinelClient,
  SentinelApiError,
} from '../src/client.js';

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

describe('endpointUrl', () => {
  it.each([
    ['http://sentinel:8000', 'http://sentinel:8000/score'],
    ['http://sentinel:8000/', 'http://sentinel:8000/score'],
    ['https://host/sentinel/', 'https://host/sentinel/score'],
    ['https://host/sentinel?key=1#frag', 'https://host/sentinel/score?key=1'],
  ])('%s -> %s', (base, expected) => {
    expect(endpointUrl(base, '/score')).toBe(expected);
  });
});

describe('makeSentinelClient', () => {
  it('posts texts and settings to /score and returns the score', async () => {
    const fetchImpl = vi.fn(async () =>
      jsonResponse({ rare_class_affinity_score: 0.42 }),
    );
    const client = makeSentinelClient('http://sentinel:8000', fetchImpl);

    await expect(
      client.score({ texts: ['a', 'b'], topK: 3, minScoreToConsider: 0.1 }),
    ).resolves.toBe(0.42);

    const [url, init] = fetchImpl.mock.calls[0] as unknown as [
      string,
      RequestInit,
    ];
    expect(url).toBe('http://sentinel:8000/score');
    expect(init.method).toBe('POST');
    expect(init.redirect).toBe('error');
    expect(JSON.parse(String(init.body))).toEqual({
      texts: ['a', 'b'],
      top_k: 3,
      min_score_to_consider: 0.1,
    });
  });

  it('leaves unset settings out of the request, so the API defaults apply', async () => {
    const fetchImpl = vi.fn(async () =>
      jsonResponse({ rare_class_affinity_score: 0 }),
    );
    await makeSentinelClient('http://sentinel:8000', fetchImpl).score({
      texts: ['a'],
    });
    const init = (
      fetchImpl.mock.calls[0] as unknown as [string, RequestInit]
    )[1];
    expect(JSON.parse(String(init.body))).toEqual({ texts: ['a'] });
  });

  it.each([-1, -0.6569, 0, 0.0764, 1])(
    'returns the score unchanged: %d',
    async (score) => {
      const fetchImpl = vi.fn(async () =>
        jsonResponse({ rare_class_affinity_score: score }),
      );
      await expect(
        makeSentinelClient('http://sentinel:8000', fetchImpl).score({
          texts: ['a'],
        }),
      ).resolves.toBe(score);
    },
  );

  it.each([1.5, -1.5, 'high', null])(
    'rejects an invalid score: %j',
    async (score) => {
      const fetchImpl = vi.fn(async () =>
        jsonResponse({ rare_class_affinity_score: score }),
      );
      await expect(
        makeSentinelClient('http://sentinel:8000', fetchImpl).score({
          texts: ['a'],
        }),
      ).rejects.toThrow(/invalid rare_class_affinity_score/);
    },
  );

  it('retries once on a transient status, then succeeds', async () => {
    const fetchImpl = vi
      .fn()
      .mockResolvedValueOnce(jsonResponse({}, 503))
      .mockResolvedValueOnce(jsonResponse({ rare_class_affinity_score: 0.3 }));
    await expect(
      makeSentinelClient('http://sentinel:8000', fetchImpl).score({
        texts: ['a'],
      }),
    ).resolves.toBe(0.3);
    expect(fetchImpl).toHaveBeenCalledTimes(2);
  });

  it('retries once on a network failure', async () => {
    const fetchImpl = vi
      .fn()
      .mockRejectedValueOnce(new TypeError('fetch failed'))
      .mockResolvedValueOnce(jsonResponse({ rare_class_affinity_score: 0.3 }));
    await expect(
      makeSentinelClient('http://sentinel:8000', fetchImpl).score({
        texts: ['a'],
      }),
    ).resolves.toBe(0.3);
  });

  it('gives up after one retry and reports only the status', async () => {
    const fetchImpl = vi.fn(async () =>
      jsonResponse({ detail: 'secret message text' }, 503),
    );
    const error = await makeSentinelClient('http://sentinel:8000', fetchImpl)
      .score({ texts: ['secret message text'] })
      .catch((e: unknown) => e);
    expect(fetchImpl).toHaveBeenCalledTimes(2);
    expect(error).toBeInstanceOf(SentinelApiError);
    expect((error as SentinelApiError).status).toBe(503);
    expect((error as Error).message).not.toContain('secret');
  });

  it('reports a timeout without retrying once the 10-second limit passes', async () => {
    const timeout = vi
      .spyOn(AbortSignal, 'timeout')
      .mockReturnValue(AbortSignal.abort());
    const fetchImpl = vi.fn(async (_url: unknown, init?: RequestInit) => {
      init?.signal?.throwIfAborted();
      return jsonResponse({ rare_class_affinity_score: 0 });
    });
    try {
      await expect(
        makeSentinelClient('http://sentinel:8000', fetchImpl).score({
          texts: ['a'],
        }),
      ).rejects.toThrow('Sentinel API timed out');
      expect(timeout).toHaveBeenCalledWith(10_000);
      expect(fetchImpl).toHaveBeenCalledTimes(1);
    } finally {
      timeout.mockRestore();
    }
  });

  it('keeps the body out of an invalid JSON error', async () => {
    const fetchImpl = vi.fn(
      async () => new Response('secret message text', { status: 200 }),
    );
    const error = await makeSentinelClient('http://sentinel:8000', fetchImpl)
      .score({ texts: ['secret message text'] })
      .catch((e: unknown) => e);
    expect((error as Error).message).toBe('Sentinel API returned invalid JSON');
    expect((error as Error).cause).toBeUndefined();
  });

  it('does not retry a request the API rejects', async () => {
    const fetchImpl = vi.fn(async () => jsonResponse({}, 422));
    await expect(
      makeSentinelClient('http://sentinel:8000', fetchImpl).score({
        texts: ['a'],
      }),
    ).rejects.toThrow(/status=422/);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it('reads health', async () => {
    const fetchImpl = vi.fn(async () =>
      jsonResponse({ status: 'healthy', banks_loaded: true }),
    );
    await expect(
      makeSentinelClient('http://sentinel:8000', fetchImpl).health(),
    ).resolves.toEqual({ status: 'healthy', banksLoaded: true });
    expect(fetchImpl).toHaveBeenCalledWith(
      'http://sentinel:8000/health',
      expect.anything(),
    );
  });

  it('does not retry a failed health check', async () => {
    const fetchImpl = vi.fn(async () => jsonResponse({}, 503));
    await expect(
      makeSentinelClient('http://sentinel:8000', fetchImpl).health(),
    ).rejects.toThrow(/status=503/);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it('rejects a malformed health response', async () => {
    const fetchImpl = vi.fn(async () => jsonResponse({ status: 'healthy' }));
    await expect(
      makeSentinelClient('http://sentinel:8000', fetchImpl).health(),
    ).rejects.toThrow(/invalid health response/);
  });
});
