import type { LucideIcon } from "lucide-react";
import {
  Bell,
  Bot,
  Building2,
  Heart,
  Home,
  Hotel,
  LayoutDashboard,
  MessageSquare,
  PlusCircle,
  PlusSquare,
  Shield,
  Sparkles,
  User,
  Users,
} from "lucide-react";
import { routes } from "@/lib/routes";

export type NavItem = {
  href: string;
  label: string;
  icon: LucideIcon;
  /** Extra path prefixes that should also mark this item active. */
  matches?: string[];
  badge?: "notifications" | "messages";
  /**
   * Allowed roles; omitted means every signed-in role. Mirrors the middleware,
   * which stays the source of truth for access.
   */
  roles?: string[];
};

/** Roles that may open the host areas. */
const HOST_ROLES = ["host", "admin"];

/** Same order and labels as frontend-SafeTrust's sidebar, on this app's routes. */
export const ALL_NAV_ITEMS: NavItem[] = [
  { href: "/dashboard/escrow", label: "Escrows", icon: Shield },
  {
    href: "/dashboard/escrow-dashboard",
    label: "Escrow Dashboard",
    icon: LayoutDashboard,
    roles: HOST_ROLES,
  },
  {
    // The guest home: the middleware sends guests here.
    href: "/dashboard/guest",
    label: "Guest view",
    icon: Home,
    roles: ["guest", "admin"],
  },
  { href: routes.suggestions(), label: "Suggestions view", icon: Sparkles },
  { href: routes.rent(), label: "Rent", icon: Building2 },
  {
    href: "/dashboard/hotels",
    label: "Hotels",
    icon: Hotel,
    matches: ["/dashboard/hotels/"],
    roles: HOST_ROLES,
  },
  {
    href: "/dashboard/hotels/new",
    label: "New Hotel",
    icon: PlusCircle,
    roles: HOST_ROLES,
  },
  {
    href: "/dashboard/notifications",
    label: "Notifications",
    icon: Bell,
    badge: "notifications",
  },
  {
    href: "/dashboard/messages",
    label: "Messages",
    icon: MessageSquare,
    badge: "messages",
    matches: ["/dashboard/messages/"],
  },
  { href: "/dashboard/favorites", label: "Favorites", icon: Heart },
  {
    href: "/dashboard/users",
    label: "Users",
    icon: Users,
    roles: ["admin"],
  },
  {
    href: "/dashboard/apartments",
    label: "My apartments",
    icon: Building2,
    matches: ["/dashboard/apartments/"],
    roles: HOST_ROLES,
  },
  {
    href: "/dashboard/apartments/new",
    label: "New Apartment",
    icon: PlusSquare,
    roles: HOST_ROLES,
  },
  {
    href: "/dashboard/agent",
    label: "Assistant",
    icon: Bot,
    matches: ["/dashboard/agent/"],
  },
  { href: "/dashboard/profile", label: "Profile", icon: User },
];

export function getNavItemsForRole(activeRole: string | null): NavItem[] {
  const currentRole = activeRole || "guest";
  return ALL_NAV_ITEMS.filter((item) => {
    if (!item.roles) return true;
    return item.roles.includes(currentRole);
  });
}

export const isActive = (
  pathname: string,
  item: NavItem,
  items: NavItem[] = ALL_NAV_ITEMS,
) => {
  if (pathname === item.href) {
    return true;
  }
  const hasExactMatch = items.some((i) => i.href === pathname);
  if (hasExactMatch) {
    return false;
  }
  return (item.matches ?? []).some((p) => pathname.startsWith(p));
};
