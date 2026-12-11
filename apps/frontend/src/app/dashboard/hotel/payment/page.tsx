import { redirect } from "next/navigation";
import { routes } from "@/lib/routes";

/** Moved out of the dashboard; keeps old links working. */
export default async function MovedHotelPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { hotelId, ...rest } = await searchParams;
  if (typeof hotelId !== "string" || !hotelId) {
    redirect(routes.rent(new URLSearchParams({ kind: "hotel" })));
  }
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(rest)) {
    if (typeof value === "string") query.set(key, value);
  }
  redirect(routes.hotelCheckout(hotelId, query));
}
