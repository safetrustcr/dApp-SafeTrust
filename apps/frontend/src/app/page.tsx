"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { Header } from "@/components/layouts/Header";
import { ListingCard } from "@/components/rent/ListingCard";
import DestinationCarousel from "@/components/home/DestinationCarousel";
import {
  HomeMotion,
  HomeMotionItem,
  HomeMotionSection,
  HomeMotionStep,
} from "@/components/home/HomeMotion";
import { HomeSkyline } from "@/components/home/HomeSkyline";
import { SupportedBy } from "@/components/home/SupportedBy";
import { HomeFooter } from "@/components/home/HomeFooter";
import { Button } from "@/components/ui/button";
import { useListings } from "@/hooks/use-listings";
import { routes } from "@/lib/routes";

/** Listings fetched for the destinations strip; the first few are featured. */
const LISTING_SAMPLE = 24;
const FEATURED = 6;

const STEPS = [
  {
    title: "Book",
    body: "Choose a stay and reserve with your deposit securely held.",
  },
  {
    title: "Deposit held in escrow",
    body: "Your deposit is locked in a Stellar escrow until check-out.",
  },
  {
    title: "Released at check-out",
    body: "Once you check out, the deposit is released to the host.",
  },
];

export default function HomePage() {
  const router = useRouter();
  const [location, setLocation] = useState("");
  const { properties, loading, error, refetch } = useListings({
    limit: LISTING_SAMPLE,
  });
  const featured = properties.slice(0, FEATURED);

  const search = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const query = new URLSearchParams();
    if (location.trim()) query.set("location", location.trim());
    router.push(routes.rent(query));
  };

  return (
    <>
      <Header />
      <HomeMotion>
        <main className="home-page flex min-h-dvh flex-col pt-16">
          <HomeMotionSection
            revealOnScroll={false}
            className="relative isolate overflow-hidden px-4 pb-16 pt-12 text-center sm:pb-20 sm:pt-14"
          >
            <div aria-hidden="true" className="home-streaks" />
            <HomeSkyline />
            <div className="home-glass home-hero-glass mx-auto max-w-5xl rounded-2xl px-6 py-10 sm:px-10 sm:py-12">
              <div className="mx-auto max-w-3xl space-y-6">
                <HomeMotionItem>
                  <h1 className="home-ink text-4xl font-extrabold tracking-tight sm:text-5xl">
                    Book stays with your deposit protected by escrow on Stellar
                  </h1>
                </HomeMotionItem>
                <HomeMotionItem>
                  <p className="text-lg text-muted-foreground">
                    Discover a new way to rent worldwide with SafeTrust. Secure
                    rental payments through escrow on Stellar.
                  </p>
                </HomeMotionItem>
                <HomeMotionItem>
                  <form
                    onSubmit={search}
                    className="mx-auto flex max-w-xl flex-col gap-3 rounded-2xl border bg-background/80 p-3 shadow-lg sm:flex-row"
                  >
                    <label className="sr-only" htmlFor="home-location">
                      City or neighborhood
                    </label>
                    <input
                      id="home-location"
                      value={location}
                      onChange={(event) => setLocation(event.target.value)}
                      placeholder="City or neighborhood"
                      className="min-w-0 flex-1 rounded-xl border bg-background px-4 py-3 outline-none focus:ring-2 focus:ring-ring"
                    />
                    <Button type="submit" size="lg" className="home-cta-orange">
                      Search stays
                    </Button>
                  </form>
                </HomeMotionItem>
                <HomeMotionItem className="flex flex-col justify-center gap-4 sm:flex-row">
                  <Button asChild size="lg" className="home-cta-glass">
                    <Link
                      className="motion-safe:transition-transform motion-safe:hover:-translate-y-0.5 motion-safe:active:scale-[0.98]"
                      href={routes.rent()}
                    >
                      Find a place
                    </Link>
                  </Button>
                  <Button asChild size="lg" className="home-cta-glass">
                    <Link
                      className="motion-safe:transition-transform motion-safe:hover:-translate-y-0.5 motion-safe:active:scale-[0.98]"
                      href={routes.login("/dashboard/apartments/new")}
                    >
                      List your property
                    </Link>
                  </Button>
                </HomeMotionItem>
              </div>
            </div>
          </HomeMotionSection>

          {!loading && !error && (
            <HomeMotionSection className="px-4 py-12">
              <HomeMotionItem>
                <DestinationCarousel properties={properties} />
              </HomeMotionItem>
            </HomeMotionSection>
          )}

          <section className="mx-auto w-full max-w-7xl px-5 py-12">
            <div className="mb-7 flex flex-wrap items-end justify-between gap-4">
              <h2 className="home-ink text-3xl font-bold tracking-tight">
                Featured stays
              </h2>
              <Link
                href={routes.rent()}
                className="text-sm font-semibold text-primary hover:underline"
              >
                View all stays
              </Link>
            </div>

            {loading && (
              <div
                role="status"
                aria-label="Loading featured stays"
                className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3"
              >
                {Array.from({ length: FEATURED }, (_, index) => (
                  <div
                    key={index}
                    className="animate-pulse overflow-hidden rounded-2xl border"
                  >
                    <div className="aspect-[4/3] bg-muted" />
                    <div className="space-y-3 p-4">
                      <div className="h-5 w-1/3 rounded bg-muted" />
                      <div className="h-4 w-2/3 rounded bg-muted" />
                    </div>
                  </div>
                ))}
              </div>
            )}
            {error && (
              <div
                role="alert"
                className="home-glass rounded-2xl border border-destructive/30 p-8 text-center"
              >
                <p>We couldn&apos;t load stays. Try again.</p>
                <button
                  type="button"
                  onClick={refetch}
                  className="mt-3 font-semibold text-primary underline"
                >
                  Try again
                </button>
              </div>
            )}
            {!loading && !error && featured.length === 0 && (
              <p className="home-glass rounded-2xl border p-8 text-center text-muted-foreground">
                No stays are available right now.
              </p>
            )}
            {!loading && !error && featured.length > 0 && (
              <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
                {featured.map((property) => (
                  <ListingCard
                    key={`${property.kind}:${property.id}`}
                    property={property}
                  />
                ))}
              </div>
            )}
          </section>

          <HomeMotionSection>
            <HomeMotionItem>
              <SupportedBy />
            </HomeMotionItem>
          </HomeMotionSection>

          <HomeMotionSection className="px-4 py-16">
            <div className="mx-auto max-w-5xl">
              <HomeMotionItem>
                <h2 className="home-ink mb-8 text-center text-3xl font-bold">
                  How escrow protects you
                </h2>
              </HomeMotionItem>
              <ol className="grid gap-6 sm:grid-cols-3">
                {STEPS.map((step, index) => (
                  <HomeMotionStep
                    key={step.title}
                    className="home-glass rounded-2xl p-6"
                  >
                    <span className="text-sm font-semibold text-muted-foreground">
                      Step {index + 1}
                    </span>
                    <h3 className="home-ink mt-2 text-lg font-semibold">
                      {step.title}
                    </h3>
                    <p className="mt-2 text-sm text-muted-foreground">
                      {step.body}
                    </p>
                  </HomeMotionStep>
                ))}
              </ol>
            </div>
          </HomeMotionSection>
        </main>
        <HomeFooter />
      </HomeMotion>
    </>
  );
}
