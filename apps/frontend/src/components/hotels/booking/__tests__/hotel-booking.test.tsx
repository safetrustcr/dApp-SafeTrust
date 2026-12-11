// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { AnchorHTMLAttributes } from "react";

const state = vi.hoisted(() => ({
  query: "",
  session: "authenticated",
  wallet: "GGUEST" as string,
  createReservation: vi.fn(),
  fetchPublicHotel: vi.fn(),
}));

vi.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams(state.query) }));
vi.mock("next/link", () => ({
  default: ({ href, ...props }: AnchorHTMLAttributes<HTMLAnchorElement> & { href: string }) => <a href={href} {...props} />,
}));
vi.mock("@/components/layouts/Header", () => ({ Header: () => null }));
vi.mock("@/components/ui/image", () => ({ Image: ({ alt }: { alt: string }) => <span role="img" aria-label={alt} /> }));
vi.mock("@/core/store/data", () => ({
  useGlobalAuthenticationStore: (select: (value: { address: string }) => unknown) => select({ address: state.wallet }),
}));
vi.mock("@/lib/session/use-session-view", () => ({ useSessionView: () => ({ status: state.session }) }));
vi.mock("@/lib/api/listings", () => ({ fetchPublicHotel: state.fetchPublicHotel }));
vi.mock("@/lib/api/hotels", () => ({ createReservation: state.createReservation }));

import { HotelCheckout } from "../HotelCheckout";
import { HotelDetails } from "../HotelDetails";

const room = (id: string, number: string, available = true) => ({ id, number, price: 120, capacity: 2, available, images: [] });
const hotel = (rooms = [room("r1", "101", false), room("r2", "102")]) => ({
  id: "h1", kind: "hotel", name: "Gran hotel", address: "Avenida central", city: "Central valley",
  price: 120, images: ["https://img.example/a.jpg"], description: "BBQ area", rooms,
});

beforeEach(() => {
  state.query = "";
  state.session = "authenticated";
  state.wallet = "GGUEST";
  state.fetchPublicHotel.mockResolvedValue(hotel());
});
afterEach(() => {
  cleanup();
  vi.resetAllMocks();
});

describe("HotelDetails", () => {
  it("books the first available room, never an unavailable one", async () => {
    state.query = "roomId=r1&checkIn=2027-01-01&checkOut=2027-01-03";
    render(<HotelDetails hotelId="h1" />);
    const book = await screen.findByRole("link", { name: "Book" });
    expect(book.getAttribute("href")).toBe("/hotel/h1/book?roomId=r2&checkIn=2027-01-01&checkOut=2027-01-03&guests=1");
    expect((screen.getByRole("button", { name: /Room 101/ }) as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByText("Room 102 · 2 nights · $240")).toBeTruthy();
  });

  it("limits guests to the room capacity", async () => {
    state.query = "checkIn=2027-01-01&checkOut=2027-01-03";
    render(<HotelDetails hotelId="h1" />);
    fireEvent.change(await screen.findByLabelText("Guests"), { target: { value: "9" } });
    expect(screen.getByRole("link", { name: "Book" }).getAttribute("href")).toContain("guests=2");
  });

  it("can't be booked without dates or without rooms", async () => {
    const { unmount } = render(<HotelDetails hotelId="h1" />);
    expect(((await screen.findByRole("button", { name: "Book" })) as HTMLButtonElement).disabled).toBe(true);
    unmount();
    state.fetchPublicHotel.mockResolvedValue(hotel([]));
    state.query = "checkIn=2027-01-01&checkOut=2027-01-03";
    render(<HotelDetails hotelId="h1" />);
    expect(await screen.findByText("This hotel has no rooms to book yet.")).toBeTruthy();
    expect(screen.queryByRole("link", { name: "Book" })).toBeNull();
  });

  it("explains a hotel that can't be loaded", async () => {
    state.fetchPublicHotel.mockRejectedValue(new Error("Gone."));
    render(<HotelDetails hotelId="h1" />);
    expect((await screen.findByRole("alert")).textContent).toContain("Gone.");
  });
});

describe("HotelCheckout", () => {
  beforeEach(() => {
    state.query = "roomId=r2&checkIn=2027-01-01&checkOut=2027-01-03&guests=2";
  });

  it("reserves the room, then links to its escrow", async () => {
    state.createReservation.mockResolvedValue({ reservationId: "abcdef12-0000", total: 250, holdExpiresAt: "2027-01-01T12:00:00Z" });
    render(<HotelCheckout hotelId="h1" />);
    fireEvent.click(await screen.findByRole("button", { name: "Confirm reservation" }));
    const link = await screen.findByRole("link", { name: "Continue to secure escrow" });
    expect(link.getAttribute("href")).toBe("/escrow/abcdef12-0000/escrow/create?kind=hotel-room");
    expect(state.createReservation).toHaveBeenCalledWith({ roomId: "r2", checkIn: "2027-01-01", checkOut: "2027-01-03", guests: 2, walletAddress: "GGUEST" });
    expect(screen.getByRole("heading", { name: "Reservation ABCDEF12" })).toBeTruthy();
    // The server's total wins over the estimate.
    expect(screen.getByText("$250")).toBeTruthy();
  });

  it("shows why a reservation failed", async () => {
    state.createReservation.mockRejectedValue(new Error("Room is unavailable for the selected dates"));
    render(<HotelCheckout hotelId="h1" />);
    fireEvent.click(await screen.findByRole("button", { name: "Confirm reservation" }));
    expect((await screen.findByRole("alert")).textContent).toContain("unavailable for the selected dates");
  });

  it("sends a signed-out guest to sign in and back", async () => {
    state.session = "unauthenticated";
    render(<HotelCheckout hotelId="h1" />);
    const href = (await screen.findByRole("link", { name: "Sign in to continue" })).getAttribute("href")!;
    expect(new URL(href, "http://x").searchParams.get("next")).toBe(`/hotel/h1/book?${state.query}`);
  });

  it("asks for a wallet before reserving", async () => {
    state.wallet = "";
    render(<HotelCheckout hotelId="h1" />);
    expect(await screen.findByText(/Connect your Stellar wallet/)).toBeTruthy();
    expect((screen.getByRole("button", { name: "Confirm reservation" }) as HTMLButtonElement).disabled).toBe(true);
  });

  it("refuses an unavailable room or bad dates", async () => {
    state.query = "roomId=r1&checkIn=2027-01-01&checkOut=2027-01-03";
    render(<HotelCheckout hotelId="h1" />);
    expect((await screen.findByRole("alert")).textContent).toContain("can't be booked");
  });
});
