"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { BedDouble, Loader2, Pencil, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { validateRoomInput, type ManagedRoom, type RoomInput, type RoomType, type RoomValidationResult } from "@safetrust/types";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { createRoom, deleteRoom, getHotelRooms, updateRoom } from "@/lib/api/hotels";

const messageOf = (error: unknown) =>
  error instanceof Error ? error.message : "Something went wrong. Try again.";

const byNumber = (left: ManagedRoom, right: ManagedRoom) =>
  left.room_number.localeCompare(right.room_number, undefined, { numeric: true });

/** Adds, edits and removes one hotel's rooms. All writes go through apps/api. */
export function HotelRoomsManager({ hotelId }: { hotelId: string }) {
  const [rooms, setRooms] = useState<ManagedRoom[]>([]);
  const [roomTypes, setRoomTypes] = useState<RoomType[]>([]);
  const [status, setStatus] = useState<"loading" | "ready" | "error">("loading");
  const [error, setError] = useState("");
  /** A room id, "new", or null when no form is open. */
  const [editing, setEditing] = useState<string | null>(null);
  const [confirming, setConfirming] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);

  const load = useCallback(async () => {
    setStatus("loading");
    setError("");
    try {
      const result = await getHotelRooms(hotelId);
      setRooms([...result.rooms].sort(byNumber));
      setRoomTypes(result.roomTypes);
      setStatus("ready");
    } catch (failure) {
      setError(messageOf(failure));
      setStatus("error");
    }
  }, [hotelId]);

  useEffect(() => {
    void load();
  }, [load]);

  const save = async (room: ManagedRoom | null, input: RoomInput) => {
    const saved = room
      ? await updateRoom(hotelId, room.room_id, input)
      : await createRoom(hotelId, input);
    setRooms((current) =>
      [...current.filter((item) => item.room_id !== saved.room_id), saved].sort(byNumber),
    );
    setEditing(null);
    toast.success(`Room ${saved.room_number} saved`);
  };

  const remove = async (room: ManagedRoom) => {
    setDeleting(true);
    setError("");
    try {
      await deleteRoom(hotelId, room.room_id);
      setRooms((current) => current.filter((item) => item.room_id !== room.room_id));
      toast.success(`Room ${room.room_number} removed`);
    } catch (failure) {
      setError(messageOf(failure));
    } finally {
      setDeleting(false);
      setConfirming(null);
    }
  };

  return (
    <Card className="mx-auto max-w-3xl">
      <CardHeader className="flex-row items-start justify-between gap-4 space-y-0">
        <div className="space-y-1.5">
          <CardTitle className="text-lg font-semibold">Rooms</CardTitle>
          <CardDescription>Guests book and pay per room.</CardDescription>
        </div>
        {status === "ready" && editing !== "new" && (
          <Button type="button" variant="outline" onClick={() => setEditing("new")}>
            <Plus aria-hidden="true" /> Add room
          </Button>
        )}
      </CardHeader>
      <CardContent className="space-y-4">
        {status === "loading" && (
          <p role="status" className="flex items-center gap-2 text-sm text-muted-foreground">
            <Loader2 aria-hidden="true" className="h-4 w-4 animate-spin" /> Loading rooms…
          </p>
        )}
        {error && (
          <div role="alert" className="rounded-lg border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive">
            {error}
            {status === "error" && (
              <button type="button" onClick={() => void load()} className="ml-2 font-semibold underline">
                Try again
              </button>
            )}
          </div>
        )}

        {status === "ready" && (
          <>
            {editing === "new" && (
              <RoomForm room={null} roomTypes={roomTypes} onSave={(input) => save(null, input)} onCancel={() => setEditing(null)} />
            )}
            {rooms.length === 0 && editing !== "new" && (
              <p className="flex flex-col items-center gap-2 py-6 text-center text-sm text-muted-foreground">
                <BedDouble aria-hidden="true" className="h-7 w-7" />
                No rooms yet. Guests can&apos;t book this hotel until you add one.
              </p>
            )}
            <ul className="space-y-3">
              {rooms.map((room) => (
                <li key={room.room_id}>
                  {editing === room.room_id ? (
                    <RoomForm room={room} roomTypes={roomTypes} onSave={(input) => save(room, input)} onCancel={() => setEditing(null)} />
                  ) : (
                    <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border p-4">
                      <div>
                        <p className="font-semibold">
                          Room {room.room_number} · {roomTypes.find((type) => type.id === room.room_type_id)?.name ?? "Room"}
                        </p>
                        <p className="text-sm text-muted-foreground">
                          ${room.price_night.toLocaleString("en-US")} per night · {room.capacity}{" "}
                          {room.capacity === 1 ? "guest" : "guests"} · {room.is_available ? "Available" : "Unavailable"}
                        </p>
                      </div>
                      {confirming === room.room_id ? (
                        <div className="flex gap-2">
                          <Button type="button" variant="destructive" size="sm" disabled={deleting} onClick={() => void remove(room)}>
                            {deleting ? "Removing…" : `Remove room ${room.room_number}`}
                          </Button>
                          <Button type="button" variant="ghost" size="sm" disabled={deleting} onClick={() => setConfirming(null)}>
                            Keep
                          </Button>
                        </div>
                      ) : (
                        <div className="flex gap-1">
                          <Button type="button" variant="ghost" size="icon" aria-label={`Edit room ${room.room_number}`} onClick={() => setEditing(room.room_id)}>
                            <Pencil aria-hidden="true" />
                          </Button>
                          <Button type="button" variant="ghost" size="icon" aria-label={`Delete room ${room.room_number}`} onClick={() => setConfirming(room.room_id)}>
                            <Trash2 aria-hidden="true" />
                          </Button>
                        </div>
                      )}
                    </div>
                  )}
                </li>
              ))}
            </ul>
          </>
        )}
      </CardContent>
    </Card>
  );
}

