"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useMemo, useState } from "react";
import {
  AlertTriangle,
  Bell,
  ChevronRight,
  ClipboardList,
  CreditCard,
  ListChecks,
  RefreshCw,
  Wallet,
  type LucideIcon,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { DashboardGlassCard } from "./ui/DashboardGlassCard";
import { DashboardPageSkeleton } from "./ui/DashboardPageSkeleton";
import { DashboardHeader, type EscrowDashboardStats } from "./DashboardHeader";
import { EscrowsByStatus } from "./EscrowsByStatus";
import { RecentActivity } from "./RecentActivity";
import { QuickActions } from "./QuickActions";
import { EscrowTable } from "./EscrowTable";

// Chart libraries load in their own chunk, only once analytics is opened.
const AnalyticsDashboard = dynamic(
  () => import("./analytics").then((module) => module.AnalyticsDashboard),
  {
    ssr: false,
    loading: () => (
      <div
        className="dashboard-glass-card space-y-4 p-6"
        role="status"
        aria-label="Loading analytics"
      >
        <div className="h-8 w-48 rounded-lg bg-muted motion-safe:animate-pulse" />
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {[0, 1, 2, 3].map((index) => (
            <div key={index} className="h-28 rounded-xl bg-muted motion-safe:animate-pulse" />
          ))}
        </div>
        <div className="h-64 rounded-xl bg-muted motion-safe:animate-pulse" />
      </div>
    ),
  },
);

type EscrowStatus =
  | "pending"
  | "funded"
  | "check_in_approved"
  | "check_out_approved"
  | "completed"
  | "cancelled";

export interface EscrowData {
  id: string;
  contractId: string;
  status: EscrowStatus;
  amount: number;
  asset: {
    code: string;
    issuer?: string;
  };
  metadata?: {
    bookingId: string;
    /** The apartment the escrow belongs to; its detail page is keyed by both ids. */
    apartmentId?: string;
    hotelName: string;
    checkInDate: string;
    checkOutDate: string;
    guestName?: string;
    guestEmail?: string;
    roomNumber?: string;
  };
  nextMilestone?: string;
  milestones?: Milestone[];
  marker: string;
  createdAt: string;
  updatedAt: string;
}

export interface NotificationData {
  id: string;
  type: "milestone" | "payment" | "alert";
  message: string;
  timestamp: string;
  read: boolean;
  escrowId?: string;
}

const sortNotificationsByTimestamp = (notifications: NotificationData[]) =>
  [...notifications].sort(
    (a, b) =>
      new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime(),
  );

export const NOTIFICATIONS_PATH = "/dashboard/notifications";

const EMPTY_NOTIFICATIONS: NotificationData[] = [];

export interface Milestone {
  id: string;
  name: string;
  status: "pending" | "in_progress" | "completed" | "rejected";
  dueDate?: string;
  completedAt?: string;
}

const formatNotificationTimestamp = (timestamp: string) => {
  if (!timestamp) return "—";
  const date = new Date(timestamp);
  return isNaN(date.getTime()) ? "—" : date.toLocaleString();
};

interface RoleEscrowDashboardProps {
  userRole: "guest" | "hotel" | "admin";
  escrows?: EscrowData[];
  totalEscrows?: number;
  notifications?: NotificationData[];
  isLoading?: boolean;
  error?: string | null;
  statsError?: string | null;
  onRefresh?: () => void;
  dashboardStats?: EscrowDashboardStats | null;
  isLoadingStats?: boolean;
}

export function RoleEscrowDashboard({
  userRole,
  escrows = [],
  notifications: initialNotifications = EMPTY_NOTIFICATIONS,
  isLoading = false,
  error = null,
  statsError = null,
  onRefresh,
  dashboardStats = null,
  isLoadingStats = false,
}: RoleEscrowDashboardProps) {
  const notifications = useMemo(
    () => sortNotificationsByTimestamp(initialNotifications),
    [initialNotifications],
  );
  const [showAnalytics, setShowAnalytics] = useState(false);

  if (isLoading) {
    return <DashboardPageSkeleton variant="overview" label="Loading escrow dashboard" />;
  }

  if (error) {
    return (
      <DashboardGlassCard role="alert" className="mx-auto max-w-xl p-8 text-center">
        <AlertTriangle className="mx-auto h-8 w-8 text-destructive" aria-hidden="true" />
        <h1 className="mt-3 text-lg font-semibold">We couldn&apos;t load your escrows</h1>
        <p className="mt-1 break-words text-sm text-muted-foreground">{error}</p>
        {onRefresh && (
          <Button onClick={onRefresh} className="mt-5 gap-2">
            <RefreshCw className="h-4 w-4" aria-hidden="true" />
            Try again
          </Button>
        )}
      </DashboardGlassCard>
    );
  }

  return (
    <div className="min-w-0 text-foreground transition-colors duration-200">
      <div className="mx-auto max-w-screen-2xl py-2 sm:py-4">
        <div className="mb-6 sm:mb-8">
          <DashboardHeader
            userRole={userRole}
            notifications={notifications}
            showAnalytics={showAnalytics}
            onToggleAnalytics={() => setShowAnalytics((prev) => !prev)}
            stats={dashboardStats}
            isLoadingStats={isLoadingStats}
            statsError={statsError}
            onRetryStats={onRefresh}
          />
        </div>

        {showAnalytics && (
          <div className="mb-6">
            <AnalyticsDashboard />
          </div>
        )}

        <div className="mb-6 grid grid-cols-1 gap-6 lg:grid-cols-3">
          <div className="min-w-0 space-y-6 lg:col-span-2">
            <DashboardGlassCard className="overflow-hidden">
              <SectionTitle icon={ClipboardList} title="Escrow Status Overview" />
              <div className="p-4">
                <EscrowsByStatus escrows={escrows} userRole={userRole} />
              </div>
            </DashboardGlassCard>

            <RecentActivity escrows={escrows} />
          </div>

          <div className="min-w-0 space-y-6">
            <QuickActions userRole={userRole} />

            <DashboardGlassCard className="overflow-hidden">
              <SectionTitle
                icon={Bell}
                title="Notifications"
                badge={notifications.length > 0 ? notifications.length : undefined}
              />
              <div className="p-4">
                {notifications.length > 0 ? (
                  <div className="space-y-3">
                    {notifications.slice(0, 3).map((notification) => {
                      const Icon =
                        notification.type === "payment"
                          ? CreditCard
                          : notification.type === "milestone"
                            ? ListChecks
                            : AlertTriangle;
                      return (
                        <Link
                          key={notification.id}
                          href={NOTIFICATIONS_PATH}
                          className="flex items-start gap-3 rounded-lg bg-muted p-3 transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                        >
                          <Icon
                            aria-hidden="true"
                            className={`mt-0.5 h-5 w-5 shrink-0 ${
                              notification.type === "payment"
                                ? "text-primary"
                                : notification.type === "milestone"
                                  ? "text-green-600 dark:text-green-400"
                                  : "text-amber-600 dark:text-amber-400"
                            }`}
                          />
                          <span className="min-w-0 flex-1">
                            <span className="block break-words text-sm font-medium text-foreground">
                              {notification.message}
                            </span>
                            <span className="mt-1 block text-xs text-muted-foreground">
                              {formatNotificationTimestamp(notification.timestamp)}
                            </span>
                          </span>
                        </Link>
                      );
                    })}
                    <div className="text-center">
                      <Link
                        href={NOTIFICATIONS_PATH}
                        className="text-sm font-medium text-primary hover:text-primary/80"
                      >
                        View all notifications
                      </Link>
                    </div>
                  </div>
                ) : (
                  <p className="py-4 text-center text-sm text-muted-foreground">
                    No new notifications
                  </p>
                )}
              </div>
            </DashboardGlassCard>
          </div>
        </div>

        <DashboardGlassCard className="overflow-hidden">
          <div className="flex flex-col gap-3 border-b border-border p-4 sm:flex-row sm:items-center sm:justify-between">
            <h2 className="flex items-center text-lg font-semibold">
              <Wallet className="mr-2 h-5 w-5 text-primary" aria-hidden="true" />
              Recent Transactions
            </h2>
            <Link
              href="/dashboard/escrow"
              className="flex items-center gap-1 text-sm font-medium text-primary transition-colors hover:text-primary/80"
            >
              View All
              <ChevronRight className="h-4 w-4" aria-hidden="true" />
            </Link>
          </div>
          <div className="p-4">
            <EscrowTable escrows={escrows} />
          </div>
        </DashboardGlassCard>
      </div>
    </div>
  );
}

function SectionTitle({
  icon: Icon,
  title,
  badge,
}: {
  icon: LucideIcon;
  title: string;
  badge?: number;
}) {
  return (
    <div className="border-b border-border p-4">
      <h2 className="flex items-center text-lg font-semibold">
        <Icon className="mr-2 h-5 w-5 text-primary" aria-hidden="true" />
        {title}
        {badge !== undefined && (
          <span className="ml-2 rounded-full bg-destructive/10 px-2 py-0.5 text-xs font-medium text-destructive">
            {badge}
          </span>
        )}
      </h2>
    </div>
  );
}
