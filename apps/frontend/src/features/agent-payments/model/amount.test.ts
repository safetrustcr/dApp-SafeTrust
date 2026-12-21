import { describe, expect, it } from "vitest";
import {
  totalUsdc,
  unitsToUsdc,
  usagePercentage,
  usdcToUnits,
} from "./amount";

describe("usdcToUnits", () => {
  it("scales decimal strings to stroop units without floats", () => {
    expect(usdcToUnits("1")).toBe(10_000_000n);
    expect(usdcToUnits("0.005")).toBe(50_000n);
    expect(usdcToUnits("0.0000001")).toBe(1n);
    expect(usdcToUnits("45.1234567")).toBe(451_234_567n);
  });

  it("handles signs and empty integer parts", () => {
    expect(usdcToUnits("-0.50")).toBe(-5_000_000n);
    expect(usdcToUnits(".25")).toBe(2_500_000n);
    expect(usdcToUnits("0")).toBe(0n);
  });

  it("rejects input that is not a USDC decimal", () => {
    expect(() => usdcToUnits("")).toThrow(RangeError);
    expect(() => usdcToUnits("abc")).toThrow(RangeError);
    expect(() => usdcToUnits("0.00000001")).toThrow(RangeError);
  });
});

describe("unitsToUsdc", () => {
  it("round-trips through stroop units", () => {
    for (const amount of ["0", "0.005", "1.23", "150.00", "0.0000001"]) {
      expect(unitsToUsdc(usdcToUnits(amount))).toBe(
        amount === "0" ? "0.00" : amount,
      );
    }
  });

  it("keeps two decimals for whole amounts and signs negatives", () => {
    expect(unitsToUsdc(1_000_000_000n)).toBe("100.00");
    expect(unitsToUsdc(-50_000n)).toBe("-0.005");
  });
});

describe("totalUsdc", () => {
  it("adds amounts exactly, past the point floats drift", () => {
    expect(totalUsdc(["0.1", "0.2"])).toBe("0.30");
    expect(totalUsdc(["0.005", "0.005", "0.01", "0.10"])).toBe("0.12");
  });

  it("skips amounts the caller rejects", () => {
    const amounts = ["0.005", "0.10", "0.01"];
    expect(totalUsdc(amounts, (_amount, index) => index === 1)).toBe("0.015");
  });
});

describe("usagePercentage", () => {
  it("reports whole-number usage of the limit", () => {
    expect(usagePercentage("0.12", "0.15")).toBe(80);
    expect(usagePercentage("0", "0.15")).toBe(0);
  });

  it("clamps overspend and bad limits instead of overshooting the bar", () => {
    expect(usagePercentage("0.20", "0.15")).toBe(100);
    expect(usagePercentage("1", "0")).toBe(0);
  });
});
