/**
 * Geliştirme aracı: N sahte telefon bağlar ve rastgele girdi yollar.
 * Kullanım: npm run phones -- 12   (ya da: npm run phones -- 5 --url http://192.168.1.20:3000)
 * Büyük ekran sahte telefonları otopilotla sürer. YALNIZCA TEST İÇİN, oyunda bot yoktur.
 */
import WebSocket from 'ws';
import { DEFAULT_PORT } from '../src/shared/constants';
import { WS_PHONE_PATH, type PhoneToServer, type ServerToPhone } from '../src/shared/protocol';

const args = process.argv.slice(2);
const count = Number(args.find((a) => /^\d+$/.test(a)) ?? 8);
const urlIdx = args.indexOf('--url');
const base = urlIdx >= 0 ? args[urlIdx + 1]! : `http://localhost:${process.env.PORT ?? DEFAULT_PORT}`;
const wsUrl = base.replace(/^http/, 'ws') + WS_PHONE_PATH;

const sockets: WebSocket[] = [];
let ok = 0;

function connect(n: number): Promise<void> {
  return new Promise((resolve) => {
    const ws = new WebSocket(wsUrl);
    sockets.push(ws);
    const send = (m: PhoneToServer) => ws.readyState === ws.OPEN && ws.send(JSON.stringify(m));
    let timer: NodeJS.Timeout | null = null;
    ws.on('open', () => send({ type: 'hello', fake: true }));
    ws.on('message', (data) => {
      const msg = JSON.parse(String(data)) as ServerToPhone;
      if (msg.type === 'welcome') {
        ok++;
        console.log(`📱 #${n} bağlandı (${msg.playerId})`);
        let seq = 0;
        timer = setInterval(() => {
          send({
            type: 'input',
            seq: ++seq,
            state: {
              stick: { x: Math.random() * 2 - 1, y: Math.random() * 2 - 1 },
              buttons: { left: Math.random() < 0.3, right: Math.random() < 0.3, power: Math.random() < 0.05, jump: Math.random() < 0.1 },
            },
          });
        }, 100);
        resolve();
      } else if (msg.type === 'rejected') {
        console.log(`🚫 #${n} reddedildi: ${msg.message}`);
        resolve();
      }
    });
    ws.on('close', () => timer && clearInterval(timer));
    ws.on('error', (err) => {
      console.log(`⚠️  #${n} bağlanamadı: ${err.message}. Sunucu açık mı? (npm run dev)`);
      resolve();
    });
  });
}

for (let i = 1; i <= count; i++) await connect(i);
console.log(`\n${ok}/${count} sahte telefon bağlı. Çıkmak için Ctrl+C.`);
process.on('SIGINT', () => {
  sockets.forEach((s) => s.close());
  setTimeout(() => process.exit(0), 200);
});
