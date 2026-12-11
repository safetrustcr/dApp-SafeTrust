import { gql } from '@apollo/client';

// Hasura only lets users read their own row in `users`, so a thread identifies
// the other party by role instead of by name.
export const GET_CONVERSATION = gql`
  query GetConversation($conversationId: uuid!) {
    conversations(where: { id: { _eq: $conversationId } }, limit: 1) {
      id host_id guest_id hotel_reservation_id
      apartment { id name }
    }
  }
`;

export const SUBSCRIBE_CONVERSATION_MESSAGES = gql`
  subscription SubscribeMessages($conversationId: uuid!) {
    messages(
      where: { conversation_id: { _eq: $conversationId } }
      order_by: { created_at: asc }
    ) {
      id sender_id body is_automated event_type created_at
    }
  }
`;
