import { DEFAULT_PORT } from '../shared/constants';
import { createApp } from './app';
import { listAddresses } from './network';

const prod = process.argv.includes('--prod');
const port = Number(process.env.PORT) || DEFAULT_PORT;

const app = await createApp({ port, mode: prod ? 'prod' : 'dev' });
const best = listAddresses()[0];
console.log('');
console.log('  🎄 Yılbaşı Partisi çalışıyor' + (prod ? '' : ' (geliştirme modu)'));
console.log(`  Büyük ekran : http://localhost:${app.port}/`);
console.log(`  Telefonlar  : http://${best?.ip ?? 'localhost'}:${app.port}/play`);
console.log(`  Başka cihaz : http://${best?.ip ?? 'localhost'}:${app.port}/?tv=${app.tvKey}  (büyük ekran bu bilgisayar değilse)`);
console.log(`  Test paneli : http://localhost:${app.port}/?debug=1`);
console.log('');

const shutdown = () => {
  void app.close().then(() => process.exit(0));
};
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
