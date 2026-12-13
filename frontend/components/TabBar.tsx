"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { elapsed, formatElapsed } from "@/lib/domain/timers";
import { countLabel } from "@/lib/format";
import { useActiveSession } from "@/lib/hooks/useActiveSession";
import { useBackupStatus } from "@/lib/hooks/useBackupStatus";
import { useWobble } from "@/lib/hooks/useWobble";
import { openSheet } from "@/lib/sheets";

// The three places the app has: Train (the board), History and Me, in a floating liquid glass pill
// in the bottom third for the thumb, one tap to any of them. Plain links, so each tab is prefetched and opens with
// no signal. It shows on the three tab pages, on a session's summary (that's where Finish's deck
// leaves you) and on a lift's History page; both belong to History, so History is lit there. Other pages — the log sheet's
// full page, edit board — keep their own buttons.
//
// Above the tabs, only while a session is running, sits the live bar: proof something is running
// and one tap to it (the live screen, where End lives). It never appears before a set, so there's
// still no Start button (Hard Rule 2). A sheet covers it, so the log sheet's rest timer is the only
// big counter while you log.
//
// A dot on Me appears only when backup is paused — the one backup state that needs you to act.
// "Changes waiting" is normal in a basement gym and never badges.

type Tab = { href: string; label: string; icon: ReactNode };

const TABS: readonly Tab[] = [
  { href: "/", label: "Train", icon: <TrainIcon /> },
  { href: "/history", label: "History", icon: <HistoryIcon /> },
  { href: "/account", label: "Me", icon: <MeIcon /> },
];

export function TabBar() {
  const path = tabOf(normalize(usePathname()));
  const backup = useBackupStatus();
  const active = useActiveSession();
  const index = TABS.findIndex((tab) => tab.href === path);
  const bubble = useWobble(index);

  if (index === -1) return null;
  const session = active?.session ?? null;

  // Two floating glass pills over the page (AppFrame anchors them to its bottom edge): the live bar
  // while a session runs, and the tabs. Only the pills catch taps; the page shows between them.
  return (
    <div className="mx-auto flex max-w-md flex-col gap-2.5 px-6 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
      {session && active && (
        <button
          type="button"
          onClick={() => openSheet("live", "1")}
          aria-label="Open the live session"
          className="glass pointer-events-auto flex h-14 w-full touch-manipulation items-center gap-3 rounded-pill px-5 text-left [-webkit-tap-highlight-color:transparent] outline-none focus-visible:ring-2 focus-visible:ring-primary motion-safe:animate-dock-in active:scale-[0.98] motion-safe:transition-transform"
        >
          <span aria-hidden className="h-2.5 w-2.5 shrink-0 rounded-pill bg-primary motion-safe:animate-pulse" />
          <span className="min-w-0 flex-1 truncate tabular-nums">
            <span className="text-base font-bold text-ink">
              Rest {formatElapsed(elapsed(session.last_set_at, active.now))}
            </span>
            <span className="text-sm text-body">
              {" · "}
              {formatElapsed(elapsed(session.started_at, active.now))} · {countLabel(session.sets.length, "set")}
            </span>
          </span>
          <svg viewBox="0 0 24 24" className="h-5 w-5 shrink-0 text-body" fill="none" stroke="currentColor" strokeWidth={2.5} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
            <path d="m6 15 6-6 6 6" />
          </svg>
        </button>
      )}
      <nav aria-label="Tabs" className="glass pointer-events-auto rounded-pill">
        <ul className="relative flex p-1.5">
          {/* The lime glass bubble behind the current tab: it slides to a new tab with a slight
              overshoot, and stretches a little on the way (useWobble). */}
          <span
            aria-hidden
            className="absolute inset-y-1.5 left-1.5 w-[calc((100%-0.75rem)/3)] transition-transform duration-500 ease-[cubic-bezier(0.3,1.3,0.5,1)] motion-reduce:transition-none"
            style={{ transform: `translateX(${index * 100}%)` }}
          >
            <span ref={bubble} className="glass-bubble block h-full w-full rounded-pill" />
          </span>
          {TABS.map((tab, i) => {
            const current = i === index;
            const badge = tab.href === "/account" && backup?.kind === "paused";
            return (
              <li key={tab.href} className="relative flex-1">
                <Link
                  href={tab.href}
                  aria-current={current ? "page" : undefined}
                  className={`flex h-14 touch-manipulation flex-col items-center justify-center gap-0.5 rounded-pill text-[11px] font-semibold transition-colors duration-300 [-webkit-tap-highlight-color:transparent] outline-none focus-visible:ring-2 focus-visible:ring-primary ${
                    current ? "text-primary" : "text-body active:text-ink"
                  }`}
                >
                  <span className="relative">
                    {tab.icon}
                    {badge && (
                      <span className="absolute -top-0.5 -right-1 h-2.5 w-2.5 rounded-pill bg-negative-deep">
                        <span className="sr-only">Backup paused</span>
                      </span>
                    )}
                  </span>
                  {tab.label}
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>
    </div>
  );
}

// The tab a page belongs to: a session summary is part of History.
function tabOf(path: string): string {
  return path === "/session" || path.startsWith("/history/") ? "/history" : path;
}

// The static export may serve "/account/" as well as "/account".
function normalize(path: string): string {
  return path.length > 1 ? path.replace(/\/+$/, "") : path;
}

// Icons are drawn inline in currentColor, so the tab's text colour tints them and no request
// is needed offline.
function Icon({ children }: { children: ReactNode }) {
  return (
    <svg
      viewBox="0 0 24 24"
      className="h-6 w-6"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      {children}
    </svg>
  );
}

function TrainIcon() {
  return (
    <Icon>
      <path d="M6.5 7v10M17.5 7v10M3.5 9.5v5M20.5 9.5v5M6.5 12h11" />
    </Icon>
  );
}

function HistoryIcon() {
  return (
    <Icon>
      <path d="M3.5 12a8.5 8.5 0 1 0 2.5-6" />
      <path d="M3.5 4v4h4" />
      <path d="M12 8v4.5l3 1.5" />
    </Icon>
  );
}

function MeIcon() {
  return (
    <Icon>
      <circle cx="12" cy="8" r="4" />
      <path d="M4.5 20.5a7.5 7.5 0 0 1 15 0" />
    </Icon>
  );
}
