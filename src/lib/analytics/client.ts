"use client";

import { newSessionId, type TrackEvent } from "./events";

const KEY = "expo_sid";

function session(): string {
  try {
    let s = sessionStorage.getItem(KEY);
    if (!s) {
      s = newSessionId((n) => crypto.getRandomValues(new Uint8Array(n)));
      sessionStorage.setItem(KEY, s);
    }
    return s;
  } catch {
    return newSessionId((n) => crypto.getRandomValues(new Uint8Array(n)));
  }
}

/** Fire and forget. Honours Do Not Track / Global Privacy Control. */
export function track(e: Omit<TrackEvent, "session">) {
  const nav = navigator as Navigator & { globalPrivacyControl?: boolean };
  if (nav.doNotTrack === "1" || nav.globalPrivacyControl) return;
  const body = JSON.stringify({ ...e, session: session() });
  if (!navigator.sendBeacon?.("/api/track", new Blob([body], { type: "application/json" }))) {
    fetch("/api/track", {
      method: "POST",
      body,
      headers: { "Content-Type": "application/json" },
      keepalive: true,
    }).catch(() => {});
  }
}
