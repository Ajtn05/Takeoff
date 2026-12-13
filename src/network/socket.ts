import {
  MAX_QUEUE_BYTES,
  PROTOCOL_VERSION,
  type ClientMessage,
  type ServerMessage,
} from '../../shared/protocol';

const RETRY_DELAYS_MS = [1000, 1500, 2500, 4000, 5000] as const;
const CONNECT_TIMEOUT_MS = 10_000;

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
    this.connectTimer = setTimeout(() => {
      if (this.stopped || this.socket !== ws || ws.readyState === WebSocket.OPEN) return;
      ws.close();
    }, CONNECT_TIMEOUT_MS);
    ws.addEventListener('open', () => {
      if (this.stopped || this.socket !== ws) return;
      clearTimeout(this.connectTimer);
      this.connectTimer = undefined;
      this.retries = 0;
      this.connected = true;
      this.send({ type: 'hello', ...this.hello, version: PROTOCOL_VERSION });
    });
    ws.addEventListener('message', (event) => {
      if (this.stopped || this.socket !== ws) return;
      try {
        this.onMessage(JSON.parse(event.data) as ServerMessage);
      } catch {
        ws.close(4002, 'Invalid server response');
      }
    });
    ws.addEventListener('close', (event) => {
      if (this.stopped || this.socket !== ws) return;
      clearTimeout(this.connectTimer);
      this.connectTimer = undefined;
      this.connected = false;
      const willRetry = event.code !== 4001 && event.code !== 4003;
      this.onDisconnect(
        event.reason || (willRetry ? 'Connection lost. Reconnecting…' : 'Connection closed.'),
        event.code,
      );
      if (!this.stopped && willRetry) {
        const delay = RETRY_DELAYS_MS[Math.min(this.retries, RETRY_DELAYS_MS.length - 1)];
        this.retries++;
        this.retry = setTimeout(() => {
          this.retry = undefined;
          this.connect();
        }, delay);
      }
    });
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
