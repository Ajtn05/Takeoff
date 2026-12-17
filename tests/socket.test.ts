import assert from 'node:assert/strict';
import test, { type TestContext } from 'node:test';
import { MAX_QUEUE_BYTES, type ClientMessage } from '../shared/protocol';
import { TrainerSocket, HANDSHAKE_TIMEOUT_MS } from '../src/network/socket';

function fixture(context: TestContext, role: 'host' | 'controller' = 'controller') {
  const sockets: SocketStub[] = [];
  class SocketStub extends EventTarget {
    static CONNECTING = 0;
    static OPEN = 1;
    static CLOSED = 3;
    readyState = SocketStub.CONNECTING;
    bufferedAmount = 0;
    closeCount = 0;
    sent: ClientMessage[] = [];
    constructor() {
      super();
      sockets.push(this);
    }
    send(raw: string): void {
      this.sent.push(JSON.parse(raw));
    }
    // Like a proxied socket whose closing handshake stalls: no close event follows.
    close(): void {
      this.closeCount++;
    }
    failWith(code: number, reason = ''): void {
      this.readyState = SocketStub.CLOSED;
      const closed = new Event('close');
      Object.assign(closed, { code, reason });
      this.dispatchEvent(closed);
    }
    open(): void {
      this.readyState = SocketStub.OPEN;
      this.dispatchEvent(new Event('open'));
    }
    receive(message: object): void {
      this.dispatchEvent(new MessageEvent('message', { data: JSON.stringify(message) }));
    }
  }
  for (const [key, value] of Object.entries({
    location: { protocol: 'https:', host: 'example.org' },
    WebSocket: SocketStub,
  })) {
    const original = Object.getOwnPropertyDescriptor(globalThis, key);
    Object.defineProperty(globalThis, key, { configurable: true, value });
    context.after(() => {
      if (original) Object.defineProperty(globalThis, key, original);
      else Reflect.deleteProperty(globalThis, key);
    });
  }
  context.mock.timers.enable({ apis: ['setTimeout'] });
  const received: string[] = [];
  const disconnects: Array<[string, number]> = [];
  const socket = new TrainerSocket(
    { role, sessionId: 'station', token: 'token' },
    (message) => received.push(message.type),
    (reason, code) => disconnects.push([reason, code]),
  );
  context.after(() => socket.close());
  return { socket, sockets, received, disconnects };
}

test('closing an old pairing socket ignores queued events and cancels reconnects', (context) => {
  const { socket, sockets, received, disconnects } = fixture(context, 'host');
  sockets[0].open();
  assert.equal(socket.connected, true);
  sockets[0].receive({ type: 'welcome', role: 'host', generation: 1 });
  socket.close();
  sockets[0].receive({ type: 'connection', connected: false });
  sockets[0].open();
  sockets[0].failWith(1006, 'Connection lost');
  context.mock.timers.tick(10_000);
  assert.deepEqual(received, ['welcome']);
  assert.equal(disconnects.length, 0);
  assert.equal(socket.connected, false);
  assert.equal(socket.send({ type: 'ping', id: 1 }), false);
  assert.equal(sockets[0].sent.length, 1);
  assert.equal(sockets.length, 1);
});

test('socket abandons stalled connects, backs off until welcomed, and stops on 4003', (context) => {
  const { sockets, disconnects } = fixture(context);
  context.mock.timers.tick(10_000);
  assert.equal(sockets[0].closeCount, 1);
  assert.equal(sockets.length, 1);
  context.mock.timers.tick(1000);
  assert.equal(sockets.length, 2);

  sockets[1].open();
  sockets[1].failWith(4004, 'Waiting for the simulator…');
  context.mock.timers.tick(1000);
  assert.equal(sockets.length, 2);
  context.mock.timers.tick(500);
  assert.equal(sockets.length, 3);

  sockets[2].open();
  sockets[2].receive({ type: 'welcome', role: 'controller', generation: 1 });
  sockets[2].failWith(1006);
  context.mock.timers.tick(1000);
  assert.equal(sockets.length, 4);

  sockets[3].failWith(4003, 'Controller already connected');
  context.mock.timers.tick(10_000);
  assert.equal(sockets.length, 4);
  assert.equal(disconnects.at(-1)?.[0], 'Controller already connected');
});

