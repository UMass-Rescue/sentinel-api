import type {
  PluginSignalRunInput,
  SignalContextItem,
} from '@roostorg/coop-types';
import { describe, expect, it, vi } from 'vitest';

import type { SentinelClient } from '../src/client.js';
import { MAX_THREAD_MESSAGES } from '../src/config.js';
import { collectTexts, createSentinelSignal } from '../src/signal.js';

function message(
  data: Record<string, unknown>,
  createdAt?: string,
): SignalContextItem {
  return {
    itemId: `m-${Math.random()}`,
    itemTypeId: 'message',
    data,
    ...(createdAt !== undefined && { createdAt }),
  };
}

function thread(messages: SignalContextItem[]) {
  return { id: 't', typeId: 'thread', truncated: false, messages };
}

function runInput(
  text: string,
  extra: Partial<PluginSignalRunInput> & { inputFieldName?: string } = {},
): PluginSignalRunInput {
  return { value: { type: 'STRING', value: text }, orgId: 'org-1', ...extra };
}

const noLimits = { threadMessageLimit: 10 };

describe('collectTexts', () => {
  it('scores only the current message when there is no thread', () => {
    expect(collectTexts(runInput('hi'), noLimits)).toEqual(['hi']);
  });

  it('puts earlier messages first, oldest first, then the current one', () => {
    const input = runInput('three', {
      context: {
        thread: thread([message({ text: 'one' }), message({ text: 'two' })]),
      },
    });
    expect(collectTexts(input, noLimits)).toEqual(['one', 'two', 'three']);
  });

  it('reads the field Coop names, falling back to "text"', () => {
    const bodyThread = thread([
      message({ body: 'from body', text: 'from text' }),
    ]);
    expect(
      collectTexts(
        runInput('now', {
          inputFieldName: 'body',
          context: { thread: bodyThread },
        }),
        noLimits,
      ),
    ).toEqual(['from body', 'now']);
    expect(
      collectTexts(
        runInput('now', { context: { thread: bodyThread } }),
        noLimits,
      ),
    ).toEqual(['from text', 'now']);
  });

  it('skips messages without a non-blank string in the field', () => {
    const input = runInput('now', {
      context: {
        thread: thread([
          message({ text: '  ' }),
          message({ text: 42 }),
          message({ other: 'x' }),
          message({ text: 'kept' }),
        ]),
      },
    });
    expect(collectTexts(input, noLimits)).toEqual(['kept', 'now']);
  });

  it('does not read inherited properties as fields', () => {
    const input = runInput('now', {
      inputFieldName: 'constructor',
      context: {
        thread: thread([message({})]),
      },
    });
    expect(collectTexts(input, noLimits)).toEqual(['now']);
  });

  it('keeps only the most recent earlier messages up to the limit', () => {
    const messages = ['a', 'b', 'c', 'd'].map((text) => message({ text }));
    const input = runInput('now', {
      context: {
        thread: thread(messages),
      },
    });
    expect(collectTexts(input, { threadMessageLimit: 2 })).toEqual([
      'c',
      'd',
      'now',
    ]);
    expect(collectTexts(input, { threadMessageLimit: 0 })).toEqual(['now']);
  });

  it('drops messages older than the window, measured from the current item', () => {
    const input = runInput('now', {
      context: {
        item: {
          itemId: 'current',
          itemTypeId: 'message',
          data: {},
          createdAt: '2026-01-01T12:00:00Z',
        },
        thread: thread([
          message({ text: 'too old' }, '2026-01-01T10:59:00Z'),
          message({ text: 'no time' }),
          message({ text: 'recent' }, '2026-01-01T11:30:00Z'),
        ]),
      },
    });
    expect(
      collectTexts(input, { threadMessageLimit: 10, threadWindowMinutes: 60 }),
    ).toEqual(['no time', 'recent', 'now']);
  });

  it('measures the window from the newest earlier message when the current item has no time', () => {
    const input = runInput('now', {
      context: {
        thread: thread([
          message({ text: 'too old' }, '2026-01-01T10:59:00Z'),
          message({ text: 'recent' }, '2026-01-01T11:30:00Z'),
          message({ text: 'newest' }, '2026-01-01T12:00:00Z'),
        ]),
      },
    });
    expect(
      collectTexts(input, { threadMessageLimit: 10, threadWindowMinutes: 60 }),
    ).toEqual(['recent', 'newest', 'now']);
  });
});

describe('createSentinelSignal', () => {
  function setup(
    config: Record<string, unknown> | null,
    client: Partial<SentinelClient> = {},
  ) {
    const fakeClient: SentinelClient = {
      score: vi.fn(async () => 0.5),
      health: vi.fn(async () => ({ status: 'healthy', banksLoaded: true })),
      ...client,
    };
    const makeClient = vi.fn(() => fakeClient);
    const signal = createSentinelSignal(
      {
        integrationId: 'SENTINEL',
        getCredential: async () => config as Record<string, unknown>,
      },
      makeClient,
    );
    return { signal, fakeClient, makeClient };
  }

  it('asks Coop for the thread and scores text as a number', () => {
    const { signal } = setup({});
    expect(signal.contextNeeds).toEqual({
      includeThread: true,
      maxThreadMessages: MAX_THREAD_MESSAGES,
    });
    expect(signal.eligibleInputs).toEqual(['STRING']);
    expect(signal.outputType).toEqual({ scalarType: 'NUMBER' });
    expect(signal.integration).toBe('SENTINEL');
  });

  it("scores with the org's settings", async () => {
    const { signal, fakeClient, makeClient } = setup({
      apiUrl: 'http://sentinel:8000',
      topK: '3',
    });
    await expect(signal.run(runInput('hello'))).resolves.toEqual({
      outputType: { scalarType: 'NUMBER' },
      score: 0.5,
    });
    expect(makeClient).toHaveBeenCalledWith('http://sentinel:8000');
    expect(fakeClient.score).toHaveBeenCalledWith({
      texts: ['hello'],
      topK: 3,
    });
  });

  it('throws when the org config is invalid, so Coop marks the condition errored', async () => {
    const { signal, fakeClient } = setup({ apiUrl: '' });
    await expect(signal.run(runInput('hello'))).rejects.toThrow(
      /not configured/,
    );
    expect(fakeClient.score).not.toHaveBeenCalled();
  });

  it('lets Sentinel API errors propagate', async () => {
    const { signal } = setup(
      { apiUrl: 'http://sentinel:8000' },
      { score: vi.fn(async () => Promise.reject(new Error('status=500'))) },
    );
    await expect(signal.run(runInput('hello'))).rejects.toThrow('status=500');
  });

  it('is enabled when the API is up with banks loaded', async () => {
    const { signal } = setup({ apiUrl: 'http://sentinel:8000' });
    await expect(signal.getDisabledInfo('org-1')).resolves.toEqual({
      disabled: false,
    });
  });

  it.each([
    ['no config', null, {}, /API URL/],
    ['an invalid setting', { apiUrl: 'http://s', topK: '0' }, {}, /Top K/],
    [
      'no banks',
      { apiUrl: 'http://s' },
      { health: async () => ({ status: 'healthy', banksLoaded: false }) },
      /no banks loaded/,
    ],
    [
      'an unreachable API',
      { apiUrl: 'http://s' },
      { health: async () => Promise.reject(new Error('down')) },
      /unreachable/,
    ],
  ])('is disabled with %s', async (_name, config, client, message) => {
    const { signal } = setup(config, client);
    const info = await signal.getDisabledInfo('org-1');
    expect(info.disabled).toBe(true);
    expect(info.disabledMessage).toMatch(message);
  });
});
