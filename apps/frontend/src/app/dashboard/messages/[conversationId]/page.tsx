'use client';

import { use } from 'react';
import { useQuery } from '@apollo/client';
import { useAuthUser } from '@/components/auth/hooks/auth.hook';
import { describeConversation } from '@/lib/conversations';
import { GET_CONVERSATION } from '@/graphql/queries/messages-queries';
import { ConversationThread } from '@/components/messages/ConversationThread';
import { ArrowLeft } from 'lucide-react';
import Link from 'next/link';

export default function ConversationThreadPage({ 
  params 
}: { 
  params: Promise<{ conversationId: string }> 
}) {
  const { conversationId } = use(params);
  const { user } = useAuthUser();

  const { data, loading } = useQuery(GET_CONVERSATION, {
    variables: { conversationId },
    skip: !user?.uid,
  });

  const conversation = data?.conversations?.[0];

  if (loading) {
    return (
      <div className="flex h-full items-center justify-center p-8">
        <p className="text-muted-foreground animate-pulse">Loading thread...</p>
      </div>
    );
  }

  if (!conversation) {
    return (
      <div className="flex h-full items-center justify-center p-8 flex-col gap-4">
        <p className="text-muted-foreground">Conversation not found.</p>
        <Link href="/dashboard/messages" className="text-primary hover:underline">
          Return to Inbox
        </Link>
      </div>
    );
  }

  const { otherParty, subject } = describeConversation(conversation, user?.uid);

  return (
    <div className="flex flex-col h-[calc(100vh-64px)] max-w-3xl mx-auto w-full bg-background border-x">
      <div className="p-4 border-b flex items-center gap-4 sticky top-0 bg-background z-10">
        <Link 
          href="/dashboard/messages" 
          className="p-2 hover:bg-muted rounded-full transition-colors"
        >
          <ArrowLeft className="w-5 h-5" />
        </Link>
        <div>
          <h2 className="font-semibold">{otherParty}</h2>
          <p className="text-xs text-muted-foreground">{subject}</p>
        </div>
      </div>
      
      <div className="flex-1 overflow-hidden">
        <ConversationThread 
          conversationId={conversationId} 
          apartmentId={conversation.apartment?.id}
          otherParty={otherParty} 
        />
      </div>
    </div>
  );
}
