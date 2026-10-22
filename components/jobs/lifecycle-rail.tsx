import type { JobStatus } from "@/lib/db/types";
import type { TrustEventType } from "@/lib/trust-events";
import { Check, Circle } from "lucide-react";
import { dateLabel } from "@/lib/format";

interface EventItem {
  id: string;
  eventType: TrustEventType;
  occurredAt: string;
}

interface LifecycleRailProps {
  status: JobStatus;
  events?: EventItem[];
  isClient?: boolean;
}

interface StepDefinition {
  id: number;
  label: string;
  shortLabel: string;
  isComplete: boolean;
  isCurrent: boolean;
  date?: string;
  nextHelp: string;
}

export function LifecycleRail({ status, events = [], isClient = false }: LifecycleRailProps) {
  // Find event dates
  const createdEvent = events.find((e) => e.eventType === "JOB_CREATED");
  const acceptedEvent = events.find((e) => e.eventType === "JOB_ACCEPTED");
  const startedEvent = events.find((e) => e.eventType === "WORK_STARTED");
  const deliveredEvent = events.find((e) => e.eventType === "DELIVERY_SUBMITTED");
  const completedEvent = events.find(
    (e) => e.eventType === "JOB_COMPLETED" || e.eventType === "DELIVERY_APPROVED"
  );

  const isAcceptedOrLater = [
    "ACCEPTED",
    "PAYMENT_RECORDED",
    "IN_PROGRESS",
    "REVISION_REQUESTED",
    "DELIVERY_SUBMITTED",
    "APPROVED",
    "COMPLETED",
  ].includes(status);

  const isInProgressOrLater = [
    "IN_PROGRESS",
    "REVISION_REQUESTED",
    "DELIVERY_SUBMITTED",
    "APPROVED",
    "COMPLETED",
  ].includes(status);

  const isDeliveredOrLater = ["DELIVERY_SUBMITTED", "APPROVED", "COMPLETED"].includes(status);
  const isCompleted = ["APPROVED", "COMPLETED"].includes(status);

  const steps: StepDefinition[] = [
    {
      id: 1,
      label: "Agreement sent",
      shortLabel: "Sent",
      isComplete: true,
      isCurrent: status === "SENT",
      date: createdEvent ? dateLabel(createdEvent.occurredAt) : undefined,
      nextHelp: isClient
        ? "Waiting for your review & acceptance"
        : "Awaiting client review & acceptance",
    },
    {
      id: 2,
      label: "Terms accepted",
      shortLabel: "Accepted",
      isComplete: isAcceptedOrLater && status !== "SENT",
      isCurrent: status === "ACCEPTED" || status === "PAYMENT_RECORDED",
      date: acceptedEvent ? dateLabel(acceptedEvent.occurredAt) : undefined,
      nextHelp: "Terms locked. Provider prepares to start work.",
    },
    {
      id: 3,
      label: "Work in progress",
      shortLabel: "In progress",
      isComplete: isDeliveredOrLater,
      isCurrent: status === "IN_PROGRESS" || status === "REVISION_REQUESTED",
      date: startedEvent ? dateLabel(startedEvent.occurredAt) : undefined,
      nextHelp:
        status === "REVISION_REQUESTED"
          ? "Revision requested by client"
          : "Provider is executing the agreed deliverables.",
    },
    {
      id: 4,
      label: "Work delivered",
      shortLabel: "Delivered",
      isComplete: isCompleted,
      isCurrent: status === "DELIVERY_SUBMITTED",
      date: deliveredEvent ? dateLabel(deliveredEvent.occurredAt) : undefined,
      nextHelp: isClient
        ? "Review submitted delivery and approve or request revision."
        : "Awaiting client delivery review.",
    },
    {
      id: 5,
      label: "Completed",
      shortLabel: "Complete",
      isComplete: isCompleted,
      isCurrent: isCompleted,
      date: completedEvent ? dateLabel(completedEvent.occurredAt) : undefined,
      nextHelp: "Transaction completed with verified record history.",
    },
  ];

  const currentStep = steps.find((s) => s.isCurrent) || steps[0];
  const currentStepNumber = currentStep.id;

  // Handle cancelled or disputed edge states cleanly
  if (status === "CANCELLED") {
    return (
      <div className="rounded-xl border border-surface-200 bg-surface-50 p-4 text-xs text-surface-600">
        <span className="font-semibold text-surface-800">Record cancelled.</span> This agreement was cancelled before completion. Its historical record remains intact.
      </div>
    );
  }

  if (status === "DISPUTED") {
    return (
      <div className="rounded-xl border border-amber-300 bg-amber-50/80 p-4 text-xs text-amber-900">
        <span className="font-semibold">Dispute under review.</span> Active work is paused while an administrator reviews submitted claims and evidence.
      </div>
    );
  }

  return (
    <div className="rounded-xl border border-[#E6E0D6] bg-[#FFFEFB] p-5 shadow-xs">
      {/* Mobile view: Compact progress pill & current step */}
      <div className="flex flex-col gap-1.5 sm:hidden">
        <div className="flex items-center justify-between text-xs">
          <span className="font-semibold text-[#12181F]">
            Step {currentStepNumber} of 5 · {currentStep.shortLabel}
          </span>
          <span className="font-mono text-2xs text-[#7A8692]">
            {currentStep.date || "In progress"}
          </span>
        </div>
        <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#E6E0D6]">
          <div
            className="h-full rounded-full bg-[#0B5F59] transition-all duration-300"
            style={{ width: `${(currentStepNumber / 5) * 100}%` }}
          />
        </div>
        <p className="mt-1 text-2xs text-[#5F6B76]">{currentStep.nextHelp}</p>
      </div>

      {/* Desktop view: 5-step connected node rail */}
      <div className="hidden sm:block">
        <ol className="grid grid-cols-5 gap-2" aria-label="Transaction lifecycle">
          {steps.map((step, idx) => {
            const isPast = step.isComplete && !step.isCurrent;
            const isNow = step.isCurrent;

            return (
              <li key={step.id} className="relative flex flex-col items-start pr-2">
                {/* Connecting hairline */}
                {idx < steps.length - 1 && (
                  <div
                    className={`absolute left-3.5 top-3.5 -z-0 h-[1.5px] w-full ${
                      step.isComplete ? "bg-[#0B5F59]" : "bg-[#E6E0D6]"
                    }`}
                    aria-hidden="true"
                  />
                )}

                {/* Step node dot */}
                <div
                  className={`relative z-10 flex size-7 shrink-0 items-center justify-center rounded-full text-xs font-semibold transition-colors ${
                    isPast
                      ? "bg-[#0B5F59] text-white"
                      : isNow
                      ? "border-2 border-[#0B5F59] bg-[#FFFEFB] text-[#0B5F59] ring-4 ring-[#0B5F59]/10"
                      : "border border-[#D1CAC0] bg-[#F7F4EF] text-[#8C8479]"
                  }`}
                >
                  {isPast ? (
                    <Check className="size-3.5 stroke-[2.5]" aria-hidden="true" />
                  ) : (
                    <span>{step.id}</span>
                  )}
                </div>

                {/* Step labels */}
                <div className="mt-2.5">
                  <p
                    className={`text-xs font-medium leading-tight ${
                      isNow
                        ? "font-semibold text-[#12181F]"
                        : isPast
                        ? "text-[#12181F]"
                        : "text-[#8C8479]"
                    }`}
                  >
                    {step.label}
                  </p>
                  {step.date ? (
                    <p className="mt-0.5 font-mono text-2xs text-[#7A8692]">{step.date}</p>
                  ) : isNow ? (
                    <p className="mt-0.5 text-2xs font-medium text-[#0B5F59]">Current step</p>
                  ) : null}
                </div>
              </li>
            );
          })}
        </ol>

        <div className="mt-4 border-t border-[#F0EBE3] pt-3 text-xs text-[#5F6B76]">
          <span className="font-semibold text-[#12181F]">Next step: </span>
          <span>{currentStep.nextHelp}</span>
        </div>
      </div>
    </div>
  );
}
