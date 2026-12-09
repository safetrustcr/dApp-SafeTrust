import Link from "next/link";
import { Search } from "lucide-react";
import { Header } from "@/components/layouts/Header";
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
import { routes } from "@/lib/routes";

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
                  {/* A plain GET form: it works before (and without) JavaScript. */}
                  <form
                    role="search"
                    action={routes.rent()}
                    className="mx-auto flex max-w-xl flex-col gap-2 sm:flex-row"
                  >
                    <label htmlFor="home-location" className="sr-only">
                      City or neighborhood
                    </label>
                    <div className="relative min-w-0 flex-1">
                      <Search
                        aria-hidden="true"
                        className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
                      />
                      <input
                        id="home-location"
                        name="location"
                        type="search"
                        placeholder="City or neighborhood"
                        className="min-h-11 w-full rounded-md border border-border bg-background/90 pl-9 pr-3 text-sm text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      />
                    </div>
                    <Button type="submit" className="min-h-11 shrink-0">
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
                  <Button asChild size="lg" className="home-cta-orange">
                    <Link
                      className="motion-safe:transition-transform motion-safe:hover:-translate-y-0.5 motion-safe:active:scale-[0.98]"
                      href="/dashboard/apartments/new"
                    >
                      List your property
                    </Link>
                  </Button>
                </HomeMotionItem>
              </div>
            </div>
          </HomeMotionSection>

          <HomeMotionSection className="px-4 py-12">
            <HomeMotionItem>
              <DestinationCarousel />
            </HomeMotionItem>
          </HomeMotionSection>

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
