"use client";

import Link from "next/link";
import {
  ArrowLeft,
  Bell,
  BellRing,
  CheckCircle2,
  CircleCheckBig,
  CircleDollarSign,
  ClipboardList,
  Menu,
  TrendingUp,
  type LucideIcon,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  DropdownMenuSeparator,
} from "@/components/ui/dropdown-menu";
import { Skeleton } from "@/components/ui/skeleton";
import { useAuthUser } from "@/components/auth/hooks/auth.hook";
import { DashboardGlassCard } from "./ui/DashboardGlassCard";
import {
  NOTIFICATIONS_PATH,
  type NotificationData,
} from "./RoleEscrowDashboard";

export interface EscrowDashboardStats {
  total: number;
  active: number;
  completed: number;
  totalValue: number;
}

interface DashboardHeaderProps {
  userRole: "guest" | "hotel" | "admin";
  notifications: NotificationData[];
  onMenuClick?: () => void;
  showAnalytics?: boolean;
  onToggleAnalytics?: () => void;
  stats?: EscrowDashboardStats | null;
  isLoadingStats?: boolean;
  statsError?: string | null;
  onRetryStats?: () => void;
}

const roleLabels = {
  guest: "Guest",
  hotel: "Hotel Manager",
  admin: "Administrator",
};

interface StatTile {
  label: string;
  value: string;
  icon: LucideIcon;
  valueClass: string;
  iconClass: string;
}

