import type { Server as HttpServer } from 'node:http';
import { Server } from 'socket.io';

interface ChatUser {
  userId: string;
  name: string;
}

interface ChatMessage extends ChatUser {
  message: string;
}

export interface ServerToClientEvents {
  updateUsers: (count: number) => void;
  newUserConnect: (data: { descr: string }) => void;
  'chat message': (data: ChatMessage) => void;
  'user-connected': (peerId: string) => void;
  'user-disconnected': (peerId: string) => void;
}

export interface ClientToServerEvents {
  connectUser: (data: ChatUser) => void;
  'chat message': (data: ChatMessage) => void;
  'join-room': (roomId: string, peerId: string) => void;
}

export function attachSocket(
  httpServer: HttpServer
): Server<ClientToServerEvents, ServerToClientEvents> {
  const io = new Server<ClientToServerEvents, ServerToClientEvents>(httpServer);
  // userId -> number of open connections, so a second tab doesn't double-count a user
  const online = new Map<string, number>();
  const emitCount = () => io.emit('updateUsers', online.size);

  io.on('connection', socket => {
    let chatUser: ChatUser | undefined;

    socket.on('connectUser', data => {
      if (chatUser) return;
      chatUser = { userId: String(data.userId), name: String(data.name) };
      const connections = online.get(chatUser.userId) ?? 0;
      online.set(chatUser.userId, connections + 1);
      emitCount();
      if (connections === 0) {
        socket.emit('newUserConnect', { descr: `Hey ${chatUser.name}, welcome!` });
        socket.broadcast.emit('newUserConnect', { descr: `${chatUser.name}, connected!` });
      }
    });

    socket.on('chat message', data => {
      io.emit('chat message', {
        message: String(data.message),
        name: String(data.name),
        userId: String(data.userId)
      });
    });

    socket.on('join-room', (roomId, peerId) => {
      socket.join(roomId);
      socket.broadcast.to(roomId).emit('user-connected', peerId);
      socket.on('disconnect', () => {
        socket.broadcast.to(roomId).emit('user-disconnected', peerId);
      });
    });

    socket.on('disconnect', () => {
      if (!chatUser) return;
      const connections = (online.get(chatUser.userId) ?? 1) - 1;
      if (connections > 0) {
        online.set(chatUser.userId, connections);
      } else {
        online.delete(chatUser.userId);
        socket.broadcast.emit('newUserConnect', { descr: `${chatUser.name}, Disconnected!` });
      }
      emitCount();
    });
  });

  return io;
}
