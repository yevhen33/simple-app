import { qs } from '../../../helper/utils/dom.ts';
import { getChatSocket } from '../../chat-service/chatSocket.ts';
import { DataService } from '../../dataService.ts';

export function chatMessage(form: HTMLFormElement): void {
  const socket = getChatSocket();
  if (!socket) throw new Error('Chat is not connected');

  const user = DataService.requireCurrent();
  const input = qs<HTMLInputElement>(form, '#message');
  socket.emit('chat message', { message: input.value, name: user.name, userId: user._id });
  input.value = '';
}
