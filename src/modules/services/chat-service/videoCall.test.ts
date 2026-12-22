import type { MediaConnection } from 'peerjs';
import { describe, expect, it, vi } from 'vitest';
import { startVideoCall, type CallPeer, type CallSocket } from './videoCall.ts';

type Listener = (...args: never[]) => void;

/** Minimal event emitter standing in for a PeerJS Peer, a MediaConnection or a socket. */
function emitter() {
  const listeners = new Map<string, Listener[]>();
  return {
    on(event: string, listener: Listener) {
      listeners.set(event, [...(listeners.get(event) ?? []), listener]);
      return this;
    },
    fire(event: string, ...args: unknown[]) {
      for (const listener of listeners.get(event) ?? [])
        (listener as (...a: unknown[]) => void)(...args);
    }
  };
}

function fakeCall(from = 'their-peer') {
  return Object.assign(emitter(), { peer: from, answer: vi.fn(), close: vi.fn() });
}

function setup() {
  const peer = Object.assign(emitter(), { call: vi.fn(() => fakeCall()) });
  const socket = Object.assign(emitter(), { emit: vi.fn() });
  let resolveStream: (stream: MediaStream | null) => void = () => undefined;
  const localStream = new Promise<MediaStream | null>(resolve => (resolveStream = resolve));
  const parent = document.createElement('div');
  const peers = new Map<string, MediaConnection>();
  startVideoCall({
    peer: peer as unknown as CallPeer,
    socket: socket as unknown as CallSocket,
    localStream,
    parent,
    roomId: 'room',
    peers
  });
  return { peer, socket, resolveStream, peers };
}

const stream = {} as MediaStream;
const settle = () => new Promise(resolve => setTimeout(resolve, 0));

describe('startVideoCall', () => {
  it('joins the room only once both the peer id and the camera are ready', async () => {
    const { peer, socket, resolveStream } = setup();

    peer.fire('open', 'my-peer');
    await settle();
    expect(socket.emit).not.toHaveBeenCalled();

    resolveStream(stream);
    await settle();
    expect(socket.emit).toHaveBeenCalledWith('join-room', 'room', 'my-peer');
  });

  it('answers a call that arrived while the camera prompt was open', async () => {
    const { peer, resolveStream } = setup();
    const call = fakeCall();

    peer.fire('call', call);
    await settle();
    expect(call.answer).not.toHaveBeenCalled();

    resolveStream(stream);
    await settle();
    expect(call.answer).toHaveBeenCalledWith(stream);
  });

  it('calls a user who connected while the camera prompt was open', async () => {
    const { peer, socket, resolveStream, peers } = setup();

    socket.fire('user-connected', 'their-peer');
    resolveStream(stream);
    await settle();

    expect(peer.call).toHaveBeenCalledWith('their-peer', stream);
    expect(peers.has('their-peer')).toBe(true);
  });

  it('without a camera still joins, answers receive-only and calls nobody', async () => {
    const { peer, socket, resolveStream } = setup();
    const call = fakeCall();

    peer.fire('open', 'my-peer');
    peer.fire('call', call);
    socket.fire('user-connected', 'their-peer');
    resolveStream(null);
    await settle();

    expect(socket.emit).toHaveBeenCalledWith('join-room', 'room', 'my-peer');
    expect(call.answer).toHaveBeenCalledWith();
    expect(peer.call).not.toHaveBeenCalled();
  });

  it('hangs up on a user who left', async () => {
    const { socket, resolveStream, peers } = setup();
    socket.fire('user-connected', 'their-peer');
    resolveStream(stream);
    await settle();
    const call = peers.get('their-peer');

    socket.fire('user-disconnected', 'their-peer');

    expect(call?.close).toHaveBeenCalled();
    expect(peers.has('their-peer')).toBe(false);
  });

  it('hangs up an answered call too, when the caller leaves', async () => {
    const { peer, socket, resolveStream, peers } = setup();
    const call = fakeCall();
    peer.fire('call', call);
    resolveStream(stream);
    await settle();
    expect(call.answer).toHaveBeenCalled();

    socket.fire('user-disconnected', 'their-peer');

    expect(call.close).toHaveBeenCalledOnce();
    expect(peers.size).toBe(0);
  });

  it('does not answer a caller who left while the camera prompt was open', async () => {
    const { peer, socket, resolveStream } = setup();
    const call = fakeCall();
    peer.fire('call', call);
    socket.fire('user-disconnected', 'their-peer');

    resolveStream(stream);
    await settle();

    expect(call.answer).not.toHaveBeenCalled();
  });

  it('a closing old call does not forget a newer one from the same person', async () => {
    const { peer, peers } = setup();
    const old = fakeCall();
    const current = fakeCall();
    peer.fire('call', old);
    peer.fire('call', current);

    old.fire('close');
    expect(peers.get('their-peer')).toBe(current);
    current.fire('close');
    expect(peers.size).toBe(0);
  });
});
