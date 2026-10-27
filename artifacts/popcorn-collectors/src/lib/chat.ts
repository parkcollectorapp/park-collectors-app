import type { ChatConversation, ChatMessage } from '@workspace/api-client-react';

export function initials(name: string) {
  return name.trim().split(/\s+/).filter(Boolean).map(x => x[0]).slice(0, 2).join('').toUpperCase() || '?';
}

/** Merge messages by id, chronological. Keeps older pages when polling returns only the latest window. */
export function mergeMessages(...lists: ChatMessage[][]): ChatMessage[] {
  const map = new Map<number, ChatMessage>();
  for (const list of lists) for (const m of list) map.set(m.id, m);
  return [...map.values()].sort((a, b) => a.id - b.id);
}

export function totalUnread(list?: ChatConversation[]) {
  return (list ?? []).reduce((sum, c) => sum + (c.unreadCount > 0 ? c.unreadCount : 0), 0);
}

export function makeNonce() {
  const c = globalThis.crypto as Crypto | undefined;
  return c?.randomUUID ? c.randomUUID() : `n-${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

export function blockNotice(c: Pick<ChatConversation, 'blockedByMe' | 'blockedByThem'>) {
  if (c.blockedByMe) return 'You blocked this collector. Neither of you can send messages until you unblock them. Earlier messages are kept.';
  if (c.blockedByThem) return 'This collector is not accepting messages from you. Earlier messages are kept.';
  return '';
}

export function formatChatTime(iso: string) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const today = new Date();
  return d.toDateString() === today.toDateString()
    ? d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })
    : d.toLocaleDateString([], { month: 'short', day: 'numeric' });
}

/** Missing range: ids strictly between `after` (last known) and `before` (first loaded beyond it). */
export type Gap = { after: number; before: number };

export function detectGap(prevLast: number, fresh: ChatMessage[], freshHasMore: boolean): Gap | null {
  if (!prevLast || !fresh.length || !freshHasMore) return null;
  const first = fresh[0].id;
  if (first <= prevLast) return null; // overlaps what we already have
  return { after: prevLast, before: first };
}

/** Pages backwards from gap.before until reaching a known id or history ends. Bounded; returns any remaining gap. */
export async function catchUpGap(gap: Gap, load: (before: number) => Promise<{ messages: ChatMessage[]; hasMore: boolean }>, maxPages = 5) {
  const collected: ChatMessage[] = [];
  let cursor = gap.before;
  for (let i = 0; i < maxPages; i++) {
    const page = await load(cursor);
    const inGap = page.messages.filter(m => m.id > gap.after);
    collected.push(...inGap);
    if (!page.hasMore || !page.messages.length || inGap.length < page.messages.length) return { messages: collected, remaining: null };
    cursor = page.messages[0].id;
    if (cursor <= gap.after + 1) return { messages: collected, remaining: null };
  }
  return { messages: collected, remaining: { after: gap.after, before: cursor } as Gap };
}
