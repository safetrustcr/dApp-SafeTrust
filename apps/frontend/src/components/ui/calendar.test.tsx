// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { Calendar } from "./calendar";

afterEach(cleanup);

describe("Calendar", () => {
  it("applies its styles to the elements react-day-picker renders", () => {
    const { container } = render(
      <Calendar
        mode="range"
        defaultMonth={new Date(2026, 5, 1)}
        selected={{ from: new Date(2026, 5, 10), to: new Date(2026, 5, 12) }}
      />,
    );

    expect(screen.getByRole("button", { name: /previous month/i }).className).toContain("h-7");
    expect(screen.getByRole("grid").className).toContain("border-collapse");
    const cell = (day: string) => container.querySelector(`[data-day="${day}"]`)!;
    expect(cell("2026-06-10").className).toContain("rounded-l-md");
    expect(cell("2026-06-11").className).toContain("bg-accent");
    expect(cell("2026-06-12").className).toContain("rounded-r-md");
    expect(cell("2026-06-10").querySelector("button")!.className).toContain("h-8");
  });
});
