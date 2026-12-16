import { test } from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createServer } from 'node:http';
import { resolve } from 'node:path';
import { WebSocket } from 'ws';
import { createTrainerServer } from '../server/app';
import { rankLanAddresses } from '../server/pairing-info';
import { SessionRelay, ABANDONED_SESSION_TTL_MS } from '../server/session';
import { serveStaticFiles } from '../server/static-files';
import {
  PROTOCOL_VERSION,
  neutralControls,
  type SessionInfo,
  type ServerMessage,
} from '../shared/protocol';

const publicOrigin = 'https://takeoff.example';
const localUrl = (app: Awaited<ReturnType<typeof createTrainerServer>>) =>
  `http://127.0.0.1:${(app.server.address() as { port: number }).port}`;

test('hosted pairing uses the configured HTTPS origin behind a proxy and exposes no local addresses', async () => {
  const app = await createTrainerServer({ port: 0, publicOrigin });
  try {
    const response = await fetch(`${localUrl(app)}/api/session`, {
      method: 'POST',
      headers: {
        Origin: publicOrigin,
        'X-Forwarded-Host': 'untrusted.example',
        'X-Forwarded-Proto': 'http',
      },
    });
    assert.equal(response.status, 200);
    const info = (await response.json()) as SessionInfo;
    const link = new URL(info.publicUrl!);
    assert.equal(link.origin, publicOrigin);
    assert.equal(link.pathname, '/controller');
    assert.equal(new URLSearchParams(link.hash.slice(1)).get('session'), info.sessionId);
    assert.equal(
      new URLSearchParams(link.hash.slice(1)).get('token'),
      app.relay.sessions.get(info.sessionId)?.joinToken,
    );
    assert.equal(info.usbUrl, undefined);
    assert.deepEqual(info.lanUrls, []);
    const foreign = await fetch(`${localUrl(app)}/api/session`, {
      method: 'POST',
      headers: { Origin: 'https://other.example' },
    });
    assert.equal(foreign.status, 403);
    assert.equal(app.relay.sessions.size, 1);
    assert.equal((await fetch(`${localUrl(app)}/api/health`)).status, 200);
    assert.equal((await fetch(`${localUrl(app)}/controller/`)).status, 200);
  } finally {
    await app.close();
  }
});

test('LAN address ranking filters link-local IPs and prioritizes Wi-Fi LAN over virtual adapters', () => {
  const entry = (address: string, internal = false) => ({
    address,
    netmask: '255.255.255.0',
    family: 'IPv4' as const,
    mac: '00:00:00:00:00:00',
    internal,
    cidr: `${address}/24`,
  });
  const ranked = rankLanAddresses({
    lo: [entry('127.0.0.1', true)],
    docker0: [entry('172.17.0.1')],
    tailscale0: [entry('100.64.0.12')],
    eth0: [entry('169.254.12.34')],
    wlan0: [entry('192.168.1.42')],
    en1: [entry('10.0.0.15')],
  });
  assert.deepEqual(ranked, ['192.168.1.42', '10.0.0.15', '172.17.0.1', '100.64.0.12']);
});

test('hosted USB requests never run forwarding on the remote server', async () => {
  let called = false;
  const app = await createTrainerServer({
    port: 0,
    publicOrigin,
    setupUsb: async () => {
      called = true;
      return { ok: true, status: 'ready', message: 'Ready' };
    },
  });
  try {
    const response = await fetch(`${localUrl(app)}/api/usb`, {
      method: 'POST',
      headers: { Origin: publicOrigin },
    });
    assert.equal(response.status, 403);
    assert.match((await response.json()).error, /wireless pairing/);
    assert.equal(called, false);
  } finally {
    await app.close();
  }
});

test('local pairing retains USB and LAN links', async () => {
  const app = await createTrainerServer({ port: 0, host: '0.0.0.0' });
  try {
    const info = (await (
      await fetch(`${localUrl(app)}/api/session`, { method: 'POST' })
    ).json()) as SessionInfo;
    assert.equal(new URL(info.usbUrl!).origin, localUrl(app));
    assert.equal(info.publicUrl, undefined);
    assert.ok(Array.isArray(info.lanUrls));
  } finally {
    await app.close();
  }
});

test('public origins reject insecure remote URLs and malformed deployment configuration', async () => {
  for (const origin of [
    'http://takeoff.example',
    'https://takeoff.example/path',
    'https://user:pass@takeoff.example',
    'https://takeoff.example?query=1',
    'https://takeoff.example#token',
    'file:///tmp/app',
  ]) {
    await assert.rejects(createTrainerServer({ port: 0, publicOrigin: origin }), /HTTPS origin/);
  }
});

test('abandoned stations free capacity after a reconnect grace period', () => {
  let now = 10_000;
  const relay = new SessionRelay(() => now);
  try {
    const session = relay.create();
    now += ABANDONED_SESSION_TTL_MS;
    relay.checkTimeouts();
    assert.ok(relay.sessions.has(session.id));
    now++;
    relay.checkTimeouts();
    assert.equal(relay.sessions.size, 0);
  } finally {
    relay.close();
  }
});

