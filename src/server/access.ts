/**
 * Kim ne yapabilir: telefonun gizli anahtarı ve büyük ekran izni.
 * - Oyuncu kimlikleri herkese gider; kimliğin sahibi olduğunu ancak anahtar kanıtlar.
 * - Büyük ekran bu bilgisayarda açılır. Başka cihazda açmak için adresin sonunda ?tv=<anahtar> gerekir (terminalde yazar).
 * Anahtarlar tek bir gizli değerden türetilir; değer data/ altında durduğu için sunucu yeniden açılınca da geçerlidir.
 */
import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import type { IncomingMessage } from 'node:http';
import { isIP } from 'node:net';
import { hostname, networkInterfaces } from 'node:os';
import { dirname } from 'node:path';

const SECRET = /^[a-f0-9]{64}$/;

const same = (a: string, b: string) => {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
};

/** "::ffff:192.168.1.5" → "192.168.1.5", "fe80::1%eth0" → "fe80::1" */
const plainIp = (ip: string) => ip.replace(/^::ffff:/i, '').replace(/%.*$/, '');

/** İstek bu bilgisayardan mı geliyor (kendi ağ adresini yazarak açmış olabilir) */
function fromThisComputer(remote: string | undefined): boolean {
  if (!remote) return false;
  const ip = plainIp(remote);
  if (ip === '::1' || ip.startsWith('127.')) return true;
  return Object.values(networkInterfaces()).some((list) => list?.some((i) => plainIp(i.address) === ip));
}

/** Adres çubuğunda bu bilgisayarın adı ya da IP'si var mı. Kendi alan adını 127.0.0.1'e yönlendiren siteler burada elenir. */
function ownHostName(header: string | undefined): boolean {
  if (!header) return false;
  let name: string;
  try {
    name = new URL(`http://${header}`).hostname.toLowerCase();
  } catch {
    return false;
  }
  return isIP(name.replace(/^\[|\]$/g, '')) > 0 || name === 'localhost' || name.endsWith('.local') || name === hostname().toLowerCase();
}

/** Tarayıcı isteği bizim sayfamızdan mı geliyor. Origin yoksa istek tarayıcıdan değildir (test araçları). */
export function sameOrigin(req: IncomingMessage): boolean {
  const { origin, host } = req.headers;
  if (origin === undefined) return true;
  try {
    return new URL(origin).host === host;
  } catch {
    return false;
  }
}

/** Bozuk adreste null (new URL hata fırlatır) */
export function parseUrl(raw: string | undefined): URL | null {
  try {
    return new URL(raw ?? '/', 'http://x');
  } catch {
    return null;
  }
}

export class Access {
  /** Büyük ekranı başka cihazda açma anahtarı */
  readonly tvKey: string;

  constructor(private secret: string) {
    this.tvKey = this.derive('tv').slice(0, 16);
  }

  static async load(file: string, log: (m: string) => void): Promise<Access> {
    const read = async () => {
      const s = (await readFile(file, 'utf8').catch(() => '')).trim();
      return SECRET.test(s) ? s : null;
    };
    const old = await read();
    if (old) return new Access(old);
    const fresh = randomBytes(32).toString('hex');
    try {
      await mkdir(dirname(file), { recursive: true });
      await writeFile(file, fresh, { mode: 0o600 });
    } catch (err) {
      log(`Anahtar dosyası yazılamadı, sunucu kapanınca telefonlar yeni oyuncu sayılır: ${String(err)}`);
    }
    return new Access((await read()) ?? fresh);
  }

  private derive(what: string): string {
    return createHmac('sha256', this.secret).update(what).digest('hex');
  }

  /** Telefona katılınca verilen, yalnız onun bildiği anahtar */
  playerKey(id: string): string {
    return this.derive(`oyuncu:${id}`).slice(0, 32);
  }

  owns(id: unknown, key: unknown): id is string {
    return typeof id === 'string' && typeof key === 'string' && same(key, this.playerKey(id));
  }

  /** Bu bilgisayardan gelen bağlantı (test araçları tek adresten çok telefon açar) */
  isLocal(req: IncomingMessage): boolean {
    return fromThisComputer(req.socket.remoteAddress);
  }

  isTv(req: IncomingMessage, url: URL): boolean {
    if (!sameOrigin(req)) return false;
    const key = url.searchParams.get('tv');
    if (key && same(key, this.tvKey)) return true;
    // Tünel ya da vekil sunucu da yerel adresten bağlanır ama arkasındaki kişi uzaktadır
    if (req.headers['x-forwarded-for'] || req.headers.forwarded) return false;
    return fromThisComputer(req.socket.remoteAddress) && ownHostName(req.headers.host);
  }
}
