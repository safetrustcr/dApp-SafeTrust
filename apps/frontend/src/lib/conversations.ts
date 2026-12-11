export type ConversationSummary = {
  host_id: string;
  guest_id: string;
  hotel_reservation_id?: string | null;
  apartment?: { name?: string | null } | null;
};

/** What a thread is about, and the part the other person plays in it. */
export function describeConversation(conversation: ConversationSummary, userId?: string) {
  const isHost = conversation.host_id === userId;
  return {
    otherParty: isHost ? "Guest" : "Host",
    subject: conversation.apartment?.name ?? (conversation.hotel_reservation_id ? "Hotel booking" : "Booking"),
  };
}
