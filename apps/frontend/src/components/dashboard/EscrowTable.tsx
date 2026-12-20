import Link from 'next/link';
import { format } from 'date-fns';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { type Column, ResponsiveTable } from '@/components/ui/responsive-table';
import type { EscrowData } from './RoleEscrowDashboard';

interface EscrowTableProps {
  escrows: EscrowData[];
}

const statusBadgeVariant = {
  pending: 'outline',
  funded: 'default',
  check_in_approved: 'secondary',
  check_out_approved: 'secondary',
  completed: 'default',
  cancelled: 'destructive',
} as const;

const statusText = {
  pending: 'Pending',
  funded: 'Funded',
  check_in_approved: 'Check-in Approved',
  check_out_approved: 'Check-out Approved',
  completed: 'Completed',
  cancelled: 'Cancelled',
} as const;

/** The escrow detail page is keyed by apartment and escrow; without the apartment, list escrows. */
export const escrowDetailHref = (escrow: EscrowData) =>
  escrow.metadata?.apartmentId
    ? `/escrow/${encodeURIComponent(escrow.metadata.apartmentId)}/escrow/${encodeURIComponent(escrow.id)}`
    : '/dashboard/escrow';

const formatCurrency = (amount: number, currency: string) =>
  new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: currency === 'XLM' || currency === 'USDC' ? 'USD' : currency,
    minimumFractionDigits: 2,
    maximumFractionDigits: 6,
  }).format(amount);

const formatDate = (dateString?: string) => {
  if (!dateString) return 'N/A';
  const date = new Date(dateString);
  return Number.isNaN(date.getTime()) ? 'N/A' : format(date, 'MMM d, yyyy');
};

const shortMarker = (marker: string) =>
  marker.length > 12 ? `${marker.slice(0, 6)}...${marker.slice(-4)}` : marker;

const columns: Column<EscrowData>[] = [
  {
    key: 'hotel',
    header: 'Hotel',
    primary: true,
    cell: (escrow) => (
      <div className="text-foreground">
        <div className="font-medium">{escrow.metadata?.hotelName || 'N/A'}</div>
        {escrow.marker && (
          <div className="font-mono text-xs font-normal text-muted-foreground">
            {shortMarker(escrow.marker)}
          </div>
        )}
      </div>
    ),
  },
  {
    key: 'status',
    header: 'Status',
    cell: (escrow) => (
      <Badge variant={statusBadgeVariant[escrow.status] || 'outline'} className="whitespace-nowrap">
        {statusText[escrow.status] || escrow.status}
      </Badge>
    ),
  },
  {
    key: 'amount',
    header: 'Amount',
    className: 'text-foreground',
    cell: (escrow) => formatCurrency(escrow.amount, escrow.asset.code),
  },
  {
    key: 'checkIn',
    header: 'Check-in',
    className: 'text-foreground',
    cell: (escrow) => formatDate(escrow.metadata?.checkInDate),
  },
  {
    key: 'checkOut',
    header: 'Check-out',
    className: 'text-foreground',
    cell: (escrow) => formatDate(escrow.metadata?.checkOutDate),
  },
  {
    key: 'bookingId',
    header: 'Booking ID',
    hideOnMobile: true,
    className: 'max-w-[12rem] truncate font-mono text-sm text-muted-foreground',
    cell: (escrow) => escrow.metadata?.bookingId || 'N/A',
  },
];

export function EscrowTable({ escrows }: EscrowTableProps) {
  return (
    <div className="dashboard-table-surface rounded-md border border-border">
      <ResponsiveTable
        columns={columns}
        rows={escrows}
        getRowKey={(escrow) => escrow.id}
        rowActions={(escrow) => (
          <Button asChild variant="outline" size="sm" className="shrink-0">
            <Link
              href={escrowDetailHref(escrow)}
              aria-label={`View escrow ${escrow.metadata?.bookingId || escrow.id}`}
            >
              View
            </Link>
          </Button>
        )}
        emptyMessage="No escrows found."
      />
    </div>
  );
}
