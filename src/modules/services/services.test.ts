import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Post } from '../../types.ts';
import { ApiError, DataService } from './dataService.ts';
import { PostService } from './post-service/postService.ts';
import { LOGOUT_FAILED_MESSAGE, logout } from './form-service/auth/exitBtn.ts';
import { userDelete } from './user-service/userDelete.ts';
import * as chatSocketModule from './chat-service/chatSocket.ts';
import { UNAUTHORIZED, type ChatSocket } from './chat-service/chatSocket.ts';
import { SocketService } from './chat-service/socketService.ts';

const post: Post = {
  _id: 'p1',
  titlePost: '',
  descriptionPost: '',
  imageSrc: '',
  created: '',
  user: 'u2',
  likes: ['u2']
};

beforeEach(() => {
  // The signed-in user lives in module memory, so clearing localStorage is not enough
  DataService.clearSession();
  localStorage.clear();
  window.location.hash = '';
  DataService.installCurrentUser({ _id: 'u1', login: 'a@b.c', name: 'Ann', foto: '' });
});

describe('PostService.postLike', () => {
  function likeButton(liked: boolean) {
    const like = document.createElement('div');
    like.dataset.post = 'p1';
    like.classList.toggle('like', liked);
    const counter = document.createElement('span');
    return { like, counter };
  }

  it('likes the post and shows the count the server returns', async () => {
    const updateLikes = vi
      .spyOn(DataService, 'updateLikes')
      .mockResolvedValue({ ...post, likes: ['u2', 'u1'] });
    const { like, counter } = likeButton(false);

    await PostService.postLike(like, counter);

    expect(updateLikes).toHaveBeenCalledWith('p1', true);
    expect(like.classList.contains('like')).toBe(true);
    expect(counter.textContent).toBe('2');
  });

  it('removes the like', async () => {
    const updateLikes = vi
      .spyOn(DataService, 'updateLikes')
      .mockResolvedValue({ ...post, likes: ['u2'] });
    const { like, counter } = likeButton(true);

    await PostService.postLike(like, counter);

    expect(updateLikes).toHaveBeenCalledWith('p1', false);
    expect(like.classList.contains('like')).toBe(false);
    expect(counter.textContent).toBe('1');
  });
});

describe('PostService.showLikes', () => {
  it('lists likers with escaped names and closes on click', () => {
    const card = document.createElement('div');
    card.className = 'feed-post';
    const counter = document.createElement('span');
    card.append(counter);

    PostService.showLikes(
      counter,
      '.feed-post',
      [{ _id: 'u2', name: '<b>Bob</b>', foto: '' }],
      'Likes'
    );

    expect(card.querySelector('b')).toBeNull();
    expect(card.querySelector('.feed-popup_user_name')?.textContent).toBe('<b>Bob</b>');
    (card.querySelector('.feed-popup_close') as HTMLElement).click();
    expect(card.querySelector('.feed-popup')).toBeNull();
  });
});

describe('userDelete', () => {
  function button(userId: string) {
    const wrapper = document.createElement('div');
    wrapper.className = 'user';
    const btn = document.createElement('button');
    btn.dataset.user = userId;
    wrapper.append(btn);
    document.body.replaceChildren(wrapper);
    return btn;
  }

  it('signs out after deleting yourself', async () => {
    vi.spyOn(DataService, 'deleteUser').mockResolvedValue('Delete');
    const signOut = vi.spyOn(DataService, 'signOut').mockResolvedValue('Signed out');
    await userDelete(button('u1'), '#login');

    expect(signOut).toHaveBeenCalledOnce();
    expect(DataService.getCurrent()).toBeNull();
    expect(window.location.hash).toBe('#login');
  });

  it('stays signed in after deleting someone else', async () => {
    vi.spyOn(DataService, 'deleteUser').mockResolvedValue('Delete');
    await userDelete(button('u2'), '#all');

    expect(DataService.getCurrent()?._id).toBe('u1');
    expect(document.querySelector('.user')).toBeNull();
    expect(window.location.hash).toBe('#all');
  });
});

