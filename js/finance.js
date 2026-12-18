// Cálculos puros (sin pantalla ni base de datos).
import { ymOf, addYm, addMonths, addDays, sum, round2, today } from './util.js';

export const totals = (txs) => {
  const income = round2(sum(txs.filter((t) => t.kind === 'income'), (t) => t.amount));
  const expense = round2(sum(txs.filter((t) => t.kind === 'expense'), (t) => t.amount));
  const net = round2(income - expense);
  return { income, expense, net, rate: income > 0 ? net / income : 0 };
};
export const inMonth = (txs, ym) => txs.filter((t) => ymOf(t.date) === ym);
export const between = (txs, from, to) => txs.filter((t) => t.date >= from && t.date <= to);

/** Suma por clave, de mayor a menor. */
export function groupSum(txs, key) {
  const m = new Map();
  for (const t of txs) {
    const k = key(t) ?? null;
    const g = m.get(k) ?? { key: k, total: 0, count: 0 };
    g.total = round2(g.total + t.amount); g.count++;
    m.set(k, g);
  }
  return [...m.values()].sort((a, b) => b.total - a.total);
}
export const series = (txs, endYm, n) => Array.from({ length: n }, (_, i) => {
  const ym = addYm(endYm, i - n + 1);
  return { ym, ...totals(inMonth(txs, ym)) };
});

/** Gasto esencial y prescindible. Lo que no tiene categoría cuenta como prescindible. */
export function buckets(txs, catById) {
  const e = txs.filter((t) => t.kind === 'expense');
  const needs = round2(sum(e.filter((t) => catById.get(t.category_id)?.bucket === 'needs'), (t) => t.amount));
  return { needs, wants: round2(sum(e, (t) => t.amount) - needs) };
}

/** Media de los últimos 3 meses completos con ingresos; si no hay, el mes en curso. */
export function reference(txs, catById, nowYm = ymOf(today())) {
  let months = [1, 2, 3].map((i) => addYm(nowYm, -i)).filter((ym) => inMonth(txs, ym).some((t) => t.kind === 'income'));
  const partial = !months.length;
  if (partial) months = [nowYm];
  const list = txs.filter((t) => months.includes(ymOf(t.date)));
  const t = totals(list), b = buckets(list, catById), n = months.length;
  return {
    months: n, partial, list: months, income: round2(t.income / n), expense: round2(t.expense / n),
    net: round2(t.net / n), rate: t.rate, needs: round2(b.needs / n), wants: round2(b.wants / n),
  };
}

/**
 * Cuánto conviene guardar según lo que entra.
 * La regla 50/30/20 reparte lo que queda tras lo esencial en 30 (ocio) y 20 (ahorro), es decir,
 * un 40 % para ahorrar. Aplicar ese 40 % al margen real da 20 % si lo esencial es el 50 %,
 * menos si lo esencial pesa más, y más si pesa menos.
 */
export function recommend(income, needs) {
  const margin = Math.max(0, income - needs);
  return {
    income, needs, margin,
    classic: { needs: round2(income * 0.5), wants: round2(income * 0.3), savings: round2(income * 0.2) },
    target: round2(margin * 0.4),
    rate: income > 0 ? (margin * 0.4) / income : 0,
    needsRate: income > 0 ? needs / income : 0,
  };
}

/** Saldo de cada persona: positivo = le deben; negativo = debe. */
export function balances(ids, txs, settlements) {
  const b = new Map(ids.map((id) => [id, 0]));
  const add = (id, v) => { if (id) b.set(id, (b.get(id) ?? 0) + v); };
  for (const t of txs) {
    if (t.kind !== 'expense' || !t.split || !t.paid_by) continue;
    const parts = Object.entries(t.split).map(([id, s]) => [id, Number(s)]);
    const tot = sum(parts, ([, s]) => s);
    if (!(tot > 0)) continue;
    add(t.paid_by, t.amount);
    for (const [id, s] of parts) add(id, (-t.amount * s) / tot);
  }
  for (const s of settlements) if (s.from_user && s.to_user) { add(s.from_user, s.amount); add(s.to_user, -s.amount); }
  return b;
}
/** Pagos mínimos para quedar en paz. */
export function debts(bal) {
  const pos = [], neg = [];
  for (const [id, v] of bal) { if (v >= 0.01) pos.push({ id, v }); else if (v <= -0.01) neg.push({ id, v: -v }); }
  pos.sort((a, b) => b.v - a.v); neg.sort((a, b) => b.v - a.v);
  const out = [];
  while (pos.length && neg.length) {
    const v = Math.min(pos[0].v, neg[0].v);
    if (round2(v) > 0) out.push({ from: neg[0].id, to: pos[0].id, amount: round2(v) });
    pos[0].v -= v; neg[0].v -= v;
    if (pos[0].v < 0.005) pos.shift();
    if (neg[0].v < 0.005) neg.shift();
  }
  return out;
}

// ---- Gastos e ingresos fijos ----
export const occurrence = (r, i) => addMonths(r.start_date, r.every_months * i);
/** Primer índice cuya fecha es >= date. */
export function indexFrom(start, every, date) {
  let i = 0;
  while (i < 1200 && addMonths(start, every * i) < date) i++;
  return i;
}
export function upcoming(recurring, from, to) {
  const out = [];
  for (const r of recurring) {
    if (!r.active) continue;
    for (let i = r.next_index; i < r.next_index + 60; i++) {
      const date = occurrence(r, i);
      if (date > to) break;
      if (date >= from) out.push({ r, date });
    }
  }
  return out.sort((a, b) => a.date.localeCompare(b.date));
}
export const monthlyCost = (r) => r.amount / r.every_months;

// ---- Periodos del informe ----
export function period(mode, ym, from, to) {
  if (mode === 'custom') {
    if (from > to) [from, to] = [to, from];
    const len = Math.round((Date.parse(to) - Date.parse(from)) / 864e5) + 1;
    return { from, to, prevFrom: addDays(from, -len), prevTo: addDays(from, -1) };
  }
  const [y, m] = ym.split('-').map(Number);
  const n = { month: 1, quarter: 3, year: 12 }[mode];
  const start = `${y}-${String(Math.floor((m - 1) / n) * n + 1).padStart(2, '0')}`;
  const end = addYm(start, n);
  return { from: `${start}-01`, to: addDays(`${end}-01`, -1), prevFrom: `${addYm(start, -n)}-01`, prevTo: addDays(`${start}-01`, -1) };
}
export function monthsIn(from, to) {
  const out = [];
  for (let ym = ymOf(from); ym <= ymOf(to) && out.length < 240; ym = addYm(ym, 1)) out.push(ym);
  return out;
}
