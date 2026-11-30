import { useQuery } from '@tanstack/react-query';

import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';

/** Nombre de notifications non lues (rafraîchi chaque minute, comme sur le site). */
export function useUnread(): number {
  const { status } = useAuth();
  const query = useQuery({
    queryKey: ['unread'],
    enabled: status === 'signedIn',
    queryFn: () => api<{ unread: number }>('notifications/inbox/unread'),
    refetchInterval: 60_000,
  });
  return status === 'signedIn' ? (query.data?.unread ?? 0) : 0;
}
