import { describe, expect, it } from 'vitest';
import { fromStroops, toStroops } from '../stroops.js';

describe('stroops', () => {
  it.each([
    [0, 0n],
    [1, 10_000_000n],
    ['1.25', 12_500_000n],
    [0.0000001, 1n],
    ['2.0000001', 20_000_001n],
    [123.4567891, 1_234_567_891n],
  ])('converts %s to %s stroops', (value, stroops) => {
    expect(toStroops(value)).toBe(stroops);
  });

  it('adds 0.1 + 0.2 to exactly 0.3, which floats do not', () => {
    expect(0.1 + 0.2 === 0.3).toBe(false);
    expect(toStroops(0.1)! + toStroops(0.2)!).toBe(toStroops(0.3));
  });

  it.each([[-1], ['1.00000001'], [0.00000001], ['abc'], [Number.NaN], [Infinity], [null], [undefined], ['1e3']])(
    'rejects %s',
    (value) => {
      expect(toStroops(value)).toBeNull();
    },
  );

  it('prints stroops as a short decimal', () => {
    expect(fromStroops(12_500_000n)).toBe('1.25');
    expect(fromStroops(20_000_001n)).toBe('2.0000001');
    expect(fromStroops(30_000_000n)).toBe('3');
  });
});
