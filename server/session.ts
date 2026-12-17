import { randomBytes, timingSafeEqual } from 'node:crypto';
import { WebSocket } from 'ws';
import {
  HOST_TIMEOUT_MS,
  CONTROLLER_TIMEOUT_MS,
  MAX_QUEUE_BYTES,
  isNeutral,
  parseClientMessage,
  type ServerMessage,
  type ClientMessage,
} from '../shared/protocol.js';

const secret = () => randomBytes(24).toString('base64url');
const matches = (a: string, b: string) => {
  const actual = Buffer.from(a);
  const expected = Buffer.from(b);
  return actual.length === expected.length && timingSafeEqual(actual, expected);
};
type Ack = Extract<ServerMessage, { type: 'ack' }>;
// Allow brief network interruptions, then free stations abandoned by closed tabs.
export const ABANDONED_SESSION_TTL_MS = 60_000;
export const SOCKET_PING_INTERVAL_MS = 5_000;
export const SOCKET_TIMEOUT_MS = 15_000;
// How long a rejected socket may linger before it is dropped without a closing handshake.
export const CLOSE_GRACE_MS = 1_000;
export interface Session {
  id: string;
  hostToken: string;
  joinToken: string;
  expiresAt: number;
  host?: WebSocket;
  controller?: WebSocket;
  generation: number;
  ready: boolean;
  lastInputAt: number;
  lastHostAt: number;
  hostSeenAt: number;
  hostPingAt: number;
  controllerSeenAt: number;
  controllerPingAt: number;
  lastSeq: number;
  hostDisconnectedAt?: number;
  actions: Map<string, Ack | null>;
}
export class SessionRelay {
  sessions = new Map<string, Session>();
  private readonly reconnectKeys = new WeakMap<WebSocket, string>();
  private timer?: ReturnType<typeof setInterval>;
  constructor(private now = Date.now) {}
  private ensureTimer(): void {
    if (this.timer) return;
    this.timer = setInterval(() => this.checkTimeouts(), 100);
    this.timer.unref();
  }
  private stopTimerIfIdle(): void {
    if (this.sessions.size === 0 && this.timer) {
      clearInterval(this.timer);
      this.timer = undefined;
    }
  }
  create(): Session {
    const now = this.now();
    const session: Session = {
      id: randomBytes(12).toString('base64url'),
      hostToken: secret(),
      joinToken: secret(),
      expiresAt: now + 12 * 60 * 60 * 1000,
      generation: 0,
      ready: false,
      lastInputAt: 0,
      lastHostAt: 0,
      hostSeenAt: 0,
      hostPingAt: 0,
      controllerSeenAt: 0,
      controllerPingAt: 0,
      lastSeq: -1,
      hostDisconnectedAt: now,
      actions: new Map(),
    };
    this.sessions.set(session.id, session);
    this.ensureTimer();
    return session;
  }
  authenticatedHost(id: string, token: string): boolean {
    const session = this.sessions.get(id);
    return !!session?.host && this.now() <= session.expiresAt && matches(token, session.hostToken);
  }
  private send(socket: WebSocket | undefined, message: ServerMessage): void {
    if (!socket || socket.readyState !== WebSocket.OPEN) return;
    if (socket.bufferedAmount > MAX_QUEUE_BYTES) {
      socket.close(4008, 'Send queue exceeded');
      return;
    }
    socket.send(JSON.stringify(message));
  }
  // Some hosting proxies (such as Render's) do not forward close frames, which would leave
  // the client waiting forever. Announce the close as an ordinary message first, then make
  // sure the connection actually ends.
  private reject(socket: WebSocket | undefined, code: number, reason: string): void {
    if (!socket) return;
    this.send(socket, { type: 'error', code, message: reason });
    socket.close(code, reason);
    setTimeout(() => {
      if (socket.readyState !== WebSocket.CLOSED) socket.terminate();
    }, CLOSE_GRACE_MS).unref();
  }
  private notify(session: Session, reason: string, recoverable = false): void {
    const message: ServerMessage = {
      type: 'connection',
      generation: session.generation,
      connected: !!session.controller,
      ready: session.ready,
      reason,
      recoverable,
    };
    this.send(session.host, message);
    this.send(session.controller, message);
  }
  private suspend(session: Session, reason: string, recoverable = false): void {
    session.generation++;
    session.ready = false;
    session.lastSeq = -1;
    for (const [id, ack] of session.actions) {
      if (!ack)
        this.send(session.controller, {
          type: 'ack',
          generation: session.generation - 1,
          id,
          ok: false,
          message: reason,
        });
    }
    session.actions.clear();
    this.notify(session, reason, recoverable);
  }
  private checkPeerLiveness(session: Session, role: 'host' | 'controller', now: number): void {
    const socket = session[role];
    if (!socket || socket.readyState !== WebSocket.OPEN) return;
    const seenAt = role === 'host' ? session.hostSeenAt : session.controllerSeenAt;
    const pingAt = role === 'host' ? session.hostPingAt : session.controllerPingAt;
    if (now - seenAt > SOCKET_TIMEOUT_MS) {
      socket.terminate();
      return;
    }
    if (now - seenAt >= SOCKET_PING_INTERVAL_MS && now - pingAt >= SOCKET_PING_INTERVAL_MS) {
      if (role === 'host') session.hostPingAt = now;
      else session.controllerPingAt = now;
      try {
        socket.ping();
      } catch {
        socket.terminate();
      }
    }
  }
  checkTimeouts(): void {
    const now = this.now();
    for (const session of this.sessions.values()) {
      if (
        now > session.expiresAt ||
        (!session.host &&
          session.hostDisconnectedAt !== undefined &&
          now - session.hostDisconnectedAt > ABANDONED_SESSION_TTL_MS)
      ) {
        this.reject(session.host, 4001, 'Session expired');
        this.reject(session.controller, 4001, 'Station closed. Scan a new pairing code.');
        this.sessions.delete(session.id);
        continue;
      }
      this.checkPeerLiveness(session, 'host', now);
      this.checkPeerLiveness(session, 'controller', now);
      if (session.ready && now - session.lastHostAt > HOST_TIMEOUT_MS)
        this.suspend(
          session,
          'Waiting for the laptop. Controls will reconnect automatically.',
          true,
        );
      else if (session.ready && now - session.lastInputAt > CONTROLLER_TIMEOUT_MS)
        this.suspend(session, 'Controller input delayed. Reconnecting controls…', true);
    }
    this.stopTimerIfIdle();
  }
  attach(socket: WebSocket): void {
    let session: Session | undefined;
    let role: 'host' | 'controller' | undefined;
    const helloTimer = setTimeout(() => this.reject(socket, 4000, 'Handshake timed out'), 3000);
    socket.on('error', () => socket.close());
    socket.on('pong', () => {
      if (!session || !role || session[role] !== socket) return;
      const now = this.now();
      if (role === 'host') session.hostSeenAt = now;
      else session.controllerSeenAt = now;
    });
    socket.on('message', (data, binary) => {
      if (socket.readyState !== WebSocket.OPEN || (session && role && session[role] !== socket))
        return;
      const message = binary ? null : parseClientMessage(data.toString());
      if (!message) {
        this.reject(socket, 4002, 'Invalid message');
        return;
      }
      if (!session) {
        if (message.type !== 'hello') {
          this.reject(socket, 4001, 'Handshake required');
          return;
        }
        const candidate = this.sessions.get(message.sessionId);
        if (
          !candidate ||
          this.now() > candidate.expiresAt ||
          !matches(
            message.token,
            message.role === 'host' ? candidate.hostToken : candidate.joinToken,
          )
        ) {
          this.reject(socket, 4001, 'Pairing link expired or invalid');
          return;
        }
        if (
          message.role === 'controller' &&
          (!candidate.host || candidate.host.readyState !== WebSocket.OPEN)
        ) {
          this.reject(socket, 4004, 'Waiting for the simulator…');
          return;
        }
        const existing = candidate[message.role];
        if (existing) {
          // The original transport may still look open after a network change. Only
          // the same client may replace it, even if another device has the QR link.
          const key = this.reconnectKeys.get(existing);
          if (
            existing.readyState === WebSocket.OPEN &&
            !(key && message.reconnectKey && matches(message.reconnectKey, key))
          ) {
            this.reject(
              socket,
              4003,
              `${message.role === 'host' ? 'Simulator' : 'Controller'} already connected`,
            );
            return;
          }
          candidate[message.role] = undefined;
          existing.terminate();
        }
        clearTimeout(helloTimer);
        const now = this.now();
        session = candidate;
        role = message.role;
        if (message.reconnectKey) this.reconnectKeys.set(socket, message.reconnectKey);
        candidate[role] = socket;
        if (role === 'host') {
          candidate.lastHostAt = now;
          candidate.hostSeenAt = now;
          candidate.hostPingAt = now;
          candidate.hostDisconnectedAt = undefined;
        } else {
          candidate.controllerSeenAt = now;
          candidate.controllerPingAt = now;
        }
        candidate.generation++;
        candidate.ready = false;
        candidate.lastSeq = -1;
        candidate.actions.clear();
        this.send(socket, { type: 'welcome', role, generation: candidate.generation });
        this.notify(
          candidate,
          role === 'controller'
            ? 'Phone paired. Enable controls on the phone.'
            : 'Simulator connected.',
        );
        return;
      }
      const activeSession = session;
      const now = this.now();
      if (role === 'host') activeSession.hostSeenAt = now;
      else activeSession.controllerSeenAt = now;
      if (message.type === 'ping') {
        this.send(socket, { type: 'pong', id: message.id });
        return;
      }
      if (message.type === 'suspend') {
        this.suspend(activeSession, message.reason, message.recoverable);
        return;
      }
      if (role === 'host') this.fromHost(activeSession, message);
      else this.fromController(activeSession, message);
    });
    socket.on('close', () => {
      clearTimeout(helloTimer);
      if (!session || !role || session[role] !== socket) return;
      session[role] = undefined;
      if (role === 'host') session.hostDisconnectedAt = this.now();
      this.suspend(session, role === 'host' ? 'Simulator disconnected.' : 'Phone disconnected.');
    });
  }
  private fromHost(session: Session, message: ClientMessage): void {
    if (message.type === 'status') {
      session.lastHostAt = this.now();
      if ((session.controller?.bufferedAmount ?? 0) <= MAX_QUEUE_BYTES / 2)
        this.send(session.controller, message);
    }
    if (
      message.type === 'ack' &&
      message.generation === session.generation &&
      session.actions.has(message.id)
    ) {
      if (session.actions.get(message.id)) return;
      session.actions.set(message.id, message);
      this.send(session.controller, message);
    }
    if (message.type === 'revoke') {
      const controller = session.controller;
      session.controller = undefined;
      session.joinToken = secret();
      this.suspend(session, 'Controller revoked. Create a new pairing link.');
      this.reject(controller, 4001, 'Controller revoked. Scan a new link.');
    }
  }
  private fromController(session: Session, message: ClientMessage): void {
    if (message.type === 'resume' && message.generation === session.generation) {
      if (session.host && this.now() - session.lastHostAt <= HOST_TIMEOUT_MS) {
        session.generation++;
        session.ready = true;
        session.lastSeq = -1;
        session.lastInputAt = this.now();
        session.actions.clear();
        this.notify(session, 'Controls ready. Take off, or tap Resume game on the phone.');
      } else {
        this.send(session.controller, {
          type: 'connection',
          generation: session.generation,
          connected: true,
          ready: false,
          reason: 'Waiting for the laptop. Controls will reconnect automatically.',
          recoverable: true,
        });
      }
      return;
    }
    if (!session.ready || !('generation' in message) || message.generation !== session.generation)
      return;
    if (
      this.now() - session.lastInputAt > CONTROLLER_TIMEOUT_MS ||
      this.now() - session.lastHostAt > HOST_TIMEOUT_MS
    ) {
      this.suspend(session, 'Connection delayed. Reconnecting controls…', true);
      return;
    }
    if (message.type === 'input' && message.seq > session.lastSeq) {
      session.lastSeq = message.seq;
      session.lastInputAt = this.now();
      if (isNeutral(message.controls) || (session.host?.bufferedAmount ?? 0) <= MAX_QUEUE_BYTES / 2)
        this.send(session.host, message);
    }
    if (message.type === 'action') {
      if (session.actions.has(message.id)) {
        const ack = session.actions.get(message.id);
        if (ack) this.send(session.controller, ack);
        return;
      }
      // Never evict IDs within a generation: a delayed retry must not run twice.
      if (session.actions.size >= 4096) {
        this.suspend(session, 'Action history full. Enable controls to continue.');
        return;
      }
      session.actions.set(message.id, null);
      this.send(session.host, message);
    }
  }
  close(): void {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = undefined;
    }
    for (const session of this.sessions.values()) {
      session.host?.terminate();
      session.controller?.terminate();
    }
    this.sessions.clear();
  }
}
