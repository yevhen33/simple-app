import type { MediaConnection, Peer } from 'peerjs';

export type Peers = Map<string, MediaConnection>;

export const VideoService = {
  addVideoStream: (parent: HTMLElement, video: HTMLVideoElement, stream: MediaStream): void => {
    video.srcObject = stream;
    video.addEventListener('loadedmetadata', () => {
      video.play().catch((err: unknown) => console.warn('Video playback failed', err));
    });
    parent.append(video);
  },
  connectToNewUser: (
    parent: HTMLElement,
    peers: Peers,
    myPeer: Peer,
    userId: string,
    stream: MediaStream
  ): void => {
    const call = myPeer.call(userId, stream);
    const video = document.createElement('video');
    call.on('stream', userVideoStream =>
      VideoService.addVideoStream(parent, video, userVideoStream)
    );
    call.on('close', () => video.remove());
    peers.set(userId, call);
  }
};
