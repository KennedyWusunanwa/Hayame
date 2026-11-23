"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Download, X } from "lucide-react";
import { ANDROID_APK_URL } from "@/lib/support";

const DISMISS_KEY = "hayame:android-app-nudge-dismissed";

/**
 * People who used Chrome's "Install app" or "Add to Home screen" on the website
 * before it stopped being installable get the site in an app window, with the
 * old web icon, and take it for the Android app. It is not: no push
 * notifications, no native screens. When the public site is running like that
 * on Android, point them to the real app. Hidden again for the rest of the
 * session once dismissed.
 */
export function AndroidAppNudge() {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const android = /android/i.test(navigator.userAgent);
    const appWindow = ["standalone", "minimal-ui", "fullscreen"].some(
      (mode) => window.matchMedia(`(display-mode: ${mode})`).matches,
    );
    let dismissed = false;
    try {
      dismissed = window.sessionStorage.getItem(DISMISS_KEY) === "1";
    } catch {
      // Storage can be blocked; showing the bar again is harmless.
    }
    setVisible(android && appWindow && !dismissed);
  }, []);

  function dismiss() {
    try {
      window.sessionStorage.setItem(DISMISS_KEY, "1");
    } catch {
      // Ignore: the bar still closes for this page view.
    }
    setVisible(false);
  }

  if (!visible) return null;

  return (
    <div role="region" aria-label="Get the Hayame Android app" className="bg-[#0A2B54] px-4 py-3 text-white">
      <div className="mx-auto flex max-w-6xl items-start gap-3">
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold !text-white">This is the Hayame website, not the app</p>
          <p className="mt-0.5 text-xs leading-5 !text-white/70">
            Get the Android app for booking updates on your phone and the full Hayame experience.{" "}
            <Link href="/download" className="font-semibold !text-white underline underline-offset-2">
              How to install
            </Link>
          </p>
          <a
            href={ANDROID_APK_URL}
            download="hayame-android.apk"
            className="mt-2 inline-flex items-center gap-2 rounded-xl bg-white px-3.5 py-2 text-sm font-semibold !text-[#0A2B54]"
          >
            <Download className="h-4 w-4" aria-hidden="true" />
            Download the Android app
          </a>
        </div>
        <button
          type="button"
          onClick={dismiss}
          aria-label="Close"
          className="rounded-full p-1 text-white/70 hover:text-white"
        >
          <X className="h-5 w-5" aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}
