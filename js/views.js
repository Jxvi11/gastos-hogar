// Pantallas. Reciben el estado S y devuelven HTML; no modifican nada.
import { html, raw, money, money0, pct, numEs, today, ymOf, addYm, addDays, addMonths, lastDay, daysBetween, fmtMonth, fmtMon, fmtDay, fmtShort, fmtDate, sum, round2 } from './util.js';
import * as F from './finance.js';

const svg = (d) => raw(`<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`);
export const I = {
  home: svg('<path d="M3 11 12 4l9 7M5.5 9.5V20h13V9.5"/>'),
  list: svg('<path d="M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01"/>'),
  repeat: svg('<path d="M4 11V9a3 3 0 0 1 3-3h12m-3-3 3 3-3 3M20 13v2a3 3 0 0 1-3 3H5m3 3-3-3 3-3"/>'),
  save: svg('<path d="m4 18 6-6 4 4 6-8M15 8h5v5"/>'),
  report: svg('<path d="M4 20h16M7 16v-5M12 16V6M17 16v-8"/>'),
  people: svg('<circle cx="9" cy="8" r="3.2"/><path d="M3 19c0-3.3 2.700-5.500 6-5.500s6 2.200 6 5.500M16 5.200a3.200 3.200 0 0 1 0 5.600M17.500 13.800c2.100.7 3.500 2.600 3.500 5.200"/>'),
  plus: svg('<path d="M12 5v14M5 12h14"/>'),
  left: svg('<path d="m14 6-6 6 6 6"/>'),
  right: svg('<path d="m10 6 6 6-6 6"/>'),
  clip: svg('<path d="m20 11-8.500 8.500a5 5 0 0 1-7-7L13 4a3.300 3.300 0 0 1 4.700 4.700L9.500 17a1.700 1.700 0 0 1-2.400-2.400L14.500 7"/>'),
};
export const NAV = [['resumen', 'Resumen', I.home], ['movimientos', 'Movimientos', I.list], ['fijos', 'Fijos', I.repeat], ['ahorro', 'Ahorro', I.save], ['informes', 'Informes', I.report], ['hogar', 'Hogar', I.people]];

// ---- Piezas comunes ----
export const nameOf = (S, id) => S.members.find((m) => m.id === id)?.name ?? (id ? 'Antiguo miembro' : 'Sin asignar');
const catOf = (S, id) => S.catById.get(id) ?? { name: 'Sin categoría', icon: '🏷️' };
const monthNav = (S) => html`<div class="month-nav">
  <button class="icon-btn" data-act="month" data-n="-1" aria-label="Mes anterior">${I.left}</button>
  <strong>${fmtMonth(S.month)}</strong>
  <button class="icon-btn" data-act="month" data-n="1" aria-label="Mes siguiente">${I.right}</button></div>`;
const head = (title, extra = '') => html`<header class="view-head"><h1>${title}</h1>${extra}</header>`;
const empty = (text, btn = '') => html`<div class="empty"><p>${text}</p>${btn}</div>`;
const addBtn = html`<button class="btn" data-act="tx-new">Añadir movimiento</button>`;
const signed = (t) => `${t.kind === 'income' ? '+' : '−'}${money(t.amount)}`;

export const txRow = (S, t) => {
  const c = catOf(S, t.category_id);
  return html`<li><button class="row" data-act="tx-edit" data-id="${t.id}">
    <span class="ico" aria-hidden="true">${c.icon}</span>
    <span class="row-main"><b>${t.description || c.name}</b>
      <small>${c.name} · ${nameOf(S, t.paid_by)}${t.kind === 'expense' && !t.split ? ' · Personal' : ''}</small></span>
    ${t.estimated ? html`<span class="chip warn">Estimado</span>` : ''}
    ${t.receipts?.length ? html`<span class="clip" title="Tiene ticket">${I.clip}<span class="sr">Tiene ticket</span></span>` : ''}
    <span class="amount ${t.kind}">${signed(t)}</span></button></li>`;
};

const meter = (value, max, label) => html`<div class="meter ${value > max ? 'over' : ''}" role="img" aria-label="${label}"><i style="width:${Math.min(100, max ? (value / max) * 100 : 0)}%"></i></div>`;

/** Barras horizontales por categoría o persona. */
const hbars = (rows, total) => {
  const max = Math.max(...rows.map((r) => r.total), 1);
  return html`<ul class="hbars">${rows.map((r) => html`<li data-tip="${r.label}: ${money(r.total)} · ${pct(total ? r.total / total : 0)} · ${r.count} mov." tabindex="0">
    <span class="hb-label">${r.icon} ${r.label}</span><span class="hb-val">${money(r.total)}</span>
    <span class="hb-track"><i style="width:${(r.total / max) * 100}%"></i></span>
    ${r.budget ? html`<small class="${r.total > r.budget ? 'bad' : ''}">${r.total > r.budget ? `Os habéis pasado ${money(r.total - r.budget)} del presupuesto de ${money0(r.budget)}` : `Quedan ${money(r.budget - r.total)} de ${money0(r.budget)}`}</small>` : ''}</li>`)}</ul>`;
};

