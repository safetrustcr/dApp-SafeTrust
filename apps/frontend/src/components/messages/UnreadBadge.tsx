"use client";

import { useSubscription, gql } from "@apollo/client";

const SUBSCRIBE_UNREAD_COUNT = gql`
  subscription UnreadCount {
    conversations {
      id
      unread_count
    }
  }
`;

export function UnreadBadge({ userId }: { userId?: string }) {
  const { data } = useSubscription<{ conversations: Array<{ unread_count: number }> }>(
    SUBSCRIBE_UNREAD_COUNT,
    { skip: !userId },
  );

  const count = data?.conversations.reduce((sum, { unread_count }) => sum + unread_count, 0) ?? 0;

  if (count === 0) return null;

  return (
    <div className="absolute right-2 bg-blue-500 text-white rounded-full min-w-[18px] h-4.5 flex items-center justify-center text-[10px] font-bold px-1 dark:bg-blue-600">
      {count > 9 ? "9+" : count}
    </div>
  );
}
