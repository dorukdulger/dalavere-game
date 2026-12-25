/**
 * Bu bilgisayarda daha önce çıkan sorular ve klipler: her gece sıfırlanmaz, en az çıkan önce gelir.
 * Aralık 25, kullanıcı: "bazı şeyler çok sık çıkıyor gibi". Tarayıcıda saklanır; saklanamazsa yalnız bu oturumda geçerli.
 */
export class History {
  private seen = new Map<string, number>();

  constructor(private key: string) {
    try {
      const raw = JSON.parse(localStorage.getItem(key) ?? '{}') as Record<string, unknown>;
      for (const [id, n] of Object.entries(raw)) if (typeof n === 'number' && n > 0) this.seen.set(id, n);
    } catch {
      /* kayıt yok ya da bozuk: boş başla */
    }
  }

  count(id: string): number {
    return this.seen.get(id) ?? 0;
  }

  mark(id: string) {
    this.seen.set(id, this.count(id) + 1);
    try {
      localStorage.setItem(this.key, JSON.stringify(Object.fromEntries(this.seen)));
    } catch {
      /* gizli sekme */
    }
  }

  /** Az çıkandan çok çıkana. Eşitlerin sırası korunur: karışık olsun diye önce karıştır */
  sort<T>(list: readonly T[], id: (x: T) => string): T[] {
    return [...list].sort((a, b) => this.count(id(a)) - this.count(id(b)));
  }

  /** Yalnız en az çıkanlar */
  least<T>(list: readonly T[], id: (x: T) => string): T[] {
    const min = Math.min(...list.map((x) => this.count(id(x))));
    return list.filter((x) => this.count(id(x)) === min);
  }
}
