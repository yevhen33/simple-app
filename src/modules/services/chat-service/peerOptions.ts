import type { PeerOptions } from 'peerjs';

type PageLocation = Pick<Location, 'hostname' | 'port' | 'protocol'>;

/** Our own signalling server (mounted at /peerjs on the app's origin) and our STUN/TURN. */
export function peerOptions(location: PageLocation, iceServers: RTCIceServer[]): PeerOptions {
  const secure = location.protocol === 'https:';
  return {
    host: location.hostname,
    port: location.port ? Number(location.port) : secure ? 443 : 80,
    path: '/peerjs',
    secure,
    config: { iceServers }
  };
}

/** What to tell the user for a PeerJS error type; null for errors that need no notice. */
export function videoProblemMessage(type: string): string | null {
  switch (type) {
    case 'browser-incompatible':
      return 'Your browser does not support video calls.';
    case 'network':
    case 'server-error':
    case 'socket-error':
    case 'socket-closed':
      return 'The video connection was lost. Reload the page to try again.';
    case 'webrtc':
      return 'Could not connect the call: your network may be blocking it.';
    case 'peer-unavailable':
      // Someone left just as we called them
      return null;
    default:
      return 'Video calls are unavailable right now.';
  }
}
