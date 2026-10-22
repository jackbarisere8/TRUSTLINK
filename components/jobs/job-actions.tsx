"use client";

import { useState, useTransition, useRef, useEffect } from "react";
import { useRouter } from "next/navigation";
import { acceptJobAction, jobCommandAction } from "@/app/actions/jobs";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { JobStatus } from "@/lib/db/types";
import type { JobCommand } from "@/lib/validation";
import { isActionAvailable, type TransactionAction } from "@/lib/domain/transactions/policy";
import { money } from "@/lib/format";
import {
  CheckCircle2,
  AlertTriangle,
  Upload,
  X,
  FileCheck,
  MoreHorizontal,
  ChevronDown,
} from "lucide-react";

export function JobActions({
  jobId,
  publicId,
  status,
  version,
  actor,
  paymentAmount,
  paymentCurrency,
  revisionsUsed,
  revisionsIncluded,
  hasReview = false,
  hasActiveClientCapability = false,
  canRespondToDispute = false,
}: {
  jobId: string;
  publicId: string;
  status: JobStatus;
  version: number;
  actor: "PROVIDER" | "CLIENT_PARTICIPANT" | "ADMIN";
  paymentAmount: string;
  paymentCurrency: string;
  revisionsUsed: number;
  revisionsIncluded: number;
  hasReview?: boolean;
  hasActiveClientCapability?: boolean;
  canRespondToDispute?: boolean;
}) {
  const operation = useRef<{ payload: string; version: number; id: string } | null>(null);
  const formRef = useRef<HTMLFormElement>(null);
  const [pending, start] = useTransition();
  const [message, setMessage] = useState("");
  const [mode, setMode] = useState("");
  const [files, setFiles] = useState<{ path: string; name: string }[]>([]);
  const [uploading, setUploading] = useState(false);
  const [shareUrl, setShareUrl] = useState("");
  const [overflowOpen, setOverflowOpen] = useState(false);
  const router = useRouter();

  const provider = actor === "PROVIDER";
  const client = actor === "CLIENT_PARTICIPANT";
  const revisionsRemaining = Math.max(0, revisionsIncluded - revisionsUsed);
  const can = (action: TransactionAction) => isActionAvailable(status, actor, action);

  // Focus form when opened, handle escape key
  useEffect(() => {
    if (mode && formRef.current) {
      formRef.current.scrollIntoView({ behavior: "smooth", block: "nearest" });
      const firstInput = formRef.current.querySelector<HTMLElement>("input, textarea, select");
      firstInput?.focus();
    }

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && mode) {
        void closeMode();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [mode]);

  async function requestUploadRemoval(file: { path: string; name: string }) {
    const response = await fetch(
      "/api/evidence/" + jobId + "?path=" + encodeURIComponent(file.path),
      { method: "DELETE" }
    );
    if (!response.ok) {
      const result = await response.json().catch(() => ({}));
      throw new Error(result.error || "Removal failed.");
    }
  }

  async function removeUpload(file: { path: string; name: string }) {
    setUploading(true);
    try {
      await requestUploadRemoval(file);
      setFiles((current) => current.filter((candidate) => candidate.path !== file.path));
      setMessage("Attachment removed.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "The attachment could not be removed.");
    } finally {
      setUploading(false);
    }
  }

  async function discardUploads() {
    if (!files.length) return true;
    setUploading(true);
    try {
      const results = await Promise.allSettled(files.map(requestUploadRemoval));
      const retained = files.filter((_, index) => results[index].status === "rejected");
      setFiles(retained);
      if (retained.length) {
        setMessage("Some pending attachments could not be removed. Try again before leaving this form.");
        return false;
      }
      return true;
    } finally {
      setUploading(false);
    }
  }

  async function openMode(nextMode: string) {
    if (nextMode !== mode && !(await discardUploads())) return;
    setMode(nextMode);
  }

  async function closeMode() {
    if (await discardUploads()) setMode("");
  }

  function requestFor(input: unknown) {
    const payload = JSON.stringify(input);
    if (
      !operation.current ||
      operation.current.payload !== payload ||
      operation.current.version !== version
    ) {
      operation.current = { payload, version, id: crypto.randomUUID() };
    }
    return operation.current.id;
  }

  function run(command: JobCommand) {
    const requestId = requestFor(command);
    start(async () => {
      try {
        const result = await jobCommandAction(jobId, command, version, requestId);
        if (!result.success) {
          setMessage(result.error);
        } else {
          setMessage(
            result.replayed && command.type === "ROTATE_INVITE"
              ? "This link replacement was already recorded. If you lost the new link, replace it again to get a fresh one."
              : "Your change has been recorded."
          );
          if (result.replayed) operation.current = null;
          setMode("");
          setFiles([]);
          if (result.clientShareUrl) setShareUrl(window.location.origin + result.clientShareUrl);
          router.refresh();
        }
      } catch {
        setMessage("Connection interrupted. Refresh the record before trying again.");
      }
    });
  }

  async function upload(purpose: "DELIVERY" | "DISPUTE", file?: File) {
    if (!file) return;
    if (file.size > 10 * 1024 * 1024 || files.length >= 10) {
      setMessage("Choose up to 10 files, no larger than 10 MB each.");
      return;
    }
    setUploading(true);
    try {
      const form = new FormData();
      form.set("purpose", purpose);
      form.set("file", file);
      const response = await fetch("/api/evidence/" + jobId, { method: "POST", body: form });
      const result = await response.json();
      if (!response.ok) setMessage(result.error || "Upload failed.");
      else setFiles((prev) => [...prev, result]);
    } catch {
      setMessage("Upload interrupted. Please try again.");
    } finally {
      setUploading(false);
    }
  }

  const hasPrimaryActions =
    can("ACCEPT") ||
    can("PAYMENT") ||
    can("START") ||
    can("DELIVER") ||
    can("APPROVE") ||
    can("COMPLETE") ||
    (can("REVIEW") && !hasReview) ||
    (can("REVISE") && revisionsRemaining > 0);

  const hasSecondaryActions =
    can("DISPUTE") ||
    (can("RESPOND_DISPUTE") && canRespondToDispute) ||
    can("RESOLVE") ||
    can("ROTATE_INVITE") ||
    (can("REVOKE_INVITE") && hasActiveClientCapability) ||
    can("CANCEL");

  return (
    <section
      id="transaction-actions-region"
      role="region"
      aria-label="Transaction actions"
      className="mt-8 border-t border-[#E6E0D6] pt-8"
    >
      <div className="flex items-center justify-between mb-4">
        <h2 className="text-base font-semibold text-[#12181F]">
          {provider ? "Provider actions" : client ? "Your next step" : "Dispute resolution"}
        </h2>
        <span className="font-mono text-2xs uppercase tracking-wider text-[#7A8692]">
          Authorized controls
        </span>
      </div>

      {message && (
        <div
          role="status"
          className="mb-4 rounded-xl border border-teal-200 bg-teal-50/90 p-4 text-sm text-teal-950 shadow-2xs"
        >
          {message}
        </div>
      )}

      {shareUrl && (
        <div className="mb-5 space-y-2 rounded-xl border border-teal-200 bg-white p-4 shadow-xs">
          <Input label="Private client link" value={shareUrl} readOnly onFocus={(e) => e.target.select()} />
          <p className="text-xs text-[#5F6B76]">
            Share only with your client. This replaces the previous link and expires in 30 days.
          </p>
          <Button
            variant="outline"
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(shareUrl);
                setMessage("Client link copied.");
              } catch {
                setMessage("Select and copy the client link above.");
              }
            }}
          >
            Copy client link
          </Button>
        </div>
      )}

      {/* Primary Action Buttons */}
      <div className="flex flex-wrap items-center gap-3">
        {can("ACCEPT") && (
          <Button
            className="bg-[#0B5F59] text-white hover:bg-[#084843] px-6 py-2.5 font-semibold shadow-xs"
            onClick={() => void openMode("ACCEPT")}
          >
            Review &amp; accept terms
          </Button>
        )}

        {can("PAYMENT") && (
          <Button disabled={pending} onClick={() => void openMode("PAYMENT")}>
            Record payment received
          </Button>
        )}

        {can("START") && (
          <Button disabled={pending} onClick={() => run({ type: "START" })}>
            {status === "REVISION_REQUESTED" ? "Start revision" : "Start work"}
          </Button>
        )}

        {can("DELIVER") && (
          <Button onClick={() => void openMode("DELIVER")}>Submit delivery</Button>
        )}

        {can("APPROVE") && (
          <Button disabled={pending} onClick={() => void openMode("APPROVE")}>
            Approve delivery
          </Button>
        )}

        {can("REVISE") && revisionsRemaining > 0 && (
          <Button variant="outline" onClick={() => void openMode("REVISE")}>
            Request revision
          </Button>
        )}

        {can("COMPLETE") && (
          <Button disabled={pending} onClick={() => run({ type: "COMPLETE" })}>
            Complete transaction
          </Button>
        )}

        {can("REVIEW") && !hasReview && (
          <Button onClick={() => void openMode("REVIEW")}>Leave a review</Button>
        )}

        {/* If Dispute is the ONLY action post-acceptance, place in quiet secondary group */}
        {can("DISPUTE") && status !== "ACCEPTED" && (
          <Button variant="outline" onClick={() => void openMode("DISPUTE")}>
            Open transaction dispute
          </Button>
        )}

        {can("RESPOND_DISPUTE") && canRespondToDispute && (
          <Button variant="outline" onClick={() => void openMode("RESPOND_DISPUTE")}>
            Respond to dispute
          </Button>
        )}

        {can("RESOLVE") && (
          <Button onClick={() => void openMode("RESOLVE")}>Resolve dispute</Button>
        )}

        {can("ROTATE_INVITE") && (
          <Button variant="outline" disabled={pending} onClick={() => void openMode("ROTATE_INVITE")}>
            Replace client link
          </Button>
        )}

        {/* Quiet / Destructive Actions in Overflow */}
        {hasSecondaryActions && (
          <div className="relative inline-block text-left">
            <button
              type="button"
              onClick={() => setOverflowOpen((prev) => !prev)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#E6E0D6] bg-white px-3 py-2 text-xs font-medium text-[#5F6B76] hover:bg-[#F7F4EF] hover:text-[#12181F]"
              aria-expanded={overflowOpen}
            >
              <MoreHorizontal className="size-3.5" />
              <span>More options</span>
              <ChevronDown className="size-3" />
            </button>

            {overflowOpen && (
              <div className="absolute left-0 z-30 mt-2 w-56 rounded-xl border border-[#E6E0D6] bg-white p-2 shadow-lg ring-1 ring-black/5">
                {can("DISPUTE") && status === "ACCEPTED" && (
                  <button
                    type="button"
                    onClick={() => {
                      setOverflowOpen(false);
                      void openMode("DISPUTE");
                    }}
                    className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-xs font-medium text-[#B45309] hover:bg-amber-50"
                  >
                    <AlertTriangle className="size-3.5" />
                    <span>Open transaction dispute</span>
                  </button>
                )}

                {can("REVOKE_INVITE") && hasActiveClientCapability && (
                  <button
                    type="button"
                    disabled={pending}
                    onClick={() => {
                      setOverflowOpen(false);
                      void openMode("REVOKE_INVITE");
                    }}
                    className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-xs font-medium text-[#5F6B76] hover:bg-[#F7F4EF]"
                  >
                    <span>Revoke client access</span>
                  </button>
                )}

                {can("CANCEL") && (
                  <button
                    type="button"
                    onClick={() => {
                      setOverflowOpen(false);
                      void openMode("CANCEL");
                    }}
                    className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-xs font-medium text-rose-700 hover:bg-rose-50"
                  >
                    <span>Cancel record</span>
                  </button>
                )}
              </div>
            )}
          </div>
        )}
      </div>

      {client && can("REVISE") && revisionsRemaining === 0 && (
        <p className="mt-4 text-xs text-[#5F6B76]">
          The included revision limit has been reached. You can approve the delivery or open a dispute.
        </p>
      )}

      {client && ["ACCEPTED", "PAYMENT_RECORDED", "IN_PROGRESS", "APPROVED"].includes(status) && (
        <p className="mt-4 text-xs text-[#5F6B76]">
          {status === "APPROVED"
            ? "Delivery approved. The provider can now close the transaction."
            : "The provider has the next step. Return here to review delivery."}
        </p>
      )}

      {status === "DISPUTED" && actor !== "ADMIN" && (
        <p className="mt-4 text-xs text-[#5F6B76]">
          The dispute is recorded and work is paused. An administrator must review it before the
          transaction can resume.
        </p>
      )}

      {/* Modal / Action Form Sheet */}
      {mode && (
        <form
          ref={formRef}
          className="mt-6 rounded-2xl border border-[#0B5F59]/30 bg-[#FFFEFB] p-6 shadow-sm space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            const f = new FormData(e.currentTarget);
            if (mode === "ACCEPT") {
              const details = {
                name: f.get("name"),
                email: f.get("email"),
                confirmed: f.get("confirmed") === "on",
              };
              const requestId = requestFor({ type: "ACCEPT", ...details });
              start(async () => {
                try {
                  const r = await acceptJobAction(publicId, details, version, requestId);
                  if (!r.success) setMessage(r.error);
                  else {
                    setMessage("Agreement accepted.");
                    setMode("");
                    router.refresh();
                  }
                } catch {
                  setMessage("We couldn't confirm acceptance. Refresh and try again.");
                }
              });
              return;
            }
            const description = String(f.get("description") || "");
            if (mode === "PAYMENT")
              run({
                type: "PAYMENT",
                reference: String(f.get("reference") || "").trim() || undefined,
                notes: description.trim() || undefined,
              });
            if (mode === "DELIVER")
              run({ type: "DELIVER", description, files: files.map((f) => f.path) });
            if (mode === "REVISE") run({ type: "REVISE", description });
            if (mode === "DISPUTE")
              run({
                type: "DISPUTE",
                description,
                files: files.map((f) => f.path),
                contestedTerm: f.get("term") as "Scope",
              });
            if (mode === "RESPOND_DISPUTE")
              run({ type: "RESPOND_DISPUTE", response: description });
            if (mode === "REVIEW")
              run({
                type: "REVIEW",
                rating: Number(f.get("rating")),
                comment: description,
              });
            if (mode === "RESOLVE")
              run({
                type: "RESOLVE",
                notes: description,
                outcome: f.get("outcome") as "IN_PROGRESS" | "CANCELLED",
              });
            if (mode === "APPROVE") run({ type: "APPROVE" });
            if (mode === "CANCEL") run({ type: "CANCEL" });
            if (mode === "ROTATE_INVITE") run({ type: "ROTATE_INVITE" });
            if (mode === "REVOKE_INVITE") run({ type: "REVOKE_INVITE" });
          }}
        >
          <div className="flex items-center justify-between border-b border-[#F0EBE3] pb-3">
            <h3 className="font-semibold text-[#12181F]">
              {mode === "ACCEPT"
                ? "Review & Confirm Acceptance"
                : mode === "PAYMENT"
                ? "Record Direct Payment"
                : mode === "DELIVER"
                ? "Submit Deliverables"
                : mode === "REVISE"
                ? "Request a Revision"
                : mode === "DISPUTE"
                ? "Open Transaction Dispute"
                : mode === "REVIEW"
                ? "Leave Transaction Review"
                : "Confirm Action"}
            </h3>
            <button
              type="button"
              onClick={() => void closeMode()}
              className="text-[#7A8692] hover:text-[#12181F]"
              aria-label="Close form"
            >
              <X className="size-4" />
            </button>
          </div>

          {mode === "ACCEPT" && (
            <>
              <Input
                label="Your name or organization"
                name="name"
                autoComplete="name"
                required
                maxLength={120}
              />
              <Input
                label="Your email"
                name="email"
                type="email"
                autoComplete="email"
                required
              />
              <label className="flex items-start gap-3 text-xs leading-relaxed text-[#4A5560]">
                <input
                  type="checkbox"
                  name="confirmed"
                  required
                  className="mt-0.5 size-4 rounded border-[#D1CAC0] text-[#0B5F59] focus:ring-[#0B5F59]"
                />
                <span>
                  I have read and accept the scope, fee, deadline, revisions and cancellation terms. My
                  details are self-provided.
                </span>
              </label>
            </>
          )}

          {mode === "PAYMENT" && (
            <>
              <div className="notice rounded-xl border border-teal-200 bg-teal-50/80 p-4">
                <p className="text-xs font-semibold text-[#0B5F59]">Agreed amount to record</p>
                <p className="mt-1 text-xl font-bold tabular-nums text-[#12181F]">
                  {money(paymentAmount, paymentCurrency)}
                </p>
              </div>
              <p className="text-xs text-[#5F6B76]">
                Confirm only after you received this amount directly. TrustLink does not process or
                independently verify the transfer.
              </p>
              <Input name="reference" label="Transfer reference (optional)" maxLength={200} />
            </>
          )}

          {mode === "REVISE" && (
            <p className="text-xs text-[#5F6B76]">
              {revisionsRemaining} of {revisionsIncluded} included revision
              {revisionsIncluded === 1 ? "" : "s"} remaining.
            </p>
          )}

          {mode === "DISPUTE" && (
            <label className="block text-xs font-semibold text-[#12181F]">
              Contested term
              <select name="term" className="field mt-1.5 rounded-xl">
                {["Scope", "Quality", "Deadline", "Payment", "Communication"].map((t) => (
                  <option key={t}>{t}</option>
                ))}
              </select>
            </label>
          )}

          {mode === "REVIEW" && (
            <label className="block text-xs font-semibold text-[#12181F]">
              Client rating
              <select name="rating" className="field mt-1.5 rounded-xl" defaultValue="" required>
                <option value="" disabled>
                  Choose a rating
                </option>
                {[5, 4, 3, 2, 1].map((n) => (
                  <option key={n} value={n}>
                    {n} / 5
                  </option>
                ))}
              </select>
            </label>
          )}

          {mode === "RESOLVE" && (
            <>
              <label className="block text-xs font-semibold text-[#12181F]">
                Outcome
                <select className="field mt-1.5 rounded-xl" name="outcome">
                  <option value="IN_PROGRESS">Resume agreed work</option>
                  <option value="CANCELLED">Cancel transaction record</option>
                </select>
              </label>
              <p className="text-xs leading-relaxed text-[#7A8692]">
                Resolution records an operational decision. TrustLink does not hold funds, reverse
                transfers, or issue refunds.
              </p>
            </>
          )}

          {["DELIVER", "REVISE", "DISPUTE", "RESPOND_DISPUTE", "RESOLVE", "REVIEW", "PAYMENT"].includes(
            mode
          ) && (
            <label className="block text-xs font-semibold text-[#12181F]">
              {mode === "DELIVER"
                ? "Describe your delivery"
                : mode === "REVISE"
                ? "What needs revision?"
                : mode === "RESPOND_DISPUTE"
                ? "Your response"
                : mode === "RESOLVE"
                ? "Resolution notes"
                : "Details"}
              <textarea
                className="field mt-1.5 min-h-28 rounded-xl"
                name="description"
                required={!["PAYMENT", "REVIEW"].includes(mode)}
                maxLength={mode === "PAYMENT" ? 2000 : mode === "REVIEW" ? 3000 : 5000}
              />
            </label>
          )}

          {["DELIVER", "DISPUTE"].includes(mode) && (
            <div className="space-y-2">
              <label className="block text-xs font-semibold text-[#12181F]">
                Private attachments (optional)
                <input
                  type="file"
                  className="mt-1.5 block w-full text-xs"
                  accept=".pdf,.png,.jpg,.jpeg,.webp,.txt"
                  disabled={uploading || pending}
                  onChange={(e) => {
                    upload(mode === "DELIVER" ? "DELIVERY" : "DISPUTE", e.target.files?.[0]);
                    e.target.value = "";
                  }}
                />
              </label>
              <p className="text-2xs text-[#7A8692]">
                PDF, images or plain text. Up to 10 MB per file. Visible to participants and
                administrators after submission.
              </p>
              {uploading && <p role="status" className="text-xs text-[#0B5F59]">Updating private attachments…</p>}
              {files.map((file) => (
                <div key={file.path} className="flex items-center justify-between gap-3 rounded-lg bg-surface-50 p-2 text-xs">
                  <p className="break-all font-mono">{file.name}</p>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    disabled={uploading || pending}
                    onClick={() => void removeUpload(file)}
                  >
                    Remove
                  </Button>
                </div>
              ))}
            </div>
          )}

          {mode === "APPROVE" && (
            <p className="text-xs text-[#4A5560]">
              Confirm that the submitted delivery meets the agreed scope. The provider can then
              complete the transaction.
            </p>
          )}

          {mode === "CANCEL" && (
            <p className="text-xs text-[#4A5560]">
              Cancel this unaccepted record? Its history will remain, and the client will no longer be
              able to accept it.
            </p>
          )}

          {mode === "ROTATE_INVITE" && (
            <p className="text-xs text-[#4A5560]">
              Create a replacement link for the same client. The previous link and existing client
              access will stop working.
            </p>
          )}

          {mode === "REVOKE_INVITE" && (
            <p className="text-xs text-[#4A5560]">
              Revoke this client&apos;s participant access. Their current link and browser access will
              stop working until you issue a replacement link.
            </p>
          )}

          <div className="flex gap-3 pt-2">
            <Button type="submit" loading={pending || uploading} className="bg-[#0B5F59] text-white hover:bg-[#084843]">
              {mode === "ACCEPT"
                ? "Confirm acceptance"
                : mode === "PAYMENT"
                ? "Confirm payment received"
                : "Confirm change"}
            </Button>
            <Button
              type="button"
              variant="ghost"
              disabled={pending || uploading}
              onClick={() => void closeMode()}
            >
              Back
            </Button>
          </div>
        </form>
      )}
    </section>
  );
}