const niceMax = (v) => { const p = 10 ** Math.floor(Math.log10(Math.max(v, 10))); return [1, 2, 4, 6, 8, 10].map((k) => k * p).find((x) => x >= v); };
/** Columnas de ingresos y gastos por mes. */
const columns = (rows) => {
  const max = niceMax(Math.max(...rows.flatMap((r) => [r.income, r.expense])));
  return html`<div class="legend"><span><i class="k-in"></i>Entra</span><span><i class="k-out"></i>Sale</span></div>
  <div class="chart"><div class="grid" aria-hidden="true">${[1, 0.5, 0].map((k) => html`<span style="bottom:${k * 100}%"><em>${money0(max * k)}</em></span>`)}</div>
  <div class="cols">${rows.map((r) => html`<div class="col" tabindex="0" data-tip="${fmtMonth(r.ym)}&#10;Entra ${money(r.income)}&#10;Sale ${money(r.expense)}&#10;${r.net < 0 ? 'Falta' : 'Se ahorra'} ${money(Math.abs(r.net))}">
    <div class="pair"><i class="k-in" style="height:${(r.income / max) * 100}%"></i><i class="k-out" style="height:${(r.expense / max) * 100}%"></i></div><small>${fmtMon(r.ym).slice(0, 3)}</small></div>`)}</div></div>`;
};

const catRows = (S, txs, withBudget) => F.groupSum(txs, (t) => t.category_id).map((g) => {
  const c = catOf(S, g.key);
  return { ...g, label: c.name, icon: c.icon, budget: withBudget ? c.budget : null };
});

const hero = (t) => {
  const out = t.income > 0 ? Math.min(100, (t.expense / t.income) * 100) : t.expense > 0 ? 100 : 0;
  return html`<section class="hero">
  <div class="hero-main"><span>${t.net < 0 ? 'Falta' : 'Se ahorra'}</span><strong>${money(Math.abs(t.net))}</strong>
    <small>${t.income > 0 ? (t.net >= 0 ? `El ${pct(t.rate)} de lo que entra` : 'Ha salido más dinero del que ha entrado') : 'Sin ingresos anotados en este mes'}</small></div>
  <dl><div><dt>Entra</dt><dd>${money(t.income)}</dd></div><div><dt>Sale</dt><dd>${money(t.expense)}</dd></div></dl>
  <div class="flow-wrap"><div class="flow" role="img" aria-label="Sale ${money(t.expense)} de ${money(t.income)} que entran">${out > 0 ? html`<i class="f-out" style="flex-grow:${out}"></i>` : ''}${t.net > 0 ? html`<i class="f-save" style="flex-grow:${100 - out}"></i>` : ''}</div>
  <div class="flow-key"><span><i class="f-out"></i>Sale</span><span><i class="f-save"></i>Se ahorra</span></div></div></section>`;
};

// ---- Avisos ----
function insights(S) {
  const out = [], cur = F.inMonth(S.transactions, S.month), now = ymOf(today());
  const est = S.transactions.filter((t) => t.estimated).length;
  if (est) out.push(html`<b>${est === 1 ? '1 recibo tiene' : `${est} recibos tienen`} un importe estimado.</b> Pon la cifra real cuando llegue la factura. <button class="link" data-act="show-estimated">Ver recibos</button>`);
  for (const r of catRows(S, cur.filter((t) => t.kind === 'expense'), true)) {
    if (r.budget && r.total > r.budget) out.push(html`<b>${r.icon} ${r.label}:</b> ${money(r.total - r.budget)} por encima del presupuesto.`);
  }
  // Solo con meses cerrados: comparar un mes a medias engañaría
  if (S.month < now) {
    const prev = [1, 2, 3].map((i) => addYm(S.month, -i)).filter((m) => F.inMonth(S.transactions, m).length);
    if (prev.length) {
      const avg = new Map(F.groupSum(S.transactions.filter((t) => t.kind === 'expense' && prev.includes(ymOf(t.date))), (t) => t.category_id).map((g) => [g.key, g.total / prev.length]));
      const up = catRows(S, cur.filter((t) => t.kind === 'expense')).filter((r) => avg.has(r.key)).map((r) => ({ ...r, d: r.total - avg.get(r.key) })).sort((a, b) => b.d - a.d)[0];
      if (up?.d > 25) out.push(html`<b>${up.icon} ${up.label}</b> ha subido ${money(up.d)} respecto a la media de los meses anteriores.`);
    }
  }
  const subs = S.recurring.filter((r) => r.active && r.kind === 'expense' && catOf(S, r.category_id).tag === 'subscriptions');
  if (subs.length) out.push(html`Las suscripciones cuestan <b>${money(sum(subs, F.monthlyCost) * 12)} al año</b> (${subs.map((r) => r.name).join(', ')}).`);
  return out;
}

