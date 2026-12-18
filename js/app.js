// Arranque, estado, navegación y acciones.
import { configured, supabaseStore, demoStore } from './data.js';
import { DEFAULT_CATEGORIES } from './defaults.js';
import { today, ymOf, addYm, addDays, parseAmount, shrinkImage, round2, numEs, sum, money } from './util.js';
import * as F from './finance.js';
import * as V from './views.js';
import * as W from './forms.js';

const $ = (s, el = document) => el.querySelector(s);
const app = $('#app'), modal = $('#modal'), tip = $('#tip');
const VIEWS = { resumen: V.resumen, movimientos: V.movimientos, fijos: V.fijos, ahorro: V.ahorro, informes: V.informes, hogar: V.hogar };
const HID = 'nido-grupo';

let store;
let files = [];      // tickets del formulario abierto: {path,name,type} guardados o {file,name} nuevos
let onConfirm = null;
let loadedAt = 0;
const S = {
  demo: false, user: null, households: [], household: null, month: ymOf(today()), simIncome: null,
  members: [], categories: [], transactions: [], recurring: [], goals: [], contributions: [], settlements: [], catById: new Map(),
  filter: { q: '', kind: '', cat: '', who: '', receipt: '', estimated: false },
  report: { mode: 'month', ym: ymOf(today()), from: `${ymOf(today())}-01`, to: today(), kind: '', cat: '', who: '' },
};

// ---- Pantalla ----
const view = () => (VIEWS[location.hash.slice(1)] ? location.hash.slice(1) : 'resumen');
let lastView = '';
function render() {
  if (!S.household) return;
  tip.hidden = true;
  const v = view();
  app.innerHTML = V.shell(S, v, VIEWS[v](S));
  document.title = `${V.NAV.find(([id]) => id === v)[1]} · Nido`;
  if (v !== lastView) scrollTo(0, 0);
  lastView = v;
}
let toastTimer;
function toast(text, bad = false) {
  const t = $('#toast');
  t.textContent = text; t.className = bad ? 'show bad' : 'show';
  // Un <dialog> abierto tapa el resto de la página: el aviso se mueve dentro
  (modal.open ? modal : document.body).append(t);
  clearTimeout(toastTimer); toastTimer = setTimeout(() => { t.className = ''; }, bad ? 6000 : 3000);
}
function open(content) {
  document.body.append($('#toast'));
  modal.innerHTML = content;
  syncKind();
  if (!modal.open) modal.showModal();
}
const close = () => modal.close();
modal.addEventListener('close', () => { document.body.append($('#toast')); modal.innerHTML = ''; files = []; onConfirm = null; });
function syncKind() {
  const k = $('[name=kind]:checked', modal)?.value ?? $('input[type=hidden][name=kind]', modal)?.value;
  modal.querySelectorAll('.only-expense').forEach((e) => { e.hidden = k === 'income'; });
}
const ask = (title, text, label, fn) => { open(W.confirmBox(title, text, label)); onConfirm = fn; };

// ---- Datos ----
async function reload() {
  const d = await store.load(S.household.id);
  for (const k of ['transactions', 'recurring', 'goals', 'contributions', 'settlements', 'categories']) {
    for (const r of d[k]) for (const f of ['amount', 'budget', 'target']) if (r[f] != null) r[f] = Number(r[f]);
  }
  d.members.forEach((m) => { m.share = Number(m.share); });
  d.transactions.sort((a, b) => b.date.localeCompare(a.date) || (b.created_at ?? '').localeCompare(a.created_at ?? ''));
  d.categories.sort((a, b) => a.name.localeCompare(b.name, 'es'));
  d.goals.sort((a, b) => b.is_emergency - a.is_emergency || a.name.localeCompare(b.name, 'es'));
  Object.assign(S, d, { catById: new Map(d.categories.map((c) => [c.id, c])) });
  loadedAt = Date.now();
}
const generate = () => store.rpc('generate_recurring', { p_household: S.household.id, p_today: today() });
async function enter(hid) {
  S.user = await store.user();
  if (!S.user) return void (app.innerHTML = V.auth('login'));
  S.households = await store.households();
  S.household = S.households.find((h) => h.id === (hid ?? localStorage.getItem(HID))) ?? S.households[0] ?? null;
  if (!S.household) return void (app.innerHTML = V.onboarding(S));
  if (!S.demo) localStorage.setItem(HID, S.household.id);
  await generate();
  await reload();
  render();
}
const refresh = async () => { await reload(); render(); };
const find = (t, id) => S[t].find((x) => x.id === id);
const row = (o) => ({ household_id: S.household.id, ...o });
const currentSplit = () => Object.fromEntries(S.members.map((m) => [m.id, m.share]));

