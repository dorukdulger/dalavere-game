import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { basename, dirname, extname, join, normalize, resolve, sep } from 'node:path';
import QRCode from 'qrcode';
import { WebSocketServer, type WebSocket } from 'ws';
import {
  ADMIN_COMMANDS, CLOSE_KICKED, CLOSE_NOT_TV, CLOSE_REPLACED, CLOSE_ROOM_FULL, PLAYER_KEY_HEADER, WS_HOST_PATH, WS_PHONE_PATH, emptyInput, parseJson, sanitizeInput,
  type HostToServer, type PhoneToServer, type PhoneView, type ServerToHost, type ServerToPhone,
} from '../shared/protocol';
import { EMOJIS, MAX_PLAYERS } from '../shared/constants';
import { parseMemesTxt, videoSources } from '../shared/memes';
import { parseNight, parseSaved, type SavedNight } from '../shared/night';
import { Access, parseUrl, sameOrigin } from './access';
import { BASE_HEADERS, BROADCAST_COST, CSP, MAX_SOCKETS_PER_ADDRESS, RateLimit } from './limits';
import { listAddresses } from './network';
import { scanClips, scanFrames, serveMedia } from './media';
import { Room } from './room';
import { PHOTO_ID, PhotoStore } from './photos';
import { PHOTO_MAX_BYTES, PHOTO_MAX_PER_PLAYER, PHOTO_MAX_UPLOADS } from '../shared/photos';

export interface AppOptions {
  port: number;
  host?: string;
  mode: 'dev' | 'prod' | 'api-only';
  root?: string;
  heartbeatMs?: number;
  log?: (msg: string) => void;
}

export interface App {
  server: Server;
  room: Room;
  port: number;
  /** Büyük ekranı başka cihazda açma anahtarı: /?tv=<anahtar> */
  tvKey: string;
  close(): Promise<void>;
}

interface Tagged extends WebSocket {
  alive?: boolean;
  playerId?: string;
}

export const MIME: Record<string, string> = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.mp4': 'video/mp4',
  '.webm': 'video/webm', '.json': 'application/json', '.ico': 'image/x-icon', '.woff2': 'font/woff2',
  '.webp': 'image/webp', '.mp3': 'audio/mpeg', '.webmanifest': 'application/manifest+json',
};

