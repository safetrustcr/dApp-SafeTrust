import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { ALL_NAV_ITEMS, getNavItemsForRole, isActive } from "../nav-items";

const APP_DIR = resolve(__dirname, "../../../app");

describe("sidebar navigation", () => {
  it.each(ALL_NAV_ITEMS.map((item) => [item.label, item.href]))(
    "%s opens a page that exists (%s)",
    (_label, href) => {
      expect(existsSync(resolve(APP_DIR, `.${href}`, "page.tsx"))).toBe(true);
    },
  );

  it("hides host and admin areas from guests, like the middleware", () => {
    const hrefs = getNavItemsForRole("guest").map((item) => item.href);
    expect(hrefs).not.toContain("/dashboard/escrow-dashboard");
    expect(hrefs).not.toContain("/dashboard/apartments");
    expect(hrefs).not.toContain("/dashboard/hotels/new");
    expect(hrefs).not.toContain("/dashboard/users");
    expect(hrefs).toContain("/suggestions");
  });

  it("marks only the exact item when one matches the path", () => {
    const hotels = ALL_NAV_ITEMS.find((item) => item.href === "/dashboard/hotels")!;
    const newHotel = ALL_NAV_ITEMS.find((item) => item.href === "/dashboard/hotels/new")!;
    expect(isActive("/dashboard/hotels/new", newHotel)).toBe(true);
    expect(isActive("/dashboard/hotels/new", hotels)).toBe(false);
    expect(isActive("/dashboard/hotels/abc", hotels)).toBe(true);
  });
});
