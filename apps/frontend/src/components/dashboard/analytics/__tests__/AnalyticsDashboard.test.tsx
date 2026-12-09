// @vitest-environment jsdom
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { LazyMotionProvider } from "@/components/ui/LazyMotionProvider";
import { AnalyticsDashboard } from "../AnalyticsDashboard";

vi.mock("@/hooks/use-analytics-data", () => ({
  useAnalyticsData: () => ({
    data: [],
    metrics: [],
    isLoading: false,
    error: null,
    refetch: vi.fn(),
  }),
}));

beforeAll(() => {
  class NoopObserver {
    observe() {}
    unobserve() {}
    disconnect() {}
    takeRecords() {
      return [];
    }
  }
  vi.stubGlobal("IntersectionObserver", NoopObserver);
  vi.stubGlobal("ResizeObserver", NoopObserver);
  vi.stubGlobal(
    "matchMedia",
    (query: string) =>
      ({
        matches: false,
        media: query,
        addEventListener() {},
        removeEventListener() {},
        addListener() {},
        removeListener() {},
      }) as unknown as MediaQueryList,
  );
});

afterEach(cleanup);

describe("AnalyticsDashboard", () => {
  it("renders inside the app's strict LazyMotion provider", () => {
    // The root layout wraps every page in LazyMotion strict mode, where a
    // full `motion.*` component throws; the panel must use `m.*` instead.
    expect(() =>
      render(
        <LazyMotionProvider>
          <AnalyticsDashboard />
        </LazyMotionProvider>,
      ),
    ).not.toThrow();
    expect(screen.getAllByText(/Analytics/i).length).toBeGreaterThan(0);
  });
});