const balanceCard = (S) => {
  if (S.members.length < 2) return html`<section class="card"><h2>Cuentas pendientes</h2><p>Cuando se una otra persona, aquí se verá quién debe a quién.</p><a class="btn ghost" href="#hogar">Invitar</a></section>`;
  const ds = F.debts(F.balances(S.members.map((m) => m.id), S.transactions, S.settlements));
  return html`<section class="card"><h2>Cuentas pendientes</h2>
    ${ds.length ? ds.map((d) => html`<p class="debt"><span>${nameOf(S, d.from)} debe a ${nameOf(S, d.to)}</span><strong>${money(d.amount)}</strong></p>
      <button class="btn ghost" data-act="settle" data-from="${d.from}" data-to="${d.to}" data-amount="${d.amount}">Anotar pago</button>`) : html`<p>Estáis en paz.</p>`}
    ${S.settlements.length ? html`<button class="link" data-act="settlements">Ver pagos anotados</button>` : ''}</section>`;
};

// ---- Resumen ----
export function resumen(S) {
  const cur = F.inMonth(S.transactions, S.month), t = F.totals(cur), now = today();
  const next = F.upcoming(S.recurring, addDays(now, 1), addDays(now, 30));
  const rest = S.month === ymOf(now) ? F.upcoming(S.recurring, addDays(now, 1), `${S.month}-${lastDay(S.month)}`) : [];
  const restNet = sum(rest, ({ r }) => (r.kind === 'income' ? r.amount : -r.amount));
  const tips = insights(S), rows = catRows(S, cur.filter((x) => x.kind === 'expense'), true);
  return html`${head('Resumen', monthNav(S))}
  ${hero(t)}
  ${rest.length ? html`<p class="note">Con los fijos que faltan por llegar, el mes acabaría en <b>${money(t.net + restNet)}</b>.</p>` : ''}
  <div class="cols-2"><div>
    <section class="card"><h2>En qué se va</h2>${rows.length ? hbars(rows.slice(0, 8), t.expense) : empty('No hay gastos en este mes.', addBtn)}
      ${rows.length > 8 ? html`<a href="#informes">Ver todas las categorías</a>` : ''}</section>
    <section class="card"><h2>Últimos movimientos</h2>${cur.length ? html`<ul class="rows">${cur.slice(0, 6).map((x) => txRow(S, x))}</ul><a href="#movimientos">Ver todos</a>` : html`<p>Todavía no hay movimientos.</p>`}</section>
  </div><div>
    ${tips.length ? html`<section class="card"><h2>A tener en cuenta</h2><ul class="tips">${tips.map((x) => html`<li>${x}</li>`)}</ul></section>` : ''}
    ${balanceCard(S)}
    <section class="card"><h2>Próximos 30 días</h2>${next.length ? html`<ul class="next">${next.slice(0, 8).map(({ r, date }) => html`<li><span class="when">${fmtShort(date)}</span><span>${r.name}</span><b class="amount ${r.kind}">${signed(r)}</b></li>`)}</ul>` : html`<p>Añade el alquiler, la luz o Spotify como fijos y se anotarán solos.</p>`}
      <a href="#fijos">Gestionar fijos</a></section>
  </div></div>`;
}

// ---- Movimientos ----
export function filterTx(S) {
  const f = S.filter, q = f.q.trim().toLocaleLowerCase('es');
  return S.transactions.filter((t) => (f.estimated ? t.estimated : ymOf(t.date) === S.month)
    && (!f.kind || t.kind === f.kind) && (!f.cat || (t.category_id ?? 'none') === f.cat) && (!f.who || t.paid_by === f.who)
    && (!f.receipt || (f.receipt === 'yes') === Boolean(t.receipts?.length))
    && (!q || `${t.description} ${t.notes} ${catOf(S, t.category_id).name}`.toLocaleLowerCase('es').includes(q)));
}
export function txList(S) {
  const list = filterTx(S);
  if (!list.length) return empty('No hay movimientos con estos filtros.', addBtn);
  const t = F.totals(list), days = [...new Set(list.map((x) => x.date))];
  return html`<p class="note">${list.length === 1 ? '1 movimiento' : `${list.length} movimientos`} · Entra <b>${money(t.income)}</b> · Sale <b>${money(t.expense)}</b></p>
    ${days.map((d) => html`<section class="day"><h2>${fmtDay(d)}</h2><ul class="rows card">${list.filter((x) => x.date === d).map((x) => txRow(S, x))}</ul></section>`)}`;
}
export const options = (list, sel) => list.map(([v, l]) => html`<option value="${v}" ${raw(v === sel ? 'selected' : '')}>${l}</option>`);
const catOpts = (S) => [['', 'Todas las categorías'], ...S.categories.map((c) => [c.id, `${c.icon} ${c.name}`]), ['none', 'Sin categoría']];
const whoOpts = (S) => [['', 'Todas las personas'], ...S.members.map((m) => [m.id, m.name])];
export function movimientos(S) {
  const f = S.filter;
  return html`${head('Movimientos', f.estimated ? html`<button class="btn ghost" data-act="clear-estimated">Dejar de ver solo estimados</button>` : monthNav(S))}
  <div class="filters">
    <input type="search" data-filter="q" value="${f.q}" placeholder="Buscar" aria-label="Buscar movimientos">
    <select data-filter="kind" aria-label="Tipo">${options([['', 'Gastos e ingresos'], ['expense', 'Gastos'], ['income', 'Ingresos']], f.kind)}</select>
    <select data-filter="cat" aria-label="Categoría">${options(catOpts(S), f.cat)}</select>
    <select data-filter="who" aria-label="Persona">${options(whoOpts(S), f.who)}</select>
    <select data-filter="receipt" aria-label="Ticket">${options([['', 'Con y sin ticket'], ['yes', 'Con ticket'], ['no', 'Sin ticket']], f.receipt)}</select>
  </div><div id="tx-list">${txList(S)}</div>`;
}

