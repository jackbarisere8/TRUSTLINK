import type { ParticipantDetailStatus } from "@/lib/db/types";
import type { TransactionParticipant } from "@/lib/domain/jobs";
import { UserCheck, Building, Mail, Phone } from "lucide-react";

function statusLabel(participant: TransactionParticipant) {
  const labels: Record<ParticipantDetailStatus, string> = {
    SELF_PROVIDED:
      participant.participantType === "PROVIDER"
        ? "Self-provided profile details"
        : "Self-provided contact details",
    EMAIL_VERIFIED: "Email address verified",
    OTHER_VERIFIED: "Other verification recorded",
    UNKNOWN: "Details not confirmed yet",
  };
  return labels[participant.detailStatus];
}

export function TransactionParticipants({
  participants,
}: {
  participants: TransactionParticipant[];
}) {
  return (
    <section
      className="mt-8 border-t border-[#E6E0D6] pt-8"
      aria-labelledby="transaction-participants-heading"
    >
      <div className="flex items-center justify-between">
        <h2 id="transaction-participants-heading" className="text-base font-semibold text-[#12181F]">
          Participants
        </h2>
        <span className="text-2xs text-[#7A8692]">Direct agreement parties</span>
      </div>

      <p className="mt-1.5 text-xs leading-relaxed text-[#5F6B76]">
        These records describe how participant contact details were supplied. They represent
        party-declared details rather than third-party legal identity verification.
      </p>

      <div className="mt-5 divide-y divide-[#F0EBE3] rounded-xl border border-[#E6E0D6] bg-[#FFFEFB]">
        {participants.map((participant) => (
          <article
            key={participant.participantType}
            className="grid gap-3 p-5 sm:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)] sm:items-center"
          >
            <div>
              <p className="font-mono text-2xs font-semibold uppercase tracking-wider text-[#7A8692]">
                {participant.participantType === "PROVIDER" ? "Provider" : "Client participant"}
              </p>
              <h3 className="mt-1 font-semibold text-[#12181F] break-words">
                {participant.displayName}
              </h3>
              <p className="mt-0.5 text-xs text-[#5F6B76]">
                {participant.accountAssociation === "GUEST"
                  ? "Guest participant"
                  : "TrustLink account"}
              </p>
            </div>

            <div className="text-xs sm:text-right">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-[#F7F4EF] px-2.5 py-1 font-medium text-[#4A5560]">
                <UserCheck className="size-3 text-[#0B5F59]" />
                {statusLabel(participant)}
              </span>
              {participant.email && (
                <p className="mt-2 text-[#5F6B76] break-all">
                  <Mail className="inline mr-1 size-3 text-[#7A8692]" />
                  {participant.email}
                </p>
              )}
              {participant.phone && (
                <p className="mt-1 text-[#5F6B76] break-all">
                  <Phone className="inline mr-1 size-3 text-[#7A8692]" />
                  {participant.phone}
                </p>
              )}
            </div>
          </article>
        ))}
      </div>
    </section>
  );
}
