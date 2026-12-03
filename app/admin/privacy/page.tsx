import Link from "next/link";
import { requireAdmin } from "@/lib/auth";
import { dateLabel } from "@/lib/format";
import { listAdminPrivacyRequests } from "@/lib/privacy/requests";
import { privacyRequestTypeLabel, privacyStatusLabel } from "@/lib/privacy/schemas";
import { PrivacyRequestControls } from "@/components/admin/privacy-request-controls";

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

function subjectHash(result: Record<string, unknown>) {
  return typeof result.subjectHash === "string" ? result.subjectHash : null;
}

export default async function PrivacyAdminPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string }>;
}) {
  await requireAdmin();
  const { status = "" } = await searchParams;
  const requests = await listAdminPrivacyRequests(status);

  return (
    <main id="main-content" className="shell max-w-6xl pb-16 pt-10">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="eyebrow">Administration</p>
          <h1 className="interface-heading mt-2 text-2xl sm:text-3xl">Privacy Requests</h1>
        </div>
        <div className="text-xs text-surface-500">
          Showing {requests.length} request{requests.length === 1 ? "" : "s"}
        </div>
      </div>

      <p className="mt-2 max-w-3xl text-xs leading-5 text-surface-600">
        Review access and deletion requests. A deletion request must be approved before it can be executed. Execution permanently removes accounts without transaction records; accounts with retained records are pseudonymized. Every decision is written to the administrative audit log.
      </p>

      <form method="GET" className="mt-6 flex flex-wrap items-center gap-3 rounded-lg border border-surface-200 bg-white p-4">
        <div>
          <select
            name="status"
            defaultValue={status}
            className="rounded border border-surface-300 px-3 py-1.5 text-xs focus:border-teal-700 focus:outline-none"
          >
            <option value="">All statuses</option>
            <option value="REQUESTED">Awaiting review</option>
            <option value="APPROVED">Approved</option>
            <option value="PROCESSING">Processing</option>
            <option value="COMPLETED">Completed</option>
            <option value="REJECTED">Rejected</option>
          </select>
        </div>
        <button type="submit" className="rounded bg-navy-900 px-4 py-1.5 text-xs font-semibold text-white hover:bg-navy-800">
          Filter
        </button>
        {status && (
          <Link href="/admin/privacy" className="text-xs text-surface-500 hover:text-navy-900">
            Clear
          </Link>
        )}
      </form>

      <div className="mt-6 overflow-x-auto rounded-lg border border-surface-200 bg-white shadow-sm">
        <table className="w-full text-left text-xs">
          <thead className="border-b border-surface-200 bg-surface-50 font-semibold text-surface-700">
            <tr>
              <th className="p-3.5">Account</th>
              <th className="p-3.5">Request</th>
              <th className="p-3.5">Reason</th>
              <th className="p-3.5">Status</th>
              <th className="p-3.5">Submitted</th>
              <th className="p-3.5 text-right">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-surface-200">
            {requests.length === 0 ? (
              <tr>
                <td colSpan={6} className="p-8 text-center text-surface-500">
                  No privacy requests found for this filter.
                </td>
              </tr>
            ) : (
              requests.map(request => {
                const hash = subjectHash(request.result);
                return (
                  <tr key={request.id} className="align-top hover:bg-surface-50/60">
                    <td className="p-3.5">
                      {request.account ? (
                        <>
                          <p className="font-semibold text-navy-900">{request.account.displayName}</p>
                          <p className="mt-0.5 text-[11px] text-surface-500">@{request.account.username}</p>
                        </>
                      ) : (
                        <>
                          <p className="font-semibold text-navy-900">Deleted account</p>
                          {hash && <p className="mt-0.5 font-mono text-[10px] text-surface-500">subject {hash}</p>}
                        </>
                      )}
                      <p className="mt-1 font-mono text-[10px] text-surface-400" title={request.userId ?? request.id}>
                        {(request.userId ?? request.id).slice(0, 12)}…
                      </p>
                    </td>
                    <td className="p-3.5 font-medium text-surface-800">{privacyRequestTypeLabel(request.requestType)}</td>
                    <td className="p-3.5 max-w-xs text-surface-600">
                      <p>{request.reason || "—"}</p>
                      {request.decisionNote && <p className="mt-1 text-[11px] text-surface-500">Note: {request.decisionNote}</p>}
                    </td>
                    <td className="p-3.5">
                      <span className={`inline-flex rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${statusClasses(request.status)}`}>
                        {privacyStatusLabel(request.status)}
                      </span>
                      {request.completedAt && (
                        <p className="mt-1 text-[10px] text-surface-500">Completed {dateLabel(request.completedAt)}</p>
                      )}
                    </td>
                    <td className="p-3.5 whitespace-nowrap text-surface-500">{dateLabel(request.createdAt)}</td>
                    <td className="p-3.5 text-right">
                      <PrivacyRequestControls
                        requestId={request.id}
                        status={request.status}
                        requestType={request.requestType}
                      />
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </main>
  );
}