// ---- Validación ----
function need(v, msg) { if (!v) throw new Error(msg); return v; }
function amountOf(v, msg = 'Escribe un importe mayor que cero, por ejemplo 12,50.') {
  const n = parseAmount(v);
  need(n > 0 && n < 1e9, msg);
  return n;
}

// ---- Formularios ----
const FORMS = {
  async login(d) { await store.signIn(d.email.trim(), d.password); await enter(); },
  async signup(d) {
    if (await store.signUp(need(d.name.trim(), 'Escribe tu nombre.'), d.email.trim(), d.password)) return enter();
    app.innerHTML = V.auth('login'); toast('Cuenta creada. Confirma el correo que te hemos enviado y entra.');
  },
  async forgot(d) { await store.forgot(d.email.trim()); app.innerHTML = V.auth('login'); toast('Si existe una cuenta, recibirás un enlace en el correo.'); },
  async recover(d) { await store.setPassword(d.password); toast('Contraseña cambiada.'); await enter(); },
  async password(d) { await store.setPassword(d.password); close(); toast('Contraseña cambiada.'); },
  async 'house-new'(d) { await enter(await store.rpc('create_household', { p_name: need(d.name.trim(), 'Escribe un nombre.'), p_categories: DEFAULT_CATEGORIES })); },
  async 'house-join'(d) { await enter(await store.rpc('join_household', { p_code: d.code.trim() })); },
  async 'house-name'(d) { const name = need(d.name.trim(), 'Escribe un nombre.'); await store.update('households', S.household.id, { name }); S.household.name = name; close(); await refresh(); },
  async 'profile-name'(d) { await store.update('profiles', S.user.id, { name: need(d.name.trim(), 'Escribe un nombre.') }); close(); await refresh(); },

  async tx(d, id) {
    const old = id ? find('transactions', id) : null, amount = amountOf(d.amount), shared = d.kind === 'expense' && (S.members.length > 1 ? Boolean(d.shared) : old ? Boolean(old.split) : true);
    need(d.date, 'Elige una fecha.'); need(d.category, 'Elige una categoría.');
    const uploaded = [];
    const base = { kind: d.kind, amount, date: d.date, description: d.description.trim(), category_id: d.category, paid_by: d.paid_by || null };
    let rec = null, done = false;
    try {
      const receipts = [];
      for (const f of files) {
        if (f.path) { receipts.push({ path: f.path, name: f.name, type: f.type }); continue; }
        const path = await store.upload(S.household.id, f.file);
        uploaded.push(path); receipts.push({ path, name: f.name, type: f.file.type });
      }
      if (d.repeat) rec = await store.insert('recurring', row({ kind: d.kind, name: base.description || S.catById.get(d.category).name, amount, category_id: d.category, paid_by: base.paid_by, shared, start_date: d.date, every_months: 1, next_index: 1, variable: false, active: true }));
      // Un gasto que ya estaba repartido conserva su reparto original
      const data = { ...base, notes: d.notes.trim(), receipts, estimated: false, split: shared ? old?.split ?? currentSplit() : null };
      if (old) await store.update('transactions', id, data);
      else await store.insert('transactions', row({ ...data, recurring_id: rec?.id ?? null }));
      done = true;
    } finally {
      // Si algo falla a medias no se dejan tickets ni fijos sueltos
      if (!done) { store.removeFiles(uploaded).catch(() => {}); if (rec) store.remove('recurring', rec.id).catch(() => {}); }
    }
    const gone = (old?.receipts ?? []).filter((r) => !files.some((f) => f.path === r.path)).map((r) => r.path);
    store.removeFiles(gone).catch(() => {});
    if (rec) await generate();
    S.month = ymOf(d.date); close(); await refresh(); toast(old ? 'Cambios guardados.' : 'Movimiento guardado.');
  },

  async rec(d, id) {
    const old = id ? find('recurring', id) : null, every = Number(d.every_months), now = today();
    need(d.start_date, 'Elige la primera fecha.'); need(d.category, 'Elige una categoría.');
    const data = { kind: d.kind, name: need(d.name.trim(), 'Escribe un nombre.'), amount: amountOf(d.amount), category_id: d.category, paid_by: d.paid_by || null, shared: d.kind === 'expense' && (S.members.length > 1 ? Boolean(d.shared) : true), variable: Boolean(d.variable), start_date: d.start_date, every_months: every };
    if (old) {
      data.active = Boolean(d.active);
      const moved = old.start_date !== d.start_date || old.every_months !== every;
      // Al cambiar fechas o reactivar se sigue desde mañana, sin rellenar el pasado
      if (moved || (data.active && !old.active)) data.next_index = F.indexFrom(d.start_date, every, addDays(now, 1));
      await store.update('recurring', id, data);
    } else await store.insert('recurring', row({ ...data, next_index: 0, active: true }));
    await generate(); close(); await refresh(); toast('Fijo guardado.');
  },

  async cat(d, id) {
    const exp = d.kind === 'expense';
    const data = { kind: d.kind, name: need(d.name.trim(), 'Escribe un nombre.'), icon: need(d.icon.trim(), 'Pon un icono.'), bucket: exp ? d.bucket : null, budget: exp && d.budget.trim() ? amountOf(d.budget) : null };
    if (id) await store.update('categories', id, data); else await store.insert('categories', row(data));
    close(); await refresh(); toast('Categoría guardada.');
  },
  async goal(d, id) {
    const data = { name: need(d.name.trim(), 'Escribe un nombre.'), icon: need(d.icon.trim(), 'Pon un icono.'), target: amountOf(d.amount), target_date: d.target_date || null, is_emergency: Boolean(d.is_emergency) };
    if (id) await store.update('goals', id, data); else await store.insert('goals', row(data));
    close(); await refresh(); toast('Hucha guardada.');
  },
  async contrib(d, id) {
    const amount = amountOf(d.amount) * Number(d.dir);
    need(d.date, 'Elige una fecha.');
    need(amount > 0 || V.saved(S, id) + amount >= 0, `En esta hucha solo hay ${money(V.saved(S, id))}.`);
    await store.insert('contributions', row({ goal_id: id, amount, date: d.date, user_id: d.paid_by || null }));
    close(); await refresh(); toast(amount > 0 ? 'Aportación guardada.' : 'Retirada guardada.');
  },
  async settle(d) {
    await store.insert('settlements', row({ from_user: d.from, to_user: d.to, amount: amountOf(d.amount), date: need(d.date, 'Elige una fecha.') }));
    close(); await refresh(); toast('Pago anotado.');
  },
  async shares(d) {
    const p = Object.fromEntries(S.members.map((m) => [m.id, parseAmount(d[m.id])]));
    need(Object.values(p).every((v) => v >= 0) && round2(sum(Object.values(p))) === 100, 'Los porcentajes deben sumar 100.');
    await store.rpc('set_shares', { p_household: S.household.id, p_shares: p });
    close(); await refresh(); toast('Reparto guardado.');
  },
};

