import { describe, expect, it } from 'vitest';

import {
  DEFAULT_THREAD_MESSAGES,
  MAX_THREAD_MESSAGES,
  parseConfig,
} from '../src/config.js';

describe('parseConfig', () => {
  it('needs only the API URL and fills in the default thread limit', () => {
    expect(parseConfig({ apiUrl: ' http://sentinel:8000 ' })).toEqual({
      ok: true,
      config: {
        apiUrl: 'http://sentinel:8000',
        threadMessageLimit: DEFAULT_THREAD_MESSAGES,
      },
    });
  });

  it('reads numbers saved as strings, as Coop saves text fields', () => {
    expect(
      parseConfig({
        apiUrl: 'https://sentinel.example',
        topK: '3',
        minScoreToConsider: '0.2',
        threadMessageLimit: '25',
        threadWindowMinutes: '90',
      }),
    ).toEqual({
      ok: true,
      config: {
        apiUrl: 'https://sentinel.example',
        topK: 3,
        minScoreToConsider: 0.2,
        threadMessageLimit: 25,
        threadWindowMinutes: 90,
      },
    });
  });

  it('accepts numbers and treats blank optional fields as unset', () => {
    const result = parseConfig({
      apiUrl: 'http://sentinel:8000',
      topK: 4,
      minScoreToConsider: '',
      threadWindowMinutes: '  ',
    });
    expect(result).toEqual({
      ok: true,
      config: {
        apiUrl: 'http://sentinel:8000',
        topK: 4,
        threadMessageLimit: DEFAULT_THREAD_MESSAGES,
      },
    });
  });

  it.each([
    [{}, /API URL/],
    [{ apiUrl: 'ftp://sentinel' }, /API URL/],
    [{ apiUrl: 'not a url' }, /API URL/],
  ])('rejects a missing or non-http URL: %j', (raw, message) => {
    const result = parseConfig(raw);
    expect(result.ok).toBe(false);
    expect(!result.ok && result.error).toMatch(message);
  });

  it.each([
    ['topK', '0', /Top K/],
    ['topK', '2.5', /Top K/],
    ['topK', 'five', /Top K/],
    ['topK', '101', /Top K/],
    ['minScoreToConsider', '1.5', /between 0 and 1/],
    ['minScoreToConsider', '-0.1', /between 0 and 1/],
    ['threadMessageLimit', String(MAX_THREAD_MESSAGES + 1), /Earlier messages/],
    ['threadMessageLimit', '-1', /Earlier messages/],
    ['threadWindowMinutes', '0', /Thread window/],
  ])('rejects %s = %s', (key, value, message) => {
    const result = parseConfig({
      apiUrl: 'http://sentinel:8000',
      [key]: value,
    });
    expect(result.ok).toBe(false);
    expect(!result.ok && result.error).toMatch(message);
  });

  it('allows 0 earlier messages, to score only the current one', () => {
    const result = parseConfig({
      apiUrl: 'http://sentinel:8000',
      threadMessageLimit: '0',
    });
    expect(result.ok && result.config.threadMessageLimit).toBe(0);
  });
});
