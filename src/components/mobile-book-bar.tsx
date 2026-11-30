"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { Button } from "@/components/ui/button";
import { cn, formatCurrency } from "@/lib/utils";

type Props = {
  /** The same daily price the booking box shows. */
  dailyPrice: number;
  /** The id of the element that wraps the booking box. */
  targetId: string;
};

const FIRST_CONTROL =
  "input:not([disabled]), select:not([disabled]), textarea:not([disabled]), button:not([disabled])";

/**
 * Phones and tablets only (below `lg`, where the booking box stops sitting
 * beside the page): the price and a "Book now" button fixed to the bottom of
 * the screen, as on the mobile apps. The button scrolls to the booking box; it
 * books nothing itself.
 *
 * The bar stays out of the way while the booking box is on screen, so it never
 * covers the real controls. It is drawn straight under <body> because the
 * page's entrance animation would otherwise hold a fixed element in place of
 * the viewport. While it is mounted, <html> carries `data-book-bar`
 * ("shown" or "hidden"), which globals.css uses to make room under the footer
 * and to lift the TrustedSite badge.
 */
export function MobileBookBar({ dailyPrice, targetId }: Props) {
  const [mounted, setMounted] = useState(false);
  // Hidden until we know the booking box is off screen.
  const [shown, setShown] = useState(false);

  useEffect(() => {
    setMounted(true);
    const target = document.getElementById(targetId);
    if (!target || !("IntersectionObserver" in window)) return;
    const observer = new IntersectionObserver(([entry]) => {
      setShown(!entry.isIntersecting);
    });
    observer.observe(target);
    return () => observer.disconnect();
  }, [targetId]);

  useEffect(() => {
    const root = document.documentElement;
    root.dataset.bookBar = shown ? "shown" : "hidden";
    return () => {
      delete root.dataset.bookBar;
    };
  }, [shown]);

  const goToBooking = () => {
    const target = document.getElementById(targetId);
    if (!target) return;
    const reduceMotion = window.matchMedia(
      "(prefers-reduced-motion: reduce)",
    ).matches;
    const focusFirstControl = () =>
      target
        .querySelector<HTMLElement>(FIRST_CONTROL)
        ?.focus({ preventScroll: true });

    if (reduceMotion) {
      target.scrollIntoView({ behavior: "instant", block: "start" });
      focusFirstControl();
      return;
    }

    // Focus once the scroll has settled: focusing a field while a smooth
    // scroll is still running makes Chrome land short of the box's top. The
    // timer covers browsers without `scrollend`, and a scroll that never
    // starts because the box is already in place.
    let settled = false;
    const settle = () => {
      if (settled) return;
      settled = true;
      window.removeEventListener("scrollend", settle);
      window.clearTimeout(fallback);
      focusFirstControl();
    };
    const fallback = window.setTimeout(settle, 1200);
    window.addEventListener("scrollend", settle);
    target.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  if (!mounted) return null;

  return createPortal(
    <div
      data-mobile-book-bar
      role="region"
      aria-label="Book this car"
      inert={!shown}
      className={cn(
        "fixed inset-x-0 bottom-0 z-30 border-t border-border bg-white pb-[env(safe-area-inset-bottom)] transition-[transform,opacity] duration-200 ease-out motion-reduce:transition-none lg:hidden print:hidden",
        shown ? "translate-y-0 opacity-100" : "translate-y-full opacity-0",
      )}
    >
      <div className="mx-auto flex h-[4.25rem] max-w-6xl items-center justify-between gap-4 pl-[max(1.5rem,env(safe-area-inset-left))] pr-[max(1.5rem,env(safe-area-inset-right))]">
        <div className="min-w-0 truncate text-xl font-bold text-foreground">
          {formatCurrency(dailyPrice)}
          <span className="ml-1 text-sm font-medium text-gray-500">/day</span>
        </div>
        <Button
          onClick={goToBooking}
          className="h-11 shrink-0 px-6 text-[15px] font-semibold shadow-none"
        >
          Book now
        </Button>
      </div>
    </div>,
    document.body,
  );
}
