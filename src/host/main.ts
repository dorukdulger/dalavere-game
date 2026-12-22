import './style.css';
import { HostApp } from './app';

const debug = new URLSearchParams(location.search).has('debug');
const app = new HostApp(debug);

// Tarayıcı sesli otomatik oynatmayı engeller: ilk adım bir "Başlat" tıklaması.
const start = document.createElement('div');
start.className = 'start-screen';
start.innerHTML = `<div><div class="yil">2026 → 2027</div><h1>Yılbaşı<br>Partisi</h1><div class="go">Başlat</div><p>Ses bu tıklamayla açılır · tam ekran için F11</p></div>`;
document.body.append(start);
const go = () => {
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
const fonts = ['900 64px Rubik', '64px Shrikhand'].flatMap((f) => ['Ağ', 'şİ'].map((t) => document.fonts.load(f, t)));
void Promise.race([Promise.allSettled(fonts), new Promise((r) => setTimeout(r, 2000))]).then(() => app.boot());
(window as unknown as { app: HostApp }).app = app;
