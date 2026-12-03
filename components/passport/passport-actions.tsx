"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import type { SkillPassport } from "@/lib/passport";

export function PassportActions({ passport }: { passport: SkillPassport }) {
  const [message, setMessage] = useState("");

  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setMessage("Passport link copied.");
    } catch {
      setMessage("Copy failed. Select the address bar to copy the link.");
    }
  };

  const downloadJson = () => {
    const blob = new Blob([JSON.stringify(passport, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = `trustlink-skill-passport-${passport.subject.username}.json`;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    setMessage("Passport JSON downloaded.");
  };

  return (
    <div className="print:hidden">
      <div className="flex flex-wrap items-center gap-3">
        <Button type="button" variant="outline" onClick={() => window.print()}>
          Print or save as PDF
        </Button>
        <Button type="button" variant="outline" onClick={copyLink}>
          Copy share link
        </Button>
        <Button type="button" variant="ghost" onClick={downloadJson}>
          Download JSON
        </Button>
      </div>
      <p className="mt-2 min-h-5 text-xs text-surface-500" role="status">{message}</p>
    </div>
  );
}
