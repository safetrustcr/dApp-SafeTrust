// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";

const api = vi.hoisted(() => ({ getHotelRooms: vi.fn(), createRoom: vi.fn(), updateRoom: vi.fn(), deleteRoom: vi.fn() }));
vi.mock("@/lib/api/hotels", () => api);
vi.mock("sonner", () => ({ toast: { success: vi.fn() } }));

import { HotelRoomsManager } from "../HotelRoomsManager";

const TYPE = "c0000000-0000-0000-0000-000000000001";
const room = { room_id: "r1", room_number: "101", room_type_id: TYPE, price_night: 80, capacity: 2, is_available: true };
const type = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });

// Radix's checkbox measures itself; jsdom can't.
vi.stubGlobal("ResizeObserver", class {
  observe() {}
  unobserve() {}
  disconnect() {}
});

beforeEach(() => {
  vi.resetAllMocks();
  api.getHotelRooms.mockResolvedValue({ rooms: [room], roomTypes: [{ id: TYPE, name: "Standard" }] });
});
afterEach(cleanup);

describe("HotelRoomsManager", () => {
  it("lists rooms", async () => {
    render(<HotelRoomsManager hotelId="h1" />);
    expect(await screen.findByText("Room 101 · Standard")).toBeTruthy();
    expect(screen.getByText(/\$80 per night · 2 guests · Available/)).toBeTruthy();
  });

  it("adds a room", async () => {
    api.createRoom.mockResolvedValue({ ...room, room_id: "r2", room_number: "102", price_night: 99.5 });
    render(<HotelRoomsManager hotelId="h1" />);
    fireEvent.click(await screen.findByRole("button", { name: "Add room" }));
    type("Room number", "102");
    type("Room type", TYPE);
    type("Price per night (USDC)", "99.5");
    fireEvent.click(screen.getByRole("button", { name: "Save room" }));
    expect(await screen.findByText("Room 102 · Standard")).toBeTruthy();
    expect(api.createRoom).toHaveBeenCalledWith("h1", { room_number: "102", room_type_id: TYPE, price_night: 99.5, capacity: 2, is_available: true });
  });

  it("validates before sending", async () => {
    render(<HotelRoomsManager hotelId="h1" />);
    fireEvent.click(await screen.findByRole("button", { name: "Add room" }));
    fireEvent.click(screen.getByRole("button", { name: "Save room" }));
    expect(screen.getByText(/Room number must be/)).toBeTruthy();
    expect(screen.getByText(/Price must be above 0/)).toBeTruthy();
    expect(api.createRoom).not.toHaveBeenCalled();
  });

  it("keeps the form open when saving fails", async () => {
    api.updateRoom.mockRejectedValue(new Error("This hotel already has a room with that number."));
    render(<HotelRoomsManager hotelId="h1" />);
    fireEvent.click(await screen.findByRole("button", { name: "Edit room 101" }));
    fireEvent.click(screen.getByRole("button", { name: "Save room" }));
    expect((await screen.findByRole("alert")).textContent).toContain("already has a room");
    expect((screen.getByLabelText("Room number") as HTMLInputElement).value).toBe("101");
  });

  it("asks before removing a room, and explains a refusal", async () => {
    api.deleteRoom.mockRejectedValueOnce(new Error("This room has reservations.")).mockResolvedValueOnce(undefined);
    render(<HotelRoomsManager hotelId="h1" />);
    fireEvent.click(await screen.findByRole("button", { name: "Delete room 101" }));
    expect(api.deleteRoom).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Remove room 101" }));
    expect((await screen.findByRole("alert")).textContent).toContain("has reservations");
    fireEvent.click(await screen.findByRole("button", { name: "Delete room 101" }));
    fireEvent.click(screen.getByRole("button", { name: "Remove room 101" }));
    await waitFor(() => expect(screen.queryByText("Room 101 · Standard")).toBeNull());
    expect(screen.getByText(/No rooms yet/)).toBeTruthy();
  });

  it("can retry a failed load", async () => {
    api.getHotelRooms.mockRejectedValueOnce(new Error("Cannot reach the SafeTrust API."));
    render(<HotelRoomsManager hotelId="h1" />);
    fireEvent.click(await screen.findByRole("button", { name: "Try again" }));
    expect(await screen.findByText("Room 101 · Standard")).toBeTruthy();
  });
});
