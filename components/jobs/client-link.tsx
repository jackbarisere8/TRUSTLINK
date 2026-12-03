"use client";

import { startTransition, useCallback, useEffect, useRef, useState } from "react";
import { Loader2, AlertCircle, RefreshCw } from "lucide-react";

export function ClientLink({ publicId }: { publicId: string }) {
  const [message, setMessage] = useState("");
  const [claiming, setClaiming] = useState(false);
  const [canRetry, setCanRetry] = useState(false);
  const [hasSavedToken, setHasSavedToken] = useState(false);
  const savedToken = useRef<string | null>(null);

  const executeExchange = useCallback(async (token: string) => {
    savedToken.current = token;
    setHasSavedToken(true);
    setClaiming(true);
    setMessage("");
    setCanRetry(false);

    const cleanUrl = window.location.pathname + window.location.search;

    try {
      const response = await fetch("/api/client-capability/" + publicId, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token }),
      });

      const result = await response.json().catch(() => ({}));

      // Immediately clear the capability hash to preserve security and satisfy poll check
      window.history.replaceState(window.history.state, "", cleanUrl);

      if (!response.ok) {
        setClaiming(false);
        setCanRetry(true);
        setMessage(
          result.error ||
            "This participant link is invalid or expired. Ask the provider for a new link."
        );
      } else {
        // Exchange succeeded: navigate cleanly to the private view
        window.location.replace(cleanUrl);
      }
    } catch {
      setClaiming(false);
      setCanRetry(true);
      window.history.replaceState(window.history.state, "", cleanUrl);
      setMessage(
        "We couldn't open participant access due to a network interruption. Tap retry or reopen your original link."
      );
    }
  }, [publicId]);

  useEffect(() => {
    function checkHash() {
      const token = new URLSearchParams(window.location.hash.slice(1)).get("invite");
      if (!token) return;
      startTransition(() => {
        void executeExchange(token);
      });
    }

    checkHash();
    window.addEventListener("hashchange", checkHash);
    return () => window.removeEventListener("hashchange", checkHash);
  }, [executeExchange]);

  return (
    <div aria-live="polite" aria-atomic="true" className="w-full">
      {claiming && (
        <div className="mb-6 flex items-center gap-3 rounded-xl border border-teal-200 bg-teal-50/80 px-4 py-3 text-sm text-teal-900 shadow-xs">
          <Loader2 className="size-4 animate-spin text-teal-700" />
          <span>Verifying private participant access...</span>
        </div>
      )}

      {message && !claiming && (
        <div
          role="alert"
          className="mb-6 rounded-xl border border-amber-200 bg-amber-50/90 p-4 text-sm text-amber-950 shadow-xs"
        >
          <div className="flex items-start gap-3">
            <AlertCircle className="mt-0.5 size-4 shrink-0 text-amber-700" />
            <div className="space-y-2">
              <p className="font-medium">{message}</p>
              <p className="text-xs text-amber-800">
                Opening from WhatsApp or social media? In-app browsers often block private cookies.
                Tap the top menu (⋮ or share) and select <strong>&quot;Open in Chrome&quot;</strong> or{" "}
                <strong>&quot;Open in Safari&quot;</strong>.
              </p>
              {canRetry && hasSavedToken && (
                <button
                  type="button"
                  onClick={() => {
                    if (savedToken.current) void executeExchange(savedToken.current);
                  }}
                  className="mt-1 inline-flex items-center gap-1.5 rounded-lg border border-amber-300 bg-white px-3 py-1.5 text-xs font-semibold text-amber-900 shadow-xs transition-colors hover:bg-amber-50"
                >
                  <RefreshCw className="size-3.5" />
                  Try opening again
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
