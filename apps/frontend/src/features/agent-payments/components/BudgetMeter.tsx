import { cn } from "@/lib/utils";
import { totalUsdc, usdcToUnits, usagePercentage } from "../model/amount";
import { formatUsdc } from "../model/format";

export interface BudgetMeterProps {
  spent: string;
  limit: string;
  className?: string;
}

/**
 * How far the assistant is into its session budget. The bar is clamped to
 * 100%, and an overspent budget says so in words instead of overflowing.
 */
export function BudgetMeter({ spent, limit, className }: BudgetMeterProps) {
  const total = totalUsdc([spent]);
  const spentUnits = usdcToUnits(spent);
  const limitUnits = usdcToUnits(limit);
  const percentage = usagePercentage(spent, limit);
  const overBudget = limitUnits > 0n && spentUnits > limitUnits;

  return (
    <div className={className}>
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <p className="text-sm text-muted-foreground">
          Spent{" "}
          <span className="font-semibold text-foreground">
            {formatUsdc(total)}
          </span>{" "}
          of {formatUsdc(limit)}
        </p>
        <p
          className={cn(
            "text-xs",
            overBudget ? "text-destructive" : "text-muted-foreground",
          )}
        >
          {overBudget
            ? `${percentage}% used, over budget`
            : `${percentage}% used`}
        </p>
      </div>
      <div
        role="progressbar"
        aria-valuenow={percentage}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-label="Session budget used"
        className="mt-2 h-2 overflow-hidden rounded-full bg-muted"
      >
        <div
          className={cn(
            "h-full rounded-full transition-[width]",
            overBudget ? "bg-destructive" : "bg-primary",
          )}
          style={{ width: `${percentage}%` }}
        />
      </div>
    </div>
  );
}
