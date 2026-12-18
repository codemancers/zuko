import { api } from '@/lib/api';

export interface ChatDescriptor {
  id: string;
  eve_session_id: string | null;
  title: string;
  created_at: string;
}

/**
 * Create a chat, or return the one already created by a retried call with the same requestKey.
 * Safe to call again if it throws: the same requestKey always resolves to the same chat and,
 * through it, the same eve session.
 */
export function createChat(requestKey: string): Promise<ChatDescriptor> {
  return api<ChatDescriptor>('/api/v1/chats', { method: 'POST', json: { request_key: requestKey } });
}
