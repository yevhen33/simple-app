import { afterEach, describe, expect, it, vi } from 'vitest';
import { CHAT_PAGE_SIZE, DataService } from '../dataService.ts';
import type { ChatMessage, ChatSocket } from './chatSocket.ts';
import { SocketService } from './socketService.ts';

const message = (n: number, userId = 'u2'): ChatMessage => ({
  _id: `id${String(n).padStart(3, '0')}`,
  message: `m${n}`,
  created: '2026-01-01T00:00:00.000Z',
  userId,
  name: userId === 'u1' ? 'Ann' : 'Bob'
});

/** Newest first, like the server. */
const page = (from: number, to: number) =>
  Array.from({ length: to - from + 1 }, (_, i) => message(to - i));

const texts = (parent: HTMLElement) =>
  [...parent.querySelectorAll('.chat-message_text')].map(element => element.textContent);

afterEach(() => vi.restoreAllMocks());

describe('chat history', () => {
  it('shows the latest messages oldest first, and none twice', async () => {
    vi.spyOn(DataService, 'getChatMessages').mockResolvedValue(page(1, 3));
    const parent = document.createElement('div');

    await SocketService.chatHistory(parent, 'u1');

    expect(texts(parent)).toEqual(['m1', 'm2', 'm3']);
    expect(parent.querySelector<HTMLButtonElement>('.chat-earlier')?.hidden).toBe(true);
    expect(parent.hasAttribute('aria-busy')).toBe(false);
  });

  it('loads earlier pages above, older than the oldest shown', async () => {
    const get = vi
      .spyOn(DataService, 'getChatMessages')
      .mockResolvedValueOnce(page(51, 50 + CHAT_PAGE_SIZE))
      .mockResolvedValueOnce(page(1, 50));
    const parent = document.createElement('div');
    await SocketService.chatHistory(parent, 'u1');
    const earlier = parent.querySelector<HTMLButtonElement>('.chat-earlier');
    expect(earlier?.hidden).toBe(false);

    earlier?.click();

    await vi.waitFor(() => expect(texts(parent)).toHaveLength(100));
    expect(get).toHaveBeenLastCalledWith('id051');
    expect(texts(parent).slice(0, 2)).toEqual(['m1', 'm2']);
    expect(texts(parent).at(-1)).toBe('m100');
  });

  it('skips a live message that already came with the history', async () => {
    vi.spyOn(DataService, 'getChatMessages').mockResolvedValue(page(1, 2));
    const parent = document.createElement('div');
    const handlers: Record<string, (data: ChatMessage) => void> = {};
    const socket = {
      on: (event: string, handler: (data: ChatMessage) => void) => (handlers[event] = handler)
    } as unknown as ChatSocket;
    SocketService.chatMessage(parent, 'u1', socket);
    await SocketService.chatHistory(parent, 'u1');

    handlers['chat message']?.(message(2));
    handlers['chat message']?.(message(3, 'u1'));

    expect(texts(parent)).toEqual(['m1', 'm2', 'm3']);
    expect(parent.querySelector('[data-message=id003]')?.classList.contains('author')).toBe(true);
  });
});
