import Link from "next/link";
import { requireAccountUser } from "@/lib/auth";
import { dateLabel } from "@/lib/format";
import { listUserPrivacyRequests } from "@/lib/privacy/requests";
import { privacyRequestTypeLabel, privacyStatusLabel } from "@/lib/privacy/schemas";
import { PrivacyDataControls } from "@/components/account/privacy-data-controls";

export const metadata = { title: "Privacy & data" };
export const dynamic = "force-dynamic";

function statusClasses(status: string) {
  switch (status) {
    case "REQUESTED":
      return "border-amber-200 bg-amber-50 text-amber-800";
    case "APPROVED":
      return "border-blue-200 bg-blue-50 text-blue-800";
    case "PROCESSING":
      return "border-indigo-200 bg-indigo-50 text-indigo-800";
    case "COMPLETED":
      return "border-emerald-200 bg-emerald-50 text-emerald-800";
    case "REJECTED":
      return "border-surface-200 bg-surface-100 text-surface-700";
    default:
      return "border-surface-200 bg-surface-50 text-surface-700";
  }
}

export default async function AccountPrivacyPage() {
  const user = await requireAccountUser();
  const requests = await listUserPrivacyRequests(user.userId);
  const hasOpenDeletion = requests.some(
    request => request.requestType === "DELETION" && ["REQUESTED", "APPROVED", "PROCESSING"].includes(request.status),
  );

  return (
    <main id="main-content" className="shell max-w-3xl pb-16 pt-8 sm:pt-12">
      <div className="mb-10 border-b border-[#dbe2e3] pb-7">
        <p className="eyebrow">Customer account / Privacy</p>
        <h1 className="interface-heading mt-3 text-[2.5rem] sm:text-[3.2rem]">Privacy &amp; data</h1>
        <p className="mt-4 max-w-xl text-sm leading-7 text-surface-700">
          Download a copy of your account records or ask an operator to delete your account. Neither action changes payment records owned by another participant.
        </p>
      </div>

      <PrivacyDataControls hasOpenDeletion={hasOpenDeletion} />

      <section aria-labelledby="privacy-history-heading" className="mt-12 border-t border-[#dbe2e3] pt-8">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 id="privacy-history-heading" className="text-xl font-semibold text-surface-900">Request history</h2>
            <p className="mt-1 text-sm text-surface-600">Export and deletion requests linked to this account.</p>
          </div>
          <Link href="/account/settings" className="text-sm font-semibold text-teal-800 hover:text-teal-900">
            Account settings &rarr;
          </Link>
        </div>

        {requests.length === 0 ? (
          <div className="mt-5 rounded-lg border border-dashed border-[#dbe2e3] bg-surface-50 p-8 text-center">
            <p className="text-sm text-surface-600">No privacy requests recorded yet.</p>
          </div>
        ) : (
          <div className="mt-5 overflow-x-auto rounded-lg border border-[#dbe2e3] bg-white">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-[#dbe2e3] bg-surface-50 text-xs uppercase tracking-wider text-surface-500">
                <tr>
                  <th className="p-3.5">Request</th>
                  <th className="p-3.5">Status</th>
                  <th className="p-3.5">Submitted</th>
                  <th className="p-3.5">Operator note</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#dbe2e3]">
                {requests.map(request => (
                  <tr key={request.id}>
                    <td className="p-3.5 font-medium text-surface-900">{privacyRequestTypeLabel(request.requestType)}</td>
                    <td className="p-3.5">
                      <span className={`inline-flex rounded-full border px-2.5 py-0.5 text-xs font-semibold ${statusClasses(request.status)}`}>
                        {privacyStatusLabel(request.status)}
                      </span>
                    </td>
                    <td className="p-3.5 text-surface-600">{dateLabel(request.createdAt)}</td>
                    <td className="p-3.5 max-w-xs text-surface-600">
                      {request.decisionNote || (request.status === "COMPLETED" && request.requestType === "EXPORT" ? "Archive generated." : "—")}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </main>
  );
}
