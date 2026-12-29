import './style.css';
import { HostApp } from './app';
import { ignoreMediaKeys } from './media-keys';
import { avatarSvg } from '../shared/avatar';

const debug = new URLSearchParams(location.search).has('debug');
const app = new HostApp(debug);
ignoreMediaKeys();

// Tarayıcı sesli otomatik oynatmayı engeller: ilk adım bir "Başlat" tıklaması.
const start = document.createElement('div');
start.className = 'start-screen';
start.innerHTML = `<div><div class="yil">2026 → 2027</div><h1>Dalavere</h1><div class="tipler">${[0, 1, 2, 3, 5, 6, 7, 8].map((c, hat) => avatarSvg({ colorIndex: c, hat })).join('')}</div><div class="go">Başlat</div><p>Ses bu tıklamayla açılır · tam ekran için F11</p></div>`;
document.body.append(start);
// Kimse bilgisayara dokunmaz: ekran gece ortasında kararmasın (sekme gizlenince kilit düşer, dönünce yeniden alınır)
const stayAwake = () => void navigator.wakeLock?.request('screen').catch(() => undefined);
document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && stayAwake());
const go = () => {
  stayAwake();
  app.sfx.unlock();
  start.remove();
  app.sfx.join();
};
start.addEventListener('click', go, { once: true });
window.addEventListener('keydown', function onKey(e) {
  if (e.key === 'Enter' || e.key === ' ') {
    window.removeEventListener('keydown', onKey);
    if (start.isConnected) go();
  }
});

// 3B isim etiketleri tuvale çizilir: font inmeden çizilirse yedek fontla kalırlar. Font gelmezse 2 sn sonra yine başla.
const fonts = ['64px Shrikhand', '900 64px Nunito'].flatMap((f) => ['Ağ', 'şİ'].map((t) => document.fonts.load(f, t)));
void Promise.race([Promise.allSettled(fonts), new Promise((r) => setTimeout(r, 2000))]).then(() => app.boot());
(window as unknown as { app: HostApp }).app = app;
