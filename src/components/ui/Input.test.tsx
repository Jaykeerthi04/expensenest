import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import Input from './Input';

describe('Input accessibility', () => {
  it('associates the label and validation message with the input', () => {
    render(<Input label="Email address" error="Enter a valid email" />);

    const input = screen.getByLabelText('Email address');
    expect(input).toHaveAttribute('id');
    expect(input).toHaveAttribute('aria-invalid', 'true');
    expect(input).toHaveAttribute('aria-describedby', `${input.id}-error`);
    expect(document.getElementById(`${input.id}-error`)).toHaveTextContent('Enter a valid email');
  });

  it('preserves caller descriptions and a supplied stable ID', () => {
    render(
      <>
        <p id="email-help">Use your account email.</p>
        <Input id="account-email" label="Email address" aria-describedby="email-help" />
      </>
    );

    expect(screen.getByLabelText('Email address')).toHaveAttribute('id', 'account-email');
    expect(screen.getByLabelText('Email address')).toHaveAttribute('aria-describedby', 'email-help');
  });
});
