const WINGET: Record<string, string> = { ffmpeg: 'Gyan.FFmpeg', 'yt-dlp': 'yt-dlp.yt-dlp' };

/** Eksik ffmpeg / yt-dlp için bu işletim sisteminin kurulum komutu */
export function installHint(tools: string[]): string {
  if (process.platform === 'win32') return `Kur: winget install ${tools.map((t) => WINGET[t] ?? t).join(' ')} (sonra terminali yeniden aç)`;
  if (process.platform === 'darwin') return `Kur: brew install ${tools.join(' ')}`;
  return `Paket yöneticinle kur (ör. ${tools.map((t) => (t === 'yt-dlp' ? 'pipx install yt-dlp' : `sudo apt install ${t}`)).join(', ')})`;
}
