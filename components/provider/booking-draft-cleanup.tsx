"use client";

import { useEffect } from "react";

export function BookingDraftCleanup({ username }: { username: string }) {
  useEffect(() => {
    sessionStorage.removeItem(`trustlink:booking-draft:${username}`);
  }, [username]);
  return null;
}
