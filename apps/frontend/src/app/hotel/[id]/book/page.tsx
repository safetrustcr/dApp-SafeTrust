import { Suspense } from "react";
import { BookingLoading, BookingPage } from "@/components/hotels/booking/BookingParts";
import { HotelCheckout } from "@/components/hotels/booking/HotelCheckout";

export default async function HotelCheckoutPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <BookingPage>
      <Suspense fallback={<BookingLoading label="Loading reservation…" />}>
        <HotelCheckout hotelId={id} />
      </Suspense>
    </BookingPage>
  );
}
