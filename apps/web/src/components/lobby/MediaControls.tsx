import React from 'react';

const LANGUAGES = ['en', 'es', 'fr', 'de', 'it', 'pt', 'nl', 'ja', 'ko', 'zh'] as const;
const LANGUAGE_LABELS: Record<string, string> = {
  en: 'EN', es: 'ES', fr: 'FR', de: 'DE', it: 'IT', pt: 'PT', nl: 'NL', ja: 'JA', ko: 'KO', zh: 'ZH',
};

interface MediaControlsProps {
  isMuted: boolean;
  onToggleMute: () => void;
  isGloballyMuted: boolean;
  onToggleGlobalMute: () => void;
  volume: number;
  language: string;
  onLanguageChange: (lang: string) => void;
  isLoading: boolean;
  disabled: boolean;
}

export const MediaControls: React.FC<MediaControlsProps> = ({
  isMuted,
  onToggleMute,
  isGloballyMuted,
  onToggleGlobalMute,
  volume,
  language,
  onLanguageChange,
  isLoading,
  disabled,
}) => {
  const muteDisabled = isLoading || isGloballyMuted;
  const muteLabel = isGloballyMuted ? 'Mute All' : isMuted ? 'Unmute' : isLoading ? 'Starting...' : 'Mute';

  return (
    <div className="flex items-center gap-2 px-3 py-1.5 border-t border-border bg-bg">
      <button
        type="button"
        className={`flex items-center justify-center w-7 h-7 rounded-sm border border-transparent cursor-pointer transition-all ${muteDisabled ? 'opacity-40 cursor-not-allowed' : 'hover:bg-bg-inset hover:border-border'} ${isMuted || isGloballyMuted ? 'text-aperture-rust' : 'text-text'}`}
        onClick={onToggleMute}
        disabled={muteDisabled}
        title={muteLabel}
        aria-label={muteLabel}
      >
        {isGloballyMuted ? (
          <svg width="14" height="14" viewBox="0 0 14 14" fill="none">
            <path d="M7 1L3 5H1v4h2l4 4V1z" stroke="currentColor" strokeWidth="1.2" strokeLinejoin="round" />
            <path d="M10 3l3 4M13 3l-3 4" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" />
          </svg>
        ) : isMuted ? (
          <svg width="14" height="14" viewBox="0 0 14 14" fill="none">
            <path d="M10 3l3 4M13 3l-3 4" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" />
          </svg>
        ) : (
          <svg width="14" height="14" viewBox="0 0 14 14" fill="none">
            <path d="M7 1L3 5H1v4h2l4 4V1z" stroke="currentColor" strokeWidth="1.2" strokeLinejoin="round" />
            <path d="M10 5v4" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" />
          </svg>
        )}
      </button>

      <button
        type="button"
        className={`flex items-center justify-center w-7 h-7 rounded-sm border border-transparent cursor-pointer transition-all hover:bg-bg-inset hover:border-border ${isGloballyMuted ? 'text-aperture-rust' : 'text-text'}`}
        onClick={onToggleGlobalMute}
        disabled={isLoading}
        title={isGloballyMuted ? 'Unmute All' : 'Mute All'}
        aria-label={isGloballyMuted ? 'Unmute All' : 'Mute All'}
      >
        <svg width="14" height="14" viewBox="0 0 14 14" fill="none">
          <path d="M7 1L3 5H1v4h2l4 4V1z" stroke="currentColor" strokeWidth="1.2" strokeLinejoin="round" />
          {isGloballyMuted && (
            <path d="M10 3l3 4M13 3l-3 4" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" />
          )}
        </svg>
      </button>

      <div className="w-px h-5 bg-border" />

      <div className="flex items-center gap-1" title={`Volume: ${Math.round(volume * 100)}%`}>
        <svg width="10" height="10" viewBox="0 0 10 10" fill="none" className="text-text opacity-50 flex-shrink-0">
          <path d="M5 1L2 4H1v2h1l3 3V1z" stroke="currentColor" strokeWidth="0.8" strokeLinejoin="round" />
        </svg>
        <input
          type="range"
          min="0"
          max="1"
          step="0.01"
          value={isMuted || isGloballyMuted ? 0 : volume}
          disabled={isMuted || isGloballyMuted}
          onChange={() => {}}
          className="w-14 h-1 accent-accent cursor-pointer disabled:opacity-30 disabled:cursor-not-allowed"
          style={{ accentColor: 'var(--accent)' }}
          aria-label="Volume"
        />
      </div>

      <div className="w-px h-5 bg-border" />

      <select
        className="text-[10px] p-0.5 border border-border bg-bg-inset text-text font-mono rounded-sm cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
        value={language}
        onChange={(e) => onLanguageChange(e.target.value)}
        disabled={disabled || isLoading}
        aria-label="Language"
      >
        {LANGUAGES.map((lang) => (
          <option key={lang} value={lang}>
            {LANGUAGE_LABELS[lang]}
          </option>
        ))}
      </select>
    </div>
  );
};
