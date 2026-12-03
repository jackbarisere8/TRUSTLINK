import Link from "next/link";
import { requireAdmin } from "@/lib/auth";
import { Logo } from "@/components/branding/logo";
export const dynamic="force-dynamic";
const navItems = [
  { path: "", label: "Overview" },
  { path: "providers", label: "Providers" },
  { path: "customers", label: "Customers" },
  { path: "bookings", label: "Bookings" },
  { path: "jobs", label: "Transactions" },
  { path: "disputes", label: "Disputes" },
  { path: "reports", label: "Reports" },
  { path: "queues", label: "Queues" },
  { path: "audit", label: "Audit" },
  { path: "users", label: "Users" },
  { path: "privacy", label: "Privacy" },
  { path: "validation", label: "Validation" },
];

export default async function Layout({children}:{children:React.ReactNode}) {
  await requireAdmin();
  return <><header className="border-b border-[#dbe2e3] bg-white"><div className="shell flex flex-wrap items-center justify-between gap-x-8 gap-y-2 py-3"><Logo/><nav className="flex flex-wrap items-center gap-x-5 gap-y-1 text-sm font-medium text-surface-700" aria-label="Administration">{navItems.map(item=><Link className="py-2 hover:text-teal-800" key={item.path} href={"/admin"+(item.path?"/"+item.path:"")}>{item.label}</Link>)}<Link className="py-2 hover:text-teal-800" href="/mfa">Security</Link></nav></div></header>{children}</>;
}
