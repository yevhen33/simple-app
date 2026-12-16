import type { MediaConnection } from 'peerjs';

export type Peers = Map<string, MediaConnection>;

export const VideoService = {
  addVideoStream: (parent: HTMLElement, video: HTMLVideoElement, stream: MediaStream): void => {
    video.srcObject = stream;
    video.addEventListener('loadedmetadata', () => {
      video.play().catch((err: unknown) => console.warn('Video playback failed', err));
    });
    parent.append(video);
  }
};