// Render's proxy drops server close frames, so rejections must work from messages alone.
test('server error messages end the connection when the close frame never arrives', (context) => {
  const { socket, sockets, received, disconnects } = fixture(context);
  sockets[0].open();
  sockets[0].receive({ type: 'error', code: 4004, message: 'Waiting for the simulator…' });
  assert.deepEqual(disconnects, [['Waiting for the simulator…', 4004]]);
  assert.equal(sockets[0].closeCount, 1);
  assert.equal(socket.connected, false);
  assert.equal(socket.send({ type: 'ping', id: 1 }), false);
  context.mock.timers.tick(1000);
  assert.equal(sockets.length, 2);

  // An open socket that never answers the hello is abandoned and retried.
  sockets[1].open();
  context.mock.timers.tick(HANDSHAKE_TIMEOUT_MS - 1);
  assert.equal(disconnects.length, 1);
  context.mock.timers.tick(1);
  assert.equal(disconnects.at(-1)?.[1], 4000);
  context.mock.timers.tick(1500);
  assert.equal(sockets.length, 3);

  sockets[2].open();
  sockets[2].receive({ type: 'welcome', role: 'controller', generation: 1 });
  assert.deepEqual(received, ['welcome']);
  assert.equal(disconnects.length, 2);

  // A fatal rejection stops reconnecting, and a late close event is ignored.
  sockets[2].receive({ type: 'error', code: 4001, message: 'Pairing link expired or invalid' });
  sockets[2].failWith(1006);
  context.mock.timers.tick(10_000);
  assert.deepEqual(disconnects.at(-1), ['Pairing link expired or invalid', 4001]);
  assert.equal(disconnects.length, 3);
  assert.equal(sockets.length, 3);
});

test('only the current ping reply keeps a welcomed socket alive', (context) => {
  const { socket, sockets, disconnects } = fixture(context);
  const first = sockets[0];
  first.open();
  first.receive({ type: 'welcome', role: 'controller', generation: 1 });
  for (let id = 1; id <= 6; id++) {
    context.mock.timers.tick(1000);
    assert.deepEqual(first.sent.at(-1), { type: 'ping', id });
    first.receive({ type: 'pong', id });
  }
  assert.equal(disconnects.length, 0);
  context.mock.timers.tick(1000);
  context.mock.timers.tick(4999);
  first.receive({ type: 'pong', id: 6 });
  first.receive({ type: 'connection', connected: true });
  assert.equal(socket.connected, true);
  context.mock.timers.tick(1);
  assert.equal(socket.connected, false);
  assert.equal(first.closeCount, 1);
  context.mock.timers.tick(1000);
  sockets[1].open();
  assert.deepEqual(sockets[1].sent[0], first.sent[0]);
  sockets[1].receive({ type: 'welcome', role: 'controller', generation: 2 });
  first.receive({ type: 'error', code: 4003, message: 'Controller already connected' });
  first.failWith(1006);
  assert.equal(socket.connected, true);
  assert.equal(disconnects.length, 1);
});

test('queue overflow and send errors retry without waiting for a close frame', (context) => {
  const { socket, sockets, disconnects } = fixture(context, 'host');
  for (const failure of ['overflow', 'throw']) {
    const peer = sockets.at(-1)!;
    peer.open();
    peer.receive({ type: 'welcome', role: 'host', generation: 1 });
    if (failure === 'overflow') peer.bufferedAmount = MAX_QUEUE_BYTES + 1;
    else
      peer.send = () => {
        throw new Error('Send failed');
      };
    assert.equal(socket.send({ type: 'ping', id: 1 }), false);
    assert.equal(socket.connected, false);
    assert.equal(peer.closeCount, 1);
    context.mock.timers.tick(1000);
    assert.notEqual(sockets.at(-1), peer);
  }
  assert.deepEqual(
    disconnects.map(([, code]) => code),
    [4008, 4000],
  );
  assert.equal(sockets.length, 3);
});

test('bufferedAmount reflects the active socket queue and resets on close', (context) => {
  const { socket, sockets } = fixture(context);
  sockets[0].open();
  sockets[0].bufferedAmount = 512;
  assert.equal(socket.bufferedAmount, 512);
  socket.close();
  assert.equal(socket.bufferedAmount, 0);
});
