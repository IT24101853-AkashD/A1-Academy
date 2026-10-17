import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import LoginModal from '../LoginModal';

// LoginModal is only the modal shell (overlay, heading, close button); it holds no form, so
// these tests cover exactly that and nothing it does not do.
describe('LoginModal', () => {
  it('should render the login modal when isOpen is true', () => {
    render(<LoginModal isOpen={true} onClose={vi.fn()} />);

    expect(document.getElementById('login-modal')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Login' })).toBeInTheDocument();
  });

  it('should not render when isOpen is false', () => {
    const { container } = render(<LoginModal isOpen={false} onClose={vi.fn()} />);

    expect(container.firstChild).toBeNull();
  });

  it('should call onClose once when the close button is clicked', () => {
    const onClose = vi.fn();
    render(<LoginModal isOpen={true} onClose={onClose} />);

    fireEvent.click(screen.getByRole('button', { name: /close login modal/i }));

    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('should not call onClose just by rendering', () => {
    const onClose = vi.fn();
    render(<LoginModal isOpen={true} onClose={onClose} />);

    expect(onClose).not.toHaveBeenCalled();
  });

  it('should render the close button as its only control', () => {
    render(<LoginModal isOpen={true} onClose={vi.fn()} />);

    expect(screen.getAllByRole('button')).toHaveLength(1);
    expect(screen.queryAllByRole('textbox')).toHaveLength(0);
  });

  it('should display modal with proper styling', () => {
    render(<LoginModal isOpen={true} onClose={vi.fn()} />);

    const modal = document.getElementById('login-modal');
    expect(modal).toHaveClass('fixed', 'inset-0', 'z-[120]');
  });
});
