import { useEffect } from 'react';

export function useScrollEngine(): void {
  useEffect(() => {
    let rafId: number;

    function update() {
      document.documentElement.style.setProperty('--scroll-y', String(window.scrollY));
      rafId = requestAnimationFrame(update);
    }

    rafId = requestAnimationFrame(update);

    return () => {
      cancelAnimationFrame(rafId);
    };
  }, []);
}
