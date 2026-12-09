// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { SearchHeader } from "../SearchHeader";

const push = vi.hoisted(() => vi.fn());
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));

afterEach(() => {
  cleanup();
  push.mockClear();
});

describe("SearchHeader", () => {
  it("opens /rent filtered by the typed location", () => {
    render(<SearchHeader />);
    fireEvent.change(screen.getByLabelText("Search by city or province"), {
      target: { value: " San José " },
    });
    fireEvent.submit(screen.getByRole("search"));
    expect(push).toHaveBeenCalledWith("/rent?location=San+Jos%C3%A9");
  });

  it("opens every stay when empty", () => {
    render(<SearchHeader />);
    fireEvent.click(screen.getByRole("button", { name: "Search stays" }));
    expect(push).toHaveBeenCalledWith("/rent");
  });
});
