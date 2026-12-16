import { networkInterfaces } from 'node:os';
import type { NetAddress } from '../shared/protocol';

const VIRTUAL = /(vethernet|virtualbox|vmware|wsl|hyper-v|loopback|tailscale|zerotier|docker|vpn|bluetooth)/i;

function score(name: string, ip: string): number {
  let s = 0;
  if (ip.startsWith('192.168.')) s += 3;
  else if (ip.startsWith('10.')) s += 2;
  else if (/^172\.(1[6-9]|2\d|3[01])\./.test(ip)) s += 1;
  if (ip.startsWith('169.254.')) s -= 10;
  if (VIRTUAL.test(name)) s -= 5;
  if (/(wi-?fi|wlan|wireless|ethernet|eth|en\d)/i.test(name)) s += 1;
  return s;
}

/** Telefonların ulaşabileceği IPv4 adresleri; en olası olan başta. */
export function listAddresses(): NetAddress[] {
  const found: { name: string; ip: string; score: number }[] = [];
  for (const [name, infos] of Object.entries(networkInterfaces())) {
    for (const info of infos ?? []) {
      if (info.family !== 'IPv4' || info.internal) continue;
      found.push({ name, ip: info.address, score: score(name, info.address) });
    }
  }
  found.sort((a, b) => b.score - a.score);
  if (found.length === 0) return [{ name: 'localhost', ip: '127.0.0.1', recommended: true }];
  return found.map((f, i) => ({ name: f.name, ip: f.ip, recommended: i === 0 }));
}
