import { describe, expect, it } from 'vitest';
import { changeTone, formatPoints, formatValue, percentChange, pointChange } from './format';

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

describe('pointChange', () => {
  it('is the difference between two percentages, in points', () => {
    // 24.1% to 26.3% is 2.2 points, not the 9.1% a relative change would read.
    expect(pointChange(0.263, 0.241)).toBeCloseTo(0.022, 5);
  });
  it('is negative when the percentage falls', () => {
    expect(pointChange(0.2, 0.25)).toBeCloseTo(-0.05, 5);
  });
  it('compares against zero, unlike a relative change', () => {
    expect(pointChange(0.1, 0)).toBeCloseTo(0.1, 5);
    expect(percentChange(0.1, 0)).toBeNull();
  });
  it('has nothing to compare without a previous value', () => {
    expect(pointChange(0.1, null)).toBeNull();
    expect(pointChange(0.1, undefined)).toBeNull();
  });
  it('has nothing to compare without a value', () => expect(pointChange(null, 0.1)).toBeNull());
});

describe('formatPoints', () => {
  it('reads a fraction difference as points', () => expect(formatPoints(0.022)).toBe('2.2 pts'));
  it('drops the sign, which the arrow carries', () =>
    expect(formatPoints(-0.05)).toBe('5 pts'));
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
