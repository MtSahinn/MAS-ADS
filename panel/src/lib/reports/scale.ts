/** Sıralı renk ölçeği: az → çok. Değerler temaya göre globals.css içindedir (gece koyudan açığa, gündüz açıktan koyuya). */
export const RAMP = ["var(--harita-1)", "var(--harita-2)", "var(--harita-3)", "var(--harita-4)", "var(--harita-5)"] as const;
export const ZERO_FILL = "var(--harita-sifir)";
export const NO_DATA_FILL = "var(--harita-bos)";

export type ScaleClass = { color: string; min: number; max: number; count: number };
export type Scale = { classes: ScaleClass[]; hasZero: boolean; colorOf: (v: number | null) => string | null };

/** Sıralı değerleri, sınıf içi farkı en aza indirecek k gruba böler (Fisher-Jenks). Dönüş: her grubun başlangıç indeksi. */
function naturalStarts(x: number[], k: number): number[] {
  const n = x.length;
  const sum = [0], sq = [0];
  x.forEach((v, i) => { sum.push(sum[i]! + v); sq.push(sq[i]! + v * v); });
  const cost = (i: number, j: number) => { const d = sum[j]! - sum[i]!; return sq[j]! - sq[i]! - (d * d) / (j - i); };
  let best = Array.from({ length: n + 1 }, (_, j) => (j ? cost(0, j) : 0));
  const from: number[][] = [];
  for (let c = 2; c <= k; c++) {
    const next = Array<number>(n + 1).fill(Infinity), back = Array<number>(n + 1).fill(0);
    for (let j = c; j <= n; j++) for (let i = c - 1; i < j; i++) {
      const v = best[i]! + cost(i, j);
      if (v < next[j]!) { next[j] = v; back[j] = i; }
    }
    from.push(back); best = next;
  }
  const starts: number[] = [];
  for (let j = n, c = from.length - 1; c >= 0; c--) { j = from[c]![j]!; starts.unshift(j); }
  return [0, ...starts];
}

/**
 * Doğal kırılımlı sınıflar, oransal farka (logaritma) göre: İstanbul gibi tek bir büyük değer kendi sınıfında
 * ayrışır ama diğer illeri tek renge indirmez. Eşit değerler daima aynı sınıftadır. Sıfır ayrı renktir; null renk almaz.
 */
export function naturalScale(values: (number | null)[], ramp: readonly string[] = RAMP): Scale {
  const positive = values.filter((v): v is number => v !== null && v > 0).sort((a, b) => a - b);
  const distinct = [...new Set(positive)];
  // Binlerce posta kodunda hesap uzamasın: en fazla 400 temsilci değer üzerinden bölünür.
  const step = Math.max(1, Math.ceil(distinct.length / 400));
  const sample = distinct.map((_, i) => i).filter((i) => i % step === 0);
  const starts = distinct.length ? naturalStarts(sample.map((i) => Math.log(distinct[i]!)), Math.min(ramp.length, sample.length)).map((i) => sample[i]!) : [];
  const list = starts.map((s, i) => {
    const min = distinct[s]!, max = distinct[(starts[i + 1] ?? distinct.length) - 1]!;
    return { min, max, count: positive.filter((v) => v >= min && v <= max).length };
  });
  const classes = list.map((b, i) => ({
    ...b, color: ramp[list.length === 1 ? Math.floor(ramp.length / 2) : Math.round((i * (ramp.length - 1)) / (list.length - 1))]!,
  }));
  return {
    classes,
    hasZero: values.some((v) => v === 0),
    colorOf: (v) => (v === null ? null : v <= 0 ? ZERO_FILL : (classes.find((c) => v <= c.max)?.color ?? classes.at(-1)?.color ?? null)),
  };
}
