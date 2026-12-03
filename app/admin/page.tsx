import Link from "next/link";
import { requireAdmin } from "@/lib/auth";
import { marketplaceDb } from "@/lib/db/marketplace";
import { AdminOpsButtons } from "@/components/admin/admin-ops-buttons";

export const dynamic = "force-dynamic";

export default async function Page() {
  await requireAdmin();
  const health = await marketplaceDb.getSystemHealth();

  const statusColor =
    health.overallStatus === "HEALTHY"
      ? "bg-emerald-50 text-emerald-800 border-emerald-200"
      : health.overallStatus === "WARNING"
      ? "bg-amber-50 text-amber-800 border-amber-200"
      : "bg-red-50 text-red-800 border-red-200";

  const adminSections = [
    { title: "Providers", href: "/admin/providers", description: "Review provider listings, moderate self-provided identity details, suspend or reinstate providers." },
    { title: "Customers", href: "/admin/customers", description: "Search customer accounts, inspect self-provided contact details, and review booking histories." },
    { title: "Bookings", href: "/admin/bookings", description: "Manage marketplace booking requests, track slot holds, and review conversions." },
    { title: "Transactions", href: "/admin/jobs", description: "Review recorded agreements, reported payment milestones, and signed terms." },
    { title: "Disputes", href: "/admin/disputes", description: "Triage active customer-provider disputes, evidence submissions, and rulings." },
    { title: "Reports & Triage", href: "/admin/reports", description: "Investigate flagged profiles, reviews, or services; apply policy actions." },
    { title: "Email & Delivery Queues", href: "/admin/queues", description: "Monitor email delivery worker status, suppressions, and dead-letter queue." },
    { title: "Audit Trail", href: "/admin/audit", description: "Append-only record of administrative moderation, status changes, privacy decisions, and triage events." },
    { title: "System Users", href: "/admin/users", description: "Direct view into auth accounts, provider profiles, and account metadata." },
    { title: "Privacy Requests", href: "/admin/privacy", description: "Review deletion requests, approve or reject them, and execute approved account deletion with an audit trail." },
    { title: "Validation Signals", href: "/admin/validation", description: "Inspect deterministic hash verification, cryptographic trees, and public receipts." },
  ];

  return (
    <main id="main-content" className="shell max-w-5xl pb-16 pt-10 sm:pt-14">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="eyebrow">TrustLink Operations</p>
          <h1 className="interface-heading mt-2 text-[2.2rem] sm:text-[2.8rem]">System Administration</h1>
        </div>
        <div className={`rounded-full border px-3 py-1 text-xs font-semibold uppercase tracking-wider ${statusColor}`}>
          System {health.overallStatus}
        </div>
      </div>

      <p className="mt-3 max-w-2xl text-sm leading-6 text-surface-600">
        Monitor marketplace integrity, investigate reported content, manage background delivery queues, and run operations maintenance workers.
      </p>

      {/* Health & Metric Badges */}
      <section className="mt-8 grid grid-cols-2 gap-4 sm:grid-cols-4" aria-label="System Metrics">
        <div className="rounded-lg border border-surface-200 bg-white p-4 shadow-sm">
          <p className="text-xs font-medium uppercase tracking-wider text-surface-500">Database</p>
          <p className="mt-1 text-xl font-bold text-navy-900">{health.databaseStatus}</p>
          <p className="mt-1 text-xs text-surface-500">Supabase / PostgreSQL</p>
        </div>

        <div className="rounded-lg border border-surface-200 bg-white p-4 shadow-sm">
          <p className="text-xs font-medium uppercase tracking-wider text-surface-500">Email Queue</p>
          <p className="mt-1 text-xl font-bold text-navy-900">{health.emailQueue.pending} Pending</p>
          <p className="mt-1 text-xs text-surface-500">{health.emailQueue.failed} failed / dead-letter</p>
        </div>

        <div className="rounded-lg border border-surface-200 bg-white p-4 shadow-sm">
          <p className="text-xs font-medium uppercase tracking-wider text-surface-500">Pending Reports</p>
          <p className="mt-1 text-xl font-bold text-navy-900">{health.operations.pendingReports}</p>
          <p className="mt-1 text-xs text-surface-500">Content triage queue</p>
        </div>

        <div className="rounded-lg border border-surface-200 bg-white p-4 shadow-sm">
          <p className="text-xs font-medium uppercase tracking-wider text-surface-500">Active Holds</p>
          <p className="mt-1 text-xl font-bold text-navy-900">{health.operations.activeSlotHolds}</p>
          <p className="mt-1 text-xs text-surface-500">{health.operations.pendingBookings} active bookings</p>
        </div>
      </section>

      {/* Operational Actions */}
      <section className="mt-8 rounded-lg border border-surface-200 bg-surface-50/70 p-6" aria-labelledby="maintenance-heading">
        <h2 id="maintenance-heading" className="text-sm font-semibold text-navy-900">Operations & Maintenance Controls</h2>
        <p className="mt-1 text-xs text-surface-600 mb-4">
          Manually trigger background workers to clean up stale booking requests (&gt;72h), release expired slot holds (&gt;24h), and audit unlinked evidence.
        </p>
        <AdminOpsButtons />
      </section>

      {/* Navigation Sections Grid */}
      <section className="mt-10" aria-label="Management Sections">
        <h2 className="text-sm font-semibold uppercase tracking-wider text-surface-500">Administration Sections</h2>
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          {adminSections.map(section => (
            <Link
              key={section.href}
              href={section.href}
              className="group block rounded-lg border border-surface-200 bg-white p-5 transition-colors hover:border-teal-700 hover:shadow-sm"
            >
              <div className="flex items-center justify-between">
                <h3 className="text-base font-semibold text-navy-900 group-hover:text-teal-800">
                  {section.title}
                </h3>
                <span className="text-surface-400 group-hover:text-teal-800 group-hover:translate-x-0.5 transition-transform">→</span>
              </div>
              <p className="mt-2 text-xs leading-5 text-surface-600">
                {section.description}
              </p>
            </Link>
          ))}
        </div>
      </section>
    </main>
  );
}
