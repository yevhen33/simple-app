import { Peer } from 'peerjs';
import {
  closeChatSocket,
  openChatSocket,
  type ChatSocket
} from '../../../services/chat-service/chatSocket.ts';
import { SocketService } from '../../../services/chat-service/socketService.ts';
import { VideoService, type Peers } from '../../../services/chat-service/videoService.ts';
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

  private videoChat(parent: HTMLElement, socket: ChatSocket): void {
    const myPeer = new Peer();
    const peers: Peers = new Map();
    this.peer = myPeer;

    const myVideo = document.createElement('video');
    myVideo.muted = true;

    navigator.mediaDevices
      .getUserMedia({ video: true, audio: true })
      .then(stream => {
        // The user may have left the page while the permission prompt was open
        if (this.peer !== myPeer) {
          stream.getTracks().forEach(track => track.stop());
          return;
        }
        this.stream = stream;
        VideoService.addVideoStream(parent, myVideo, stream);
        myPeer.on('call', call => {
          call.answer(stream);
          const video = document.createElement('video');
          call.on('stream', userStream => VideoService.addVideoStream(parent, video, userStream));
        });
        SocketService.connectNewStream(parent, peers, myPeer, stream, socket);
      })
      .catch((err: unknown) => {
        console.warn('Camera or microphone is unavailable', err);
        parent.append(
          elementCreate({ elem: 'div', class: 'video-id', text: "Sorry, video doesn't work" })
        );
      });

    SocketService.disconnectStream(peers, socket);
    myPeer.on('open', peerId => socket.emit('join-room', ROOM_ID, peerId));
  }

  render(): HTMLElement {
    setPageLayout({ main: true, chats: true, header: true });
    const user = DataService.requireCurrent();
    const socket = openChatSocket();
    SocketService.connect(socket);

    const wrapperVideo = elementCreate({ elem: 'div', class: 'video' });
    this.videoChat(wrapperVideo, socket);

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