// ---- Fijos ----
export const every = (n) => ({ 1: 'Cada mes', 2: 'Cada 2 meses', 3: 'Cada trimestre', 6: 'Cada 6 meses', 12: 'Cada año' })[n] ?? `Cada ${n} meses`;
export function fijos(S) {
  const act = S.recurring.filter((r) => r.active);
  const out = sum(act.filter((r) => r.kind === 'expense'), F.monthlyCost), inc = sum(act.filter((r) => r.kind === 'income'), F.monthlyCost);
  const group = (kind, title) => {
    const l = S.recurring.filter((r) => r.kind === kind).sort((a, b) => b.active - a.active || F.monthlyCost(b) - F.monthlyCost(a));
    return l.length ? html`<section class="card"><h2>${title}</h2><ul class="rows">${l.map((r) => html`<li><button class="row ${r.active ? '' : 'off'}" data-act="rec-edit" data-id="${r.id}">
      <span class="ico" aria-hidden="true">${catOf(S, r.category_id).icon}</span><span class="row-main"><b>${r.name}</b><small>${every(r.every_months)} · ${r.active ? `próximo el ${fmtShort(F.occurrence(r, r.next_index))}` : 'en pausa'} · ${nameOf(S, r.paid_by)}</small></span>
      ${r.variable ? html`<span class="chip">Variable</span>` : ''}<span class="amount ${r.kind}">${signed(r)}</span></button></li>`)}</ul></section>` : '';
  };
  return html`${head('Fijos', html`<button class="btn" data-act="rec-new">Añadir fijo</button>`)}
  <p class="lead">Lo que se repite se anota solo cuando llega su fecha.</p>
  ${S.recurring.length ? html`<dl class="stats"><div><dt>Gastos fijos al mes</dt><dd>${money(out)}</dd></div><div><dt>Gastos fijos al año</dt><dd>${money(out * 12)}</dd></div><div><dt>Ingresos fijos al mes</dt><dd>${money(inc)}</dd></div></dl>
    ${group('expense', 'Gastos')}${group('income', 'Ingresos')}` : empty('Aún no hay fijos. Empieza por el alquiler, la luz, internet o las suscripciones.', html`<button class="btn" data-act="rec-new">Añadir el primero</button>`)}`;
}

