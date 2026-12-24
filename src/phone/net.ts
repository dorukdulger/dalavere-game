import {
  CLOSE_KICKED, CLOSE_REPLACED, CLOSE_ROOM_FULL, WS_PHONE_PATH, type PhoneToServer, type ServerToPhone,
} from '../shared/protocol';

const KEY = 'yp_playerId';
/** Kimliğin gizli anahtarı: yalnız bu telefonda durur */
const SECRET = 'yp_playerKey';

function load(k: string): string | undefined {
  try {
    return localStorage.getItem(k) ?? undefined;
  } catch {
    return undefined;
  }
}
function save(id: string, key: string) {
  try {
    localStorage.setItem(KEY, id);
    localStorage.setItem(SECRET, key);
  } catch {
    /* gizli sekme: sorun değil */
  }
}

const PROBE_EVERY = 5000;
const PROBE_WAIT = 4000;

export type NetStatus = 'connecting' | 'online' | 'offline' | 'full' | 'replaced' | 'kicked';

/** Kopunca kendiliğinden bağlanır; aynı playerId ile aynı oyuncu olarak döner. */
export class PhoneNet {
  status: NetStatus = 'connecting';
  playerId = load(KEY);
  key = load(SECRET);
  onMessage: (m: ServerToPhone) => void = () => undefined;
  onStatus: (s: NetStatus) => void = () => undefined;
  private ws: WebSocket | null = null;
  private retry = 0;
  private timer = 0;
  /** Sunucudan en son ne zaman ses geldi */
  private heard = 0;

  constructor() {
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState !== 'visible') return;
      if (this.status === 'offline') this.connectNow();
      else this.probe();
    });
    window.setInterval(() => this.probe(), PROBE_EVERY);
    window.addEventListener('online', () => this.status === 'offline' && this.connectNow());
    window.addEventListener('pageshow', () => this.status === 'offline' && this.connectNow());
  }

  /** Ekran kilidinden dönünce soket ölü olduğu hâlde açık görünebilir: ses gelmezse beklemeden yeniden bağlan */
  private probe() {
    const ws = this.ws;
    if (!ws || this.status !== 'online' || document.visibilityState !== 'visible') return;
    const sent = performance.now();
    this.send({ type: 'ping' });
    window.setTimeout(() => {
      if (this.ws !== ws || this.heard >= sent || document.visibilityState !== 'visible') return;
      this.ws = null;
      ws.close();
      this.setStatus('offline');
      this.connectNow();
    }, PROBE_WAIT);
  }

  connectNow() {
    clearTimeout(this.timer);
    if (this.ws && this.ws.readyState <= WebSocket.OPEN) return;
    this.setStatus('connecting');
    const proto = location.protocol === 'https:' ? 'wss' : 'ws';
    const ws = new WebSocket(`${proto}://${location.host}${WS_PHONE_PATH}`);
    this.ws = ws;
    ws.onopen = () => {
      this.send({ type: 'hello', playerId: this.playerId, key: this.key });
    };
    ws.onmessage = (ev) => {
      this.heard = performance.now();
      let msg: ServerToPhone;
      try {
        msg = JSON.parse(String(ev.data));
      } catch {
        return;
      }
      if (msg.type === 'welcome') {
        this.playerId = msg.playerId;
        this.key = msg.key;
        save(msg.playerId, msg.key);
        this.retry = 0;
        this.setStatus('online');
      }
      this.onMessage(msg);
    };
    ws.onclose = (ev) => {
      if (this.ws !== ws) return;
      this.ws = null;
      if (ev.code === CLOSE_ROOM_FULL) return this.setStatus('full');
      if (ev.code === CLOSE_REPLACED) return this.setStatus('replaced');
      if (ev.code === CLOSE_KICKED) return this.setStatus('kicked');
      this.setStatus('offline');
      const delay = Math.min(3000, 300 * 2 ** this.retry++);
      this.timer = window.setTimeout(() => this.connectNow(), delay);
    };
  }

  send(msg: PhoneToServer): boolean {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return false;
    this.ws.send(JSON.stringify(msg));
    return true;
  }

  private setStatus(s: NetStatus) {
    this.status = s;
    this.onStatus(s);
  }
}
