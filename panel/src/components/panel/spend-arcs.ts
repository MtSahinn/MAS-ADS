/** Dilimler arasındaki boşluk ve en küçük dilimin görünen genişliği, px. */
const GAP = 2, MIN = 2;

/**
 * Halka dilimlerinin SVG yolları; sıfır değerler null döner. Boşluk iki yayda da aynı genişliktedir (kama değil).
 * Çok küçük paylar görünür kalsın diye en az MIN kadar yer alır, farkı diğer dilimler oranlarıyla karşılar.
 */
export function donutArcs(values: number[], size: number, thickness: number): (string | null)[] {
  const c = size / 2, R = c, r = c - thickness, total = values.reduce((n, v) => n + Math.max(0, v), 0);
  const filled = values.filter((v) => v > 0).length;
  if (total <= 0) return values.map(() => null);
  if (filled === 1) {
    // Tek yay komutu tam daireyi çizemez; iki yarım daire.
    const ring = (q: number) => `M${c} ${c - q}A${q} ${q} 0 1 1 ${c} ${c + q}A${q} ${q} 0 1 1 ${c} ${c - q}Z`;
    return values.map((v) => (v > 0 ? ring(R) + ring(r) : null));
  }
  const min = (GAP + MIN) / r, turn = 2 * Math.PI;
  const small = new Set(values.flatMap((v, i) => (v > 0 && (v / total) * turn < min ? [i] : [])));
  const bigTotal = values.reduce((n, v, i) => n + (v > 0 && !small.has(i) ? v : 0), 0), room = turn - small.size * min;
  const at = (q: number, a: number) => `${(c + q * Math.sin(a)).toFixed(2)} ${(c - q * Math.cos(a)).toFixed(2)}`;
  let start = 0;
  return values.map((v, i) => {
    if (v <= 0) return null;
    const a = start, b = (start += small.has(i) ? min : (v / bigTotal) * room);
    const o = GAP / 2 / R, n = GAP / 2 / r;
    const large = (from: number, to: number) => (to - from > Math.PI ? 1 : 0);
    return `M${at(R, a + o)}A${R} ${R} 0 ${large(a + o, b - o)} 1 ${at(R, b - o)}L${at(r, b - n)}A${r} ${r} 0 ${large(a + n, b - n)} 0 ${at(r, a + n)}Z`;
  });
}
