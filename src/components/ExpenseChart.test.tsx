import { render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import ExpenseChart from './ExpenseChart';

describe('ExpenseChart accessibility and responsive sizing', () => {
  beforeEach(() => {
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
  });

  it('describes the chart and exposes category values without hover', () => {
    render(
      <ExpenseChart
        data={[
          { category: 'Food', amount: 125, color: '#f00' },
          { category: 'Travel', amount: 50, color: '#00f' }
        ]}
      />
    );

    const chart = screen.getByRole('img', { name: /Food.*Travel/ });
    expect(chart).toHaveClass('w-full', 'max-w-[300px]');
    expect(chart).toHaveAttribute('aria-describedby', 'expense-chart-description');
    expect(screen.getByText('Donut chart showing spending by category. The category names, amounts, and percentages are listed below.'))
      .toHaveClass('sr-only');
    expect(screen.getByText('Food')).toBeInTheDocument();
    expect(screen.getByText('Travel')).toBeInTheDocument();
  });
});