describe('logout', () => {
  it('stays signed in and tells the user when the server call fails', async () => {
    vi.spyOn(DataService, 'signOut').mockRejectedValue(new Error('offline'));
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const alert = vi.spyOn(window, 'alert').mockImplementation(() => undefined);
    window.location.hash = '#feed';

    await logout();

    expect(consoleError).toHaveBeenCalled();
    expect(alert).toHaveBeenCalledWith(LOGOUT_FAILED_MESSAGE);
    expect(DataService.getCurrent()?._id).toBe('u1');
    expect(window.location.hash).toBe('#feed');
  });

  it('treats an already expired session as signed out', async () => {
    vi.spyOn(DataService, 'signOut').mockRejectedValue(new ApiError(401, 'Not signed in'));
    const consoleError = vi.spyOn(console, 'error');

    await logout();

    expect(consoleError).not.toHaveBeenCalled();
    expect(DataService.getCurrent()).toBeNull();
    expect(window.location.hash).toBe('#login');
  });
});

describe('SocketService.connect', () => {
  function fakeSocket({ active = false } = {}) {
    const handlers: Array<[string, (arg?: unknown) => void]> = [];
    const socket = {
      active,
      connected: false,
      on: (event: string, handler: (arg?: unknown) => void) => handlers.push([event, handler]),
      emit: vi.fn(),
      connect: vi.fn(),
      disconnect: vi.fn()
    };
    const fire = (event: string, arg?: unknown) => {
      for (const [name, handler] of handlers) if (name === event) handler(arg);
    };
    return { socket, chatSocket: socket as unknown as ChatSocket, fire };
  }

  it('joins the chat without sending who the user is', () => {
    const { socket, chatSocket, fire } = fakeSocket();
    SocketService.connect(chatSocket);
    fire('connect');
    expect(socket.emit).toHaveBeenCalledWith('connectUser');
  });

  it('sends the user to the login page when the server refuses the session', () => {
    const { socket, chatSocket, fire } = fakeSocket();
    window.location.hash = '#chat';
    SocketService.connect(chatSocket);

    fire('connect_error', new Error(UNAUTHORIZED));

    expect(socket.disconnect).toHaveBeenCalled();
    expect(DataService.getCurrent()).toBeNull();
    expect(window.location.hash).toBe('#login');
  });

  it('leaves transport errors to socket.io, which is still retrying', () => {
    vi.useFakeTimers();
    const { socket, chatSocket, fire } = fakeSocket({ active: true });
    window.location.hash = '#chat';
    SocketService.connect(chatSocket);

    fire('connect_error', new Error('xhr poll error'));
    vi.runAllTimers();

    expect(socket.connect).not.toHaveBeenCalled();
    expect(socket.disconnect).not.toHaveBeenCalled();
    expect(window.location.hash).toBe('#chat');
    vi.useRealTimers();
  });

  it('retries later when the server turned the handshake down for another reason', () => {
    vi.useFakeTimers();
    const { socket, chatSocket, fire } = fakeSocket();
    vi.spyOn(chatSocketModule, 'getChatSocket').mockReturnValue(chatSocket);
    SocketService.connect(chatSocket);

    fire('connect_error', new Error('server_error'));
    expect(socket.connect).not.toHaveBeenCalled();
    vi.runAllTimers();

    expect(socket.connect).toHaveBeenCalledOnce();
    vi.useRealTimers();
  });

  it('does not reconnect a socket the user already left', () => {
    vi.useFakeTimers();
    const { socket, chatSocket, fire } = fakeSocket();
    vi.spyOn(chatSocketModule, 'getChatSocket').mockReturnValue(null);
    SocketService.connect(chatSocket);

    fire('connect_error', new Error('server_error'));
    vi.runAllTimers();

    expect(socket.connect).not.toHaveBeenCalled();
    vi.useRealTimers();
  });
});
