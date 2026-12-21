/**
 * @fileoverview Unit tests for ModelResolver.
 */

import { describe, it, expect } from 'vitest';
import { resolveModel } from './ModelResolver';

describe('ModelResolver', () => {
  describe('auto resolution', () => {
    it('resolves "auto" to feature default tier for inlineModel -> fast -> haiku (claude-max)', () => {
      expect(resolveModel('auto', 'claude-max', 'inlineModel')).toBe('haiku');
    });

    it('resolves "auto" to feature default tier for transformModel -> powerful -> opus (claude-max)', () => {
      expect(resolveModel('auto', 'claude-max', 'transformModel')).toBe('opus');
    });

    it('resolves "auto" to balanced for unknown feature keys', () => {
      expect(resolveModel('auto', 'claude-max', 'unknownFeature')).toBe('sonnet');
    });

    it('resolves "auto" for the Claude API', () => {
      expect(resolveModel('auto', 'claude-api', 'inlineModel')).toBe('claude-haiku-5-5');
      expect(resolveModel('auto', 'claude-api', 'commitMessageModel')).toBe('claude-sonnet-5-6');
      expect(resolveModel('auto', 'claude-api', 'transformModel')).toBe('claude-opus-5-6');
    });

    it('resolves "auto" for opencode provider', () => {
      expect(resolveModel('auto', 'opencode', 'reviewModel')).toBe('anthropic/claude-sonnet-5-6');
      expect(resolveModel('auto', 'opencode', 'transformModel')).toBe('anthropic/claude-opus-5-6');
      expect(resolveModel('auto', 'opencode', 'inlineModel')).toBe('anthropic/claude-haiku-5-5');
    });

    it('resolves "auto" for codex provider', () => {
      expect(resolveModel('auto', 'codex', 'inlineModel')).toBe('gpt-6-luna');
      expect(resolveModel('auto', 'codex', 'reviewModel')).toBe('gpt-6.2-sol');
      expect(resolveModel('auto', 'codex', 'transformModel')).toBe('gpt-6.3-astra');
    });
  });

  describe('legacy name mapping', () => {
    it('maps haiku -> fast -> provider model (claude-max)', () => {
      expect(resolveModel('haiku', 'claude-max', 'inlineModel')).toBe('haiku');
    });

    it('maps sonnet -> balanced -> provider model (claude-api)', () => {
      expect(resolveModel('sonnet', 'claude-api', 'inlineModel')).toBe('claude-sonnet-5-6');
    });

    it('maps opus -> powerful -> provider model (claude-api)', () => {
      expect(resolveModel('opus', 'claude-api', 'transformModel')).toBe('claude-opus-5-6');
    });

    it('maps haiku -> fast -> provider model (opencode)', () => {
      expect(resolveModel('haiku', 'opencode', 'inlineModel')).toBe('anthropic/claude-haiku-5-5');
    });

    it('maps opus -> powerful -> provider model (codex)', () => {
      expect(resolveModel('opus', 'codex', 'transformModel')).toBe('gpt-6.3-astra');
    });

    it('maps legacy fast and balanced names to the corresponding Codex tiers', () => {
      expect(resolveModel('haiku', 'codex', 'reviewModel')).toBe('gpt-6-luna');
      expect(resolveModel('sonnet', 'codex', 'inlineModel')).toBe('gpt-6.2-sol');
    });
  });

  describe('tier name resolution', () => {
    it('resolves fast tier for claude-max', () => {
      expect(resolveModel('fast', 'claude-max', 'inlineModel')).toBe('haiku');
    });

    it('resolves balanced tier for claude-api', () => {
      expect(resolveModel('balanced', 'claude-api', 'inlineModel')).toBe('claude-sonnet-5-6');
    });

    it('resolves powerful tier for codex', () => {
      expect(resolveModel('powerful', 'codex', 'inlineModel')).toBe('gpt-6.3-astra');
    });

    it('honors explicit fast and balanced Codex tiers over the feature default', () => {
      expect(resolveModel('fast', 'codex', 'transformModel')).toBe('gpt-6-luna');
      expect(resolveModel('balanced', 'codex', 'transformModel')).toBe('gpt-6.2-sol');
    });
  });

  describe('full model ID passthrough', () => {
    it.each([
      ['claude-api', 'claude-sonnet-5-5'],
      ['claude-api', 'claude-opus-5-5'],
      ['opencode', 'anthropic/claude-sonnet-5-5'],
      ['opencode', 'anthropic/claude-opus-5-5'],
      ['codex', 'gpt-6.2-astra'],
    ] as const)('preserves an explicit %s selection of %s', (provider, model) => {
      expect(resolveModel(model, provider, 'transformModel')).toBe(model);
    });

    it('keeps other models available as explicit choices', () => {
      expect(resolveModel('gpt-6-astra', 'codex', 'inlineModel')).toBe('gpt-6-astra');
      expect(resolveModel('claude-fable-5-1', 'claude-api', 'inlineModel')).toBe(
        'claude-fable-5-1',
      );
      expect(resolveModel('claude-fable-5-2', 'claude-api', 'reviewModel')).toBe(
        'claude-fable-5-2',
      );
      expect(resolveModel('claude-mythos-5-2', 'claude-api', 'reviewModel')).toBe(
        'claude-mythos-5-2',
      );
    });

    it('passes through full Claude model ID', () => {
      expect(resolveModel('claude-3-5-haiku-20241022', 'claude-max', 'inlineModel')).toBe(
        'claude-3-5-haiku-20241022',
      );
    });

    it('passes through full OpenAI model ID', () => {
      expect(resolveModel('gpt-4o', 'codex', 'inlineModel')).toBe('gpt-4o');
    });

    it('passes through arbitrary model string', () => {
      expect(resolveModel('my-custom-model', 'opencode', 'inlineModel')).toBe('my-custom-model');
    });
  });

  describe('all feature auto tiers', () => {
    const cases: Array<[string, string]> = [
      ['inlineModel', 'fast'],
      ['transformModel', 'powerful'],
      ['commitMessageModel', 'balanced'],
      ['docModel', 'fast'],
      ['explanationModel', 'balanced'],
      ['errorModel', 'balanced'],
      ['inlineChatModel', 'balanced'],
      ['reviewModel', 'balanced'],
      ['prDescriptionModel', 'balanced'],
    ];

    for (const [feature, expectedTier] of cases) {
      it(`auto for ${feature} resolves to ${expectedTier} tier`, () => {
        // For claude-max, tier names match model names
        const result = resolveModel('auto', 'claude-max', feature);
        const tierToModel: Record<string, string> = {
          fast: 'haiku',
          balanced: 'sonnet',
          powerful: 'opus',
        };
        expect(result).toBe(tierToModel[expectedTier]);
      });
    }
  });
});
