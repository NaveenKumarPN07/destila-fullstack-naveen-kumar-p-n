// Statistics helpers: weighted quantiles and a weighted Kaplan-Meier survival estimator.
export function weightedQuantile(items, p) {
  // items: [{v, w}]
  const xs = items.filter((i) => i.w > 0).sort((a, b) => a.v - b.v);
  const tot = xs.reduce((s, i) => s + i.w, 0);
  if (!tot) return null;
  let acc = 0;
  for (const i of xs) { acc += i.w; if (acc / tot >= p - 1e-12) return i.v; }
  return xs[xs.length - 1].v;
}
export const weightedMean = (items) => {
  const tot = items.reduce((s, i) => s + i.w, 0);
  return tot ? items.reduce((s, i) => s + i.v * i.w, 0) / tot : null;
};
export const sum = (a) => a.reduce((s, x) => s + x, 0);

/**
 * Weighted Kaplan-Meier. obs: [{t:int, w:number, event:boolean}].
 * event=false means right-censored: we only know the true value is > t.
 * surv(t) = P(T > t).  steps = jumps {t, S, prev, mass}.
 */
export function kaplanMeier(obs) {
  const byT = new Map();
  let total = 0;
  for (const o of obs) {
    if (!(o.w > 0)) continue;
    total += o.w;
    let e = byT.get(o.t);
    if (!e) { e = { t: o.t, d: 0, c: 0 }; byT.set(o.t, e); }
    if (o.event) e.d += o.w; else e.c += o.w;
  }
  const times = [...byT.values()].sort((a, b) => a.t - b.t);
  let atRisk = total, S = 1;
  const steps = [];
  for (const e of times) {
    if (e.d > 0 && atRisk > 0) {
      const prev = S;
      S = S * (1 - e.d / atRisk);
      steps.push({ t: e.t, S, prev, mass: prev - S });
    }
    atRisk -= e.d + e.c;
  }
  const ts = steps.map((s) => s.t);
  const surv = (t) => {
    let lo = 0, hi = ts.length - 1, ans = -1;
    while (lo <= hi) { const mid = (lo + hi) >> 1; if (ts[mid] <= t) { ans = mid; lo = mid + 1; } else hi = mid - 1; }
    return ans < 0 ? 1 : steps[ans].S;
  };
  return { surv, steps, total };
}

/** Mixture of two survival functions (used for supplier-vs-fallback smoothing). */
export const mixSurvival = (a, b, wa) => ({ surv: (t) => wa * a.surv(t) + (1 - wa) * b.surv(t) });

/**
 * P(T <= s | T >= minT) from a survival object. Returns null when no information remains
 * (nobody in the reference population survived to minT), so callers can apply a documented fallback.
 */
export function conditionalCdf(km, minT, s) {
  const base = km.surv(minT - 1);
  if (base <= 1e-9) return null;
  if (s < minT) return 0;
  return Math.min(1, Math.max(0, 1 - km.surv(s) / base));
}

/** Probability-mass array over integer days >= 0 from a list of integer samples. */
export function massArray(samples) {
  if (!samples.length) return null;
  const max = Math.max(...samples);
  const arr = new Array(max + 1).fill(0);
  for (const s of samples) arr[Math.max(0, s)] += 1 / samples.length;
  return arr;
}
export const cdfFromMass = (mass) => { let c = 0; return mass.map((m) => (c += m)); };
export function convolveMass(a, b) {
  const out = new Array(a.length + b.length - 1).fill(0);
  for (let i = 0; i < a.length; i++) if (a[i]) for (let j = 0; j < b.length; j++) out[i + j] += a[i] * b[j];
  return out;
}
