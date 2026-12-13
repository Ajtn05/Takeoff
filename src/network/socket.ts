import {
  MAX_QUEUE_BYTES,
  PROTOCOL_VERSION,
  type ClientMessage,
  type ServerMessage,
} from '../../shared/protocol';

const RETRY_DELAYS_MS = [1000, 1500, 2500, 4000, 5000] as const;
const CONNECT_TIMEOUT_MS = 10_000;
// The server answers every hello at once, with a welcome or an error. Silence means the
// rejection was lost (some proxies drop close frames), so give up and try again.
export const HANDSHAKE_TIMEOUT_MS = 5_000;

export class TrainerSocket {
  private socket?: WebSocket;
  private retry?: ReturnType<typeof setTimeout>;
  private connectTimer?: ReturnType<typeof setTimeout>;
  private retries = 0;
  private stopped = false;
  private onOnline?: () => void;
  connected = false;
  constructor(
    private hello: { role: 'host' | 'controller'; sessionId: string; token: string },
    private onMessage: (message: ServerMessage) => void,
    private onDisconnect: (reason: string, code: number) => void,
  ) {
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
    clearTimeout(this.connectTimer);
    const ws = new WebSocket(
      `${location.protocol === 'https:' ? 'wss:' : 'ws:'}//${location.host}/ws`,
    );
    this.socket = ws;
    let answered = false;
    this.connectTimer = setTimeout(() => {
      if (this.stopped || this.socket !== ws || ws.readyState === WebSocket.OPEN) return;
      ws.close();
    }, CONNECT_TIMEOUT_MS);
    ws.addEventListener('open', () => {
      if (this.stopped || this.socket !== ws) return;
      clearTimeout(this.connectTimer);
      this.connectTimer = setTimeout(() => {
        if (!answered) this.disconnected(ws, 4000, 'Connection timed out. Reconnecting…');
      }, HANDSHAKE_TIMEOUT_MS);
      this.retries = 0;
      this.connected = true;
      this.send({ type: 'hello', ...this.hello, version: PROTOCOL_VERSION });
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
      if (!answered) {
        answered = true;
        clearTimeout(this.connectTimer);
        this.connectTimer = undefined;
      }
      if (message.type === 'error' && typeof message.code === 'number') {
        this.disconnected(ws, message.code, message.message);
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
    clearTimeout(this.connectTimer);
    this.connectTimer = undefined;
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
      ws.close(4008, 'Connection stalled');
      return false;
    }
    try {
      ws.send(JSON.stringify(message));
      return true;
    } catch {
      ws.close();
      return false;
    }
  }
  close(): void {
    this.stopped = true;
    this.connected = false;
    clearTimeout(this.retry);
    this.retry = undefined;
    clearTimeout(this.connectTimer);
    this.connectTimer = undefined;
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
