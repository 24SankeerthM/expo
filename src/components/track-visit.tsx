"use client";

import { useEffect } from "react";
import { track } from "@/lib/analytics/client";

export function TrackVisit({
  stallId,
  kind = "stall_visit",
}: {
  stallId: string;
  kind?: "stall_visit" | "rfq_start" | "call_start";
}) {
  useEffect(() => {
    track({ kind, stallId });
  }, [stallId, kind]);
  return null;
}