export async function createApp(opts: AppOptions): Promise<App> {
  const root = resolve(opts.root ?? process.cwd());
  const log = opts.log ?? ((m: string) => console.log(m));
  const room = new Room();
  const access = await Access.load(join(root, 'data', 'secret'), log);
  const phones = new Map<string, Tagged>();
  let host: Tagged | null = null;

  // Telefon yeniden bağlanınca son ekranı geri alsın diye saklanır.
  let viewCounter = 0;
  let broadcastView: { n: number; view: PhoneView } | null = null;
  const personalViews = new Map<string, { n: number; view: PhoneView }>();

  // Yarım kalan gece: TV yenilense de sunucu kapansa da buradan sürer
  const nightFile = join(root, 'data', 'night.json');
  let saved: SavedNight | null = null;
  try {
    saved = parseSaved(JSON.parse(await readFile(nightFile, 'utf8')), Date.now());
    if (saved) {
      room.remember(saved.night.players);
      log(`Yarım kalan gece bulundu (${saved.night.round}/${saved.night.totalRounds} tur); lobide "Kaldığın yerden devam et" çıkacak`);
    }
  } catch { /* kayıt yok ya da bozuk */ }

  // 2026 foto sunumu: fotolar yalnızca bu bilgisayarda (data/photos)
  const photos = new PhotoStore(join(root, 'data', 'photos'), log);
  let photosOpen = false;

  const server = createServer();
  let vite: { middlewares: (req: IncomingMessage, res: ServerResponse, next: () => void) => void; close(): Promise<void> } | null = null;

  if (opts.mode === 'dev') {
    const { createServer: createVite } = await import('vite');
    vite = await createVite({
      root,
      appType: 'mpa',
      server: {
        middlewareMode: true,
        hmr: { server },
        // Vite proje klasörünü ağa açar: fotolar, gece kaydı ve anahtar dışarıda kalsın (ilk üçü Vite'ın kendi listesi)
        fs: { deny: ['.env', '.env.*', '*.{crt,pem}', '**/.git/**', `**/${basename(root).replace(/[^\w.-]/g, '?')}/data/**`] },
      },
    });
  }

  const sendPhone = (ws: WebSocket, msg: ServerToPhone) => {
    if (ws.readyState === ws.OPEN) ws.send(JSON.stringify(msg));
  };
  const sendHost = (msg: ServerToHost) => {
    if (host && host.readyState === host.OPEN) host.send(JSON.stringify(msg));
  };
  const broadcastPlayers = () => {
    const players = room.list();
    sendHost({ type: 'players', players });
    for (const ws of phones.values()) sendPhone(ws, { type: 'players', players, phase: room.phase });
  };
  const sendPhotoState = async (id: string) => {
    const ws = phones.get(id);
    if (ws) sendPhone(ws, { type: 'photos', open: photosOpen, max: PHOTO_MAX_PER_PLAYER, mine: await photos.list(id) });
  };
  const photosChanged = async (id: string) => {
    sendHost({ type: 'photo_count', playerId: id, count: await photos.count(id) });
    await sendPhotoState(id);
  };
  const latestViewFor = (id: string): PhoneView | null => {
    const p = personalViews.get(id);
    if (p && (!broadcastView || p.n > broadcastView.n)) return p.view;
    return broadcastView?.view ?? null;
  };

  // ---------- HTTP ----------
  const ONLY_TV = 'Yalnız büyük ekran açabilir';
  /** Oyuncunun o an süren yüklemeleri: fazlası belleği doldurmasın */
  const uploading = new Map<string, number>();
  server.on('request', (req, res) => {
    for (const [k, v] of Object.entries(BASE_HEADERS)) res.setHeader(k, v);
    if (opts.mode !== 'dev') res.setHeader('content-security-policy', CSP);
    void handleHttp(req, res).catch((err) => {
      log(`HTTP hatası: ${String(err)}`);
      if (!res.headersSent) res.writeHead(500);
      res.end();
    });
  });

  async function handleHttp(req: IncomingMessage, res: ServerResponse) {
    const url = parseUrl(req.url);
    if (!url) {
      res.writeHead(400);
      res.end();
      return;
    }
    if (url.pathname === '/api/info') {
      res.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'no-store' });
      res.end(JSON.stringify({ addresses: listAddresses(), port: app.port }));
      return;
    }
    if (url.pathname === '/api/memes') {
      const titles: Record<string, string> = {};
      const spans: Record<string, number> = {};
      let sources: string[] = [];
      let favorites: string[] = [];
      try {
        const { entries } = parseMemesTxt(await readFile(join(root, 'content', 'memes.txt'), 'utf8'));
        for (const e of entries) {
          titles[`${e.situation}/${e.name}`] = e.title;
          if (e.span) spans[`${e.situation}/${e.name}`] = e.span;
        }
        sources = videoSources(entries);
        favorites = [...new Set(entries.filter((e) => e.favorite).map((e) => e.name))];
      } catch {
        /* liste yoksa başlıklar addan üretilir */
      }
      const [real, test] = await Promise.all([scanClips(root, 'memes', titles, spans), scanClips(root, 'memes-test')]);
      res.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'no-store' });
      res.end(JSON.stringify({ real, test, sources, favorites }));
      return;
    }
    if (url.pathname === '/api/frames') {
      if (!access.isTv(req, url)) return json(res, 403, { error: ONLY_TV });
      return json(res, 200, await scanFrames(root));
    }
    if (url.pathname === '/api/photos' || url.pathname.startsWith('/api/photos/')) return handlePhotos(req, res, url);
    const photoFile = /^\/photos\/([a-z0-9]{12}\.(?:webp|jpg|png))$/.exec(url.pathname);
    if (photoFile) {
      const f = await photos.file(photoFile[1]!);
      if (!f) {
        res.writeHead(404);
        res.end();
        return;
      }
      res.writeHead(200, { 'content-type': f.type, 'cache-control': 'private, max-age=86400', 'content-length': f.body.length });
      res.end(f.body);
      return;
    }
    if (await serveMedia(root, url.pathname, req, res)) return;
    const content = /^\/content\/([a-z0-9-]+)\.json$/.exec(url.pathname);
    if (content) {
      // Soruların cevapları burada: telefondan açılıp bakılamasın
      if (!access.isTv(req, url)) return json(res, 403, { error: ONLY_TV });
      try {
        const body = await readFile(join(root, 'content', `${content[1]}.json`));
        res.writeHead(200, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
        res.end(body);
      } catch {
        res.writeHead(404);
        res.end();
      }
      return;
    }
    if (url.pathname === '/api/qr') {
      const text = (url.searchParams.get('text') ?? '').slice(0, 300);
      const svg = await QRCode.toString(text, { type: 'svg', margin: 1, errorCorrectionLevel: 'M' });
      res.writeHead(200, { 'content-type': 'image/svg+xml', 'cache-control': 'no-store' });
      res.end(svg);
      return;
    }
    if (url.pathname === '/play' || url.pathname === '/play/') {
      req.url = '/play.html' + url.search;
    }
    if (vite) {
      vite.middlewares(req, res, () => {
        res.writeHead(404);
        res.end('Bulunamadı');
      });
      return;
    }
    if (opts.mode === 'api-only') {
      res.writeHead(404);
      res.end();
      return;
    }
    await serveStatic(parseUrl(req.url)?.pathname ?? '/', res);
  }

  const json = (res: ServerResponse, status: number, body: unknown) => {
    res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
    res.end(JSON.stringify(body));
  };

  /** Gövdeyi sınırla okur; sınır aşılırsa null */
  const readBody = (req: IncomingMessage, max: number) =>
    new Promise<Buffer | null>((resolveBody, reject) => {
      const chunks: Buffer[] = [];
      let size = 0;
      let over = false;
      req.on('data', (c: Buffer) => {
        size += c.length;
        if (size > max) over = true;
        else if (!over) chunks.push(c);
      });
      req.on('end', () => resolveBody(over ? null : Buffer.concat(chunks)));
      req.on('error', reject);
    });

  /**
   * GET /api/photos: yalnız büyük ekran · POST /api/photos?pid= (ham foto) · DELETE /api/photos/<id>?pid=
   * Yükleme ve silme telefonun anahtarını ister: kimlikler herkese gittiği için pid tek başına yetmez.
   */
  async function handlePhotos(req: IncomingMessage, res: ServerResponse, url: URL) {
    const pid = url.searchParams.get('pid') ?? '';
    if (req.method === 'GET' && url.pathname === '/api/photos') {
      if (!access.isTv(req, url)) return json(res, 403, { error: 'Fotolar yalnız büyük ekranda gösterilir' });
      return json(res, 200, { photos: await photos.list(pid || undefined) });
    }
    const player = access.owns(pid, req.headers[PLAYER_KEY_HEADER]) ? room.get(pid) : undefined;
    if (!player) return json(res, 403, { error: 'Oyuncu bulunamadı' });
    if (req.method === 'POST' && url.pathname === '/api/photos') {
      if (!photosOpen) {
        req.resume();
        return json(res, 403, { error: 'Foto yükleme şu an kapalı' });
      }
      const now = uploading.get(pid) ?? 0;
      const all = [...uploading.values()].reduce((a, b) => a + b, 0);
      if (now >= PHOTO_MAX_PER_PLAYER || all >= PHOTO_MAX_UPLOADS) {
        req.resume();
        return json(res, 503, { error: 'Önceki fotolar hâlâ yükleniyor' }); // 5xx: telefon biraz bekleyip yeniden dener
      }
      uploading.set(pid, now + 1);
      let r: Awaited<ReturnType<typeof photos.add>>;
      try {
        const body = await readBody(req, PHOTO_MAX_BYTES);
        if (!body) return json(res, 413, { error: 'Foto çok büyük' });
        if (!body.length) return json(res, 400, { error: 'Boş dosya' });
        r = await photos.add(pid, body);
      } finally {
        const left = (uploading.get(pid) ?? 1) - 1;
        if (left > 0) uploading.set(pid, left);
        else uploading.delete(pid);
      }
      if (!r.ok) return json(res, r.status, { error: r.message });
      log(`📸 ${player.name}: foto ${await photos.count(pid)}/${PHOTO_MAX_PER_PLAYER}`);
      void photosChanged(pid);
      return json(res, 200, { photo: r.photo });
    }
    const del = /^\/api\/photos\/([a-z0-9]+)$/.exec(url.pathname);
    if (req.method === 'DELETE' && del && PHOTO_ID.test(del[1]!)) {
      if (!(await photos.remove(del[1]!, pid))) return json(res, 404, { error: 'Foto bulunamadı' });
      void photosChanged(pid);
      return json(res, 200, { ok: true });
    }
    json(res, 405, { error: 'Desteklenmeyen istek' });
  }

  async function serveStatic(pathname: string, res: ServerResponse) {
    const dist = join(root, 'dist');
    let rel = decodeURIComponent(pathname);
    if (rel === '/' || rel === '') rel = '/index.html';
    const file = normalize(join(dist, rel));
    if (!file.startsWith(dist + sep)) {
      res.writeHead(403);
      res.end();
      return;
    }
    try {
      const body = await readFile(file);
      const cache = rel.startsWith('/assets/') ? 'public, max-age=31536000, immutable' : 'no-cache';
      res.writeHead(200, { 'content-type': MIME[extname(file)] ?? 'application/octet-stream', 'cache-control': cache });
      res.end(body);
    } catch {
      res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' });
      res.end('Bulunamadı. Önce "npm run build" çalıştırdın mı?');
    }
  }

  // ---------- WebSocket ----------
  const wss = new WebSocketServer({ noServer: true, maxPayload: 64 * 1024 });
  /** Adres başına açık bağlantı sayısı */
  const socketsFrom = new Map<string, number>();
  server.on('upgrade', (req, socket, head) => {
    socket.on('error', () => socket.destroy());
    const url = parseUrl(req.url);
    if (!url) return void socket.destroy();
    const path = url.pathname;
    if (path !== WS_PHONE_PATH && path !== WS_HOST_PATH) {
      if (!vite) socket.destroy(); // Vite HMR kendi işini yapar
      return;
    }
    // Başka bir sitenin sayfası bu bilgisayardaki oyuna bağlanamasın
    if (!sameOrigin(req)) return void socket.end('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n');
    const from = req.socket.remoteAddress ?? '';
    const local = access.isLocal(req);
    if (!local && (socketsFrom.get(from) ?? 0) >= MAX_SOCKETS_PER_ADDRESS) return void socket.end('HTTP/1.1 429 Too Many Requests\r\nConnection: close\r\n\r\n');
    wss.handleUpgrade(req, socket, head, (ws) => {
      socketsFrom.set(from, (socketsFrom.get(from) ?? 0) + 1);
      ws.on('close', () => {
        const left = (socketsFrom.get(from) ?? 1) - 1;
        if (left > 0) socketsFrom.set(from, left);
        else socketsFrom.delete(from);
      });
      ws.on('error', () => undefined); // reddedilen bağlantı da bozuk veri yollayabilir
      if (path === WS_HOST_PATH && !access.isTv(req, url)) return ws.close(CLOSE_NOT_TV, 'not_tv');
      const t = ws as Tagged;
      t.alive = true;
      t.on('pong', () => (t.alive = true));
      if (path === WS_HOST_PATH) onHost(t);
      else onPhone(t);
    });
  });

  const heartbeat = setInterval(() => {
    for (const client of wss.clients) {
      const t = client as Tagged;
      if (t.alive === false) {
        t.terminate();
        continue;
      }
      t.alive = false;
      t.ping();
    }
  }, opts.heartbeatMs ?? 5000);

  const pruneTimer = setInterval(() => {
    if (room.prune(Date.now()).length) broadcastPlayers();
  }, 10_000);

  function onPhone(ws: Tagged) {
    const helloTimeout = setTimeout(() => ws.close(), 5000);
    const limit = new RateLimit(Date.now());
    ws.on('message', (data) => {
      if (!limit.take(1, Date.now())) return;
      const msg = parseJson(data) as PhoneToServer | null;
      if (!msg || typeof msg !== 'object') return;
      if (msg.type !== 'input' && msg.type !== 'ping' && !limit.take(BROADCAST_COST - 1, Date.now())) return;
      if (!ws.playerId) {
        if (msg.type !== 'hello') return;
        clearTimeout(helloTimeout);
        const result = room.join(access.owns(msg.playerId, msg.key) ? msg.playerId : undefined, Date.now(), msg.fake === true);
        if (!result.ok) {
          sendPhone(ws, { type: 'rejected', reason: result.reason, message: result.message });
          ws.close(CLOSE_ROOM_FULL, 'room_full');
          return;
        }
        const id = result.player.id;
        const old = phones.get(id);
        if (old && old !== ws) {
          old.playerId = undefined; // eski soketin kapanışı oyuncuyu koparmasın
          old.close(CLOSE_REPLACED, 'replaced');
        }
        ws.playerId = id;
        phones.set(id, ws);
        sendPhone(ws, { type: 'welcome', playerId: id, key: access.playerKey(id), resumed: result.resumed });
        sendPhone(ws, { type: 'view', view: latestViewFor(id) });
        void sendPhotoState(id);
        broadcastPlayers();
        log(`${result.resumed ? 'Geri döndü' : 'Katıldı'}: ${result.player.name} (${room.size}/${MAX_PLAYERS})`);
        return;
      }
      const id = ws.playerId;
      switch (msg.type) {
        case 'input': {
          const state = sanitizeInput(msg.state);
          if (state) sendHost({ type: 'input', playerId: id, state });
          break;
        }
        case 'profile':
          if (room.setProfile(id, msg)) broadcastPlayers();
          break;
        case 'ready':
          if (room.setReady(id, msg.ready === true)) broadcastPlayers();
          break;
        case 'emoji':
          if (EMOJIS.includes(msg.emoji)) sendHost({ type: 'emoji', playerId: id, emoji: msg.emoji });
          break;
        case 'intro_ready':
          sendHost({ type: 'intro_ready', playerId: id });
          break;
        case 'press':
          sendHost({ type: 'press', playerId: id, choice: typeof msg.choice === 'string' ? msg.choice.slice(0, 40) : undefined });
          break;
        case 'ping':
          sendPhone(ws, { type: 'pong' });
          break;
        case 'photos_done':
          sendHost({ type: 'photos_done', playerId: id });
          break;
        case 'admin':
          if (room.adminId() === id && ADMIN_COMMANDS.includes(msg.command)) sendHost({ type: 'admin', command: msg.command });
          break;
        case 'set_admin':
          if (room.adminId() === id && typeof msg.playerId === 'string' && room.setAdmin(msg.playerId)) broadcastPlayers();
          break;
        case 'kick': {
          if (typeof msg.playerId !== 'string') break;
          const name = room.get(msg.playerId)?.name;
          if (!room.kick(id, msg.playerId)) break;
          const gone = phones.get(msg.playerId);
          if (gone) {
            gone.playerId = undefined;
            phones.delete(msg.playerId);
            gone.close(CLOSE_KICKED, 'kicked');
          }
          broadcastPlayers();
          log(`Çıkarıldı: ${name}`);
          break;
        }
      }
    });
    ws.on('close', () => {
      clearTimeout(helloTimeout);
      const id = ws.playerId;
      if (!id || phones.get(id) !== ws) return;
      phones.delete(id);
      room.disconnect(id, Date.now());
      // Bağlantı kopunca girdi sıfırlanır: büyük ekranda takılı düğme kalmaz.
      sendHost({ type: 'input', playerId: id, state: emptyInput() });
      broadcastPlayers();
      log(`Koptu: ${room.get(id)?.name ?? id}`);
    });
    ws.on('error', () => undefined);
  }

  function onHost(ws: Tagged) {
    ws.on('message', (data) => {
      const msg = parseJson(data) as HostToServer | null;
      if (!msg || typeof msg !== 'object') return;
      if (msg.type === 'host_hello') {
        if (host && host !== ws) host.close(CLOSE_REPLACED, 'replaced');
        host = ws;
        const players = room.list();
        sendHost({ type: 'host_welcome', addresses: listAddresses(), port: app.port, players, phase: room.phase, saved });
        // Ekran açıldığında bağlı telefonlar için girdiyi sıfırla.
        for (const p of players) sendHost({ type: 'input', playerId: p.id, state: emptyInput() });
        return;
      }
      if (ws !== host) return;
      switch (msg.type) {
        case 'phase':
          room.phase = msg.phase === 'game' ? 'game' : 'lobby';
          if (room.phase === 'lobby' && photosOpen) {
            photosOpen = false;
            for (const pid of phones.keys()) void sendPhotoState(pid);
          }
          broadcastView = null;
          personalViews.clear();
          for (const [pid, pws] of phones) {
            sendPhone(pws, { type: 'view', view: null });
            void pid;
          }
          broadcastPlayers();
          break;
        case 'view': {
          const entry = { n: ++viewCounter, view: msg.view };
          personalViews.set(msg.to, entry);
          const pws = phones.get(msg.to);
          if (pws) sendPhone(pws, { type: 'view', view: msg.view });
          break;
        }
        case 'stream': {
          // Tek kez serileştir; yavaş telefonda kuyruk birikirse o kareyi atla
          const raw = JSON.stringify({ type: 'stream', data: msg.data } satisfies ServerToPhone);
          for (const pws of phones.values()) if (pws.readyState === pws.OPEN && pws.bufferedAmount < 128 * 1024) pws.send(raw);
          break;
        }
        case 'view_all':
          broadcastView = { n: ++viewCounter, view: msg.view };
          for (const pws of phones.values()) sendPhone(pws, { type: 'view', view: msg.view });
          break;
        case 'dev_add_fakes': {
          const count = Math.max(0, Math.min(MAX_PLAYERS, Number(msg.count) || 0));
          for (let i = 0; i < count; i++) if (!room.join(undefined, Date.now(), true).ok) break;
          broadcastPlayers();
          break;
        }
        case 'dev_remove_fakes':
          for (const id of room.fakeIds()) {
            const pws = phones.get(id);
            if (pws) {
              pws.playerId = undefined;
              phones.delete(id);
              pws.close();
            }
            room.remove(id);
          }
          broadcastPlayers();
          break;
        case 'set_admin':
          if (typeof msg.playerId === 'string' && room.setAdmin(msg.playerId)) broadcastPlayers();
          break;
        case 'save_night':
          saveNight(msg.night);
          break;
        case 'photos_open':
          void (async () => {
            if (msg.reset) {
              await photos.clear();
              log('📸 Önceki gecenin fotoları silindi');
            }
            photosOpen = msg.open === true;
            for (const pid of phones.keys()) void sendPhotoState(pid);
          })();
          break;
        case 'dev_test_photos':
          void (async () => {
            const fakes = room.list().filter((p) => p.fake);
            const n = await photos.addTestPhotos(fakes.length ? fakes : room.list(), Math.max(0, Math.min(120, Number(msg.count) || 0)));
            log(`📸 ${n} deneme fotosu üretildi`);
            for (const p of room.list()) sendHost({ type: 'photo_count', playerId: p.id, count: await photos.count(p.id) });
          })();
          break;
        case 'dev_clear_photos':
          void (async () => {
            await photos.clear();
            for (const p of room.list()) sendHost({ type: 'photo_count', playerId: p.id, count: 0 });
            for (const pid of phones.keys()) void sendPhotoState(pid);
          })();
          break;
      }
    });
    ws.on('close', () => {
      if (host === ws) host = null;
    });
    ws.on('error', () => undefined);
  }

  /** Gece kaydı. Yarım yazılmış dosya kalmasın diye önce yana yazılır; yazmalar sıraya girer. */
  let writing: Promise<unknown> = Promise.resolve();
  function saveNight(raw: unknown) {
    const night = parseNight(raw);
    if (raw !== null && !night) return log('Gece kaydı bozuk geldi, yok sayıldı');
    saved = night && { savedAt: Date.now(), night };
    const body = saved && JSON.stringify(saved);
    writing = writing.then(async () => {
      if (body === null) return rm(nightFile, { force: true });
      await mkdir(dirname(nightFile), { recursive: true });
      await writeFile(`${nightFile}.tmp`, body);
      await rename(`${nightFile}.tmp`, nightFile);
    }).catch((err) => log(`Gece kaydedilemedi: ${String(err)}`));
  }

  await new Promise<void>((res) => server.listen(opts.port, opts.host ?? '0.0.0.0', res));
  const addr = server.address();
  const app: App = {
    server,
    room,
    tvKey: access.tvKey,
    port: typeof addr === 'object' && addr ? addr.port : opts.port,
    async close() {
      clearInterval(heartbeat);
      clearInterval(pruneTimer);
      for (const c of wss.clients) c.terminate();
      wss.close();
      await vite?.close();
      await new Promise<void>((res) => server.close(() => res()));
      await writing;
    },
  };
  return app;
}
