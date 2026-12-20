"use client";

import { use } from "react";
import { HotelForm } from "@/components/dashboard/hotels/HotelForm";
import { HotelRoomsManager } from "@/components/dashboard/hotels/HotelRoomsManager";

interface EditHotelPageProps {
  params: Promise<{
    id: string;
  }>;
}

export default function EditHotelPage({ params }: EditHotelPageProps) {
  const { id } = use(params);
  return (
    <div className="space-y-6">
      <HotelForm mode="edit" hotelId={id} />
      <HotelRoomsManager hotelId={id} />
    </div>
  );
}
