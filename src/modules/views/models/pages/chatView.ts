import { Peer } from 'peerjs';
import {
  closeChatSocket,
  getChatSocket,
  openChatSocket,
  type ChatSocket
} from '../../../services/chat-service/chatSocket.ts';
import { SocketService } from '../../../services/chat-service/socketService.ts';
import { peerOptions, videoProblemMessage } from '../../../services/chat-service/peerOptions.ts';
import { startVideoCall } from '../../../services/chat-service/videoCall.ts';
import { VideoService } from '../../../services/chat-service/videoService.ts';
import { DataService } from '../../../services/dataService.ts';
import { setPageLayout } from '../../../helper/utils/dom.ts';
import { elementCreate } from '../../../helper/utils/elementCreate.ts';
import { chatFormView } from '../../templates/chat-template/chatForm.ts';
import type { View } from './baseView.ts';

// Must match VIDEO_ROOM in server/socket.ts: the server accepts no other room
const ROOM_ID = '0909';

class ChatView implements View {
  private peer: Peer | null = null;
  private stream: MediaStream | null = null;

  private showVideoProblem(parent: HTMLElement, text: string): void {
    // One notice at a time: several errors usually share one cause
    parent.querySelector('.video-id')?.remove();
    parent.append(elementCreate({ elem: 'div', class: 'video-id', text }));
  }

  private async videoChat(parent: HTMLElement, socket: ChatSocket): Promise<void> {
    const iceServers = await DataService.getIceServers().catch((err: unknown) => {
      // Calls on the same network still work with no STUN/TURN at all
      console.warn('Could not load STUN/TURN servers', err);
      return [];
    });
    // The user may have left the chat while the servers were loading
    if (getChatSocket() !== socket) return;
    const myPeer = new Peer(peerOptions(window.location, iceServers));
    this.peer = myPeer;
    myPeer.on('error', err => {
      const text = videoProblemMessage(err.type);
      if (text) this.showVideoProblem(parent, text);
    });

    const localStream = navigator.mediaDevices
      .getUserMedia({ video: true, audio: true })
      .then(stream => {
        // The user may have left the page while the permission prompt was open
        if (this.peer !== myPeer) {
          stream.getTracks().forEach(track => track.stop());
          return null;
        }
        this.stream = stream;
        const myVideo = document.createElement('video');
        myVideo.muted = true;
        VideoService.addVideoStream(parent, myVideo, stream);
        return stream;
      })
      .catch((err: unknown) => {
        console.warn('Camera or microphone is unavailable', err);
        this.showVideoProblem(
          parent,
          'Camera or microphone is unavailable: you can still see and hear the others.'
        );
        return null;
      });

    startVideoCall({
      peer: myPeer,
      socket,
      localStream,
      parent,
      roomId: ROOM_ID,
      peers: new Map()
    });
  }

  render(): HTMLElement {
    setPageLayout({ main: true, chats: true, header: true });
    const user = DataService.requireCurrent();
    const socket = openChatSocket();
    SocketService.connect(socket);

    const wrapperVideo = elementCreate({ elem: 'div', class: 'video' });
    this.videoChat(wrapperVideo, socket).catch((err: unknown) => {
      console.error('Starting the video call failed', err);
      this.showVideoProblem(wrapperVideo, 'Video calls are unavailable right now.');
    });

    const connected = elementCreate({ elem: 'div', class: 'chat-connect' });
    SocketService.connectUsers(connected, socket);

    const notice = elementCreate({
      elem: 'div',
      class: 'chat-new',
      attName: 'aria-live',
      att: 'polite'
    });
    SocketService.connectNewUser(notice, socket);

    const messages = elementCreate({
      elem: 'div',
      class: 'chat-container',
      attName: 'aria-live',
      att: 'polite'
    });
    SocketService.chatMessage(messages, user._id, socket);
    SocketService.chatHistory(messages, user._id).catch((err: unknown) =>
      console.error('Loading the chat history failed', err)
    );

    const formWrapper = elementCreate({ elem: 'div', class: 'chat-form' });
    formWrapper.append(
      elementCreate({ elem: 'div', class: 'chat-form_name', text: user.name }),
      chatFormView(user._id)
    );

    const wrapperChat = elementCreate({ elem: 'div', class: 'chat' });
    wrapperChat.append(connected, notice, messages, formWrapper);

    const wrapper = elementCreate({ elem: 'div', class: 'wrapper' });
    wrapper.append(wrapperVideo, wrapperChat);
    return wrapper;
  }

  destroy(): void {
    closeChatSocket();
    this.stream?.getTracks().forEach(track => track.stop());
    this.stream = null;
    this.peer?.destroy();
    this.peer = null;
  }
}

export const chatPage = new ChatView();
