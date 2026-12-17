import { elementCreate } from '../../helper/utils/elementCreate.ts';
import { escapeHtml } from '../../helper/utils/escapeHtml.ts';
import { CHAT_PAGE_SIZE, DataService } from '../dataService.ts';
import { getChatSocket, UNAUTHORIZED, type ChatMessage, type ChatSocket } from './chatSocket.ts';

function hasMessage(parent: HTMLElement, id: string): boolean {
  return [...parent.querySelectorAll<HTMLElement>('[data-message]')].some(
    element => element.dataset.message === id
  );
}

export function renderChatMessage(data: ChatMessage, currentUserId: string): HTMLElement {
  const message = elementCreate({
    elem: 'div',
    class: data.userId === currentUserId ? 'chat-message, author' : 'chat-message',
    content: `<span class="chat-message_name">${escapeHtml(data.name)}</span>
      <span class="chat-message_text">${escapeHtml(data.message)}</span>`
  });
  message.dataset.message = data._id;
  message.title = new Date(data.created).toLocaleString();
  return message;
}

const NOTICE_MS = 5000;
const RETRY_MS = 5000;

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
      // It may already be there if it arrived with the history
      if (hasMessage(parent, data._id)) return;
      parent.append(renderChatMessage(data, currentUserId));
      parent.scrollTop = parent.scrollHeight;
    });
  },
  /**
   * Shows the latest history in `parent`, with a button above it for earlier messages.
   * Inserted with aria-busy set, so screen readers don't read out the whole history.
   */
  chatHistory: async (parent: HTMLElement, currentUserId: string): Promise<void> => {
    const earlier = elementCreate({
      elem: 'button',
      class: 'chat-earlier',
      text: 'Load earlier messages'
    });
    earlier.type = 'button';
    earlier.hidden = true;

    const loadPage = async (before?: string): Promise<void> => {
      const page = await DataService.getChatMessages(before);
      const height = parent.scrollHeight;
      parent.setAttribute('aria-busy', 'true');
      const fresh = page.filter(message => !hasMessage(parent, message._id)).reverse();
      earlier.after(...fresh.map(message => renderChatMessage(message, currentUserId)));
      parent.removeAttribute('aria-busy');
      earlier.hidden = page.length < CHAT_PAGE_SIZE;
      // The first page scrolls to the newest message; earlier ones keep the reader in place
      parent.scrollTop = before ? parent.scrollHeight - height : parent.scrollHeight;
    };

    earlier.addEventListener('click', () => {
      const oldest = parent.querySelector<HTMLElement>('[data-message]')?.dataset.message;
      earlier.disabled = true;
      loadPage(oldest)
        .catch((err: unknown) => console.error('Loading earlier messages failed', err))
        .finally(() => {
          earlier.disabled = false;
        });
    });
    parent.prepend(earlier);
    await loadPage();
  }
};