// ---- Acciones de los botones ----
const del = (table, title, text, after) => (d) => ask(title, text, 'Eliminar', async () => { await store.remove(table, d.id); after?.(d); close(); await refresh(); toast('Eliminado.'); });
const setShares = (vals) => S.members.forEach((m, i) => { modal.querySelector(`[name="${CSS.escape(m.id)}"]`).value = numEs(vals[i]); });
const split100 = (weights) => { // redondea y deja el resto en la primera persona para sumar 100 exactos
  const t = sum(weights), v = weights.map((w) => round2((w / t) * 100));
  v[0] = round2(100 - sum(v.slice(1)));
  return v;
};
async function openFile(path) {
  const w = window.open('', '_blank'); // se abre ya, o el móvil lo bloquea
  if (w) w.opener = null;
  try { const url = await store.fileUrl(path); if (w) w.location = url; else location.href = url; } catch (e) { w?.close(); throw e; }
}
const ACT = {
  close, confirm: async () => onConfirm?.(),
  auth: (d) => { app.innerHTML = V.auth(d.mode); },
  logout: async () => { await store.signOut(); S.household = S.user = null; S.households = []; localStorage.removeItem(HID); app.innerHTML = V.auth('login'); },
  month: (d) => { S.month = addYm(S.month, Number(d.n)); render(); },
  'show-estimated': () => { Object.assign(S.filter, { q: '', kind: '', cat: '', who: '', receipt: '', estimated: true }); location.hash = 'movimientos'; },
  'clear-estimated': () => { S.filter.estimated = false; render(); },
  'tx-new': () => { files = []; open(W.txForm(S, { kind: 'expense', date: S.month === ymOf(today()) ? today() : `${S.month}-01`, description: '', notes: '', paid_by: S.user.id, split: {} }, files)); $('[name=amount]', modal).focus(); },
  'tx-edit': (d) => { const t = find('transactions', d.id); files = (t.receipts ?? []).map((r) => ({ ...r })); open(W.txForm(S, t, files)); },
  'tx-delete': (d) => { const t = find('transactions', d.id); del('transactions', 'Eliminar movimiento', `Se eliminará ${t.description || 'este movimiento'} (${money(t.amount)}) y sus tickets. No se puede deshacer.`, () => store.removeFiles((t.receipts ?? []).map((r) => r.path)).catch(() => {}))(d); },
  'file-remove': (d) => { files.splice(Number(d.i), 1); $('#files').innerHTML = W.receiptList(files); },
  'file-open': (d) => openFile(files[d.i].path),
  receipt: (d) => openFile(find('transactions', d.id).receipts[d.i].path),
  'rec-new': () => { open(W.recForm(S, { kind: 'expense', name: '', start_date: today(), every_months: 1, paid_by: S.user.id, shared: true, variable: false })); $('[name=amount]', modal).focus(); },
  'rec-edit': (d) => open(W.recForm(S, find('recurring', d.id))),
  'rec-delete': del('recurring', 'Eliminar fijo', 'Dejará de anotarse. Los movimientos ya registrados se conservan.'),
  'cat-new': () => open(W.catForm({ kind: 'expense', icon: '🏷️', name: '', bucket: 'wants' })),
  'cat-edit': (d) => open(W.catForm(find('categories', d.id))),
  'cat-delete': del('categories', 'Eliminar categoría', 'Sus movimientos se conservan, pero quedarán sin categoría.'),
  'goal-new': (d) => open(W.goalForm(d.emergency ? { icon: '🏦', name: 'Fondo de emergencia', target: round2(F.reference(S.transactions, S.catById).needs * 3), is_emergency: true } : { icon: '🎯', name: '', is_emergency: false })),
  'goal-edit': (d) => open(W.goalForm(find('goals', d.id))),
  'goal-delete': del('goals', 'Eliminar hucha', 'Se eliminará también su historial de aportaciones. No se puede deshacer.'),
  contribute: (d) => open(W.contribForm(S, find('goals', d.id))),
  'contrib-delete': del('contributions', 'Eliminar aportación', 'El saldo de la hucha se volverá a calcular.'),
  settle: (d) => open(W.settleForm(S, d)),
  settlements: () => open(W.settlementsList(S)),
  'settle-delete': del('settlements', 'Eliminar pago anotado', 'La deuda volverá a aparecer como pendiente.'),
  'sim-reset': () => { S.simIncome = null; render(); },
  'rep-move': (d) => { const n = { month: 1, quarter: 3, year: 12 }[S.report.mode]; S.report.ym = addYm(S.report.ym, n * Number(d.n)); render(); },
  print: () => window.print(),
  csv: () => {
    // Punto y coma y coma decimal: así lo abre Excel en español. Se neutralizan las fórmulas.
    const q = (v) => `"${String(v).replace(/^[=+\-@\t\r]/, "'$&").replace(/"/g, '""')}"`;
    const { cur, from, to } = V.reportData(S);
    const lines = [['Fecha', 'Tipo', 'Concepto', 'Categoría', 'Persona', 'Reparto', 'Importe', 'Estimado', 'Tickets', 'Notas'].map(q).join(';'),
      ...cur.map((t) => [q(t.date), q(t.kind === 'income' ? 'Ingreso' : 'Gasto'), q(t.description), q(S.catById.get(t.category_id)?.name ?? 'Sin categoría'), q(V.nameOf(S, t.paid_by)), q(t.kind === 'income' ? '' : t.split ? 'Compartido' : 'Personal'), (t.kind === 'income' ? t.amount : -t.amount).toFixed(2).replace('.', ','), q(t.estimated ? 'Sí' : 'No'), t.receipts?.length ?? 0, q(t.notes)].join(';'))];
    const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(new Blob(['\ufeff', lines.join('\r\n')], { type: 'text/csv;charset=utf-8' })), download: `nido-${from}-a-${to}.csv` });
    a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  },
  invite: async () => open(W.inviteBox(await store.rpc('create_invite', { p_household: S.household.id }))),
  copy: async (d) => { await navigator.clipboard.writeText(d.text); toast('Código copiado.'); },
  shares: () => open(W.sharesForm(S)),
  'shares-equal': () => setShares(split100(S.members.map(() => 1))),
  'shares-income': () => {
    const { list } = F.reference(S.transactions, S.catById);
    const w = S.members.map((m) => sum(S.transactions.filter((t) => t.kind === 'income' && t.paid_by === m.id && list.includes(ymOf(t.date))), (t) => t.amount));
    need(sum(w) > 0, 'Primero anotad los ingresos de cada persona.'); setShares(split100(w));
  },
  'member-remove': (d) => {
    const me = d.id === S.user.id;
    ask(me ? 'Salir del grupo' : `Quitar a ${V.nameOf(S, d.id)}`, me ? 'Dejarás de ver los gastos de este grupo. Para volver hará falta otro código.' : 'Dejará de ver los gastos del grupo. Lo que ha anotado se conserva.', me ? 'Salir' : 'Quitar', async () => {
      await store.rpc('remove_member', { p_household: S.household.id, p_user: d.id }); close();
      if (me) { localStorage.removeItem(HID); await enter(); } else await refresh();
    });
  },
  'house-rename': () => open(W.textForm('Nombre del grupo', 'house-name', 'Nombre', S.household.name)),
  profile: () => open(W.textForm('Tu nombre', 'profile-name', 'Nombre', V.nameOf(S, S.user.id))),
  password: () => open(W.passwordForm()),
  'group-new': () => { app.innerHTML = V.onboarding(S); },
  'group-cancel': () => render(),
  'demo-reset': () => ask('Reiniciar la demostración', 'Se borrarán tus cambios y volverán los datos de ejemplo.', 'Reiniciar', async () => { store.reset(); location.reload(); }),
  retry: () => start(),
};