// ---- Ahorro ----
export function advice(S, ref, income) {
  if (!(income > 0)) return html`<p>Anota los ingresos del hogar o escribe una cantidad arriba para calcular cuánto conviene guardar.</p>`;
  const r = F.recommend(income, ref.needs), sim = Math.abs(income - ref.income) > 0.5, gap = ref.net - r.target;
  const msg = r.margin <= 0
    ? 'Lo esencial se lleva todo lo que entra. Antes de ahorrar conviene rebajar un gasto fijo grande (vivienda, seguros, suministros) o aumentar ingresos.'
    : ref.needs === 0 ? 'Sin gastos esenciales anotados, la cifra sale más alta de lo realista. Se ajustará cuando los registréis.'
    : r.needsRate > 0.6 ? `Lo esencial pesa mucho (${pct(r.needsRate)}), así que el 20 % clásico sería poco realista. Esta cifra se ajusta a vuestro margen.`
    : r.needsRate < 0.4 ? `Lo esencial pesa poco (${pct(r.needsRate)}), así que podéis guardar más del 20 % clásico sin renunciar al ocio.`
    : `Lo esencial supone el ${pct(r.needsRate)}, cerca del 50 % de referencia.`;
  const line = (label, v, ideal, note) => html`<tr><th scope="row">${label}<small>${note}</small></th><td>${money0(v)}</td><td>${pct(v / income)}</td><td>${money0(ideal)}</td></tr>`;
  return html`<div class="reco"><div><span>Conviene guardar</span><strong>${money0(r.target)}</strong><small>al mes, el ${pct(r.rate)} de lo que entra</small></div><p>${msg}
    ${!sim && r.margin > 0 ? (gap >= 0 ? html` <b>Ahora se ahorran ${money0(ref.net)}: ${money0(gap)} por encima.</b>` : ref.net > 0 ? html` <b>Ahora se ahorran ${money0(ref.net)}: faltan ${money0(-gap)} al mes.</b>` : html` <b>Ahora mismo no queda dinero a fin de mes.</b>`) : ''}</p></div>
  ${sim ? html`<p class="note">Cálculo con ${money0(income)} de ingresos y vuestros gastos esenciales actuales (${money0(ref.needs)} al mes).</p>` : html`<div class="scroll"><table><caption>Vuestro reparto frente a la regla 50/30/20</caption><thead><tr><th scope="col">Destino</th><th scope="col">Ahora</th><th scope="col">%</th><th scope="col">50/30/20</th></tr></thead><tbody>
    ${line('Esencial', ref.needs, r.classic.needs, 'Vivienda, comida, suministros')}${line('Prescindible', ref.wants, r.classic.wants, 'Ocio, suscripciones, compras')}${line('Ahorro', ref.net, r.classic.savings, 'Lo que queda sin gastar')}</tbody></table></div>`}`;
}
export const saved = (S, gid) => round2(sum(S.contributions.filter((c) => c.goal_id === gid), (c) => c.amount));
export function ahorro(S) {
  const ref = F.reference(S.transactions, S.catById), income = S.simIncome ?? ref.income, end = ymOf(today()), yr = end.slice(0, 4);
  const rows = F.series(S.transactions, end, 12), first = rows.findIndex((r) => r.income || r.expense), shown = rows.slice(Math.min(first < 0 ? 6 : first, 6));
  const year = F.totals(S.transactions.filter((t) => t.date.slice(0, 4) === yr && t.date <= today()));
  const em = round2(sum(S.goals.filter((g) => g.is_emergency), (g) => saved(S, g.id))), cover = ref.needs > 0 ? em / ref.needs : 0;
  const rent = round2(sum(S.transactions.filter((t) => t.kind === 'expense' && catOf(S, t.category_id).tag === 'housing' && ref.list.includes(ymOf(t.date))), (t) => t.amount) / ref.months);
  const missing = Math.max(0, ref.needs * 3 - em), target = F.recommend(ref.income, ref.needs).target;
  return html`${head('Ahorro')}
  <dl class="stats"><div><dt>Ha entrado en ${yr}</dt><dd>${money(year.income)}</dd></div><div><dt>Ha salido en ${yr}</dt><dd>${money(year.expense)}</dd></div><div class="key"><dt>Ahorrado en ${yr}</dt><dd>${money(year.net)}</dd></div><div><dt>Guardado en huchas</dt><dd>${money(sum(S.contributions, (c) => c.amount))}</dd></div></dl>
  <section class="card"><h2>Cuánto guardar según lo que entra</h2>
    <div class="sim"><label for="sim">Ingresos del hogar al mes</label><input id="sim" inputmode="decimal" autocomplete="off" value="${income ? numEs(income) : ''}" placeholder="0"><small>${ref.partial ? 'Datos del mes en curso: será más fiable con un mes completo.' : `Media de ${ref.months === 1 ? 'un mes completo' : `${ref.months} meses completos`}. Cambia la cifra para probar.`} <button class="link" data-act="sim-reset">Usar la media real</button></small></div>
    <div id="advice">${advice(S, ref, income)}</div>
    <p class="fine">Es una orientación general para organizar el presupuesto, no asesoramiento financiero.</p></section>
  <section class="card"><h2>Entra y sale, mes a mes</h2>${first < 0 ? html`<p>El gráfico aparecerá con los primeros movimientos.</p>` : html`${columns(shown)}
    <details><summary>Ver en tabla</summary><div class="scroll"><table><thead><tr><th scope="col">Mes</th><th scope="col">Entra</th><th scope="col">Sale</th><th scope="col">Se ahorra</th></tr></thead><tbody>${shown.map((r) => html`<tr><th scope="row">${fmtMonth(r.ym)}</th><td>${money(r.income)}</td><td>${money(r.expense)}</td><td>${money(r.net)}</td></tr>`)}</tbody></table></div></details>`}</section>
  <div class="cols-2 even"><section class="card"><h2>Fondo de emergencia</h2>${ref.needs > 0 ? html`
      <p>Cubre <b>${String(Math.round(cover * 10) / 10).replace('.', ',')} meses</b> de gastos esenciales. Lo habitual es tener entre 3 y 6: de ${money0(ref.needs * 3)} a ${money0(ref.needs * 6)}.</p>${meter(Math.min(em, ref.needs * 6), ref.needs * 6, `Cubierto ${money(em)}`)}
      ${missing > 0 && target > 0 ? html`<p class="note">Guardando lo recomendado se llegaría a 3 meses en ${Math.ceil(missing / target)} ${Math.ceil(missing / target) === 1 ? 'mes' : 'meses'}.</p>` : ''}
      ${S.goals.some((g) => g.is_emergency) ? '' : html`<button class="btn ghost" data-act="goal-new" data-emergency="1">Crear fondo de emergencia</button>`}` : html`<p>Se calculará cuando haya gastos esenciales anotados.</p>`}</section>
    <section class="card"><h2>Peso de la vivienda</h2>${rent > 0 && ref.income > 0 ? html`<p>El alquiler o la hipoteca se lleva el <b>${pct(rent / ref.income)}</b> de lo que entra. Se suele recomendar no pasar del 30–35 %.</p>${meter(rent, ref.income * 0.35, `${pct(rent / ref.income)} de los ingresos`)}<p class="note">${rent > ref.income * 0.35 ? `Son ${money0(rent - ref.income * 0.35)} más que ese límite.` : `Margen hasta ese límite: ${money0(ref.income * 0.35 - rent)}.`}</p>` : html`<p>Se calculará al anotar los ingresos y el alquiler o la hipoteca.</p>`}</section></div>
  <section class="card"><div class="card-head"><h2>Huchas</h2><button class="btn ghost" data-act="goal-new">Crear hucha</button></div>
    ${S.goals.length ? html`<ul class="goals">${S.goals.map((g) => {
      const s = saved(S, g.id), left = Math.max(0, g.target - s), m = g.target_date ? Math.max(1, Math.ceil(daysBetween(today(), g.target_date) / 30.4)) : 0;
      return html`<li><div class="goal-top"><span class="ico" aria-hidden="true">${g.icon}</span><span class="row-main"><b>${g.name}</b><small>${money(s)} de ${money0(g.target)} · ${pct(s / g.target)}</small></span></div>${meter(Math.min(s, g.target), g.target, pct(s / g.target))}
        <small>${left === 0 ? 'Objetivo conseguido' : g.target_date && g.target_date < today() ? 'La fecha prevista ya ha pasado' : m ? `${money0(left / m)} al mes para llegar el ${fmtDate(g.target_date)}` : `Faltan ${money0(left)}`}</small>
        <div class="btns"><button class="btn ghost" data-act="contribute" data-id="${g.id}">Aportar o retirar</button><button class="link" data-act="goal-edit" data-id="${g.id}">Editar</button></div></li>`;
    })}</ul>` : html`<p>Reserva dinero para un viaje, un coche o imprevistos. Aportar a una hucha no cuenta como gasto.</p>`}</section>`;
}

