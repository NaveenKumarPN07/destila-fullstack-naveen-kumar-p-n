import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import RiskBadge from '../src/components/common/RiskBadge.jsx';

describe('RiskBadge', () => {
  it('always pairs colour with a text label', () => {
    render(<RiskBadge score={42} />);
    expect(screen.getByText(/High risk/)).toBeTruthy();
  });
});
