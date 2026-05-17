import { useState, useEffect, useCallback } from 'react';

const BOTTOM_THRESHOLD = 50;

export function ScrollIndicator() {
  const [nearBottom, setNearBottom] = useState(true);

  const checkPosition = useCallback(() => {
    const atBottom =
      window.scrollY + window.innerHeight >= document.body.scrollHeight - BOTTOM_THRESHOLD;
    setNearBottom(atBottom);
  }, []);

  useEffect(() => {
    window.addEventListener('scroll', checkPosition, { passive: true });
    return () => window.removeEventListener('scroll', checkPosition);
  }, [checkPosition]);

  return (
    <div className={`scroll-indicator${nearBottom ? '' : ' scroll-indicator--hidden'}`}>
      <svg
        className="scroll-indicator__chevron"
        width="32"
        height="32"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <polyline points="18 15 12 9 6 15" />
      </svg>
      <span className="scroll-indicator__label">scroll up to ascend</span>
    </div>
  );
}
