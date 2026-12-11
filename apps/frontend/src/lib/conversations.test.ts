import { describe, expect, it } from "vitest";
import { describeConversation } from "./conversations";

const hotel = { host_id: "h", guest_id: "g", hotel_reservation_id: "r", apartment: null };

describe("describeConversation", () => {
  it("names the other party by the part they play", () => {
    expect(describeConversation(hotel, "h").otherParty).toBe("Guest");
    expect(describeConversation(hotel, "g").otherParty).toBe("Host");
  });

  it("labels a hotel thread, which has no apartment", () => {
    expect(describeConversation(hotel, "g").subject).toBe("Hotel booking");
    expect(describeConversation({ ...hotel, hotel_reservation_id: null, apartment: { name: "Lake House" } }, "g").subject).toBe("Lake House");
  });
});
