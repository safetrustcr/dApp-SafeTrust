"use client";

import { forwardRef, type HTMLAttributes } from "react";
import { cn } from "@/lib/utils";
import { DashboardReveal } from "./DashboardReveal";

/**
 * The frontend-SafeTrust dashboard surface. The frosted look comes from
 * `.dashboard-glass-card` (backdrop-filter + theme tokens), which falls back
 * to a solid card where blur or transparency is unavailable or reduced.
 */
export const DashboardGlassCard = forwardRef<
  HTMLDivElement,
  HTMLAttributes<HTMLDivElement> & { revealDelay?: number }
>(({ children, className, revealDelay = 0, ...props }, ref) => (
  <DashboardReveal delay={revealDelay} className="flex min-w-0 flex-col">
    <div {...props} ref={ref} className={cn("dashboard-glass-card", className)}>
      <div className="dashboard-glass-content">{children}</div>
    </div>
  </DashboardReveal>
));
DashboardGlassCard.displayName = "DashboardGlassCard";
