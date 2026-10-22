import type { JobAggregate } from "@/lib/db/repository";
import { dateLabel, money } from "@/lib/format";
import { Download, FileText, CheckCircle2, AlertCircle } from "lucide-react";

export type ParticipantEvidence = Pick<
  JobAggregate,
  "payments" | "deliveries" | "revisions" | "disputes" | "reviews"
>;

export function ParticipantEvidenceView({
  data,
  jobId,
  disputeFirst = false,
}: {
  data: ParticipantEvidence;
  jobId: string;
  disputeFirst?: boolean;
}) {
  const link = (path: string, i: number) => {
    const filename = path.split("/").pop() || `Attachment ${i + 1}`;
    return (
      <a
        key={path}
        className="mt-2 inline-flex items-center gap-2 rounded-xl border border-[#E6E0D6] bg-white px-3.5 py-2 text-xs font-medium text-[#0B5F59] shadow-2xs transition-colors hover:border-[#0B5F59] hover:bg-[#F4F9F8]"
        href={"/api/evidence/" + jobId + "?path=" + encodeURIComponent(path)}
      >
        <FileText className="size-3.5 text-[#0B5F59]" />
        <span>Download private attachment {i + 1}</span>
        <Download className="ml-1 size-3 text-[#7A8692]" />
      </a>
    );
  };

  const disputes = data.disputes.length > 0 && (
    <section id="dispute-evidence" className="record-section mt-8 border-t border-[#E6E0D6] pt-8">
      <h2 className="text-base font-semibold text-[#12181F]">Dispute record</h2>
      {data.disputes.map((d) => (
        <div key={d.id} className="mt-4 space-y-4 rounded-xl border border-amber-200 bg-amber-50/50 p-5">
          <dl className="grid sm:grid-cols-3 gap-4 text-xs">
            <div>
              <dt className="text-[#7A8692]">Category</dt>
              <dd className="font-semibold text-[#12181F] mt-1">{d.contestedTerm}</dd>
            </div>
            <div>
              <dt className="text-[#7A8692]">Raised by</dt>
              <dd className="font-semibold text-[#12181F] mt-1">
                {d.raisedBy === "PROVIDER" ? "Provider" : "Client"}
              </dd>
            </div>
            <div>
              <dt className="text-[#7A8692]">Status</dt>
              <dd className="font-semibold text-[#12181F] mt-1 capitalize">
                {d.disputeStatus.replaceAll("_", " ").toLowerCase()}
              </dd>
            </div>
          </dl>

          <div>
            <p className="font-mono text-2xs font-semibold uppercase tracking-wider text-[#7A8692]">Claim</p>
            <p className="mt-1.5 text-xs whitespace-pre-line text-[#12181F] leading-relaxed">
              {d.claimDescription}
            </p>
            <div className="flex flex-wrap gap-2 mt-2">{d.evidenceUrls.map(link)}</div>
          </div>

          {d.responseFromOtherParty && (
            <div>
              <p className="font-mono text-2xs font-semibold uppercase tracking-wider text-[#7A8692]">
                Other party response
              </p>
              <p className="mt-1.5 text-xs whitespace-pre-line text-[#12181F] leading-relaxed">
                {d.responseFromOtherParty}
              </p>
            </div>
          )}

          {d.resolutionNotes && (
            <div className="notice rounded-xl border border-teal-200 bg-white p-4">
              <p className="font-semibold text-xs text-[#0B5F59]">Operational resolution</p>
              <p className="mt-1 text-xs whitespace-pre-line text-[#12181F] leading-relaxed">
                {d.resolutionNotes}
              </p>
              {d.resolvedAt && (
                <p className="mt-2 text-2xs text-[#7A8692]">
                  Resolved{" "}
                  <time className="record-time" dateTime={d.resolvedAt}>
                    {dateLabel(d.resolvedAt)}
                  </time>
                </p>
              )}
              <p className="mt-2 text-2xs text-[#7A8692]">
                This record does not represent a refund or reversal of a direct payment.
              </p>
            </div>
          )}
        </div>
      ))}
    </section>
  );

  return (
    <div className="space-y-8">
      {disputeFirst && disputes}

      {/* Recorded Payment Section */}
      {data.payments.map((payment) => (
        <section
          className="record-section mt-8 border-t border-[#E6E0D6] pt-8"
          key={payment.id}
        >
          <div className="flex items-center justify-between">
            <h2 className="text-base font-semibold text-[#12181F]">Recorded payment</h2>
            <span className="font-mono text-2xs text-[#7A8692]">Direct transfer declaration</span>
          </div>

          <div className="mt-4 rounded-xl border border-[#E6E0D6] bg-[#FFFEFB] p-5 shadow-2xs">
            <dl className="grid sm:grid-cols-2 gap-x-8 gap-y-4 text-xs">
              <div>
                <dt className="text-[#7A8692]">Recorded transaction value</dt>
                <dd className="mt-1 text-lg font-bold tabular-nums text-[#12181F]">
                  {money(payment.amount, payment.currency)}
                </dd>
              </div>
              <div>
                <dt className="text-[#7A8692]">Payment verification</dt>
                <dd className="mt-1 font-medium text-[#12181F]">Not available</dd>
              </div>
              <div>
                <dt className="text-[#7A8692]">Reported by</dt>
                <dd className="mt-1 font-medium text-[#12181F]">Provider</dd>
              </div>
              <div>
                <dt className="text-[#7A8692]">Recorded</dt>
                <dd className="mt-1 font-medium text-[#12181F]">
                  <time className="record-time" dateTime={payment.recordedAt}>
                    {dateLabel(payment.recordedAt)}
                  </time>
                </dd>
              </div>
              {payment.reference && (
                <div>
                  <dt className="text-[#7A8692]">Transfer reference</dt>
                  <dd className="record-id font-mono text-xs mt-1 text-[#12181F]">
                    {payment.reference}
                  </dd>
                </div>
              )}
              {payment.notes && (
                <div className="sm:col-span-2">
                  <dt className="text-[#7A8692]">Provider note</dt>
                  <dd className="mt-1 text-xs whitespace-pre-line text-[#4A5560] leading-relaxed">
                    {payment.notes}
                  </dd>
                </div>
              )}
            </dl>

            <p className="mt-5 border-t border-[#F0EBE3] pt-3 text-2xs leading-relaxed text-[#7A8692]">
              This records the provider&apos;s declaration of direct receipt. TrustLink did not
              process or independently verify the transfer and does not hold or protect the funds.
            </p>
          </div>
        </section>
      ))}

      {/* Deliveries */}
      {data.deliveries.length > 0 && (
        <section className="record-section mt-8 border-t border-[#E6E0D6] pt-8">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-semibold text-[#12181F]">Delivery evidence</h2>
            <span className="font-mono text-2xs text-[#7A8692]">Submitted work</span>
          </div>

          <div className="mt-4 space-y-4">
            {data.deliveries.map((d) => (
              <div
                key={d.id}
                className="rounded-xl border border-[#E6E0D6] bg-[#FFFEFB] p-5 shadow-2xs"
              >
                <time
                  className="record-time mb-2 block font-mono text-xs text-[#7A8692]"
                  dateTime={d.submittedAt}
                >
                  Submitted {dateLabel(d.submittedAt)}
                </time>
                <p className="text-xs sm:text-sm leading-relaxed text-[#12181F] whitespace-pre-line">
                  {d.description}
                </p>
                {d.fileUrls.length > 0 && (
                  <div className="mt-3 flex flex-wrap gap-2 border-t border-[#F0EBE3] pt-3">
                    {d.fileUrls.map(link)}
                  </div>
                )}
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Revisions */}
      {data.revisions.length > 0 && (
        <section className="record-section mt-8 border-t border-[#E6E0D6] pt-8">
          <h2 className="text-base font-semibold text-[#12181F]">Revision requests</h2>
          <div className="mt-4 space-y-3">
            {data.revisions.map((r) => (
              <div
                key={r.id}
                className="rounded-xl border border-[#E6E0D6] bg-[#FFFEFB] p-4 text-xs shadow-2xs"
              >
                <p className="font-semibold text-[#12181F]">
                  Round {r.revisionNumber} ·{" "}
                  <time className="record-time font-normal text-[#7A8692]" dateTime={r.requestedAt}>
                    {dateLabel(r.requestedAt)}
                  </time>
                </p>
                <p className="mt-2 whitespace-pre-line text-[#4A5560] leading-relaxed">
                  {r.description}
                </p>
              </div>
            ))}
          </div>
        </section>
      )}

      {!disputeFirst && disputes}

      {/* Reviews */}
      {data.reviews.length > 0 && (
        <section className="record-section mt-8 border-t border-[#E6E0D6] pt-8">
          <h2 className="text-base font-semibold text-[#12181F]">Client review</h2>
          <div className="mt-4 space-y-3">
            {data.reviews.map((r) => (
              <div
                key={r.id}
                className="rounded-xl border border-[#E6E0D6] bg-[#FFFEFB] p-5 shadow-2xs"
              >
                <p className="text-sm font-bold text-[#12181F]">{r.rating} / 5</p>
                <p className="mt-2 text-xs sm:text-sm leading-relaxed text-[#4A5560]">{r.comment}</p>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
