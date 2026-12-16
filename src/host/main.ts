import './style.css';
import { HostApp } from './app';

const debug = new URLSearchParams(location.search).has('debug');
const app = new HostApp(debug);

// Tarayıcı sesli otomatik oynatmayı engeller: ilk adım bir "Başlat" tıklaması.
const start = document.createElement('div');
start.className = 'start-screen';
start.innerHTML = `<div><h1>Yılbaşı Partisi</h1><div class="go">▶ Başlat</div><p>Sesi açmak için tıkla · ekranı tam ekran yap (F11)</p></div>`;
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

app.boot();
(window as unknown as { app: HostApp }).app = app;