export function DashboardHeader({
  userRole,
  notifications = [],
  onMenuClick,
  showAnalytics = false,
  onToggleAnalytics,
  stats = null,
  isLoadingStats = false,
  statsError = null,
  onRetryStats,
}: DashboardHeaderProps) {
  const { user } = useAuthUser();
  const unreadCount = notifications.filter((n) => !n.read).length;
  const statsPending = isLoadingStats && !stats;

  const tiles: StatTile[] = [
    {
      label: "Total Escrows",
      value: String(stats?.total ?? 0),
      icon: ClipboardList,
      valueClass: "text-foreground",
      iconClass: "bg-primary/10 text-primary",
    },
    {
      label: "Active",
      value: String(stats?.active ?? 0),
      icon: CheckCircle2,
      valueClass: "text-green-700 dark:text-green-400",
      iconClass: "bg-green-50 text-green-700 dark:bg-green-900/30 dark:text-green-400",
    },
    {
      label: "Completed",
      value: String(stats?.completed ?? 0),
      icon: CircleCheckBig,
      valueClass: "text-purple-700 dark:text-purple-400",
      iconClass: "bg-purple-50 text-purple-700 dark:bg-purple-900/30 dark:text-purple-400",
    },
    {
      label: "Total Value",
      value: `$${(stats?.totalValue ?? 0).toLocaleString("en-US")}`,
      icon: CircleDollarSign,
      valueClass: "text-foreground",
      iconClass: "bg-amber-50 text-amber-700 dark:bg-amber-900/30 dark:text-amber-400",
    },
  ];

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex min-w-0 items-center gap-4">
          {onMenuClick && (
            <Button
              variant="ghost"
              size="icon"
              className="md:hidden"
              onClick={onMenuClick}
              aria-label="Toggle navigation menu"
            >
              <Menu className="h-5 w-5" />
            </Button>
          )}
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-3">
              <Button asChild variant="outline">
                <Link href="/rent">
                  <ArrowLeft aria-hidden="true" />
                  Back to rentals
                </Link>
              </Button>
              <h1 className="text-xl font-bold tracking-tight sm:text-2xl">
                Escrow Dashboard
              </h1>
              {onToggleAnalytics && (
                <Button
                  variant={showAnalytics ? "default" : "outline"}
                  size="sm"
                  onClick={onToggleAnalytics}
                  className="min-h-11 gap-2"
                  aria-pressed={showAnalytics}
                >
                  <TrendingUp className="h-4 w-4" aria-hidden="true" />
                  <span>Analytics</span>
                </Button>
              )}
            </div>
            <p className="mt-1 hidden text-sm text-muted-foreground sm:block">
              Welcome back! You&rsquo;re logged in as {roleLabels[userRole]}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-4">
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="ghost" size="icon" className="relative" aria-label="Notifications">
                {unreadCount > 0 ? (
                  <>
                    <BellRing className="h-5 w-5" />
                    <span className="absolute -right-1 -top-1 flex h-5 w-5 items-center justify-center rounded-full bg-destructive text-xs text-destructive-foreground">
                      {unreadCount > 9 ? "9+" : unreadCount}
                    </span>
                  </>
                ) : (
                  <Bell className="h-5 w-5" />
                )}
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent
              align="end"
              className="max-h-[min(400px,70dvh)] w-80 max-w-[calc(100vw-2rem)] overflow-y-auto"
            >
              <div className="px-2 py-1.5 text-sm font-semibold">Notifications</div>
              <DropdownMenuSeparator />

              {notifications.length === 0 ? (
                <div className="px-2 py-4 text-center text-sm text-muted-foreground">
                  No new notifications
                </div>
              ) : (
                notifications.map((notification) => (
                  <div key={notification.id}>
                    <DropdownMenuItem asChild>
                      <Link
                        href={NOTIFICATIONS_PATH}
                        className="relative w-full cursor-pointer flex-col items-start hover:bg-muted/50"
                      >
                        <div className="flex w-full justify-between gap-2">
                          <span className="font-medium">
                            {notification.type === "milestone"
                              ? "Milestone Update"
                              : notification.type === "payment"
                                ? "Payment Update"
                                : "Alert"}
                          </span>
                          <span className="text-xs text-muted-foreground">
                            {new Date(notification.timestamp).toLocaleTimeString([], {
                              hour: "2-digit",
                              minute: "2-digit",
                            })}
                          </span>
                        </div>
                        <p className="text-sm text-muted-foreground">{notification.message}</p>
                        {!notification.read && (
                          <span className="absolute right-2 top-2 h-2 w-2 rounded-full bg-info">
                            <span className="sr-only">Unread</span>
                          </span>
                        )}
                      </Link>
                    </DropdownMenuItem>
                    <DropdownMenuSeparator />
                  </div>
                ))
              )}

              <DropdownMenuItem asChild>
                <Link
                  href={NOTIFICATIONS_PATH}
                  className="w-full cursor-pointer justify-center text-center text-sm font-medium hover:bg-muted/50"
                >
                  View all notifications
                </Link>
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>

          <div className="hidden items-center gap-2 md:flex">
            <div className="flex h-8 w-8 items-center justify-center rounded-full bg-primary/10 font-medium text-primary">
              {userRole.charAt(0).toUpperCase()}
            </div>
            <div className="text-sm">
              <div className="font-medium">{roleLabels[userRole]}</div>
              {user?.email && (
                <div className="text-xs text-muted-foreground">{user.email}</div>
              )}
            </div>
          </div>
        </div>
      </header>

      {statsError ? (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-[20px] border border-destructive/30 bg-destructive/5 p-4 text-sm text-destructive"
        >
          <span>We couldn&apos;t load the escrow overview statistics.</span>
          {onRetryStats && (
            <Button variant="outline" size="sm" onClick={onRetryStats}>
              Try again
            </Button>
          )}
        </div>
      ) : (
        <div
          className="grid grid-cols-1 gap-4 sm:grid-cols-2 2xl:grid-cols-4"
          aria-busy={statsPending}
        >
          {tiles.map((tile, index) => (
            <DashboardGlassCard key={tile.label} className="p-4" revealDelay={index * 0.04}>
              <div className="flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-sm font-medium text-muted-foreground">{tile.label}</p>
                  {statsPending ? (
                    <Skeleton className="mt-2 h-8 w-20" />
                  ) : (
                    <p className={`mt-1 break-words text-2xl font-bold ${tile.valueClass}`}>
                      {tile.value}
                    </p>
                  )}
                </div>
                <div className={`shrink-0 rounded-lg p-3 ${tile.iconClass}`}>
                  <tile.icon className="h-6 w-6" aria-hidden="true" />
                </div>
              </div>
            </DashboardGlassCard>
          ))}
        </div>
      )}
    </div>
  );
}
