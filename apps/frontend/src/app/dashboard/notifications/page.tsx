"use client";

import { useMemo, useState } from "react";
import { Bell } from "lucide-react";
import type { NotificationData } from "@/components/dashboard/RoleEscrowDashboard";
import { useEscrowNotifications } from "@/hooks/use-escrow-notifications";
import { NotificationItem } from "@/components/dashboard/NotificationItem";
import { BrowserNotificationsCard } from "@/components/settings/BrowserNotificationsCard";

type ItemType = "info" | "success" | "warning";

const PRESENTATION: Record<NotificationData["type"], { type: ItemType; title: string }> = {
  payment: { type: "success", title: "Payment" },
  milestone: { type: "info", title: "Escrow update" },
  alert: { type: "warning", title: "Action required" },
};

const formatTimestamp = (timestamp: string) => {
  const date = new Date(timestamp);
  return isNaN(date.getTime()) ? "—" : date.toLocaleString();
};

export default function NotificationsPage() {
  // The same live source as the escrow dashboard, whose links lead here.
  const { notifications: live, loading, error, refetch } = useEscrowNotifications();
  // Read state stays on this page until notifications are stored server-side.
  const [readIds, setReadIds] = useState<ReadonlySet<string>>(() => new Set());

  const notifications = useMemo(
    () => live.map((n) => ({ ...n, read: n.read || readIds.has(n.id) })),
    [live, readIds],
  );
  const unreadCount = notifications.filter((n) => !n.read).length;

  const markAllRead = () => {
    setReadIds(new Set(live.map((n) => n.id)));
  };

  const markRead = (id: string) => {
    setReadIds((prev) => new Set(prev).add(id));
  };

  return (
    <div className="p-6 space-y-4">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <h1 className="text-xl font-semibold">Notifications</h1>
          {unreadCount > 0 && (
            <span className="rounded-full bg-purple-600 px-2 py-0.5 text-xs text-white font-medium">
              {unreadCount}
            </span>
          )}
        </div>
        {unreadCount > 0 && (
          <button
            onClick={markAllRead}
            className="text-xs text-gray-400 hover:text-white transition-colors"
          >
            Mark all as read
          </button>
        )}
      </div>

      <BrowserNotificationsCard />

      <hr className="border-gray-700" />

      {loading && notifications.length === 0 && (
        <p role="status" className="py-16 text-center text-sm text-gray-400">
          Loading notifications…
        </p>
      )}

      {error && notifications.length === 0 && (
        <div role="alert" className="flex flex-col items-center gap-3 py-16">
          <p className="text-sm text-gray-400">We couldn&apos;t load your notifications.</p>
          <button
            type="button"
            onClick={() => void refetch()}
            className="text-sm font-medium text-primary hover:text-primary/80"
          >
            Try again
          </button>
        </div>
      )}

      {!loading && !error && notifications.length === 0 && (
        <div className="flex flex-col items-center justify-center py-16 space-y-3">
          <Bell className="h-10 w-10 text-gray-600" />
          <p className="text-sm font-medium text-gray-400">No notifications yet</p>
          <p className="text-xs text-gray-500">You are all caught up</p>
        </div>
      )}

      {notifications.length > 0 && (
        <div className="space-y-2">
          {notifications.map((n) => (
            <NotificationItem
              key={n.id}
              type={PRESENTATION[n.type].type}
              title={PRESENTATION[n.type].title}
              message={n.message}
              timestamp={formatTimestamp(n.timestamp)}
              read={n.read}
              onClick={() => markRead(n.id)}
            />
          ))}
        </div>
      )}
    </div>
  );
}
