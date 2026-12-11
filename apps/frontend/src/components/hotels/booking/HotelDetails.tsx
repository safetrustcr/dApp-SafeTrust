"use client";

import { useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { BedDouble, Users } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { nightsBetween, plural, stayError, todayInputValue } from "@/lib/hotel-stay";
import { routes } from "@/lib/routes";
import { cn } from "@/lib/utils";
import { formatPrice } from "@/components/rent/format-price";
import {
  BookingLoading,
  BookingProcess,
  BookingUnavailable,
  HotelAddress,
  HotelPhotos,
  IconRow,
  primaryAction,
} from "./BookingParts";
import { usePublicHotel } from "./use-public-hotel";

/** Public hotel page: pick a room, dates and guests, then check out. */
export function HotelDetails({ hotelId }: { hotelId: string }) {
  const searchParams = useSearchParams();
  const { hotel, loading, error } = usePublicHotel(hotelId);
  const [roomId, setRoomId] = useState(searchParams.get("roomId"));
  const [checkIn, setCheckIn] = useState(searchParams.get("checkIn") ?? "");
  const [checkOut, setCheckOut] = useState(searchParams.get("checkOut") ?? "");
  const [guests, setGuests] = useState(1);

  if (loading) return <BookingLoading label="Loading hotel…" />;
  if (error || !hotel) {
    return <BookingUnavailable title="This hotel is unavailable" message={error || "Refresh the page and try again."} />;
  }

  const rooms = hotel.rooms ?? [];
  const openRooms = rooms.filter((room) => room.available);
  // Never fall back to a room that can't be booked.
  const room = openRooms.find((item) => item.id === roomId) ?? openRooms[0];
  const capacity = room?.capacity ?? 1;
  const guestCount = Math.min(guests, capacity);
  const nights = nightsBetween(checkIn, checkOut);
  const dateError = stayError(checkIn, checkOut);
  const checkoutHref =
    room && nights > 0 && !dateError
      ? routes.hotelCheckout(
          hotel.id,
          new URLSearchParams({ roomId: room.id, checkIn, checkOut, guests: String(guestCount) }),
        )
      : null;
  const images = hotel.images.length ? hotel.images : (room?.images ?? []);

  return (
    <div className="grid items-start gap-8 lg:grid-cols-[minmax(0,1fr)_20rem]">
      <article className="min-w-0 space-y-6 rounded-xl border border-border bg-card p-5 text-card-foreground sm:p-6">
        <header className="flex flex-wrap items-baseline justify-between gap-2 border-b border-border pb-4">
          <h1 className="text-2xl font-bold">{hotel.name}</h1>
          <p>
            {hotel.price === null ? (
              <span className="text-muted-foreground">Rate unavailable</span>
            ) : (
              <>
                <span className="text-sm text-muted-foreground">From </span>
                <span className="text-xl font-semibold">{formatPrice(hotel.price)}</span>
                <span className="text-sm text-muted-foreground"> / night</span>
              </>
            )}
          </p>
        </header>

        <HotelPhotos images={images} name={hotel.name} />

        <div className="flex flex-wrap gap-x-6 gap-y-3">
          <HotelAddress address={hotel.address} city={hotel.city} />
          {rooms.length > 0 && (
            <>
              <IconRow icon={<BedDouble />}>{plural(rooms.length, "room")}</IconRow>
              <IconRow icon={<Users />}>
                Up to {plural(Math.max(...rooms.map((item) => item.capacity)), "guest")}
              </IconRow>
            </>
          )}
        </div>

        <section className="border-t border-border pt-5">
          <h2 className="font-bold">Property details</h2>
          <p className="mt-2 whitespace-pre-line text-sm text-muted-foreground">
            {hotel.description || "This hotel has not added a description yet."}
          </p>
        </section>

        <section className="border-t border-border pt-5">
          <h2 className="font-bold">Choose a room</h2>
          {openRooms.length === 0 && (
            <p className="mt-2 text-sm text-muted-foreground">
              {rooms.length ? "No rooms are available right now." : "This hotel has no rooms to book yet."}
            </p>
          )}
          <ul className="mt-3 grid gap-3 sm:grid-cols-2">
            {rooms.map((item) => {
              const selected = item.id === room?.id;
              return (
                <li key={item.id}>
                  <button
                    type="button"
                    disabled={!item.available}
                    aria-pressed={selected}
                    onClick={() => setRoomId(item.id)}
                    className={cn(
                      "h-full w-full rounded-xl border p-4 text-left transition-colors disabled:cursor-not-allowed disabled:opacity-50",
                      selected ? "border-primary bg-primary/10" : "border-border hover:border-primary/60",
                    )}
                  >
                    <span className="block font-semibold">Room {item.number}</span>
                    <span className="block text-sm text-muted-foreground">Up to {plural(item.capacity, "guest")}</span>
                    <span className="mt-1 block font-semibold">
                      {formatPrice(item.price)} <span className="text-xs font-normal text-muted-foreground">/ night</span>
                    </span>
                    {!item.available && <span className="mt-1 block text-xs font-semibold">Unavailable</span>}
                  </button>
                </li>
              );
            })}
          </ul>
        </section>
      </article>

      <aside className="space-y-8">
        <section aria-labelledby="your-stay" className="space-y-4 rounded-xl border border-border bg-card p-5 text-card-foreground">
          <h2 id="your-stay" className="text-lg font-bold">Your stay</h2>
          <div className="space-y-1.5">
            <Label htmlFor="stay-check-in">Check-in</Label>
            <Input id="stay-check-in" type="date" min={todayInputValue()} value={checkIn} onChange={(event) => setCheckIn(event.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="stay-check-out">Check-out</Label>
            <Input id="stay-check-out" type="date" min={checkIn || todayInputValue()} value={checkOut} onChange={(event) => setCheckOut(event.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="stay-guests">Guests</Label>
            <Input
              id="stay-guests"
              type="number"
              min={1}
              max={capacity}
              value={guestCount}
              disabled={!room}
              onChange={(event) => setGuests(Math.max(1, Math.floor(Number(event.target.value)) || 1))}
            />
          </div>
          {dateError && <p role="alert" className="text-sm text-destructive">{dateError}</p>}
          <p className="text-sm text-muted-foreground">
            {!room
              ? "No room to book."
              : nights > 0 && !dateError
                ? `Room ${room.number} · ${plural(nights, "night")} · ${formatPrice(room.price * nights)}`
                : `Room ${room.number} · choose your dates`}
          </p>
          {checkoutHref ? (
            <Link href={checkoutHref} className={primaryAction}>Book</Link>
          ) : (
            <button type="button" disabled className={primaryAction}>Book</button>
          )}
        </section>
        <BookingProcess current={0} />
      </aside>
    </div>
  );
}
