import { networkInterfaces } from 'node:os';
import type { SessionInfo } from '../shared/protocol.js';
import type { Session } from './session.js';

const VIRTUAL_INTERFACE =
  /^(docker|br-|veth|virbr|vboxnet|vmnet|utun|tun|tap|tailscale|wg|zt|wsl|lo)/i;

function isPrivateLanIp(address: string): boolean {
  if (address.startsWith('192.168.') || address.startsWith('10.')) return true;
  const parts = address.split('.');
  const second = Number(parts[1]);
  return parts[0] === '172' && second >= 16 && second <= 31;
}

export function rankLanAddresses(
  interfaces: ReturnType<typeof networkInterfaces> = networkInterfaces(),
): string[] {
  const candidates: Array<{ address: string; score: number }> = [];
  const seen = new Set<string>();
  for (const [name, entries] of Object.entries(interfaces)) {
    if (!entries) continue;
    const isVirtual = VIRTUAL_INTERFACE.test(name);
    for (const entry of entries) {
      if (entry.family !== 'IPv4' || entry.internal) continue;
      if (entry.address.startsWith('169.254.')) continue;
      if (seen.has(entry.address)) continue;
      seen.add(entry.address);
      const score =
        (isVirtual ? 0 : 4) +
        (entry.address.startsWith('192.168.')
          ? 3
          : entry.address.startsWith('10.')
            ? 2
            : isPrivateLanIp(entry.address)
              ? 1
              : 0);
      candidates.push({ address: entry.address, score });
    }
  }
  candidates.sort((a, b) => b.score - a.score);
  return candidates.map((item) => item.address);
}

export function createPairingInfo(
  session: Session,
  host: string,
  port: number,
  publicOrigin?: string,
): SessionInfo {
  const fragment = `#session=${session.id}&token=${session.joinToken}`;
  if (publicOrigin) {
    const info: SessionInfo = {
      sessionId: session.id,
      hostToken: session.hostToken,
      publicUrl: `${publicOrigin}/controller${fragment}`,
      lanUrls: [],
      expiresAt: session.expiresAt,
    };
    return info;
  }
  const link = (address: string) => `http://${address}:${port}/controller${fragment}`;
  const lanUrls =
    host === '0.0.0.0'
      ? rankLanAddresses().map(link)
      : host !== '127.0.0.1' && host !== 'localhost'
        ? [link(host)]
        : [];
  return {
    sessionId: session.id,
    hostToken: session.hostToken,
    usbUrl: link('127.0.0.1'),
    lanUrls,
    expiresAt: session.expiresAt,
  };
}
