import { eventLabels } from "@/lib/trust-events";
import type { TrustEventType } from "@/lib/trust-events";
import { dateLabel } from "@/lib/format";
import { Clock } from "lucide-react";

export function Timeline({
  events,
}: {
  events: { id: string; eventType: TrustEventType; occurredAt: string }[];
}) {
  return (
    <section className="mt-8 border-t border-[#E6E0D6] pt-8" aria-label="Transaction history">
      <div className="flex items-center justify-between mb-5">
        <h2 className="text-base font-semibold text-[#12181F]">Transaction history</h2>
        <span className="font-mono text-2xs text-[#7A8692]">Immutable ledger</span>
      </div>

      {events.length ? (
        <ol className="relative ml-2 space-y-6 border-l border-[#E6E0D6]">
          {events.map((e) => (
            <li key={e.id} className="relative pl-6 text-sm">
              {/* Dot */}
              <span
                aria-hidden="true"
                className="absolute -left-1.5 top-1.5 size-3 rounded-full border-2 border-white bg-[#0B5F59] ring-2 ring-[#0B5F59]/20"
              />
              <div className="space-y-0.5">
                <p className="font-medium text-[#12181F]">
                  {eventLabels[e.eventType] || e.eventType.replaceAll("_", " ").toLowerCase()}
                </p>
                <time
                  className="record-time flex items-center gap-1 font-mono text-xs text-[#7A8692]"
                  dateTime={e.occurredAt}
                >
                  <Clock className="size-3 text-[#A39D93]" />
                  {dateLabel(e.occurredAt)}
                </time>
              </div>
            </li>
          ))}
        </ol>
      ) : (
        <p className="text-xs text-[#7A8692]">No events recorded yet.</p>
      )}
    </section>
  );
}
