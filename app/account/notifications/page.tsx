import { requireAccountUser } from "@/lib/auth";
import { marketplaceDb } from "@/lib/db/marketplace";
import { NotificationInbox } from "@/components/notifications/notification-inbox";

export const metadata = { title: "Notifications | TrustLink" };

export default async function AccountNotificationsPage({
  searchParams,
}: {
  searchParams: Promise<{ filter?: string }>;
}) {
  const user = await requireAccountUser();
  const resolvedParams = await searchParams;
  const filter = resolvedParams.filter === "unread" ? "unread" : "all";

  const result = await marketplaceDb.listInAppNotifications(user.userId, {
    unreadOnly: filter === "unread",
  });
  const unreadCount = await marketplaceDb.getUnreadNotificationCount(user.userId);

  return (
    <main id="main-content" className="shell max-w-4xl pb-16 pt-8 sm:pt-12">
      <div className="mb-8 border-b border-[#dbe2e3] pb-6">
        <p className="eyebrow">Customer account / Notifications</p>
        <h1 className="interface-heading mt-2 text-[2.5rem] sm:text-[3rem]">Notifications</h1>
        <p className="mt-3 text-sm text-surface-600">
          Booking requests, milestone progress, and security updates for your account.
        </p>
      </div>

      <NotificationInbox
        initialNotifications={result.notifications}
        unreadCount={unreadCount}
        filter={filter}
      />
    </main>
  );
}
