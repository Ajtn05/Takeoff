import {
  MAX_QUEUE_BYTES,
  PROTOCOL_VERSION,
  type ClientMessage,
  type ServerMessage,
} from '../../shared/protocol';

const RETRY_DELAYS_MS = [1000, 1500, 2500, 4000, 5000] as const;
const CONNECT_TIMEOUT_MS = 10_000;
const PING_INTERVAL_MS = 1_000;
const PONG_TIMEOUT_MS = 5_000;
const HANDOFF_KEY = 'takeoff-socket-handoff';
// The server answers every hello at once, with a welcome or an error. Silence means the
// rejection was lost (some proxies drop close frames), so give up and try again.
export const HANDSHAKE_TIMEOUT_MS = 5_000;

type Credentials = Pick<Extract<ClientMessage, { type: 'hello' }>, 'role' | 'sessionId' | 'token'>;

// Consume the previous page's key once. Keeping it out of storage while the
// socket is active prevents a duplicated tab from inheriting a live connection.
function takeReconnectKey({ role, sessionId }: Credentials): string {
  try {
    const saved = sessionStorage.getItem(HANDOFF_KEY);
    if (saved) {
      sessionStorage.removeItem(HANDOFF_KEY);
      const handoff = JSON.parse(saved);
      if (
        handoff?.sessionId === sessionId &&
        handoff.role === role &&
        typeof handoff.key === 'string' &&
        handoff.key.length > 0 &&
        handoff.key.length <= 64
      )
        return handoff.key;
    }
  } catch {}
  return crypto.getRandomValues(new Uint32Array(4)).join('-');
}

export class TrainerSocket {
  private readonly reconnectKey: string;
  private socket?: WebSocket;
  private retry?: ReturnType<typeof setTimeout>;
  private timer?: ReturnType<typeof setTimeout>;
  private retries = 0;
  private stopped = false;
  private onOnline?: () => void;
  rtt = 0;
  connected = false;
  get bufferedAmount(): number {
    return this.connected ? (this.socket?.bufferedAmount ?? 0) : 0;
  }
  constructor(
    private hello: Credentials,
    private onMessage: (message: ServerMessage) => void,
    private onDisconnect: (reason: string, code: number) => void,
  ) {
    this.reconnectKey = takeReconnectKey(hello);
    if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
      this.onOnline = () => {
        if (this.stopped || !this.retry) return;
        clearTimeout(this.retry);
        this.retry = undefined;
        this.retries = 0;
        this.connect();
      };
      window.addEventListener('online', this.onOnline);
    }
    this.connect();
  }
  private connect(): void {
    if (this.stopped) return;
    clearTimeout(this.retry);
    this.retry = undefined;
    clearTimeout(this.timer);
    const ws = new WebSocket(
      `${location.protocol === 'https:' ? 'wss:' : 'ws:'}//${location.host}/ws`,
    );
    this.socket = ws;
    const timeout = () => this.disconnected(ws, 4000, 'Connection timed out. Reconnecting…');
    this.timer = setTimeout(timeout, CONNECT_TIMEOUT_MS);
    // Status or input can keep arriving on a broken one-way link. Require a
    // matching reply from the relay even while controls are paused or idle.
    let pingId = 0;
    let pingAt: number | undefined;
    const schedulePing = () => {
      clearTimeout(this.timer);
      this.timer = setTimeout(() => {
        if (this.stopped || this.socket !== ws) return;
        pingAt = performance.now();
        this.timer = setTimeout(timeout, PONG_TIMEOUT_MS);
        if (!this.send({ type: 'ping', id: ++pingId })) timeout();
      }, PING_INTERVAL_MS);
    };
    ws.addEventListener('open', () => {
      if (this.stopped || this.socket !== ws) return;
      clearTimeout(this.timer);
      this.timer = setTimeout(timeout, HANDSHAKE_TIMEOUT_MS);
      this.connected = true;
      this.send({
        type: 'hello',
        ...this.hello,
        reconnectKey: this.reconnectKey,
        version: PROTOCOL_VERSION,
      });
    });
    ws.addEventListener('message', (event) => {
      if (this.stopped || this.socket !== ws) return;
      let message: ServerMessage;
      try {
        message = JSON.parse(event.data) as ServerMessage;
      } catch {
        this.disconnected(ws, 4002, 'Invalid server response');
        return;
      }
      if (message.type === 'error' && typeof message.code === 'number') {
        this.disconnected(ws, message.code, message.message);
        return;
      }
      if (message.type === 'welcome') {
        this.retries = 0;
        this.rtt = 0;
        schedulePing();
      }
      if (message.type === 'pong') {
        if (pingAt !== undefined && message.id === pingId) {
          this.rtt = performance.now() - pingAt;
          pingAt = undefined;
          schedulePing();
        }
        return;
      }
      try {
        this.onMessage(message);
      } catch {
        this.disconnected(ws, 4002, 'Invalid server response');
      }
    });
    ws.addEventListener('close', (event) => {
      this.disconnected(ws, event.code, event.reason);
    });
  }
  // Handles the end of a connection exactly once, whether it is reported by a close event,
  // a server error message, or a timeout.
  private disconnected(ws: WebSocket, code: number, reason: string): void {
    if (this.stopped || this.socket !== ws) return;
    this.socket = undefined;
    clearTimeout(this.timer);
    this.timer = undefined;
    this.connected = false;
    if (ws.readyState !== WebSocket.CLOSED) {
      try {
        ws.close();
      } catch {}
    }
    const willRetry = code !== 4001 && code !== 4003;
    this.onDisconnect(
      reason || (willRetry ? 'Connection lost. Reconnecting…' : 'Connection closed.'),
      code,
    );
    if (!this.stopped && willRetry) {
      const delay = RETRY_DELAYS_MS[Math.min(this.retries, RETRY_DELAYS_MS.length - 1)];
      this.retries++;
      this.retry = setTimeout(() => {
        this.retry = undefined;
        this.connect();
      }, delay);
    }
  }
  send(message: ClientMessage): boolean {
    if (this.stopped) return false;
    const ws = this.socket;
    if (!ws || ws.readyState !== WebSocket.OPEN) return false;
    if (ws.bufferedAmount > MAX_QUEUE_BYTES) {
      this.disconnected(ws, 4008, 'Connection stalled. Reconnecting…');
      return false;
    }
    try {
      ws.send(JSON.stringify(message));
      return true;
    } catch {
      this.disconnected(ws, 4000, 'Connection lost. Reconnecting…');
      return false;
    }
  }
  close(): void {
    if (this.stopped) return;
    this.stopped = true;
    const { role, sessionId } = this.hello;
    try {
      sessionStorage.setItem(
        HANDOFF_KEY,
        JSON.stringify({ role, sessionId, key: this.reconnectKey }),
      );
    } catch {}
    this.connected = false;
    clearTimeout(this.retry);
    this.retry = undefined;
    clearTimeout(this.timer);
    this.timer = undefined;
    if (
      this.onOnline &&
      typeof window !== 'undefined' &&
      typeof window.removeEventListener === 'function'
    ) {
      window.removeEventListener('online', this.onOnline);
      this.onOnline = undefined;
    }
    this.socket?.close();
  }
}
