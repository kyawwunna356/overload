"use client";

import { usePathname } from "next/navigation";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { PAGE_SCROLLER_ID } from "@/lib/page";

// The app's frame: the full height of the screen, with the page scrolling inside it. Whatever goes
// at the bottom (the floating glass tab bar) sits over the page, anchored to this frame rather than
// to the window: the window itself never scrolls, so on an iPhone home-screen app nothing is pinned
// to a viewport that iOS re-measures between pages — the tab bar used to jump on every tab switch.
//
// The page scrolls on under the bar, so the glass has something to blur. A spacer as tall as the
// bar ends the page, so the last row can always be scrolled clear of it. The bottom layer lets taps
// through everywhere but on its own controls, so the page between and around the pills still works.
//
// A new page starts at its top; a sheet or a query change on the same page (`?log=`, `?weeks=`)
// keeps your place.
export function AppFrame({ page, bottom }: { page: ReactNode; bottom: ReactNode }) {
  const pathname = usePathname();
  const scroller = useRef<HTMLDivElement>(null);
  useEffect(() => {
    scroller.current?.scrollTo({ top: 0 });
  }, [pathname]);

  // How tall the floating bottom is right now: 0 with no tab bar, taller while the live bar shows.
  const dock = useRef<HTMLDivElement>(null);
  const [dockHeight, setDockHeight] = useState(0);
  useEffect(() => {
    const el = dock.current;
    if (!el) return;
    const observer = new ResizeObserver(() => setDockHeight(el.offsetHeight));
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  return (
    <div className="relative h-dvh">
      <div ref={scroller} id={PAGE_SCROLLER_ID} className="h-full overflow-y-auto overscroll-contain">
        {page}
        <div aria-hidden style={{ height: dockHeight }} />
      </div>
      <div ref={dock} className="pointer-events-none absolute inset-x-0 bottom-0 z-10">
        {bottom}
      </div>
    </div>
  );
}
