"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type { InAppNotificationItem } from "@/lib/domain/notifications/types";
import { markNotificationReadAction, markAllNotificationsReadAction } from "@/app/actions/notifications";
import { Button } from "@/components/ui/button";

export function NotificationInbox({
  initialNotifications,
  unreadCount,
  filter,
}: {
  initialNotifications: InAppNotificationItem[];
  unreadCount: number;
  filter: "all" | "unread";
}) {
  const router = useRouter();
  const [notifications, setNotifications] = useState<InAppNotificationItem[]>(initialNotifications);
  const [currentUnreadCount, setCurrentUnreadCount] = useState(unreadCount);
  const [pending, startTransition] = useTransition();

  const handleMarkAsRead = (id: string) => {
    startTransition(async () => {
      const res = await markNotificationReadAction(id);
      if (res.success) {
        setNotifications((prev) =>
          prev.map((n) => (n.id === id ? { ...n, readAt: new Date().toISOString() } : n))
        );
        setCurrentUnreadCount((prev) => Math.max(0, prev - 1));
        router.refresh();
      }
    });
  };

  const handleMarkAllAsRead = () => {
    startTransition(async () => {
      const res = await markAllNotificationsReadAction();
      if (res.success) {
        setNotifications((prev) =>
          prev.map((n) => ({ ...n, readAt: n.readAt || new Date().toISOString() }))
        );
        setCurrentUnreadCount(0);
        router.refresh();
      }
    });
  };

  const displayedNotifications =
    filter === "unread" ? notifications.filter((n) => !n.readAt) : notifications;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-surface-200 pb-4">
        <div className="flex items-center gap-3">
          <Link
            href="/account/notifications?filter=all"
            className={`px-3 py-1.5 text-sm font-medium rounded-md transition-colors ${
              filter === "all"
                ? "bg-teal-50 text-teal-800"
                : "text-surface-600 hover:text-navy-900"
            }`}
          >
            All
          </Link>
          <Link
            href="/account/notifications?filter=unread"
            className={`px-3 py-1.5 text-sm font-medium rounded-md transition-colors flex items-center gap-1.5 ${
              filter === "unread"
                ? "bg-teal-50 text-teal-800"
                : "text-surface-600 hover:text-navy-900"
            }`}
          >
            Unread
            {currentUnreadCount > 0 && (
              <span className="inline-flex items-center justify-center rounded-full bg-teal-700 px-1.5 py-0.5 text-xs font-semibold text-white">
                {currentUnreadCount}
              </span>
            )}
          </Link>
        </div>

        {currentUnreadCount > 0 && (
          <Button
            variant="outline"
            size="sm"
            onClick={handleMarkAllAsRead}
            loading={pending}
          >
            Mark all as read
          </Button>
        )}
      </div>

      {displayedNotifications.length === 0 ? (
        <div className="rounded-xl border border-dashed border-surface-300 bg-white p-12 text-center">
          <p className="text-base font-medium text-navy-900">No notifications</p>
          <p className="mt-1 text-sm text-surface-500">
            {filter === "unread"
              ? "You have caught up with all your unread notifications."
              : "When you receive booking requests or transaction updates, they will appear here."}
          </p>
          {filter === "unread" && (
            <Link
              href="/account/notifications?filter=all"
              className="mt-4 inline-block text-sm font-medium text-teal-800 hover:underline"
            >
              View all notifications
            </Link>
          )}
        </div>
      ) : (
        <div className="space-y-3">
          {displayedNotifications.map((item) => {
            const isUnread = !item.readAt;
            return (
              <article
                key={item.id}
                className={`relative rounded-xl border p-5 transition-all ${
                  isUnread
                    ? "border-teal-200 bg-teal-50/20 shadow-xs"
                    : "border-surface-200 bg-white opacity-90"
                }`}
              >
                <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      {isUnread && (
                        <span
                          className="h-2 w-2 rounded-full bg-teal-600"
                          aria-label="Unread notification"
                        />
                      )}
                      <h3 className="font-semibold text-navy-900">{item.title}</h3>
                      <span className="rounded bg-surface-100 px-2 py-0.5 text-xs font-medium text-surface-700 uppercase tracking-wide">
                        {item.sourceType}
                      </span>
                      {item.isOperational && (
                        <span className="rounded bg-amber-50 border border-amber-200 px-2 py-0.5 text-xs font-medium text-amber-800">
                          Operational Notice
                        </span>
                      )}
                    </div>
                    <p className="text-sm text-surface-700 leading-relaxed max-w-2xl">
                      {item.body}
                    </p>
                  </div>

                  <time
                    dateTime={item.createdAt}
                    className="text-xs text-surface-500 whitespace-nowrap"
                  >
                    {new Date(item.createdAt).toLocaleDateString("en-US", {
                      month: "short",
                      day: "numeric",
                      hour: "numeric",
                      minute: "2-digit",
                    })}
                  </time>
                </div>

                <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-surface-100 pt-3">
                  <div>
                    {item.deepLink ? (
                      <Link
                        href={item.deepLink}
                        onClick={() => {
                          if (isUnread) handleMarkAsRead(item.id);
                        }}
                        className="inline-flex items-center text-xs font-semibold text-teal-800 hover:text-teal-950 hover:underline"
                      >
                        View details →
                      </Link>
                    ) : (
                      <span />
                    )}
                  </div>

                  {isUnread && (
                    <button
                      type="button"
                      onClick={() => handleMarkAsRead(item.id)}
                      disabled={pending}
                      className="text-xs font-medium text-surface-500 hover:text-navy-900 transition-colors"
                    >
                      Mark as read
                    </button>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