// ---- Informes ----
export function reportData(S) {
  const r = S.report, p = F.period(r.mode, r.ym, r.from, r.to), now = today();
  // Periodo en curso: se compara con el mismo tramo del anterior, no con el anterior completo
  const partial = r.mode !== 'custom' && p.from <= now && now < p.to;
  if (partial) p.prevTo = addMonths(now, -{ month: 1, quarter: 3, year: 12 }[r.mode]);
  const pick = (l) => l.filter((t) => (!r.who || t.paid_by === r.who) && (!r.cat || (t.category_id ?? 'none') === r.cat) && (!r.kind || t.kind === r.kind));
  return { ...p, partial, cur: pick(F.between(S.transactions, p.from, p.to)), prev: pick(F.between(S.transactions, p.prevFrom, p.prevTo)) };
}
const delta = (a, b) => { const d = round2(a - b), s = d > 0 ? '+' : '−'; return b === 0 ? 'sin datos previos' : d === 0 ? 'sin cambios' : `${s}${money(Math.abs(d))} (${s}${pct(Math.abs(d / b))})`; };
export function informes(S) {
  const r = S.report, d = reportData(S), t = F.totals(d.cur), pt = F.totals(d.prev), ms = F.monthsIn(d.from, d.to), many = ms.length > 1;
  // La media solo cuenta meses con historia: ni los futuros ni los previos al primer movimiento
  const firstYm = ymOf(S.transactions.at(-1)?.date ?? today()), nAvg = Math.max(1, ms.filter((m) => m >= firstYm && m <= ymOf(today())).length);
  const exp = d.cur.filter((x) => x.kind === 'expense'), inc = d.cur.filter((x) => x.kind === 'income');
  const prevBy = new Map(F.groupSum(d.prev, (x) => `${x.kind}${x.category_id}`).map((g) => [g.key, g.total]));
  const label = r.mode === 'month' ? fmtMonth(r.ym) : r.mode === 'year' ? r.ym.slice(0, 4) : r.mode === 'quarter' ? `${Math.ceil(Number(d.from.slice(5, 7)) / 3)}.º trimestre ${d.from.slice(0, 4)}` : `${fmtDate(d.from)} – ${fmtDate(d.to)}`;
  const table = (kind, title, list, tot) => (list.length ? html`<section class="card"><h2>${title}</h2><div class="scroll"><table><thead><tr><th scope="col">Categoría</th><th scope="col">Mov.</th><th scope="col">Total</th><th scope="col">%</th>${many ? html`<th scope="col">Media al mes</th>` : ''}<th scope="col">${d.partial ? 'Frente al mismo tramo anterior' : 'Frente al periodo anterior'}</th></tr></thead><tbody>
    ${catRows(S, list).map((c) => html`<tr><th scope="row">${c.icon} ${c.label}</th><td>${c.count}</td><td>${money(c.total)}</td><td>${pct(c.total / tot)}</td>${many ? html`<td>${money(c.total / nAvg)}</td>` : ''}<td>${delta(c.total, prevBy.get(`${kind}${c.key}`) ?? 0)}</td></tr>`)}</tbody>
    <tfoot><tr><th scope="row">Total</th><td>${list.length}</td><td>${money(tot)}</td><td>100 %</td>${many ? html`<td>${money(tot / nAvg)}</td>` : ''}<td>${delta(tot, pt[kind])}</td></tr></tfoot></table></div></section>` : '');
  const b = F.buckets(d.cur, S.catById), needsN = exp.filter((x) => catOf(S, x.category_id).bucket === 'needs').length;
  return html`${head('Informes', html`<div class="btns noprint"><button class="btn ghost" data-act="csv">Descargar CSV</button><button class="btn" data-act="print">Imprimir o PDF</button></div>`)}
  <div class="filters noprint">
    <select data-report="mode" aria-label="Periodo">${options([['month', 'Mes'], ['quarter', 'Trimestre'], ['year', 'Año'], ['custom', 'Fechas a medida']], r.mode)}</select>
    ${r.mode === 'custom' ? html`<input type="date" data-report="from" value="${r.from}" aria-label="Desde"><input type="date" data-report="to" value="${r.to}" aria-label="Hasta">` : html`<div class="month-nav"><button class="icon-btn" data-act="rep-move" data-n="-1" aria-label="Periodo anterior">${I.left}</button><strong>${label}</strong><button class="icon-btn" data-act="rep-move" data-n="1" aria-label="Periodo siguiente">${I.right}</button></div>`}
    <select data-report="kind" aria-label="Tipo">${options([['', 'Gastos e ingresos'], ['expense', 'Gastos'], ['income', 'Ingresos']], r.kind)}</select>
    <select data-report="cat" aria-label="Categoría">${options(catOpts(S), r.cat)}</select>
    <select data-report="who" aria-label="Persona">${options(whoOpts(S), r.who)}</select></div>
  <p class="lead">${S.household.name} · ${label}${r.who ? ` · ${nameOf(S, r.who)}` : ''}${r.cat ? ` · ${catOf(S, r.cat).name}` : ''}</p>
  ${!d.cur.length ? empty('No hay movimientos en este periodo con estos filtros.') : html`
  <dl class="stats"><div><dt>Entra</dt><dd>${money(t.income)}</dd><small>${delta(t.income, pt.income)}</small></div><div><dt>Sale</dt><dd>${money(t.expense)}</dd><small>${delta(t.expense, pt.expense)}</small></div><div class="key"><dt>${t.net < 0 ? 'Falta' : 'Se ahorra'}</dt><dd>${money(Math.abs(t.net))}</dd><small>${t.income > 0 ? `${pct(t.rate)} de lo que entra` : 'sin ingresos en el periodo'}</small></div><div><dt>Gasto medio al mes</dt><dd>${money(t.expense / nAvg)}</dd><small>${nAvg > 1 ? `${nAvg} meses` : '1 mes'}</small></div></dl>
  ${many && ms.length <= 24 ? html`<section class="card"><h2>Evolución</h2>${columns(ms.map((ym) => ({ ym, ...F.totals(F.inMonth(d.cur, ym)) })))}</section>` : ''}
  ${table('expense', 'Gastos por categoría', exp, t.expense)}${table('income', 'Ingresos por categoría', inc, t.income)}
  ${exp.length ? html`<div class="cols-2 even"><section class="card"><h2>Quién ha pagado</h2>${hbars(F.groupSum(exp, (x) => x.paid_by).map((g) => ({ ...g, label: nameOf(S, g.key), icon: '' })), t.expense)}</section>
  <section class="card"><h2>Esencial y prescindible</h2>${hbars([{ label: 'Esencial', icon: '', total: b.needs, count: needsN }, { label: 'Prescindible', icon: '', total: b.wants, count: exp.length - needsN }], t.expense)}</section></div>` : ''}
  <section class="card"><h2>Detalle (${d.cur.length})</h2><div class="scroll"><table class="detail"><thead><tr><th scope="col">Fecha</th><th scope="col">Concepto</th><th scope="col">Categoría</th><th scope="col">Persona</th><th scope="col">Reparto</th><th scope="col">Ticket</th><th scope="col">Importe</th></tr></thead><tbody>
    ${d.cur.map((x) => html`<tr><td>${fmtDate(x.date)}</td><td><button class="link" data-act="tx-edit" data-id="${x.id}">${x.description || catOf(S, x.category_id).name}</button>${x.estimated ? ' (estimado)' : ''}</td><td>${catOf(S, x.category_id).name}</td><td>${nameOf(S, x.paid_by)}</td><td>${x.kind === 'income' ? '' : x.split ? 'Compartido' : 'Personal'}</td><td>${(x.receipts ?? []).map((_, i) => html`<button class="link" data-act="receipt" data-id="${x.id}" data-i="${i}">Ver${x.receipts.length > 1 ? ` ${i + 1}` : ''}</button> `)}</td><td class="amount ${x.kind}">${signed(x)}</td></tr>`)}</tbody></table></div></section>`}`;
}

