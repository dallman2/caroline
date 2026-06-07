import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { MediaControls } from './MediaControls';

describe('MediaControls', () => {
  const baseProps = {
    isMuted: false,
    onToggleMute: vi.fn(),
    isGloballyMuted: false,
    onToggleGlobalMute: vi.fn(),
    volume: 0.5,
    language: 'en',
    onLanguageChange: vi.fn(),
    isLoading: false,
    disabled: false,
  };

  it('renders mute button and calls onToggleMute', () => {
    const fn = vi.fn();
    render(<MediaControls {...baseProps} onToggleMute={fn} />);
    fireEvent.click(screen.getByLabelText('Mute'));
    expect(fn).toHaveBeenCalledOnce();
  });

  it('shows muted state styling when isMuted', () => {
    render(<MediaControls {...baseProps} isMuted={true} />);
    const btn = screen.getByLabelText('Unmute');
    expect(btn.className).toContain('aperture-rust');
  });

  it('disables mute button when globally muted', () => {
    render(<MediaControls {...baseProps} isGloballyMuted={true} />);
    const btn = screen.getByLabelText('Mute All');
    expect(btn).toBeDisabled();
  });

  it('renders global mute button and calls onToggleGlobalMute', () => {
    const fn = vi.fn();
    render(<MediaControls {...baseProps} onToggleGlobalMute={fn} />);
    fireEvent.click(screen.getByLabelText('Mute All'));
    expect(fn).toHaveBeenCalledOnce();
  });

  it('renders language selector and calls onLanguageChange', () => {
    const fn = vi.fn();
    render(<MediaControls {...baseProps} onLanguageChange={fn} />);
    fireEvent.change(screen.getByLabelText('Language'), { target: { value: 'fr' } });
    expect(fn).toHaveBeenCalledWith('fr');
  });

  it('renders volume slider', () => {
    render(<MediaControls {...baseProps} />);
    expect(screen.getByLabelText('Volume')).toBeInTheDocument();
  });
});
