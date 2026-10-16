import Link from "next/link";
import { requireAccountUser } from "@/lib/auth";
import { logoutAction } from "@/app/actions/auth";
import { Logo } from "@/components/branding/logo";
import { marketplaceDb } from "@/lib/db/marketplace";

export const dynamic = "force-dynamic";

export default async function AccountLayout({ children }: { children: React.ReactNode }) {
  const user = await requireAccountUser();
  const unreadCount = await marketplaceDb.getUnreadNotificationCount(user.userId).catch(() => 0);
  return <>
    <header className="border-b border-[#dbe2e3] bg-white">
      <div className="shell flex flex-wrap items-center justify-between gap-x-8 gap-y-2 py-3">
        <Logo />
        <nav aria-label="Customer account" className="flex items-center gap-5 overflow-x-auto whitespace-nowrap text-sm font-medium text-surface-700 sm:gap-7">
          <Link className="py-2 hover:text-teal-800" href="/account">Overview</Link>
          <Link className="py-2 hover:text-teal-800" href="/account/bookings">Bookings</Link>
          <Link className="py-2 hover:text-teal-800" href="/account/transactions">Transactions</Link>
          <Link className="py-2 hover:text-teal-800 flex items-center gap-1.5" href="/account/notifications">
            Notifications
            {unreadCount > 0 && (
              <span className="inline-flex items-center justify-center rounded-full bg-teal-700 px-1.5 py-0.5 text-[10px] font-bold text-white min-w-[1.125rem]">
                {unreadCount}
              </span>
            )}
          </Link>
          <Link className="py-2 hover:text-teal-800" href="/account/settings">Settings</Link>
          {user.providerEnabled
            ? <Link className="py-2 font-semibold text-teal-800" href="/dashboard">Provider workspace</Link>
            : <Link className="py-2 font-semibold text-teal-800" href="/account/become-provider">Become a provider</Link>}
        </nav>
        <form action={logoutAction}><button className="min-h-11 text-sm text-surface-600 hover:text-navy-900" type="submit">Sign out</button></form>
      </div>
    </header>
    <div className="shell pt-5 text-xs text-surface-600">Customer account <span aria-hidden="true">/</span> {user.displayName}</div>
    {children}
  </>;
}
