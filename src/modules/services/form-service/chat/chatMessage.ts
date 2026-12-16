import { qs } from '../../../helper/utils/dom.ts';
import { getChatSocket } from '../../chat-service/chatSocket.ts';

export function chatMessage(form: HTMLFormElement): void {
  const socket = getChatSocket();
  if (!socket) throw new Error('Chat is not connected');

  const input = qs<HTMLInputElement>(form, '#message');
  // The server adds the sender from the session
  socket.emit('chat message', { message: input.value });
  input.value = '';
}
