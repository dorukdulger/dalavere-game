import {
  CLOSE_REPLACED, CLOSE_ROOM_FULL, WS_PHONE_PATH, type PhoneToServer, type ServerToPhone,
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

export type NetStatus = 'connecting' | 'online' | 'offline' | 'full' | 'replaced';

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

  constructor() {
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible' && this.status === 'offline') this.connectNow();
    });
    window.addEventListener('online', () => this.status === 'offline' && this.connectNow());
    window.addEventListener('pageshow', () => this.status === 'offline' && this.connectNow());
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
