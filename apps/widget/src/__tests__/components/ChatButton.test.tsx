import { describe, it, expect, vi, beforeEach } from 'vitest';
import '@testing-library/jest-dom/vitest';
import { render, screen } from '@testing-library/preact';
import userEvent from '@testing-library/user-event';
import { ChatButton } from '../../components/ChatButton';
import type { ConnectionStatus } from '../../services/chat';

describe('ChatButton', () => {
  const defaultProps = {
    isOpen: false,
    unreadCount: 0,
    connectionStatus: 'connected' as ConnectionStatus,
    onClick: vi.fn(),
  };

  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('Rendering', () => {
    it('should render with default props', () => {
      render(<ChatButton {...defaultProps} />);
      
      const button = screen.getByRole('button', { name: 'Open chat' });
      expect(button).toBeInTheDocument();
    });

    it('should render close icon when open', () => {
      render(<ChatButton {...defaultProps} isOpen={true} />);
      
      const button = screen.getByRole('button', { name: 'Close chat' });
      expect(button).toBeInTheDocument();
      
      // Close icon should be present (X icon)
      const closeIcon = button.querySelector('svg path[d*="M6 18L18 6M6 6l12 12"]');
      expect(closeIcon).toBeInTheDocument();
    });

    it('should render chat icon when closed', () => {
      render(<ChatButton {...defaultProps} isOpen={false} />);
      
      const button = screen.getByRole('button', { name: 'Open chat' });
      expect(button).toBeInTheDocument();
      
      // Chat icon should be present (message bubble icon)
      const chatIcon = button.querySelector('svg path[d*="M8 12h.01M12 12h.01M16 12h.01"]');
      expect(chatIcon).toBeInTheDocument();
    });

    it('should apply custom className', () => {
      render(<ChatButton {...defaultProps} className="custom-class" />);
      
      const button = screen.getByRole('button');
      expect(button).toHaveClass('custom-class');
    });
  });

  describe('Connection Status Indicators', () => {
    it('should show green indicator when connected and closed', () => {
      render(<ChatButton {...defaultProps} connectionStatus="connected" isOpen={false} />);
      
      const indicator = document.querySelector('.bg-green-500');
      expect(indicator).toBeInTheDocument();
    });

    it('should show yellow pulsing indicator when connecting', () => {
      render(<ChatButton {...defaultProps} connectionStatus="connecting" isOpen={false} />);
      
      const indicator = document.querySelector('.bg-yellow-500.animate-pulse');
      expect(indicator).toBeInTheDocument();
    });

    it('should show red pulsing indicator when error', () => {
      render(<ChatButton {...defaultProps} connectionStatus="error" isOpen={false} />);
      
      const indicator = document.querySelector('.bg-red-500.animate-pulse');
      expect(indicator).toBeInTheDocument();
    });

    it('should not show status indicator when open', () => {
      render(<ChatButton {...defaultProps} connectionStatus="connected" isOpen={true} />);
      
      const indicator = document.querySelector('.bg-green-500');
      expect(indicator).not.toBeInTheDocument();
    });

    it('should invite the visitor to start chatting when disconnected', () => {
      render(<ChatButton {...defaultProps} connectionStatus="disconnected" isOpen={false} />);

      const tooltip = screen.getByText('Click to start chatting');
      expect(tooltip).toBeInTheDocument();
    });

    it('should show the connection error tooltip when the connection failed', () => {
      render(<ChatButton {...defaultProps} connectionStatus="error" isOpen={false} />);

      expect(screen.getByText('Connection error - please refresh')).toBeInTheDocument();
    });
  });

  describe('Unread Count Badge', () => {
    it('should not show badge when unread count is 0', () => {
      render(<ChatButton {...defaultProps} unreadCount={0} />);
      
      const badge = document.querySelector('.bg-red-500.animate-bounce');
      expect(badge).not.toBeInTheDocument();
    });

    it('should show badge with correct count when unread messages exist', () => {
      render(<ChatButton {...defaultProps} unreadCount={5} isOpen={false} />);
      
      const badge = screen.getByText('5');
      expect(badge).toBeInTheDocument();
      expect(badge).toHaveClass('bg-red-500', 'animate-bounce');
    });

    it('should show "99+" when unread count exceeds 99', () => {
      render(<ChatButton {...defaultProps} unreadCount={150} isOpen={false} />);
      
      const badge = screen.getByText('99+');
      expect(badge).toBeInTheDocument();
    });

    it('should not show badge when chat is open', () => {
      render(<ChatButton {...defaultProps} unreadCount={5} isOpen={true} />);
      
      const badge = document.querySelector('.bg-red-500.animate-bounce');
      expect(badge).not.toBeInTheDocument();
    });
  });

  describe('Button States', () => {
    it('should apply correct styles when open', () => {
      render(<ChatButton {...defaultProps} isOpen={true} />);
      
      const button = screen.getByRole('button');
      expect(button).toHaveClass('bg-gray-100');
    });

    it('should apply correct styles when offline', () => {
      render(<ChatButton {...defaultProps} connectionStatus="disconnected" />);
      
      const button = screen.getByRole('button');
      expect(button).toHaveClass('bg-gray-500');
    });

    it('should apply correct styles when online and closed', () => {
      render(<ChatButton {...defaultProps} connectionStatus="connected" isOpen={false} />);
      
      const button = screen.getByRole('button');
      expect(button).toHaveClass('bg-blue-500');
    });
  });

  describe('User Interactions', () => {
    it('should call onClick when button is clicked', async () => {
      const user = userEvent.setup();
      const onClick = vi.fn();
      render(<ChatButton {...defaultProps} onClick={onClick} />);

      const button = screen.getByRole('button');
      await user.click(button);

      expect(onClick).toHaveBeenCalledOnce();
    });

    it('should be accessible with keyboard navigation', async () => {
      const user = userEvent.setup();
      const onClick = vi.fn();
      render(<ChatButton {...defaultProps} onClick={onClick} />);

      const button = screen.getByRole('button');
      await user.tab();

      expect(button).toHaveFocus();

      await user.keyboard('{Enter}');
      expect(onClick).toHaveBeenCalledOnce();

      // user-event v14 names the space bar ' ' (key) or [Space] (code); {Space} is not a key
      await user.keyboard('[Space]');
      expect(onClick).toHaveBeenCalledTimes(2);
    });

    it('should have proper ARIA attributes', () => {
      render(<ChatButton {...defaultProps} />);
      
      const button = screen.getByRole('button');
      expect(button).toHaveAttribute('aria-label', 'Open chat');
      expect(button).toHaveAttribute('title', 'Open chat');
    });

    it('should update ARIA attributes when state changes', () => {
      const { rerender } = render(<ChatButton {...defaultProps} isOpen={false} />);
      
      let button = screen.getByRole('button');
      expect(button).toHaveAttribute('aria-label', 'Open chat');
      
      rerender(<ChatButton {...defaultProps} isOpen={true} />);
      
      button = screen.getByRole('button');
      expect(button).toHaveAttribute('aria-label', 'Close chat');
    });
  });

  describe('Animation Classes', () => {
    it('should have bounce animation when closed and online', () => {
      render(<ChatButton {...defaultProps} isOpen={false} connectionStatus="connected" />);
      
      const button = screen.getByRole('button');
      expect(button).toHaveClass('animate-bounce-gentle');
    });

    it('should not have bounce animation when open', () => {
      render(<ChatButton {...defaultProps} isOpen={true} />);
      
      const button = screen.getByRole('button');
      expect(button).not.toHaveClass('animate-bounce-gentle');
    });
  });

  describe('Edge Cases', () => {
    it('should handle missing onClick gracefully', () => {
      // @ts-expect-error - Testing edge case
      render(<ChatButton {...defaultProps} onClick={undefined} />);
      
      const button = screen.getByRole('button');
      expect(button).toBeInTheDocument();
    });

    // KNOWN BUG, skipped until the component is fixed: ChatButton.tsx:41 hides the badge only
    // for exactly 0, so a negative count renders a "-1" badge. Fix: `unreadCount <= 0`.
    it('should handle negative unread count', () => {
      render(<ChatButton {...defaultProps} unreadCount={-1} isOpen={false} />);
      
      // Should not show badge for negative count
      const badge = document.querySelector('.bg-red-500.animate-bounce');
      expect(badge).not.toBeInTheDocument();
    });

    it('should handle very large unread count', () => {
      render(<ChatButton {...defaultProps} unreadCount={999999} isOpen={false} />);
      
      const badge = screen.getByText('99+');
      expect(badge).toBeInTheDocument();
    });
  });
});