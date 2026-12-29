import { tvUrl } from '../../net';

/** content/<ad>.json dosyasını sunucudan okur (yeniden derlemeden düzenlenebilsin diye). */
export async function loadContent<T>(name: string): Promise<T> {
  const res = await fetch(tvUrl(`/content/${name}.json`), { cache: 'no-store' });
  if (!res.ok) throw new Error(`content/${name}.json okunamadı (${res.status})`);
  return (await res.json()) as T;
}
