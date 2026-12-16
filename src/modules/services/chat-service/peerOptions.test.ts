import { describe, expect, it } from 'vitest';
import { peerOptions, videoProblemMessage } from './peerOptions.ts';

describe('peerOptions', () => {
  const ice = [{ urls: 'stun:s' }];

  it('points PeerJS at our own server on the page origin', () => {
    expect(peerOptions({ hostname: 'app.example.com', port: '', protocol: 'https:' }, ice)).toEqual(
      {
        host: 'app.example.com',
        port: 443,
        path: '/peerjs',
        secure: true,
        config: { iceServers: ice }
      }
    );
    expect(
      peerOptions({ hostname: 'localhost', port: '7000', protocol: 'http:' }, [])
    ).toMatchObject({ port: 7000, secure: false });
  });

  it('explains connection problems and ignores a peer who just left', () => {
    expect(videoProblemMessage('webrtc')).toMatch(/network/);
    expect(videoProblemMessage('socket-closed')).toMatch(/Reload/);
    expect(videoProblemMessage('peer-unavailable')).toBeNull();
  });
});
