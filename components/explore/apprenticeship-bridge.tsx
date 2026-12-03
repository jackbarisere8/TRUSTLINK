"use client";

import Link from "next/link";
import { Wrench, FileCheck, Camera, Award, ArrowRight, ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/button";

export function ApprenticeshipBridge({ careerTitle, careerSlug }: { careerTitle?: string; careerSlug?: string }) {
  return (
    <section className="relative overflow-hidden rounded-3xl border border-teal-500/30 bg-gradient-to-br from-navy-950 via-navy-900 to-navy-950 p-8 sm:p-10 text-white shadow-card-lg">
      {/* Ambient background glow */}
      <div className="pointer-events-none absolute -right-24 -top-24 h-80 w-80 rounded-full bg-teal-500/15 blur-3xl animate-pulse-glow" aria-hidden="true" />
      <div className="pointer-events-none absolute -bottom-24 -left-24 h-80 w-80 rounded-full bg-blue-500/10 blur-3xl animate-pulse-glow" style={{ animationDelay: "2s" }} aria-hidden="true" />

      <div className="relative z-10">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="inline-flex items-center gap-2 rounded-full border border-teal-400/30 bg-teal-950/60 px-3.5 py-1.5 text-2xs font-bold uppercase tracking-wider text-teal-300 backdrop-blur-sm">
            <span className="h-1.5 w-1.5 rounded-full bg-teal-400 animate-pulse" />
            <span>The Apprenticeship Bridge</span>
          </div>
          <span className="text-2xs text-surface-400 font-mono flex items-center gap-1.5">
            <ShieldCheck className="size-3 text-teal-400" aria-hidden="true" />
            Turn practice into a recorded history
          </span>
        </div>

        <h3 className="mt-5 font-serif text-2xl font-normal text-white sm:text-3xl lg:text-4xl leading-tight">
          From practical blueprints to supervised mastery.
        </h3>
        <p className="mt-3 max-w-2xl text-xs sm:text-sm text-surface-300 leading-relaxed">
          In Nigeria’s skilled economy, real craftsmanship is forged under experienced master artisans and technical leads.
          When you complete practice blueprints on TrustLink, you can record an apprenticeship with a master provider using structured milestones, photographic evidence, and timestamped completion records. TrustLink does not verify the master’s identity or the quality of supervision.
        </p>

        {/* 4 Steps Handoff Flow */}
        <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4 border-t border-white/10 pt-7">
          <div className="group rounded-2xl border border-white/10 bg-white/5 p-5 backdrop-blur-sm transition-all hover:bg-white/10 hover:border-teal-500/30">
            <div className="flex items-center justify-between">
              <span className="font-mono text-2xs text-teal-400">01 / BLUEPRINT</span>
              <Wrench className="size-4 text-teal-400/80" aria-hidden="true" />
            </div>
            <h4 className="mt-3 text-sm font-semibold text-white">Master the Tools</h4>
            <p className="mt-1.5 text-2xs text-surface-300 leading-relaxed">
              Complete hands-on projects and verify essential toolkit readiness before taking live client work.
            </p>
          </div>

          <div className="group rounded-2xl border border-white/10 bg-white/5 p-5 backdrop-blur-sm transition-all hover:bg-white/10 hover:border-teal-500/30">
            <div className="flex items-center justify-between">
              <span className="font-mono text-2xs text-teal-400">02 / AGREEMENT</span>
              <FileCheck className="size-4 text-teal-400/80" aria-hidden="true" />
            </div>
            <h4 className="mt-3 text-sm font-semibold text-white">Apprenticeship Contract</h4>
            <p className="mt-1.5 text-2xs text-surface-300 leading-relaxed">
              Lock the training scope, monthly stipend, duration, and safety standards in one transparent TrustLink record.
            </p>
          </div>

          <div className="group rounded-2xl border border-white/10 bg-white/5 p-5 backdrop-blur-sm transition-all hover:bg-white/10 hover:border-teal-500/30">
            <div className="flex items-center justify-between">
              <span className="font-mono text-2xs text-teal-400">03 / EVIDENCE</span>
              <Camera className="size-4 text-teal-400/80" aria-hidden="true" />
            </div>
            <h4 className="mt-3 text-sm font-semibold text-white">Milestone Sign-Off</h4>
            <p className="mt-1.5 text-2xs text-surface-300 leading-relaxed">
              Upload diagnostic scans, installation photos, or code to prove completed competencies on record.
            </p>
          </div>

          <div className="group rounded-2xl border border-teal-500/40 bg-teal-950/30 p-5 backdrop-blur-sm transition-all hover:bg-teal-950/50 hover:border-teal-400">
            <div className="flex items-center justify-between">
              <span className="font-mono text-2xs text-teal-300">04 / REPUTATION</span>
              <Award className="size-4 text-teal-300" aria-hidden="true" />
            </div>
            <h4 className="mt-3 text-sm font-semibold text-teal-200">Client Independence</h4>
            <p className="mt-1.5 text-2xs text-teal-300/80 leading-relaxed">
              Graduate with a proven public Trust Profile and start accepting your own client bookings.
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
              className="rounded-full shadow-glow-teal text-xs font-semibold gap-2"
            >
              <span>Find {careerTitle || "Trade"} Apprenticeships</span>
              <ArrowRight className="size-3.5" aria-hidden="true" />
            </Button>
          ) : (
            <Button
              href="/opportunities?type=APPRENTICESHIP"
              variant="secondary"
              size="md"
              className="rounded-full shadow-glow-teal text-xs font-semibold gap-2"
            >
              <span>Browse Open Apprenticeships</span>
              <ArrowRight className="size-3.5" aria-hidden="true" />
            </Button>
          )}

          <Link
            href={careerTitle ? `/providers?q=${encodeURIComponent(careerTitle)}` : "/providers"}
            className="inline-flex items-center gap-2 rounded-full border border-white/20 bg-white/10 px-5 py-2.5 text-xs font-semibold text-white backdrop-blur-sm transition-all hover:bg-white/20 hover:border-white/30"
          >
            <span>Find Master Providers on TrustLink</span>
            <ArrowRight className="size-3" aria-hidden="true" />
          </Link>

          <Link
            href="/pathfinder"
            className="text-xs font-semibold text-teal-300 underline decoration-teal-500/60 underline-offset-4 hover:text-teal-200 transition-colors"
          >
            Take Pathfinder Quiz
          </Link>
        </div>
      </div>
    </section>
  );
}
