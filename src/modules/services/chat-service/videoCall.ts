import type { MediaConnection } from 'peerjs';
import { VideoService, type Peers } from './videoService.ts';

/** The parts of a PeerJS Peer the call needs; a fake in tests. */
export interface CallPeer {
  on(event: 'open', listener: (peerId: string) => void): unknown;
  on(event: 'call', listener: (call: MediaConnection) => void): unknown;
  call(peerId: string, stream: MediaStream): MediaConnection;
}

/** The parts of the chat socket the call needs; a fake in tests. */
export interface CallSocket {
  on(event: 'user-connected' | 'user-disconnected', listener: (peerId: string) => void): unknown;
  emit(event: 'join-room', roomId: string, peerId: string): unknown;
}

export interface VideoCallOptions {
  peer: CallPeer;
  socket: CallSocket;
  /** Our camera and microphone; null when they are unavailable or refused. */
  localStream: Promise<MediaStream | null>;
  parent: HTMLElement;
  roomId: string;
  peers: Peers;
}

function showRemote(parent: HTMLElement, call: MediaConnection): void {
  const video = document.createElement('video');
  call.on('stream', stream => VideoService.addVideoStream(parent, video, stream));
  call.on('close', () => video.remove());
}

/**
 * Joins the video room. Every listener is registered before anything is announced:
 * a call or a "user-connected" that arrives while the camera prompt is still open
 * waits for the stream instead of being lost.
 */
export function startVideoCall({
  peer,
  socket,
  localStream,
  parent,
  roomId,
  peers
}: VideoCallOptions): void {
  /** Remembers a call, made or answered, so it can be ended when the other side leaves. */
  const track = (peerId: string, call: MediaConnection): void => {
    peers.set(peerId, call);
    call.on('close', () => {
      // The same person may have called again meanwhile
      if (peers.get(peerId) === call) peers.delete(peerId);
    });
  };

  peer.on('call', call => {
    track(call.peer, call);
    void localStream.then(stream => {
      // The caller left while the camera prompt was open
      if (peers.get(call.peer) !== call) return;
      // Without a camera we still see and hear the others
      if (stream) call.answer(stream);
      else call.answer();
      showRemote(parent, call);
    });
  });

  // Whoever is already in the room calls the newcomer
  socket.on('user-connected', peerId => {
    void localStream.then(stream => {
      if (!stream) return;
      const call = peer.call(peerId, stream);
      showRemote(parent, call);
      track(peerId, call);
    });
  });

  socket.on('user-disconnected', peerId => {
    peers.get(peerId)?.close();
    peers.delete(peerId);
  });

  const peerId = new Promise<string>(resolve => peer.on('open', resolve));
  // Announce ourselves only once we can answer: the others call as soon as they hear of us
  void Promise.all([peerId, localStream]).then(([id]) => socket.emit('join-room', roomId, id));
}