function RoomForm({ room, roomTypes, onSave, onCancel }: {
  room: ManagedRoom | null;
  roomTypes: RoomType[];
  onSave: (input: RoomInput) => Promise<void>;
  onCancel: () => void;
}) {
  const [number, setNumber] = useState(room?.room_number ?? "");
  const [typeId, setTypeId] = useState(room?.room_type_id ?? "");
  const [price, setPrice] = useState(room ? String(room.price_night) : "");
  const [capacity, setCapacity] = useState(room ? String(room.capacity) : "2");
  const [available, setAvailable] = useState(room?.is_available ?? true);
  const [errors, setErrors] = useState<RoomValidationResult["errors"]>({});
  const [formError, setFormError] = useState("");
  const [saving, setSaving] = useState(false);
  const prefix = room?.room_id ?? "new-room";

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const input: RoomInput = {
      room_number: number.trim(),
      room_type_id: typeId,
      price_night: Number(price),
      capacity: Number(capacity),
      is_available: available,
    };
    const result = validateRoomInput(input);
    setErrors(result.errors);
    setFormError("");
    if (!result.valid) return;
    setSaving(true);
    try {
      await onSave(input);
    } catch (failure) {
      setFormError(messageOf(failure));
      setSaving(false);
    }
  };

  const errorText = (key: keyof RoomInput) =>
    errors[key] && <p id={`${prefix}-${key}-error`} className="text-xs text-destructive">{errors[key]}</p>;
  const invalid = (key: keyof RoomInput) =>
    errors[key] ? { "aria-invalid": true, "aria-describedby": `${prefix}-${key}-error` } : {};

  return (
    <form noValidate onSubmit={submit} aria-label={room ? `Edit room ${room.room_number}` : "New room"} className="space-y-4 rounded-lg border border-border bg-muted/30 p-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor={`${prefix}-number`}>Room number</Label>
          <Input id={`${prefix}-number`} maxLength={10} value={number} onChange={(event) => setNumber(event.target.value)} {...invalid("room_number")} />
          {errorText("room_number")}
        </div>
        <div className="space-y-1.5">
          <Label htmlFor={`${prefix}-type`}>Room type</Label>
          <select id={`${prefix}-type`} value={typeId} onChange={(event) => setTypeId(event.target.value)} className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm" {...invalid("room_type_id")}>
            <option value="">Choose a room type</option>
            {roomTypes.map((type) => <option key={type.id} value={type.id}>{type.name}</option>)}
          </select>
          {errorText("room_type_id")}
        </div>
        <div className="space-y-1.5">
          <Label htmlFor={`${prefix}-price`}>Price per night (USDC)</Label>
          <Input id={`${prefix}-price`} type="number" min="0.01" step="0.01" value={price} onChange={(event) => setPrice(event.target.value)} {...invalid("price_night")} />
          {errorText("price_night")}
        </div>
        <div className="space-y-1.5">
          <Label htmlFor={`${prefix}-capacity`}>Maximum guests</Label>
          <Input id={`${prefix}-capacity`} type="number" min="1" max="100" value={capacity} onChange={(event) => setCapacity(event.target.value)} {...invalid("capacity")} />
          {errorText("capacity")}
        </div>
      </div>
      <div className="flex items-center gap-2">
        <Checkbox id={`${prefix}-available`} checked={available} onCheckedChange={(value) => setAvailable(value === true)} />
        <Label htmlFor={`${prefix}-available`}>Available to book</Label>
      </div>
      {formError && <p role="alert" className="text-sm text-destructive">{formError}</p>}
      <div className="flex justify-end gap-2">
        <Button type="button" variant="outline" disabled={saving} onClick={onCancel}>Cancel</Button>
        <Button type="submit" disabled={saving} className="bg-primary text-primary-foreground hover:bg-primary/90 dark:bg-primary dark:text-primary-foreground dark:hover:bg-primary/90">
          {saving ? "Saving…" : "Save room"}
        </Button>
      </div>
    </form>
  );
}