// ---- Hogar ----
export function hogar(S) {
  const me = S.members.find((m) => m.id === S.user.id), owner = me?.role === 'owner';
  const cats = (kind) => html`<ul class="rows">${S.categories.filter((c) => c.kind === kind).map((c) => html`<li><button class="row" data-act="cat-edit" data-id="${c.id}"><span class="ico" aria-hidden="true">${c.icon}</span><span class="row-main"><b>${c.name}</b>${kind === 'expense' ? html`<small>${c.bucket === 'needs' ? 'Esencial' : 'Prescindible'}</small>` : ''}</span>${c.budget ? html`<span>${money0(c.budget)} al mes</span>` : ''}</button></li>`)}</ul>`;
  return html`${head('Hogar')}<div class="cols-2 even"><div>
  <section class="card"><div class="card-head"><h2>${S.household.name}</h2><button class="link" data-act="house-rename">Cambiar nombre</button></div>
    <ul class="people">${S.members.map((m) => html`<li><span class="avatar" aria-hidden="true">${[...m.name][0].toUpperCase()}</span><span class="row-main"><b>${m.name}${m.id === S.user.id ? ' (tú)' : ''}</b><small>Asume el ${numEs(m.share)} % de lo compartido</small></span>
      ${S.members.length > 1 && !S.demo && (owner || m.id === S.user.id) ? html`<button class="link danger" data-act="member-remove" data-id="${m.id}">${m.id === S.user.id ? 'Salir del grupo' : 'Quitar'}</button>` : ''}</li>`)}</ul>
    <div class="btns"><button class="btn" data-act="invite">Invitar a alguien</button>${S.members.length > 1 ? html`<button class="btn ghost" data-act="shares">Cambiar reparto</button>` : ''}</div></section>
  <section class="card"><h2>Tu perfil</h2><p><b>${me?.name}</b><br>${S.user.email}</p><div class="btns"><button class="btn ghost" data-act="profile">Cambiar nombre</button>${S.demo ? html`<button class="btn ghost" data-act="demo-reset">Reiniciar la demostración</button>` : html`<button class="btn ghost" data-act="password">Cambiar contraseña</button><button class="btn ghost" data-act="logout">Cerrar sesión</button>`}</div></section>
  ${S.demo ? '' : html`<section class="card"><h2>Grupos</h2>${S.households.length > 1 ? html`<label class="field">Grupo abierto<select data-household>${options(S.households.map((h) => [h.id, h.name]), S.household.id)}</select></label>` : html`<p>Puedes llevar varios grupos por separado: la casa, un viaje, un piso compartido.</p>`}<button class="btn ghost" data-act="group-new">Crear o unirme a otro grupo</button></section>`}
  </div><section class="card"><div class="card-head"><h2>Categorías y presupuestos</h2><button class="btn ghost" data-act="cat-new">Crear categoría</button></div><h3>Gastos</h3>${cats('expense')}<h3>Ingresos</h3>${cats('income')}</section></div>`;
}

