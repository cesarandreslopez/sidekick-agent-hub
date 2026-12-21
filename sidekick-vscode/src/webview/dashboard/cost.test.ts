import { describe, expect, it } from 'vitest';
import {
  blockCostText,
  formatCost,
  modelLabel,
  rowCostText,
  totalCostText,
  unpricedNote,
} from './cost';

describe('dashboard cost text', () => {
  it('formats numbers as before and missing values as a dash', () => {
    expect(formatCost(0.001234)).toBe('$0.0012');
    expect(formatCost(1.234)).toBe('$1.23');
    // Nothing spent reads $0.00, not the shared formatter's $0.0000.
    expect(formatCost(0)).toBe('$0.00');
    expect(formatCost(null)).toBe('—');
    expect(formatCost(undefined)).toBe('—');
  });

  it('never shows a wholly unpriced total as $0', () => {
    expect(totalCostText(0, 1)).toBe('—');
    expect(totalCostText(1.5, 1)).toBe('$1.50');
    expect(totalCostText(0, 0)).toBe('$0.00');
    expect(unpricedNote(0)).toBe('');
    expect(unpricedNote(1)).toBe('1 model unpriced');
    expect(unpricedNote(2)).toBe('2 models unpriced');
  });

  it('marks unpriced and partially priced rows', () => {
    expect(rowCostText({ cost: 0.5 })).toBe('$0.50');
    expect(rowCostText({ cost: 0, priced: false })).toBe('—');
    expect(rowCostText({ cost: 0.5, priced: false })).toBe('$0.50 (partial)');
  });

  it('shows a billing block as a dash only when wholly unpriced', () => {
    expect(blockCostText(0, { costProvenance: 'unpriced', unpricedCalls: 3 })).toBe('—');
    expect(blockCostText(1.2, { costProvenance: 'mixed', unpricedCalls: 0 })).toBe('$1.20');
    expect(blockCostText(1.2, { costProvenance: 'estimated', unpricedCalls: 2 })).toBe(
      '$1.20 (partial)',
    );
    // Same text as the rest of the view: no "$0.00" for a sub-cent block.
    expect(blockCostText(0.004, { costProvenance: 'estimated' })).toBe('$0.0040');
    expect(blockCostText(0, { costProvenance: 'estimated' })).toBe('$0.00');
  });
});

describe('modelLabel', () => {
  it('keeps the Claude family-and-version labels', () => {
    expect(modelLabel('claude-opus-4-5-20251101')).toBe('Opus 4.5');
    expect(modelLabel('claude-sonnet-4-20250514')).toBe('Sonnet 4');
    expect(modelLabel('claude-fable-5')).toBe('Fable 5');
    expect(modelLabel('claude-opus-4-6[1m]')).toBe('Opus 4.6');
  });

  it('names GPT tiers', () => {
    expect(modelLabel('gpt-6.1-sol')).toBe('GPT-6.1 Sol');
    expect(modelLabel('gpt-6.2-sol')).toBe('GPT-6.2 Sol');
    expect(modelLabel('gpt-6.2-astra')).toBe('GPT-6.2 Astra');
    expect(modelLabel('gpt-6-astra')).toBe('GPT-6 Astra');
    expect(modelLabel('gpt-6')).toBe('GPT-6');
    expect(modelLabel('gpt-5.1-codex-max')).toBe('GPT-5.1-codex-max');
    expect(modelLabel('gpt-4o')).toBe('GPT-4o');
    expect(modelLabel('o3-mini')).toBe('o3-mini');
  });

  it('names Fable 5.2, the Mythos models and GPT specialties', () => {
    expect(modelLabel('claude-fable-5-2')).toBe('Fable 5.2');
    expect(modelLabel('claude-mythos-5-2')).toBe('Mythos 5.2');
    expect(modelLabel('claude-mythos-preview')).toBe('Mythos preview');
    expect(modelLabel('gpt-6-cyber')).toBe('GPT-6 Cyber');
    expect(modelLabel('gpt-6-astra-law')).toBe('GPT-6 Astra Law');
    expect(modelLabel('gpt-6.2-astra-law')).toBe('GPT-6.2 Astra Law');
    expect(modelLabel('gpt-5.6-cyber')).toBe('GPT-5.6 Cyber');
  });

  it('labels current provider IDs and agy effort levels', () => {
    expect(modelLabel('gemini-4-carbon-high')).toBe('Gemini Carbon (high)');
    expect(modelLabel('gemini-helium-medium')).toBe('Gemini Helium (medium)');
    expect(modelLabel('gemini-pro-orchestrator')).toBe('Orchestrator (Carbon)');
    expect(modelLabel('anthropic/claude-opus-5-6')).toBe('Opus 5.6');
    expect(modelLabel('openai/gpt-6.3-astra-healthcare')).toBe('GPT-6.3 Astra Healthcare');
  });

  it('shows unknown ids as is', () => {
    expect(modelLabel('deepseek-coder')).toBe('deepseek-coder');
  });
});
