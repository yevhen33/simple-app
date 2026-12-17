import { io, type Socket } from 'socket.io-client';
import type { AppNotification } from '../../../types.ts';

interface ChatUser {
  userId: string;
  name: string;
}

export interface ChatMessage extends ChatUser {
  _id: string;
  message: string;
  /** ISO date. */
  created: string;
}

interface ServerToClientEvents {
  updateUsers: (count: number) => void;
  newUserConnect: (data: { descr: string }) => void;
  'chat message': (data: ChatMessage) => void;
  'user-connected': (peerId: string) => void;
  'user-disconnected': (peerId: string) => void;
  notification: (data: AppNotification) => void;
}

interface ClientToServerEvents {
  connectUser: () => void;
  'chat message': (data: { message: string }) => void;
  'join-room': (roomId: string, peerId: string) => void;
}

export type ChatSocket = Socket<ServerToClientEvents, ClientToServerEvents>;

/** The server's handshake error when there is no valid session. */
export const UNAUTHORIZED = 'unauthorized';

let socket: ChatSocket | null = null;

/** One connection per visit to the chat page, shared by the page and its message form. */
export function openChatSocket(): ChatSocket {
  closeChatSocket();
  socket = io();
  return socket;
}

export function getChatSocket(): ChatSocket | null {
  return socket;
}

export function closeChatSocket(): void {
  socket?.disconnect();
  socket = null;
}
