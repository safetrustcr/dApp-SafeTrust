import { Suspense } from "react";
import { BookingLoading, BookingPage } from "@/components/hotels/booking/BookingParts";
import { HotelDetails } from "@/components/hotels/booking/HotelDetails";

export default async function HotelPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <BookingPage>
      <Suspense fallback={<BookingLoading label="Loading hotel…" />}>
        <HotelDetails hotelId={id} />
      </Suspense>
    </BookingPage>
  );
}
