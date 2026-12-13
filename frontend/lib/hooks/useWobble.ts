'use client';

import { useEffect, useRef } from 'react';

// A gentle squash and stretch on a sliding bubble (the tab bar's, History's switch) each time the
// selection moves, like a drop of liquid pulled sideways: wider and flatter mid-move, then settling
// back. Not on first show, and not for anyone whose phone asks for less motion. Played with the Web
// Animations API, so nothing is stored.
export function useWobble(index: number) {
  const bubble = useRef<HTMLSpanElement>(null);
  const previous = useRef(index);
  useEffect(() => {
    const was = previous.current;
    previous.current = index;
    if (was === index || was === -1 || index === -1) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    bubble.current?.animate(
      [
        { transform: "scale(1, 1)" },
        { transform: "scale(1.15, 0.92)", offset: 0.4 },
        { transform: "scale(0.97, 1.03)", offset: 0.75 },
        { transform: "scale(1, 1)" },
      ],
      { duration: 500, easing: "ease-out" },
    );
  }, [index]);
  return bubble;
}
