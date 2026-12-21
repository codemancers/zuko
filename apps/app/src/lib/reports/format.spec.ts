import { describe, expect, it } from 'vitest';
import { changeTone, formatValue, percentChange } from './format';

describe('formatValue', () => {
  it('shows a dash for no data', () => expect(formatValue(null, 'number')).toBe('—'));
  it('rounds counts', () => expect(formatValue(1234.6, 'number')).toBe('1,235'));
  it('reads fractions as percentages', () => expect(formatValue(0.256, 'percent')).toBe('25.6%'));
});

describe('percentChange', () => {
  it('is the fraction of the earlier value', () => expect(percentChange(150, 100)).toBe(0.5));
  it('handles a fall', () => expect(percentChange(50, 100)).toBe(-0.5));
  it('measures against the size of a negative previous', () =>
    expect(percentChange(-50, -100)).toBe(0.5));
  it('has nothing to compare without a previous value', () => {
    expect(percentChange(10, null)).toBeNull();
    expect(percentChange(10, undefined)).toBeNull();
  });
  it('refuses to divide by zero', () => expect(percentChange(10, 0)).toBeNull());
  it('has nothing to compare without a value', () => expect(percentChange(null, 100)).toBeNull());
});

describe('changeTone', () => {
  it('reads a rise as good when up is good', () => expect(changeTone(0.1, 'up')).toBe('good'));
  it('reads a rise as bad when down is good', () => expect(changeTone(0.1, 'down')).toBe('bad'));
  it('reads a fall as good when down is good', () => expect(changeTone(-0.1, 'down')).toBe('good'));
  it('is flat with no change', () => {
    expect(changeTone(0, 'up')).toBe('flat');
    expect(changeTone(null, 'up')).toBe('flat');
  });
});
