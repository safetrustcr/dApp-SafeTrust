import Link from "next/link";
import { ExternalLink } from "lucide-react";
import { ResponsiveTable, type Column } from "@/components/ui/responsive-table";
import { cn } from "@/lib/utils";
import { totalUsdc } from "../model/amount";
import { formatUsdc, stellarExpertTxUrl } from "../model/format";
import type { AgentPayment, AgentWallet, PaymentKind, PaymentStatus } from "../model/types";

const MONTHS = [
  "Jan", "Feb", "Mar", "Apr", "May", "Jun",
  "Jul", "Aug", "Sep", "Oct", "Nov", "Dec",
];

const KIND_LABEL: Record<PaymentKind, string> = {
  property_check: "Property check",
  hold: "Deposit hold",
  booking_fee: "Booking fee",
  service: "Service",
};

const STATUS_STYLES: Record<PaymentStatus, string> = {
  settled: "bg-emerald-500/10 text-emerald-700 dark:text-emerald-400",
  pending: "bg-amber-500/10 text-amber-700 dark:text-amber-400",
  released: "bg-sky-500/10 text-sky-700 dark:text-sky-400",
  failed: "bg-destructive/10 text-destructive",
};

/** "Dec 12, 09:42" in UTC, independent of the runtime locale and timezone. */
export function formatTimestamp(isoTimestamp: string): string {
  const date = new Date(isoTimestamp);
  if (Number.isNaN(date.getTime())) return isoTimestamp;
  const hours = String(date.getUTCHours()).padStart(2, "0");
  const minutes = String(date.getUTCMinutes()).padStart(2, "0");
  return `${MONTHS[date.getUTCMonth()]} ${date.getUTCDate()}, ${hours}:${minutes}`;
}

export function StatusPill({ status }: { status: PaymentStatus }) {
  return (
    <span
      className={cn(
        "inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium",
        STATUS_STYLES[status],
      )}
    >
      {status}
    </span>
  );
}

export interface PaidCallsTableProps {
  payments: AgentPayment[];
  wallet: AgentWallet;
  className?: string;
}

export function PaidCallsTable({ payments, wallet, className }: PaidCallsTableProps) {
  const columns: Column<AgentPayment>[] = [
    {
      key: "time",
      header: "Time",
      primary: true,
      cell: (payment) => formatTimestamp(payment.createdAt),
    },
    {
      key: "property",
      header: "Property",
      cell: (payment) => payment.apartmentName ?? "—",
    },
    {
      key: "type",
      header: "Type",
      cell: (payment) => KIND_LABEL[payment.kind],
    },
    {
      key: "amount",
      header: "Amount",
      className: "text-right font-medium text-foreground",
      cell: (payment) => formatUsdc(payment.amount),
    },
    {
      key: "status",
      header: "Status",
      cell: (payment) => <StatusPill status={payment.status} />,
    },
    {
      key: "transaction",
      header: "Transaction",
      cell: (payment) =>
        payment.txHash ? (
          <Link
            href={stellarExpertTxUrl(payment.txHash, wallet.network)}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1 text-xs font-medium text-primary underline-offset-4 hover:underline"
          >
            View
            <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
        ) : (
          <span className="text-muted-foreground">—</span>
        ),
    },
  ];

  const total = totalUsdc(
    payments.map((payment) => payment.amount),
    (_amount, index) => payments[index]?.status === "failed",
  );

  return (
    <div className={className}>
      <ResponsiveTable
        rows={payments}
        columns={columns}
        getRowKey={(payment) => payment.id}
        emptyMessage="No payments yet."
      />
      <p className="mt-3 text-right text-xs text-muted-foreground">
        Total paid: {formatUsdc(total)} (failed payments excluded)
      </p>
    </div>
  );
}
