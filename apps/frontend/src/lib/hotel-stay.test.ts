import { describe, expect, it } from "vitest";
import { nightsBetween, stayError, todayInputValue } from "./hotel-stay";

describe("hotel stay dates", () => {
  it("counts nights", () => {
    expect(nightsBetween("2027-01-30", "2027-02-02")).toBe(3);
    expect(nightsBetween("2027-01-02", "2027-01-02")).toBe(0);
    expect(nightsBetween("2027-01-02", "")).toBe(0);
  });

  it("explains invalid stays", () => {
    expect(stayError("2027-01-02", "")).toBeNull();
    expect(stayError("2027-01-02", "2027-01-01")).toMatch(/after check-in/);
    expect(stayError("2027-01-01", "2027-02-01")).toMatch(/30 nights/);
    expect(stayError("2027-01-01", "2027-01-31")).toBeNull();
  });

  it("uses the local calendar day", () => {
    expect(todayInputValue(new Date(2027, 0, 5, 23, 30))).toBe("2027-01-05");
  });
});
