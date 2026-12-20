// @vitest-environment jsdom
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { PriceRangeSlider } from "../PriceRangeSlider";
import { FilterSidebar } from "../FilterSidebar";
import type { RentFacets, RentFilters } from "@/lib/rent/rent-filters";

beforeAll(() => {
  // Radix checkboxes measure themselves.
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

const bounds = { min: 0, max: 200, step: 1 };

type SliderProps = { min: number; max: number; bounds?: typeof bounds };

function slider(props: SliderProps, onChange = vi.fn()) {
  const element = ({ bounds: rangeBounds = bounds, ...range }: SliderProps) => (
    <PriceRangeSlider
      {...range}
      bounds={rangeBounds}
      prices={[]}
      unit="per night"
      onChange={onChange}
    />
  );
  const view = render(element(props));
  return { onChange, rerender: (range: SliderProps) => view.rerender(element(range)) };
}

const moveMax = (value: number) =>
  fireEvent.change(screen.getByLabelText("Maximum price"), {
    target: { value: String(value) },
  });

describe("PriceRangeSlider", () => {
  it("keeps a pending move when Load more widens the price bounds", () => {
    vi.useFakeTimers();
    const { onChange, rerender } = slider({ min: 0, max: 200 });
    fireEvent.change(screen.getByLabelText("Minimum price"), { target: { value: "50" } });
    // More listings arrive: the open maximum follows the new top price.
    rerender({ min: 0, max: 400, bounds: { ...bounds, max: 400 } });
    act(() => vi.advanceTimersByTime(200));
    expect(onChange).toHaveBeenCalledWith({ min: 50, max: 400 });
  });

  it("keeps a limited pending maximum when the bounds widen", () => {
    vi.useFakeTimers();
    const { onChange, rerender } = slider({ min: 0, max: 200 });
    moveMax(120);
    rerender({ min: 0, max: 400, bounds: { ...bounds, max: 400 } });
    act(() => vi.advanceTimersByTime(200));
    expect(onChange).toHaveBeenCalledWith({ min: 0, max: 120 });
  });

  it("commits a settled move", () => {
    vi.useFakeTimers();
    const { onChange } = slider({ min: 0, max: 100 });
    moveMax(80);
    act(() => vi.advanceTimersByTime(200));
    expect(onChange).toHaveBeenCalledWith({ min: 0, max: 80 });
  });

  it("drops a pending move when Back restores another range", () => {
    vi.useFakeTimers();
    const { onChange, rerender } = slider({ min: 0, max: 100 });
    moveMax(80);
    rerender({ min: 0, max: 200 }); // Back, before the move settles
    act(() => vi.advanceTimersByTime(200));
    expect(onChange).not.toHaveBeenCalled();
    expect(
      (screen.getByLabelText("Maximum price") as HTMLInputElement).value,
    ).toBe("200");
  });

  it("keeps a newer move when its own earlier commit lands", () => {
    vi.useFakeTimers();
    const { onChange, rerender } = slider({ min: 0, max: 100 });
    moveMax(80);
    act(() => vi.advanceTimersByTime(200)); // sends 80
    moveMax(60); // the user keeps going
    rerender({ min: 0, max: 80 }); // the URL catches up with 80
    act(() => vi.advanceTimersByTime(200));
    expect(onChange).toHaveBeenLastCalledWith({ min: 0, max: 60 });
  });
});

const facets = (locations: RentFacets["locations"]): RentFacets => ({
  kinds: { apartment: 1, hotel: 1 },
  locations,
  prices: [],
  priceBounds: bounds,
});

const filters = (overrides: Partial<RentFilters> = {}): RentFilters => ({
  kinds: [],
  location: "",
  locations: [],
  sort: "relevance",
  ...overrides,
});

describe("FilterSidebar", () => {
  it("keeps a selected location the other filters exclude, so it can be removed", () => {
    const onChange = vi.fn();
    render(
      <FilterSidebar
        filters={filters({ kinds: ["hotel"], locations: ["Heredia", "San José"] })}
        facets={facets([{ location: "San José", count: 2 }])}
        onChange={onChange}
        onReset={vi.fn()}
      />,
    );
    const heredia = screen.getByRole("checkbox", { name: "Heredia" });
    expect(heredia.hasAttribute("disabled")).toBe(false);
    fireEvent.click(heredia);
    expect(onChange).toHaveBeenCalledWith({ locations: ["San José"] });
  });

  it("drops a pending price move when the page resets", () => {
    vi.useFakeTimers();
    const onChange = vi.fn();
    const props = {
      filters: filters(),
      facets: facets([]),
      onChange,
      onReset: vi.fn(),
    };
    const view = render(<FilterSidebar {...props} resetKey={0} />);
    moveMax(80);
    view.rerender(<FilterSidebar {...props} resetKey={1} />); // "Clear search and filters"
    act(() => vi.advanceTimersByTime(200));
    expect(onChange).not.toHaveBeenCalled();
  });
});