test('public WebSockets authenticate independent stations and reject a foreign website origin', async () => {
  const app = await createTrainerServer({ port: 0, publicOrigin });
  const waitFor = (socket: WebSocket, type: ServerMessage['type']) =>
    new Promise<ServerMessage>((resolve, reject) => {
      const timeout = setTimeout(() => {
        socket.off('message', receive);
        reject(new Error(`Missing ${type}`));
      }, 2000);
      const receive = (raw: unknown) => {
        const message = JSON.parse(String(raw)) as ServerMessage;
        if (message.type === type) {
          clearTimeout(timeout);
          socket.off('message', receive);
          resolve(message);
        }
      };
      socket.on('message', receive);
    });
  const connect = async (sessionId: string, token: string, role: 'host' | 'controller') => {
    const socket = new WebSocket(`${localUrl(app).replace('http:', 'ws:')}/ws`, {
      origin: publicOrigin,
    });
    await new Promise<void>((resolve, reject) => {
      socket.once('open', resolve);
      socket.once('error', reject);
    });
    const welcome = waitFor(socket, 'welcome');
    socket.send(
      JSON.stringify({ type: 'hello', sessionId, token, role, version: PROTOCOL_VERSION }),
    );
    return { socket, welcome: (await welcome) as Extract<ServerMessage, { type: 'welcome' }> };
  };
  try {
    const first = app.relay.create(),
      second = app.relay.create();
    const host1 = await connect(first.id, first.hostToken, 'host'),
      host2 = await connect(second.id, second.hostToken, 'host');
    const phone1 = await connect(first.id, first.joinToken, 'controller'),
      phone2 = await connect(second.id, second.joinToken, 'controller');
    const messages1: ServerMessage[] = [],
      messages2: ServerMessage[] = [];
    host1.socket.on('message', (raw) => messages1.push(JSON.parse(String(raw))));
    host2.socket.on('message', (raw) => messages2.push(JSON.parse(String(raw))));
    for (const peer of [phone1, phone2]) {
      const ready = waitFor(peer.socket, 'connection');
      peer.socket.send(
        JSON.stringify({
          type: 'resume',
          generation: peer.welcome.generation,
          controls: neutralControls(),
        }),
      );
      const state = (await ready) as Extract<ServerMessage, { type: 'connection' }>;
      assert.equal(state.ready, true);
      peer.welcome.generation = state.generation;
    }
    for (const [phone, host, seq, climb] of [
      [phone1, host1, 42, 0.5],
      [phone2, host2, 99, -0.5],
    ] as const) {
      const received = waitFor(host.socket, 'input');
      phone.socket.send(
        JSON.stringify({
          type: 'input',
          generation: phone.welcome.generation,
          seq,
          controls: { ...neutralControls(), climb },
        }),
      );
      const input = (await received) as Extract<ServerMessage, { type: 'input' }>;
      assert.equal(input.seq, seq);
      assert.equal(input.controls.climb, climb);
    }
    assert.deepEqual(
      messages1.filter((m) => m.type === 'input').map((m) => m.seq),
      [42],
    );
    assert.deepEqual(
      messages2.filter((m) => m.type === 'input').map((m) => m.seq),
      [99],
    );
    const foreign = new WebSocket(`${localUrl(app).replace('http:', 'ws:')}/ws`, {
      origin: 'https://other.example',
    });
    await new Promise<void>((resolve, reject) => {
      foreign.once('error', () => resolve());
      foreign.once('open', () => {
        foreign.close();
        reject(new Error('Foreign origin accepted'));
      });
    });
  } finally {
    await app.close();
  }
});

test('static files support brotli/gzip compression and ETag 304 revalidation', async () => {
  const path = '/data/ateneo-campus.json';
  const root = resolve('public');
  const server = createServer((req, res) => void serveStaticFiles(req, res, path, root));
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const url = `http://127.0.0.1:${(server.address() as { port: number }).port}${path}`;
  try {
    const brRes = await fetch(url, {
      headers: { 'Accept-Encoding': 'gzip, br' },
    });
    assert.equal(brRes.status, 200);
    assert.equal(brRes.headers.get('content-encoding'), 'br');
    assert.match(brRes.headers.get('vary') ?? '', /Accept-Encoding/i);
    const etag = brRes.headers.get('etag');
    assert.ok(etag);
    const data = (await brRes.json()) as { features: unknown[] };
    assert.ok(Array.isArray(data.features) && data.features.length > 0);

    const gzRes = await fetch(url, {
      headers: { 'Accept-Encoding': 'gzip' },
    });
    assert.equal(gzRes.status, 200);
    assert.equal(gzRes.headers.get('content-encoding'), 'gzip');
    await gzRes.arrayBuffer();
    const preferred = await fetch(url, {
      method: 'HEAD',
      headers: { 'Accept-Encoding': 'br;q=0.1, gzip;q=0.9' },
    });
    assert.equal(preferred.headers.get('content-encoding'), 'gzip');
    assert.equal(preferred.headers.get('content-length'), gzRes.headers.get('content-length'));
    assert.equal(await preferred.text(), '');
    const uncompressed = await fetch(url, {
      method: 'HEAD',
      headers: { 'Accept-Encoding': 'br;q=0, gzip;q=0' },
    });
    assert.equal(uncompressed.status, 200);
    assert.equal(uncompressed.headers.get('content-encoding'), null);
    const cachedRes = await fetch(url, {
      headers: { 'If-None-Match': `"other", ${etag.replace(/^W\//, '')}` },
    });
    assert.equal(cachedRes.status, 304);
    const anyVersion = await fetch(url, {
      headers: { 'If-None-Match': '*' },
    });
    assert.equal(anyVersion.status, 304);
  } finally {
    const closed = once(server, 'close');
    server.close();
    await closed;
  }
});
