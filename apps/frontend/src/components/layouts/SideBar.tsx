"use client";

import { forwardRef, type ComponentPropsWithoutRef } from "react";
import { cn } from "@/lib/utils";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { LogoutButton } from "@/components/auth/LogoutButton";
import { UnreadBadge } from "@/components/messages/UnreadBadge";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { useSessionView } from "@/lib/session/use-session-view";
import { useAuthUser } from "@/components/auth/hooks/auth.hook";
import { getNavItemsForRole, isActive } from "./nav-items";
import { navIconClass, navItemClass } from "./nav-item-styles";

interface SideBarProps {
  className?: string;
  notificationCount?: number;
  isOpen?: boolean;
  onClose?: () => void;
  variant?: "drawer" | "permanent";
}

/**
 * The link text already names it, so drop the tooltip's description: otherwise
 * the label is announced twice. Radix merges aria-describedby and ignores an
 * undefined override, so the link itself has to discard it.
 */
const NavLink = forwardRef<HTMLAnchorElement, ComponentPropsWithoutRef<typeof Link>>(
  function NavLink({ "aria-describedby": _describedBy, ...props }, ref) {
    return <Link ref={ref} {...props} />;
  },
);

export function SideBar({
  className,
  notificationCount = 0,
  isOpen,
  onClose,
  variant = "permanent",
}: SideBarProps) {
  const pathname = usePathname();
  const { activeRole } = useSessionView();
  const { user } = useAuthUser();

  const navItems = getNavItemsForRole(activeRole);

  return (
    <div
      className={cn(
        "fixed top-16 z-40 flex h-[calc(100vh-4rem)] flex-col border-r border-border motion-safe:transition-transform motion-safe:duration-300",
        variant === "drawer"
          ? cn(
              // The drawer overlays content, so it stays opaque.
              "left-0 w-64 transform bg-background md:hidden",
              isOpen ? "translate-x-0" : "-translate-x-full",
            )
          : cn(
              "left-0 hidden md:flex md:w-16 lg:w-48",
              "bg-background/80 backdrop-blur-md supports-[not(backdrop-filter:blur(0))]:bg-background dark:bg-background/90",
            ),
        className,
      )}
    >
      <div className="flex flex-1 flex-col overflow-y-auto scrollbar-soft">
        <TooltipProvider delayDuration={0}>
          <nav aria-label="Dashboard" className="flex flex-1 flex-col gap-1 p-2">
            {navItems.map((item) => {
              const Icon = item.icon;
              const active = isActive(pathname, item, navItems);
              return (
                <Tooltip key={item.href}>
                  <TooltipTrigger asChild>
                    <NavLink
                      href={item.href}
                      onClick={onClose}
                      aria-current={active ? "page" : undefined}
                      className={navItemClass(active)}
                    >
                      <Icon className={navIconClass(active)} aria-hidden="true" />
                      {/* On the icon-only md rail the label stays readable to screen readers. */}
                      <span className="md:sr-only lg:not-sr-only">{item.label}</span>
                      {item.badge === "messages" && user?.uid && (
                        <UnreadBadge userId={user.uid} />
                      )}
                      {item.badge === "notifications" && notificationCount > 0 && (
                        <span
                          className={cn(
                            "ml-auto flex min-w-[18px] shrink-0 items-center justify-center rounded-full bg-info px-1.5 text-xs font-bold text-info-foreground",
                            // The 64px md rail has no room beside the icon: pin a small badge to its corner.
                            "md:absolute md:right-0.5 md:top-0.5 md:ml-0 md:h-4 md:min-w-4 md:px-1 md:text-[10px] md:leading-none",
                            "lg:static lg:ml-auto lg:h-auto lg:min-w-[18px] lg:px-1.5 lg:text-xs lg:leading-normal",
                          )}
                        >
                          <span aria-hidden="true">{notificationCount}</span>
                          <span className="sr-only">
                            {notificationCount} unread notifications
                          </span>
                        </span>
                      )}
                    </NavLink>
                  </TooltipTrigger>
                  {/* Portalled, or the scrolling rail would clip it. Only the icon-only md rail needs it. */}
                  <TooltipContent
                    side="right"
                    className="hidden whitespace-nowrap bg-popover px-2 py-1 text-popover-foreground shadow-md md:block lg:hidden"
                  >
                    {item.label}
                  </TooltipContent>
                </Tooltip>
              );
            })}
          </nav>
        </TooltipProvider>
      </div>

      <div className="mt-auto w-full px-2 pb-4 pt-4 lg:px-4">
        <LogoutButton />
      </div>
    </div>
  );
}

export default SideBar;
