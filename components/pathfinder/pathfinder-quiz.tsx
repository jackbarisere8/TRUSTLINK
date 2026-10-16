"use client";

import { useState } from "react";
import Link from "next/link";
import { Sparkles, ArrowRight, ArrowLeft, CheckCircle2, Star, ShieldCheck, ChevronRight, Award } from "lucide-react";
import {
  PATHFINDER_QUESTIONS,
  evaluatePathfinder,
  type PathfinderAnswers,
  type PathfinderRecommendation,
} from "@/lib/discovery/pathfinder";
import { Button } from "@/components/ui/button";
import { ApprenticeshipBridge } from "@/components/explore/apprenticeship-bridge";

export function PathfinderQuiz() {
  const [currentStep, setCurrentStep] = useState(0);
  const [answers, setAnswers] = useState<Partial<PathfinderAnswers>>({});
  const [recommendations, setRecommendations] = useState<PathfinderRecommendation[] | null>(null);

  const currentQ = PATHFINDER_QUESTIONS[currentStep];
  const isLastQuestion = currentStep === PATHFINDER_QUESTIONS.length - 1;

  const handleSelectOption = (questionId: string, value: string) => {
    const updated = { ...answers, [questionId]: value };
    setAnswers(updated);

    if (!isLastQuestion) {
      setCurrentStep((prev) => prev + 1);
    } else {
      // Completed all questions
      const finalAnswers = updated as PathfinderAnswers;
      const recs = evaluatePathfinder(finalAnswers);
      setRecommendations(recs);
    }
  };

  const handleRestart = () => {
    setAnswers({});
    setCurrentStep(0);
    setRecommendations(null);
  };

  // If quiz is completed, show recommendations
  if (recommendations) {
    const isMinor = answers.situation === "student_minor";

    return (
      <div className="space-y-10 animate-fade-in max-w-4xl mx-auto">
        {/* Results Banner */}
        <div className="relative overflow-hidden rounded-3xl border border-teal-500/30 bg-gradient-to-br from-navy-950 via-navy-900 to-navy-950 p-8 sm:p-10 text-center text-white shadow-card-lg">
          <div className="pointer-events-none absolute -right-20 -top-20 h-64 w-64 rounded-full bg-teal-500/15 blur-3xl" aria-hidden="true" />
          <div className="relative z-10 space-y-4 max-w-xl mx-auto">
            <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-teal-950/70 border border-teal-400/30 text-teal-300 text-xs font-semibold backdrop-blur-sm">
              <Sparkles className="size-3.5 text-teal-400" aria-hidden="true" />
              <span>Pathfinder Analysis Complete</span>
            </div>
            <h2 className="font-serif text-3xl sm:text-4xl text-white font-normal">
              Your Recommended Nigerian Pathways
            </h2>
            <p className="text-surface-300 text-sm leading-relaxed">
              Based on your technical curiosity, practical work preferences, and timeline goals, here are aligned vocational trade and technology tracks.
            </p>

            {isMinor && (
              <div className="p-3.5 bg-amber-500/10 border border-amber-500/30 rounded-xl text-xs text-amber-200 text-left flex items-start gap-2.5">
                <ShieldCheck className="size-4 text-amber-400 shrink-0 mt-0.5" aria-hidden="true" />
                <span>
                  <strong>Student Safeguard Active:</strong> Recommendations emphasize TVET foundational training and practice blueprints. Direct commercial contracting is reserved for adult providers.
                </span>
              </div>
            )}

            <div className="pt-2">
              <button
                type="button"
                onClick={handleRestart}
                className="inline-flex items-center gap-1.5 text-xs text-teal-300 hover:text-white underline font-semibold transition-colors"
              >
                <ArrowLeft className="size-3" aria-hidden="true" />
                <span>Retake questionnaire with different answers</span>
              </button>
            </div>
          </div>
        </div>

        {/* Recommendations List */}
        <div className="space-y-6">
          {recommendations.map((rec, index) => {
            const { career, matchReasons, recommendedFirstStep } = rec;
            const isTopMatch = index === 0;

            return (
              <article
                key={career.id}
                className={`group relative rounded-2xl border bg-white p-7 sm:p-8 transition-all shadow-card hover:shadow-card-lg ${
                  isTopMatch
                    ? "border-teal-500/70 ring-2 ring-teal-500/20"
                    : "border-surface-200/90"
                }`}
              >
                <div className="space-y-5">
                  {/* Top Match Bar */}
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-2">
                      <span className="text-2xs font-bold uppercase tracking-wider px-2.5 py-1 rounded-md bg-surface-100 text-navy-900 border border-surface-200/60">
                        {career.category}
                      </span>
                      {isTopMatch && (
                        <span className="inline-flex items-center gap-1 text-2xs font-bold px-2.5 py-1 rounded-md bg-teal-50 text-teal-800 border border-teal-200">
                          <Star className="size-3 fill-current text-teal-600" aria-hidden="true" />
                          <span>Strongest Alignment</span>
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="text-xs text-surface-500 font-medium">Fit level:</span>
                      <span className="text-xs font-semibold text-teal-800 bg-teal-50 px-3 py-1 rounded-full border border-teal-200/70">
                        {rec.matchTier}
                      </span>
                    </div>
                  </div>

                  {/* Title & Tagline */}
                  <div>
                    <h3 className="font-serif text-2xl sm:text-3xl text-navy-950 font-normal group-hover:text-teal-800 transition-colors">
                      {career.title}
                    </h3>
                    <p className="text-surface-600 text-sm mt-2 leading-relaxed">
                      {career.tagline}
                    </p>
                  </div>

                  {/* Why this matches you */}
                  <div className="bg-surface-50 border border-surface-200/80 rounded-xl p-4 sm:p-5 space-y-2.5">
                    <p className="text-2xs font-bold uppercase tracking-wider text-surface-500 flex items-center gap-1.5">
                      <Award className="size-3 text-teal-600" aria-hidden="true" />
                      Why this fits your profile:
                    </p>
                    <ul className="space-y-1.5 text-xs text-surface-700">
                      {matchReasons.map((reason, idx) => (
                        <li key={idx} className="flex items-start gap-2">
                          <CheckCircle2 className="size-3.5 text-teal-600 mt-0.5 flex-shrink-0" aria-hidden="true" />
                          <span>{reason}</span>
                        </li>
                      ))}
                    </ul>
                  </div>

                  {/* Practical tool preview */}
                  <div className="text-xs py-3 border-y border-surface-100">
                    <span className="text-surface-400 block font-medium mb-1 text-2xs uppercase tracking-wider">
                      Essential Tools to Research:
                    </span>
                    <div className="flex flex-wrap gap-1.5">
                      {career.toolsRequired.slice(0, 4).map((tool, idx) => (
                        <span key={idx} className="rounded bg-surface-100 px-2 py-0.5 text-2xs font-medium text-surface-700 border border-surface-200/60">
                          {tool}
                        </span>
                      ))}
                    </div>
                  </div>

                  {/* Actionable First Step */}
                  <div className="p-5 rounded-xl bg-teal-50/50 border border-teal-200/80 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
                    <div>
                      <p className="text-2xs font-bold uppercase tracking-wider text-teal-800">
                        Recommended Immediate Action
                      </p>
                      <p className="text-xs text-teal-950 font-semibold mt-1">
                        {recommendedFirstStep}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2 flex-shrink-0 w-full sm:w-auto">
                      <Button
                        href={`/learn?career=${career.slug}`}
                        variant="secondary"
                        size="sm"
                        className="rounded-full shadow-glow-teal text-xs font-semibold gap-1.5"
                      >
                        <span>Start Blueprint</span>
                        <ArrowRight className="size-3" aria-hidden="true" />
                      </Button>
                      <Link
                        href={`/providers?q=${encodeURIComponent(career.title)}`}
                        className="inline-flex items-center gap-1.5 rounded-full border border-surface-200 bg-white px-3.5 py-1.5 text-xs font-semibold text-navy-900 hover:border-teal-500 hover:text-teal-700 transition-colors"
                      >
                        <span>Find Masters</span>
                        <ChevronRight className="size-3" aria-hidden="true" />
                      </Link>
                      <Link
                        href={`/opportunities?career=${career.slug}`}
                        className="inline-flex items-center gap-1 rounded-full px-3 py-1.5 text-xs font-semibold text-surface-600 hover:text-navy-900 transition-colors"
                      >
                        <span>Opportunities</span>
                      </Link>
                    </div>
                  </div>
                </div>
              </article>
            );
          })}
        </div>

        {/* The Apprenticeship Bridge */}
        <ApprenticeshipBridge />
      </div>
    );
  }

  // Quiz Question View
  return (
    <div className="max-w-2xl mx-auto space-y-8 animate-fade-in">
      {/* Progress Header */}
      <div className="space-y-3">
        <div className="flex items-center justify-between text-xs text-surface-500">
          <span className="font-semibold text-navy-900">Question {currentStep + 1} of {PATHFINDER_QUESTIONS.length}</span>
          <span className="font-mono">{Math.round(((currentStep + 1) / PATHFINDER_QUESTIONS.length) * 100)}% completed</span>
        </div>
        <div className="h-2 w-full bg-surface-200/80 rounded-full overflow-hidden p-0.5">
          <div
            className="h-full bg-teal-600 rounded-full transition-all duration-300 shadow-sm"
            style={{ width: `${((currentStep + 1) / PATHFINDER_QUESTIONS.length) * 100}%` }}
          />
        </div>
      </div>

      {/* Question Card */}
      <div className="bg-white border border-surface-200/90 rounded-3xl p-7 sm:p-9 space-y-6 shadow-card-md">
        <div className="space-y-2">
          <div className="inline-flex items-center gap-2 rounded-full border border-teal-500/20 bg-teal-50 px-3 py-1 text-2xs font-bold uppercase tracking-wider text-teal-800">
            <span>Step {currentStep + 1}</span>
          </div>
          <h2 className="font-serif text-2xl sm:text-3xl text-navy-950 font-normal leading-snug">
            {currentQ.title}
          </h2>
          <p className="text-sm text-surface-600 leading-relaxed">
            {currentQ.subtitle}
          </p>
        </div>

        {/* Options */}
        <div className="space-y-3 pt-2">
          {currentQ.options.map((opt) => {
            const isSelected = answers[currentQ.id as keyof PathfinderAnswers] === opt.value;

            return (
              <button
                key={opt.value}
                type="button"
                onClick={() => handleSelectOption(currentQ.id, opt.value)}
                className={`w-full text-left p-5 rounded-2xl border transition-all flex flex-col sm:flex-row sm:items-center justify-between gap-3 group cursor-pointer ${
                  isSelected
                    ? "border-teal-600 bg-teal-50/60 shadow-glow-teal ring-1 ring-teal-500"
                    : "border-surface-200/90 hover:border-teal-500/50 hover:bg-surface-50 hover:shadow-sm"
                }`}
              >
                <div>
                  <p className="text-sm sm:text-base font-semibold text-navy-950 group-hover:text-teal-800 transition-colors">
                    {opt.label}
                  </p>
                  <p className="text-xs text-surface-500 mt-1">
                    {opt.hint}
                  </p>
                </div>
                <div className="flex items-center gap-1.5 text-xs font-semibold text-teal-600 opacity-0 group-hover:opacity-100 transition-opacity flex-shrink-0">
                  <span>Select</span>
                  <ArrowRight className="size-3.5" aria-hidden="true" />
                </div>
              </button>
            );
          })}
        </div>

        {/* Back Button */}
        {currentStep > 0 && (
          <div className="pt-4 border-t border-surface-100">
            <button
              type="button"
              onClick={() => setCurrentStep((prev) => prev - 1)}
              className="inline-flex items-center gap-1.5 text-xs text-surface-500 hover:text-navy-900 font-semibold transition-colors"
            >
              <ArrowLeft className="size-3" aria-hidden="true" />
              <span>Previous Question</span>
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
