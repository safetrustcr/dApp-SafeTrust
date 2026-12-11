'use client';

import { useSubscription } from '@apollo/client/react';
import { useEffect, useRef } from 'react';
import { useAuthUser } from '@/components/auth/hooks/auth.hook';
import { SUBSCRIBE_CONVERSATION_MESSAGES } from '@/graphql/queries/messages-queries';
import { markRead as markReadApi } from '@/lib/api/messages';
import { MessageBubble } from './MessageBubble';
import { AutomatedEventMessage } from './AutomatedEventMessage';
import { MessageComposer } from './MessageComposer';

type Message = {
  id: string;
  body: string;
  is_automated: boolean;
  event_type: string | null;
  created_at: string;
  sender_id: string;
};

type ConversationThreadProps = {
  conversationId: string;
  /** Missing for a hotel booking's thread. */
  apartmentId?: string;
  otherParty: string;
};

const styles = {
  container: {
    display: 'flex',
    flexDirection: 'column' as const,
    height: '100%',
    maxHeight: 'calc(100vh - 12rem)',
  },
  messageList: {
    flex: 1,
    overflowY: 'auto' as const,
    padding: '1rem',
    display: 'flex',
    flexDirection: 'column' as const,
    gap: '0.75rem',
  },
} as const;

export function ConversationThread({
  conversationId,
  apartmentId,
  otherParty,
}: ConversationThreadProps) {
  const { user } = useAuthUser();
  const bottomRef = useRef<HTMLDivElement>(null);

  const { data, loading } = useSubscription<{ messages: Message[] }>(
    SUBSCRIBE_CONVERSATION_MESSAGES,
    { variables: { conversationId } }
  );

  // Mark messages as read when thread opens
  useEffect(() => {
    if (user?.uid && conversationId) {
      markReadApi(conversationId).catch((err) => {
        console.error('Failed to mark conversation read via API:', err);
      });
    }
  }, [conversationId, user?.uid]);

  // Scroll to bottom on new messages
  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [data?.messages.length]);

  const messages = data?.messages ?? [];

  return (
    <div style={styles.container}>
      <div style={styles.messageList}>
        {loading && <p style={{ color: '#9ca3af', textAlign: 'center' }}>Loading messages…</p>}

        {messages.map((message) =>
          message.is_automated ? (
            <AutomatedEventMessage key={message.id} message={message} />
          ) : (
            <MessageBubble
              key={message.id}
              message={message}
              isOwn={message.sender_id === user?.uid}
              senderLabel={otherParty}
            />
          )
        )}

        <div ref={bottomRef} />
      </div>

      <MessageComposer
        conversationId={conversationId}
        senderId={user?.uid ?? ''}
        apartmentId={apartmentId}
      />
    </div>
  );
}