// ---- Eventos ----
const showError = (e, form) => {
  const box = form && $('.error', form);
  if (!(e instanceof Error)) e = new Error(String(e));
  if (box) { box.textContent = e.message; box.hidden = false; box.scrollIntoView({ block: 'nearest' }); } else toast(e.message, true);
};
document.addEventListener('click', async (ev) => {
  if (ev.target === modal) return; // pulsar fuera no cierra: evita perder lo escrito
  const b = ev.target.closest('[data-act]');
  if (!b || b.disabled) return;
  const r = (() => { try { return ACT[b.dataset.act]?.({ ...b.dataset }); } catch (e) { showError(e, b.closest('form')); } })();
  if (r instanceof Promise) { b.disabled = true; try { await r; } catch (e) { showError(e, b.closest('form')); } finally { b.disabled = false; } }
});
document.addEventListener('submit', async (ev) => {
  const f = ev.target.closest('[data-form]');
  if (!f) return;
  ev.preventDefault();
  const btn = $('footer .btn, .btn:not([type=button])', f), box = $('.error', f);
  if (btn.disabled) return;
  if (box) box.hidden = true;
  btn.disabled = true;
  try { await FORMS[f.dataset.form](Object.fromEntries(new FormData(f)), f.dataset.id || null); }
  catch (e) { showError(e, f.isConnected ? f : null); } finally { btn.disabled = false; }
});
document.addEventListener('change', async (ev) => {
  const t = ev.target;
  if (t.name === 'kind' && modal.contains(t)) { syncKind(); const c = $('#cat-chips'); if (c) c.innerHTML = W.catPick(S, t.value); return; }
  if (t.id === 'file-input') {
    const picked = [...t.files]; t.value = '';
    for (const f of picked) {
      try {
        const s = await shrinkImage(f);
        need(s.type === 'application/pdf' || s.type.startsWith('image/'), 'Solo se admiten fotos y PDF.');
        need(s.size <= 10 * 1024 * 1024, `${f.name} pesa más de 10 MB.`);
        files.push({ file: s, name: s.name });
      } catch (e) { showError(e, t.closest('form')); }
    }
    if ($('#files')) $('#files').innerHTML = W.receiptList(files);
    return;
  }
  if (t.dataset.filter && t.dataset.filter !== 'q') { S.filter[t.dataset.filter] = t.value; $('#tx-list').innerHTML = V.txList(S); }
  if (t.dataset.report) {
    if (t.type === 'date' && !t.value) return;
    S.report[t.dataset.report] = t.value; render(); $(`[data-report="${t.dataset.report}"]`)?.focus();
  }
  if ('household' in t.dataset) { try { await enter(t.value); } catch (e) { showError(e); } }
});
document.addEventListener('input', (ev) => {
  const t = ev.target;
  if (t.dataset.filter === 'q') { S.filter.q = t.value; $('#tx-list').innerHTML = V.txList(S); }
  if (t.id === 'sim') {
    const n = parseAmount(t.value), ref = F.reference(S.transactions, S.catById);
    S.simIncome = n >= 0 ? n : 0;
    $('#advice').innerHTML = V.advice(S, ref, S.simIncome);
  }
});
window.addEventListener('hashchange', () => { if (view() !== 'movimientos') S.filter.estimated = false; if (view() !== 'ahorro') S.simIncome = null; render(); });

