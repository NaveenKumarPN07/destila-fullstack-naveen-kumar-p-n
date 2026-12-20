import { describe, expect, it } from 'vitest';
import { inr, pct, risk, pts } from '../src/utils/format.js';

describe('format helpers', () => {
  it('shows unknown money as Unknown, never zero', () => { expect(inr(null)).toBe('Unknown'); expect(inr(0)).toBe('₹0'); });
  it('uses lakh and crore', () => { expect(inr(240000)).toBe('₹2.40 L'); expect(inr(25000000)).toBe('₹2.50 Cr'); });
  it('percent of null is n/a', () => { expect(pct(null)).toBe('n/a'); expect(pct(53.04)).toBe('53.0%'); });
  it('signs percentage points', () => expect(pts(2.5)).toBe('+2.5 pts'));
  it('risk bands', () => { expect(risk(49)).toBe('high'); expect(risk(79)).toBe('warning'); expect(risk(80)).toBe('low'); expect(risk(null)).toBe('na'); });
});
