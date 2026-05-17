import { useState, useEffect } from 'react';

export function useDepthObserver(): number | null {
  const [activeDepth, setActiveDepth] = useState<number | null>(null);

  useEffect(() => {
    const sections = document.querySelectorAll<HTMLElement>('.depth');
    if (sections.length === 0) return;

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            const depthAttr = (entry.target as HTMLElement).dataset.depth;
            if (depthAttr) {
              setActiveDepth(3 - parseInt(depthAttr, 10));
            }
          }
        }
      },
      { threshold: 0.5 },
    );

    sections.forEach((section) => observer.observe(section));

    return () => {
      observer.disconnect();
    };
  }, []);

  return activeDepth;
}
