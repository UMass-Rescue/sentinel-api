import {
  assertModelCardHasRequiredSections,
  isCoopIntegrationPlugin,
} from '@roostorg/coop-types';
import { existsSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

import plugin, { manifest } from '../src/index.js';

describe('plugin', () => {
  it('passes the check Coop runs when it loads a plugin', () => {
    expect(isCoopIntegrationPlugin(plugin)).toBe(true);
  });

  it('has a model card with every section Coop requires', () => {
    expect(() =>
      assertModelCardHasRequiredSections(manifest.modelCard!),
    ).not.toThrow();
  });

  it('uses config keys Coop accepts', () => {
    for (const field of manifest.configurationFields ?? []) {
      expect(field.key).toMatch(/^[A-Za-z][A-Za-z0-9_]{0,63}$/);
    }
  });

  it('creates one signal per listed signal type', () => {
    const entries = plugin.createSignals!({
      integrationId: manifest.id,
      getCredential: async () => ({}),
    });
    expect(entries.map((e) => e.signalTypeId)).toEqual(manifest.signalTypeIds);
    expect(entries.map((e) => e.signal.id.type)).toEqual(
      manifest.signalTypeIds,
    );
  });

  it('keeps the manifest version in step with package.json', async () => {
    const { default: pkg } = await import('../package.json', {
      with: { type: 'json' },
    });
    expect(manifest.version).toBe(pkg.version);
  });

  it('ships the logo files the manifest names', async () => {
    const { default: pkg } = await import('../package.json', {
      with: { type: 'json' },
    });
    for (const logo of [manifest.logoPath, manifest.logoWithBackgroundPath]) {
      expect(logo).toBeDefined();
      expect(existsSync(new URL(`../${logo}`, import.meta.url))).toBe(true);
      expect(pkg.files).toContain(String(logo).split('/')[0]);
    }
  });
});
