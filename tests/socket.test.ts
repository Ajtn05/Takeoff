import assert from 'node:assert/strict';
import test from 'node:test';
import { TrainerSocket, HANDSHAKE_TIMEOUT_MS } from '../src/network/socket';

test('closing an old pairing socket ignores queued events and cancels reconnects', (context) => {
  class SocketStub extends EventTarget {
    static OPEN = 1;
    readyState = SocketStub.OPEN;
    bufferedAmount = 0;
    messages: string[] = [];
    send(message: string): void {
      this.messages.push(message);
    }
    close(): void {}
  }

  let connection: SocketStub;
  let connections = 0;
  class WebSocketStub extends SocketStub {
    constructor() {
      super();
      connection = this;
      connections++;
    }
  }
  const originalLocation = Object.getOwnPropertyDescriptor(globalThis, 'location');
  const originalWebSocket = Object.getOwnPropertyDescriptor(globalThis, 'WebSocket');
  Object.defineProperty(globalThis, 'location', {
    configurable: true,
    value: { protocol: 'http:', host: 'localhost' },
  });
  Object.defineProperty(globalThis, 'WebSocket', { configurable: true, value: WebSocketStub });
  context.after(() => {
    if (originalLocation) Object.defineProperty(globalThis, 'location', originalLocation);
    else Reflect.deleteProperty(globalThis, 'location');
    if (originalWebSocket) Object.defineProperty(globalThis, 'WebSocket', originalWebSocket);
    else Reflect.deleteProperty(globalThis, 'WebSocket');
  });
  context.mock.timers.enable({ apis: ['setTimeout'] });
  let received = 0;
  let disconnected = 0;
  const socket = new TrainerSocket(
    { role: 'host', sessionId: 'station', token: 'token' },
    () => {
      received++;
    },
    () => {
      disconnected++;
    },
  );
  connection!.dispatchEvent(new Event('open'));
  assert.equal(socket.connected, true);
  socket.close();
  connection!.dispatchEvent(
    new MessageEvent('message', { data: JSON.stringify({ type: 'connection', connected: false }) }),
  );
  connection!.dispatchEvent(new Event('open'));
  const closed = new Event('close');
  Object.assign(closed, { code: 1006, reason: 'Connection lost' });
  connection!.dispatchEvent(closed);
  context.mock.timers.tick(1000);
  assert.equal(received, 0);
  assert.equal(disconnected, 0);
  assert.equal(socket.connected, false);
  assert.equal(socket.send({ type: 'ping', id: 1 }), false);
  assert.equal(connections, 1);
});

