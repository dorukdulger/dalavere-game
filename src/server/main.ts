import { DEFAULT_PORT } from '../shared/constants';
import { createApp } from './app';
import { alreadyRunning, fillCopies, findPort, openBrowser, portFree } from './home';
import { listAddresses } from './network';

/** --ev: indirilen hazır paket. Çift tıklayan kişi terminal bilmez; tarayıcı kendiliğinden açılır. */
const home = process.argv.includes('--ev');
const prod = home || process.argv.includes('--prod');
let port = Number(process.env.PORT) || DEFAULT_PORT;

if (!(await portFree(port))) {
  if (home && (await alreadyRunning(port))) {
    console.log('\n  Dalavere zaten açık. Tarayıcıda gösteriliyor; bu pencereyi kapatabilirsin.\n');
    openBrowser(`http://localhost:${port}/`);
    process.exit(0);
  }
  const other = home ? await findPort(port + 1) : null;
  if (other === null) {
    console.log(`\n  ❌ ${port} numaralı port dolu: Dalavere zaten açık olabilir. Onu kapat ya da başka port seç (README: "Başka port").\n`);
    process.exit(1);
  }
  port = other;
}
if (home) await fillCopies(process.cwd()).catch((err) => console.log(`Klipler tamamlanamadı: ${String(err)}`));

const app = await createApp({ port, mode: prod ? 'prod' : 'dev' });
const best = listAddresses()[0];
console.log('');
console.log('  🎄 Dalavere çalışıyor' + (prod ? '' : ' (geliştirme modu)'));
if (home) {
  console.log('');
  console.log('  BU PENCEREYİ KAPATMA: kapatırsan oyun durur. Bitince kapatabilirsin.');
  console.log('');
  console.log('  Tarayıcı kendiliğinden açılmazsa bu adresi yaz:');
}
console.log(`  Büyük ekran : http://localhost:${app.port}/`);
console.log(`  Telefonlar  : http://${best?.ip ?? 'localhost'}:${app.port}/play`);
console.log(`  Başka cihaz : http://${best?.ip ?? 'localhost'}:${app.port}/?tv=${app.tvKey}  (büyük ekran bu bilgisayar değilse)`);
if (!home) console.log(`  Test paneli : http://localhost:${app.port}/?debug=1`);
console.log('');
if (home && !process.env.DALAVERE_TARAYICI_ACMA) openBrowser(`http://localhost:${app.port}/`);

const shutdown = () => {
  void app.close().then(() => process.exit(0));
};
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
process.on('SIGHUP', shutdown); // terminal penceresi kapatıldı
