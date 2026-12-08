import Link from "next/link";
import type { PublicRentalProperty } from "@safetrust/types";
import { Image } from "@/components/ui/image";
import { routes } from "@/lib/routes";
import { formatPrice } from "./format-price";

const normalize = (value: string) =>
  value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLocaleLowerCase();

/** A stay in the /rent grid: the whole card opens it, Book starts the escrow. */
export function ListingCard({
  property,
  location,
}: {
  property: PublicRentalProperty;
  /** The province it was matched to, when the city is missing. */
  location?: string;
}) {
  const area = property.city || location;
  // Addresses often name the city already ("Avenida Central, San José").
  const place =
    area && !normalize(property.address).includes(normalize(area))
      ? [property.address, area].filter(Boolean).join(", ")
      : property.address;
  // A hotel booking needs a room and dates first, which create the
  // reservation its escrow is keyed by; an apartment goes straight to escrow.
  const bookHref =
    property.kind === "hotel"
      ? routes.hotelDetails(property.id)
      : routes.bookApartment(property.id);

  return (
    <article className="group relative flex h-full min-w-0 flex-col overflow-hidden rounded-[16px] border border-border bg-card text-card-foreground transition-shadow focus-within:ring-2 focus-within:ring-ring hover:shadow-[0_12px_30px_rgba(0,0,0,0.08)] motion-safe:transition-transform motion-safe:hover:-translate-y-0.5">
      <div className="relative aspect-[16/10] bg-muted">
        {property.images[0] ? (
          <Image
            src={property.images[0]}
            alt={property.name}
            fill
            sizes="(max-width: 639px) 100vw, (max-width: 1279px) 50vw, 33vw"
            className="object-cover"
          />
        ) : (
          <div className="grid h-full place-items-center text-sm text-muted-foreground">
            No photo available
          </div>
        )}
        <span className="absolute left-3 top-3 rounded-full bg-background/90 px-3 py-1 text-xs font-medium capitalize text-foreground">
          {property.kind}
        </span>
      </div>

      <div className="flex flex-1 flex-col p-4">
        <p className="flex flex-wrap items-baseline gap-x-1 text-foreground">
          {property.price === null ? (
            <span className="text-base font-semibold text-muted-foreground">
              Rate unavailable
            </span>
          ) : (
            <>
              <span className="text-xl font-semibold">
                {formatPrice(property.price)}
              </span>
              <span className="text-sm text-muted-foreground">
                / {property.kind === "hotel" ? "night" : "month"}
              </span>
            </>
          )}
        </p>
        <h3 className="mt-1 text-sm font-semibold">
          <Link
            href={routes.listing({ kind: property.kind, id: property.id })}
            aria-label={`View ${property.name}`}
            className="after:absolute after:inset-0 focus-visible:outline-none"
          >
            {property.name}
          </Link>
        </h3>
        <p className="mt-1 line-clamp-1 text-xs text-muted-foreground">
          {place || "Location not provided"}
        </p>

        {/* mt-auto keeps the action aligned across a row of cards. */}
        <div className="relative z-10 mt-auto pt-4">
          <Link
            href={bookHref}
            aria-label={`Book ${property.name}`}
            className="inline-flex min-h-10 w-full items-center justify-center rounded-md bg-primary px-4 text-sm font-semibold text-primary-foreground hover:bg-primary/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
          >
            Book
          </Link>
        </div>
      </div>
    </article>
  );
}
