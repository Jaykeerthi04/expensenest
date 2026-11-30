import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import Toast from './Toast';

describe('Toast accessibility', () => {
  it('announces success notifications politely and can be dismissed', () => {
    const onClose = vi.fn();
    render(<Toast message="Saved" type="success" onClose={onClose} />);

    expect(screen.getByRole('status')).toHaveTextContent('Saved');
    expect(screen.getByRole('status')).toHaveAttribute('aria-live', 'polite');
    fireEvent.click(screen.getByRole('button', { name: 'Dismiss notification' }));
    expect(onClose).toHaveBeenCalledOnce();
  });

  it('announces errors assertively', () => {
    render(<Toast message="Could not save" type="error" onClose={vi.fn()} />);

    expect(screen.getByRole('alert')).toHaveTextContent('Could not save');
    expect(screen.getByRole('alert')).toHaveAttribute('aria-live', 'assertive');
  });
});
