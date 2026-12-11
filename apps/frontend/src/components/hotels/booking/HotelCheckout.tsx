"use client";

import { useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { CalendarClock, Loader2 } from "lucide-react";
import { useGlobalAuthenticationStore } from "@/core/store/data";
import { createReservation } from "@/lib/api/hotels";
import { nightsBetween, plural, stayError } from "@/lib/hotel-stay";
import { routes } from "@/lib/routes";
import { useSessionView } from "@/lib/session/use-session-view";
import { formatPrice } from "@/components/rent/format-price";
import {
  BookingLoading,
  BookingProcess,
  BookingUnavailable,
  HotelAddress,
  HotelPhotos,
  primaryAction,
} from "./BookingParts";
import { usePublicHotel } from "./use-public-hotel";

type Reservation = Awaited<ReturnType<typeof createReservation>>;

/** Reviews the stay and reserves the room; payment continues in escrow. */
export function HotelCheckout({ hotelId }: { hotelId: string }) {
  const searchParams = useSearchParams();
  const roomId = searchParams.get("roomId") ?? "";
  const checkIn = searchParams.get("checkIn") ?? "";
  const checkOut = searchParams.get("checkOut") ?? "";
  const guests = Math.max(1, Math.floor(Number(searchParams.get("guests"))) || 1);

  const { hotel, loading, error } = usePublicHotel(hotelId);
  const { status } = useSessionView();
  const walletAddress = useGlobalAuthenticationStore((state) => state.address);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState("");
  const [reservation, setReservation] = useState<Reservation | null>(null);

  if (loading) return <BookingLoading label="Loading reservation…" />;

  const room = hotel?.rooms?.find((item) => item.id === roomId);
  const nights = nightsBetween(checkIn, checkOut);
  if (error || !hotel) {
    return <BookingUnavailable title="This booking is unavailable" message={error || "Refresh the page and try again."} />;
  }
  if (!room || !room.available || nights === 0 || stayError(checkIn, checkOut) || guests > room.capacity) {
    return (
      <BookingUnavailable
        title="This booking is unavailable"
        message="That room or those dates can't be booked. Go back and choose again."
      />
    );
  }

  const reserve = async () => {
    if (!walletAddress) return;
    setSubmitError("");
    setSubmitting(true);
    try {
      setReservation(await createReservation({ roomId: room.id, checkIn, checkOut, guests, walletAddress }));
    } catch (failure) {
      setSubmitError(failure instanceof Error ? failure.message : "Unable to create the reservation.");
    } finally {
      setSubmitting(false);
    }
  };

  const summary = [
    ["Room", room.number],
    ["Check-in", checkIn],
    ["Check-out", checkOut],
    ["Guests", String(guests)],
    ["Price", `${formatPrice(room.price)} × ${plural(nights, "night")}`],
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center gap-4">
        <h1 className="text-2xl font-bold">
          {reservation ? `Reservation ${reservation.reservationId.slice(0, 8).toUpperCase()}` : "Review your booking"}
        </h1>
        {reservation && (
          <span className="rounded-lg bg-red-200 px-3 py-1 text-sm font-semibold text-red-900 dark:bg-red-900 dark:text-red-100">
            Pending
          </span>
        )}
      </div>

      <div className="grid items-start gap-8 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <article className="min-w-0 space-y-6 rounded-xl border border-border bg-card p-5 text-card-foreground sm:p-6">
          <h2 className="border-b border-border pb-4 text-xl font-bold">{hotel.name}</h2>
          <HotelPhotos images={room.images.length ? room.images : hotel.images} name={hotel.name} />
          <HotelAddress address={hotel.address} city={hotel.city} />
          <dl className="space-y-2 border-t border-border pt-5 text-sm">
            {summary.map(([label, value]) => (
              <div key={label} className="flex justify-between gap-4">
                <dt className="text-muted-foreground">{label}</dt>
                <dd className="text-right font-medium">{value}</dd>
              </div>
            ))}
            <div className="flex justify-between gap-4 border-t border-border pt-3 text-base">
              <dt className="font-semibold">Total</dt>
              <dd className="font-bold">{formatPrice(reservation?.total ?? room.price * nights)}</dd>
            </div>
          </dl>
        </article>

        <aside className="space-y-8">
          <section aria-label="Payment" className="space-y-4 rounded-xl border border-border bg-card p-5 text-card-foreground">
            {reservation ? (
              <div role="status" className="space-y-4">
                <p className="font-semibold">Room reserved</p>
                <p className="flex items-center gap-2 text-sm text-muted-foreground">
                  <CalendarClock aria-hidden="true" className="h-4 w-4 shrink-0" />
                  Held until {new Date(reservation.holdExpiresAt).toLocaleString()}
                </p>
                <Link href={routes.hotelEscrow(reservation.reservationId)} className={primaryAction}>
                  Continue to secure escrow
                </Link>
              </div>
            ) : status === "unauthenticated" ? (
              <>
                <p className="text-sm text-muted-foreground">Sign in to reserve this room.</p>
                <Link
                  href={routes.login(routes.hotelCheckout(hotelId, new URLSearchParams(searchParams.toString())))}
                  className={primaryAction}
                >
                  Sign in to continue
                </Link>
              </>
            ) : (
              <>
                {status === "authenticated" && !walletAddress && (
                  <p className="text-sm text-muted-foreground">Connect your Stellar wallet to reserve this room.</p>
                )}
                {submitError && <p role="alert" className="text-sm text-destructive">{submitError}</p>}
                <button
                  type="button"
                  disabled={submitting || status !== "authenticated" || !walletAddress}
                  onClick={reserve}
                  className={primaryAction}
                >
                  {submitting && <Loader2 aria-hidden="true" className="h-4 w-4 animate-spin" />}
                  {submitting ? "Reserving…" : "Confirm reservation"}
                </button>
                <p className="text-xs text-muted-foreground">
                  Nothing is charged yet. You pay into a Stellar escrow in the next step.
                </p>
              </>
            )}
          </section>
          <BookingProcess current={reservation ? 1 : 0} />
        </aside>
      </div>
    </div>
  );
}
