import type { ReactNode } from "react";
import Link from "next/link";
import { CalendarCheck, HandCoins, KeyRound, Loader2, LockKeyhole, MapPin } from "lucide-react";
import { Header } from "@/components/layouts/Header";
import { Image } from "@/components/ui/image";
import { routes } from "@/lib/routes";
import { cn } from "@/lib/utils";

export const primaryAction =
  "inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-md bg-primary px-5 text-sm font-semibold text-primary-foreground hover:bg-primary/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background disabled:pointer-events-none disabled:opacity-50";

/** The public page frame: no dashboard sidebar. Header adds its own spacer. */
export function BookingPage({ children }: { children: ReactNode }) {
  return (
    <>
      <Header />
      <main className="min-h-screen bg-muted/40 text-foreground">
        <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6">{children}</div>
      </main>
    </>
  );
}

export function BookingLoading({ label }: { label: string }) {
  return (
    <div role="status" aria-label={label} className="flex min-h-64 items-center justify-center text-sm text-muted-foreground">
      <Loader2 aria-hidden="true" className="mr-2 h-5 w-5 animate-spin" />
      {label}
    </div>
  );
}

export function BookingUnavailable({ title, message }: { title: string; message: string }) {
  return (
    <div role="alert" className="mx-auto max-w-2xl rounded-2xl border border-destructive/30 bg-card p-8 text-center">
      <h1 className="text-xl font-semibold">{title}</h1>
      <p className="mt-2 text-sm text-muted-foreground">{message}</p>
      <Link
        href={routes.rent(new URLSearchParams({ kind: "hotel" }))}
        className="mt-4 inline-block font-semibold text-primary underline dark:text-orange-300"
      >
        Back to hotels
      </Link>
    </div>
  );
}

/** Up to four photos; an honest placeholder when there are none. */
export function HotelPhotos({ images, name }: { images: string[]; name: string }) {
  const shown = images.slice(0, 4);
  if (shown.length === 0) {
    return (
      <div className="grid aspect-[16/7] place-items-center rounded-xl bg-muted text-sm text-muted-foreground">
        No photos available
      </div>
    );
  }
  return (
    <ul className={cn("grid gap-3", shown.length > 1 && "grid-cols-2", shown.length > 2 && "lg:grid-cols-4")}>
      {shown.map((src, index) => (
        <li
          key={src}
          className={cn(
            "relative overflow-hidden rounded-xl bg-muted",
            shown.length === 1 ? "aspect-[16/7]" : "aspect-[4/3]",
          )}
        >
          <Image
            src={src}
            alt={`${name} photo ${index + 1}`}
            fill
            sizes="(max-width: 1024px) 100vw, 60vw"
            priority={index === 0}
            className="object-cover"
          />
        </li>
      ))}
    </ul>
  );
}

export function IconRow({ icon, children }: { icon: ReactNode; children: ReactNode }) {
  return (
    <p className="flex items-center gap-2 text-sm text-muted-foreground">
      <span
        aria-hidden="true"
        className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-orange-200 text-orange-700 dark:bg-orange-950 dark:text-orange-300 [&_svg]:h-4 [&_svg]:w-4"
      >
        {icon}
      </span>
      {children}
    </p>
  );
}

export function HotelAddress({ address, city }: { address: string; city: string }) {
  return (
    <IconRow icon={<MapPin />}>
      {[address, city].filter(Boolean).join(", ") || "Location not provided"}
    </IconRow>
  );
}

const STEPS = [
  { icon: CalendarCheck, text: "Choose a room and dates. The room is held for 30 minutes." },
  { icon: LockKeyhole, text: "Pay into a Stellar escrow. Neither side can take it alone." },
  { icon: KeyRound, text: "Enjoy your stay." },
  { icon: HandCoins, text: "After check-out, the payment is released to the hotel." },
];

/** How a booking proceeds; `current` is the zero-based active step. */
export function BookingProcess({ current }: { current: number }) {
  return (
    <section aria-labelledby="booking-process">
      <h2 id="booking-process" className="text-lg font-bold">Process</h2>
      <ol className="mt-4">
        {STEPS.map(({ icon: Icon, text }, index) => (
          <li
            key={text}
            aria-current={index === current ? "step" : undefined}
            className="relative flex gap-3 pb-7 last:pb-0"
          >
            {index < STEPS.length - 1 && (
              <span aria-hidden="true" className="absolute left-4 top-8 h-full w-px bg-border" />
            )}
            <span
              aria-hidden="true"
              className={cn(
                "relative grid h-8 w-8 shrink-0 place-items-center rounded-full",
                index <= current
                  ? "bg-emerald-400 text-emerald-950"
                  : "bg-muted text-muted-foreground",
              )}
            >
              <Icon className="h-4 w-4" />
            </span>
            <span className="pt-1.5 text-sm text-muted-foreground">{text}</span>
          </li>
        ))}
      </ol>
    </section>
  );
}
