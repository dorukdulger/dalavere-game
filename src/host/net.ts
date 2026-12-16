import { CLOSE_REPLACED, WS_HOST_PATH, type HostToServer, type ServerToHost } from '../shared/protocol';

export class HostNet {
  onMessage: (m: ServerToHost) => void = () => undefined;
  onReplaced: () => void = () => undefined;
  private ws: WebSocket | null = null;
  private queue: HostToServer[] = [];

  connect() {
    const proto = location.protocol === 'https:' ? 'wss' : 'ws';
    const ws = new WebSocket(`${proto}://${location.host}${WS_HOST_PATH}`);
    this.ws = ws;
    ws.onopen = () => {
      ws.send(JSON.stringify({ type: 'host_hello' } satisfies HostToServer));
      for (const m of this.queue.splice(0)) ws.send(JSON.stringify(m));
    };
    ws.onmessage = (ev) => {
      try {
        this.onMessage(JSON.parse(String(ev.data)) as ServerToHost);
      } catch (err) {
        console.error(err);
      }
    };
    ws.onclose = (ev) => {
      if (ev.code === CLOSE_REPLACED) return this.onReplaced();
      setTimeout(() => this.connect(), 1000);
    };
  }

  send(msg: HostToServer) {
    if (this.ws?.readyState === WebSocket.OPEN) this.ws.send(JSON.stringify(msg));
    else if (msg.type !== 'view' && msg.type !== 'view_all' && msg.type !== 'stream') this.queue.push(msg);
  }
}
