"use client";

import Link from "next/link";
import { Button } from "@/components/ui/button";

export function ApprenticeshipBridge({ careerTitle, careerSlug }: { careerTitle?: string; careerSlug?: string }) {
  return (
    <section className="relative overflow-hidden rounded-2xl border border-teal-500/30 bg-gradient-to-br from-navy-950 via-navy-900 to-navy-950 p-7 text-white shadow-card-lg sm:p-9">
      {/* Ambient background glow */}
      <div className="pointer-events-none absolute -right-20 -top-20 h-72 w-72 rounded-full bg-teal-500/15 blur-3xl" aria-hidden="true" />
      <div className="pointer-events-none absolute -bottom-20 -left-20 h-72 w-72 rounded-full bg-blue-500/10 blur-3xl" aria-hidden="true" />

      <div className="relative z-10">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="inline-flex items-center gap-2 rounded-full border border-teal-400/30 bg-teal-950/60 px-3 py-1 text-2xs font-bold uppercase tracking-wider text-teal-300">
            <span className="h-1.5 w-1.5 rounded-full bg-teal-400 animate-pulse" />
            <span>The Apprenticeship Bridge</span>
          </div>
          <span className="text-2xs text-surface-400 font-mono">Formalize learning into verified history</span>
        </div>

        <h3 className="mt-4 font-serif text-2xl font-normal text-white sm:text-3xl">
          From practical blueprints to supervised mastery.
        </h3>
        <p className="mt-2.5 max-w-2xl text-xs sm:text-sm text-surface-300 leading-relaxed">
          In Nigeria’s skilled economy, real mastery is forged under experienced artisans and engineers. 
          When you complete practice blueprints on TrustLink, you can formalize your apprenticeship under a verified master provider with structured milestones, photographic evidence, and verifiable completion records.
        </p>

        {/* 4 Steps Handoff Flow */}
        <div className="mt-7 grid gap-4 sm:grid-cols-2 lg:grid-cols-4 border-t border-white/10 pt-6">
          <div className="rounded-xl border border-white/10 bg-white/5 p-4 backdrop-blur-sm">
            <span className="font-mono text-2xs text-teal-400">01 / BLUEPRINT</span>
            <h4 className="mt-2 text-sm font-semibold text-white">Master the Tools</h4>
            <p className="mt-1 text-2xs text-surface-300 leading-relaxed">
              Complete hands-on projects and verify essential toolkit readiness.
            </p>
          </div>

          <div className="rounded-xl border border-white/10 bg-white/5 p-4 backdrop-blur-sm">
            <span className="font-mono text-2xs text-teal-400">02 / AGREEMENT</span>
            <h4 className="mt-2 text-sm font-semibold text-white">Apprenticeship Contract</h4>
            <p className="mt-1 text-2xs text-surface-300 leading-relaxed">
              Lock the training scope, monthly stipend, duration, and safety standards in one record.
            </p>
          </div>

          <div className="rounded-xl border border-white/10 bg-white/5 p-4 backdrop-blur-sm">
            <span className="font-mono text-2xs text-teal-400">03 / EVIDENCE</span>
            <h4 className="mt-2 text-sm font-semibold text-white">Milestone Sign-Off</h4>
            <p className="mt-1 text-2xs text-surface-300 leading-relaxed">
              Upload photos, circuit diagrams, or code to prove completed competencies.
            </p>
          </div>

          <div className="rounded-xl border border-teal-500/40 bg-teal-950/30 p-4 backdrop-blur-sm">
            <span className="font-mono text-2xs text-teal-300">04 / REPUTATION</span>
            <h4 className="mt-2 text-sm font-semibold text-teal-200">Client Independence</h4>
            <p className="mt-1 text-2xs text-teal-300/80 leading-relaxed">
              Graduate with a verified Trust Profile and start accepting your own client deals.
            </p>
          </div>
        </div>

        {/* Action CTAs */}
        <div className="mt-8 flex flex-wrap items-center gap-4">
          {careerSlug ? (
            <Button
              href={`/opportunities?career=${careerSlug}`}
              variant="secondary"
              size="md"
              className="rounded-full shadow-glow-teal text-xs font-semibold"
            >
              Find {careerTitle || "Trade"} Apprenticeships →
            </Button>
          ) : (
            <Button
              href="/opportunities?type=APPRENTICESHIP"
              variant="secondary"
              size="md"
              className="rounded-full shadow-glow-teal text-xs font-semibold"
            >
              Browse Open Apprenticeships →
            </Button>
          )}

          <Link
            href={careerTitle ? `/providers?q=${encodeURIComponent(careerTitle)}` : "/providers"}
            className="inline-flex items-center gap-1.5 rounded-full border border-white/20 bg-white/10 px-4 py-2 text-xs font-semibold text-white backdrop-blur-sm transition-all hover:bg-white/20"
          >
            <span>Find Master Providers on TrustLink</span>
            <span>→</span>
          </Link>

          <Link
            href="/pathfinder"
            className="text-xs font-semibold text-teal-300 underline decoration-teal-500/60 underline-offset-4 hover:text-teal-200"
          >
            Take Pathfinder Quiz
          </Link>
        </div>
      </div>
    </section>
  );
}

