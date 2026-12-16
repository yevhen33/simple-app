import type { Peer } from 'peerjs';
import { elementCreate } from '../../helper/utils/elementCreate.ts';
import { escapeHtml } from '../../helper/utils/escapeHtml.ts';
import { DataService } from '../dataService.ts';
import { getChatSocket, UNAUTHORIZED, type ChatSocket } from './chatSocket.ts';
import { VideoService, type Peers } from './videoService.ts';

const NOTICE_MS = 5000;
const RETRY_MS = 5000;
// Gives the new peer time to register its "call" handler before we call it
const NEW_PEER_DELAY_MS = 1000;

export const SocketService = {
  connect: (socket: ChatSocket): void => {
    socket.on('connect', () => socket.emit('connectUser'));
    socket.on('connect_error', err => {
      if (err.message !== UNAUTHORIZED) return;
      // A rejected handshake will not succeed on retry; the session has to be renewed first
      socket.disconnect();
      DataService.clearSession();
      window.location.hash = '#login';
    });
    socket.on('connect_error', () => {
      // socket.io retries transport errors itself, but not a handshake the server turned down
      if (socket.active) return;
      setTimeout(() => {
        // The user may have left the chat page meanwhile
        if (getChatSocket() === socket && !socket.connected) socket.connect();
      }, RETRY_MS);
    });
  },
  connectUsers: (parent: HTMLElement, socket: ChatSocket): void => {
    socket.on('updateUsers', count => {
      parent.textContent = `Now ${count} users connected!`;
    });
  },
  connectNewUser: (parent: HTMLElement, socket: ChatSocket): void => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    socket.on('newUserConnect', data => {
      parent.textContent = data.descr;
      parent.style.opacity = '1';
      clearTimeout(timer);
      timer = setTimeout(() => {
        parent.style.opacity = '0';
      }, NOTICE_MS);
    });
  },
  chatMessage: (parent: HTMLElement, currentUserId: string, socket: ChatSocket): void => {
    socket.on('chat message', data => {
      const message = elementCreate({
        elem: 'div',
        class: data.userId === currentUserId ? 'chat-message, author' : 'chat-message',
        content: `<span class="chat-message_name">${escapeHtml(data.name)}</span>
          <span class="chat-message_text">${escapeHtml(data.message)}</span>`
      });
      parent.append(message);
      parent.scrollTo(0, parent.scrollHeight);
    });
  },
  connectNewStream: (
    parent: HTMLElement,
    peers: Peers,
    myPeer: Peer,
    stream: MediaStream,
    socket: ChatSocket
  ): void => {
    socket.on('user-connected', userId => {
      setTimeout(() => {
        VideoService.connectToNewUser(parent, peers, myPeer, userId, stream);
      }, NEW_PEER_DELAY_MS);
    });
  },
  disconnectStream: (peers: Peers, socket: ChatSocket): void => {
    socket.on('user-disconnected', userId => {
      peers.get(userId)?.close();
      peers.delete(userId);
    });
  }
};