test('socket retries retryable closes with backoff, times out stalled connects, and stops on 4001/4003', (context) => {
  class SocketStub extends EventTarget {
    static CONNECTING = 0;
    static OPEN = 1;
    static CLOSED = 3;
    readyState = SocketStub.CONNECTING;
    bufferedAmount = 0;
    closeCount = 0;
    send(): void {}
    close(): void {
      this.closeCount++;
      this.readyState = SocketStub.CLOSED;
      const closed = new Event('close');
      Object.assign(closed, { code: 1006, reason: '' });
      this.dispatchEvent(closed);
    }
    failWith(code: number, reason = ''): void {
      this.readyState = SocketStub.CLOSED;
      const closed = new Event('close');
      Object.assign(closed, { code, reason });
      this.dispatchEvent(closed);
    }
  }

  const sockets: SocketStub[] = [];
  class WebSocketStub extends SocketStub {
    constructor() {
      super();
      sockets.push(this);
    }
  }
  const originalLocation = Object.getOwnPropertyDescriptor(globalThis, 'location');
  const originalWebSocket = Object.getOwnPropertyDescriptor(globalThis, 'WebSocket');
  Object.defineProperty(globalThis, 'location', {
    configurable: true,
    value: { protocol: 'http:', host: 'localhost' },
  });
  Object.defineProperty(globalThis, 'WebSocket', { configurable: true, value: WebSocketStub });
  context.after(() => {
    if (originalLocation) Object.defineProperty(globalThis, 'location', originalLocation);
    else Reflect.deleteProperty(globalThis, 'location');
    if (originalWebSocket) Object.defineProperty(globalThis, 'WebSocket', originalWebSocket);
    else Reflect.deleteProperty(globalThis, 'WebSocket');
  });
  context.mock.timers.enable({ apis: ['setTimeout'] });
  const reasons: string[] = [];
  const socket = new TrainerSocket(
    { role: 'controller', sessionId: 'station', token: 'token' },
    () => {},
    (reason) => reasons.push(reason),
  );
  // Stalled CONNECTING handshake times out after 10s and schedules 1s retry.
  context.mock.timers.tick(10_000);
  assert.equal(sockets[0].closeCount, 1);
  assert.equal(sockets.length, 1);
  context.mock.timers.tick(1000);
  assert.equal(sockets.length, 2);

  // Retryable 4004 backs off to 1500ms on second consecutive failure.
  sockets[1].failWith(4004, 'Waiting for the simulator…');
  context.mock.timers.tick(1000);
  assert.equal(sockets.length, 2);
  context.mock.timers.tick(500);
  assert.equal(sockets.length, 3);

  // Successful open resets backoff back to 1000ms.
  sockets[2].readyState = SocketStub.OPEN;
  sockets[2].dispatchEvent(new Event('open'));
  sockets[2].failWith(1006);
  context.mock.timers.tick(1000);
  assert.equal(sockets.length, 4);

  // Fatal 4003 stops reconnecting.
  sockets[3].failWith(4003, 'Controller already connected');
  context.mock.timers.tick(10_000);
  assert.equal(sockets.length, 4);
  assert.equal(reasons.at(-1), 'Controller already connected');
  socket.close();
});

// Render's proxy drops server close frames, so rejections must work from messages alone.
test('server error messages end the connection when the close frame never arrives', (context) => {
  class SocketStub extends EventTarget {
    static CONNECTING = 0;
    static OPEN = 1;
    static CLOSED = 3;
    readyState = SocketStub.CONNECTING;
    bufferedAmount = 0;
    closeCount = 0;
    sent: string[] = [];
    send(message: string): void {
      this.sent.push(message);
    }
    // Like a proxied socket whose closing handshake stalls: no close event follows.
    close(): void {
      this.closeCount++;
    }
    open(): void {
      this.readyState = SocketStub.OPEN;
      this.dispatchEvent(new Event('open'));
    }
    receive(message: object): void {
      this.dispatchEvent(new MessageEvent('message', { data: JSON.stringify(message) }));
    }
  }
  const sockets: SocketStub[] = [];
  class WebSocketStub extends SocketStub {
    constructor() {
      super();
      sockets.push(this);
    }
  }
  for (const [key, value] of Object.entries({
    location: { protocol: 'https:', host: 'example.org' },
    WebSocket: WebSocketStub,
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
    { role: 'controller', sessionId: 'station', token: 'token' },
    (message) => received.push(message.type),
    (reason, code) => disconnects.push([reason, code]),
  );

  // A retryable rejection reconnects even though no close event is delivered.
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
  context.mock.timers.tick(1000);
  assert.equal(sockets.length, 3);

  // A welcome cancels the handshake timeout.
  sockets[2].open();
  sockets[2].receive({ type: 'welcome', role: 'controller', generation: 1 });
  context.mock.timers.tick(HANDSHAKE_TIMEOUT_MS * 2);
  assert.deepEqual(received, ['welcome']);
  assert.equal(disconnects.length, 2);

  // A fatal rejection stops reconnecting, and a late close event is ignored.
  sockets[2].receive({ type: 'error', code: 4001, message: 'Pairing link expired or invalid' });
  const late = new Event('close');
  Object.assign(late, { code: 1006, reason: '' });
  sockets[2].dispatchEvent(late);
  context.mock.timers.tick(10_000);
  assert.deepEqual(disconnects.at(-1), ['Pairing link expired or invalid', 4001]);
  assert.equal(disconnects.length, 3);
  assert.equal(sockets.length, 3);
  socket.close();
});