// Etiqueta de los gráficos: ratón, teclado y toque
function showTip(el) {
  if (!el) { tip.hidden = true; return; }
  tip.textContent = el.dataset.tip; tip.hidden = false;
  const r = el.getBoundingClientRect(), w = tip.offsetWidth, h = tip.offsetHeight;
  tip.style.left = `${Math.max(8, Math.min(innerWidth - w - 8, r.left + r.width / 2 - w / 2))}px`;
  tip.style.top = `${r.top - h - 8 < 8 ? r.bottom + 8 : r.top - h - 8}px`;
}
document.addEventListener('pointerover', (e) => showTip(e.target.closest?.('[data-tip]')));
document.addEventListener('focusin', (e) => showTip(e.target.closest('[data-tip]')));
document.addEventListener('scroll', () => showTip(null), { passive: true });

// Al volver a la app se traen los cambios de la otra persona
document.addEventListener('visibilitychange', async () => {
  if (document.hidden || !S.household || S.demo || modal.open || Date.now() - loadedAt < 30000) return;
  if (document.activeElement?.matches('input, select, textarea')) return;
  try { await generate(); await reload(); if (!modal.open) render(); } catch { /* sin conexión: se mantienen los datos actuales */ }
});

async function start() {
  try {
    S.demo = !configured || new URLSearchParams(location.search).has('demo');
    store = await (S.demo ? demoStore() : supabaseStore());
    let recovering = false;
    store.onRecovery(() => { recovering = true; S.household = null; app.innerHTML = V.auth('recover'); });
    await store.user();
    await new Promise((r) => setTimeout(r, 0)); // deja llegar el aviso de recuperación
    if (!recovering) await enter();
  } catch (e) {
    app.innerHTML = '<main class="loading"><p></p><button class="btn" data-act="retry">Reintentar</button></main>';
    $('p', app).textContent = e.message;
  }
}
start();