// ---- Acceso ----
const field = (label, attrs, hint = '') => html`<label class="field">${label}<input ${raw(attrs)}>${hint ? html`<small>${hint}</small>` : ''}</label>`;
const err = html`<p class="error" role="alert" hidden></p>`;
const gate = (inner) => html`<main class="gate"><section class="gate-brand"><h1>Nido</h1><p>Lo que entra, lo que sale y lo que se queda en casa.</p></section><section class="gate-form">${inner}</section></main>`;
const mail = field('Correo', 'name="email" type="email" autocomplete="email" required');
const newPass = field('Contraseña', 'name="password" type="password" autocomplete="new-password" minlength="8" required', 'Mínimo 8 caracteres.');
export const auth = (mode) => gate({
  login: html`<h2>Entrar</h2><form data-form="login">${mail}${field('Contraseña', 'name="password" type="password" autocomplete="current-password" required')}${err}<button class="btn">Entrar</button></form><p><button class="link" data-act="auth" data-mode="forgot">He olvidado la contraseña</button></p><p>¿Es tu primera vez? <button class="link" data-act="auth" data-mode="signup">Crear cuenta</button></p>`,
  signup: html`<h2>Crear cuenta</h2><form data-form="signup">${field('Nombre', 'name="name" autocomplete="given-name" maxlength="60" required')}${mail}${newPass}${err}<button class="btn">Crear cuenta</button></form><p><button class="link" data-act="auth" data-mode="login">Ya tengo cuenta</button></p>`,
  forgot: html`<h2>Recuperar contraseña</h2><form data-form="forgot">${mail}${err}<button class="btn">Enviar enlace</button></form><p><button class="link" data-act="auth" data-mode="login">Volver</button></p>`,
  recover: html`<h2>Elige una contraseña nueva</h2><form data-form="recover">${newPass}${err}<button class="btn">Guardar contraseña</button></form>`,
}[mode]);
export const onboarding = (S) => gate(html`<h2>Tu grupo de gastos</h2><p>Una persona crea el grupo e invita a la otra con un código.</p>
  <form data-form="house-new">${field('Nombre del grupo', 'name="name" maxlength="60" required placeholder="Casa"')}${err}<button class="btn">Crear grupo</button></form>
  <div class="or">o bien</div><form data-form="house-join">${field('Código de invitación', 'name="code" maxlength="20" required autocomplete="off" autocapitalize="characters"')}${err}<button class="btn ghost">Unirme</button></form>
  <p>${S.households?.length ? html`<button class="link" data-act="group-cancel">Volver</button>` : html`<button class="link" data-act="logout">Cerrar sesión</button>`}</p>`);
export const shell = (S, view, body) => html`<div class="shell"><aside class="side">
  <button class="btn add-side" data-act="tx-new">${I.plus} Añadir</button>
  <nav aria-label="Principal">${NAV.map(([id, l, i]) => html`<a href="#${id}" ${raw(id === view ? 'aria-current="page"' : '')}>${i}<span>${l}</span></a>`)}</nav></aside>
  <main id="view">${S.demo ? html`<p class="demo noprint">Demostración con datos inventados. Conecta Supabase para usar los tuyos.</p>` : ''}${body}</main>
  <button class="fab noprint" data-act="tx-new" aria-label="Añadir movimiento">${I.plus}</button></div>`;
