// Formularios que se abren en ventana.
import { html, raw, numEs, today, money, fmtDate } from './util.js';
import { options, nameOf, every } from './views.js';

const on = (c) => raw(c ? 'checked' : '');
const top = (title) => html`<header><h2 id="modal-title">${title}</h2><button type="button" class="icon-btn" data-act="close" aria-label="Cerrar">×</button></header>`;
const frame = (title, name, body, { id = '', submit = 'Guardar', del = '' } = {}) => html`<form data-form="${name}" data-id="${id}">
  ${top(title)}<div class="modal-body">${body}<p class="error" role="alert" hidden></p></div>
  <footer>${id && del ? html`<button type="button" class="link danger" data-act="${del}" data-id="${id}">Eliminar</button>` : ''}<button class="btn">${submit}</button></footer></form>`;
const inp = (label, name, value = '', attrs = '', hint = '') => html`<label class="field">${label}<input name="${name}" value="${value}" ${raw(attrs)}>${hint ? html`<small>${hint}</small>` : ''}</label>`;
const amountInp = (v, label = 'Importe') => html`<label class="field big">${label}<span><input name="amount" inputmode="decimal" autocomplete="off" placeholder="0,00" value="${v ? numEs(v) : ''}" required><em>€</em></span></label>`;
const kindPick = (k) => html`<fieldset class="seg"><legend class="sr">Tipo</legend><label><input type="radio" name="kind" value="expense" ${on(k === 'expense')}><span>Gasto</span></label><label><input type="radio" name="kind" value="income" ${on(k === 'income')}><span>Ingreso</span></label></fieldset>`;
// Las categorías más usadas salen primero
const byUse = (S) => { const n = new Map(); for (const t of S.transactions) n.set(t.category_id, (n.get(t.category_id) ?? 0) + 1); return (a, b) => (n.get(b.id) ?? 0) - (n.get(a.id) ?? 0); };
export const catPick = (S, kind, sel) => html`${S.categories.filter((c) => c.kind === kind).sort(byUse(S)).map((c) => html`<label><input type="radio" name="category" value="${c.id}" ${on(c.id === sel)}><span>${c.icon} ${c.name}</span></label>`)}`;
const cats = (S, kind, sel) => html`<fieldset class="field"><legend>Categoría</legend><div class="chips" id="cat-chips">${catPick(S, kind, sel)}</div></fieldset>`;
const who = (S, sel) => {
  const gone = !S.members.some((m) => m.id === sel); // quien pagó ya no está en el grupo
  return html`<label class="field">Persona<select name="paid_by">${options([...S.members.map((m) => [m.id, m.name]), ...(gone ? [[sel ?? '', nameOf(S, sel)]] : [])], sel ?? '')}</select></label>`;
};
const check = (name, label, c, cls = '') => html`<label class="check ${cls}"><input type="checkbox" name="${name}" ${on(c)}>${label}</label>`;
const history = (rows) => html`<ul class="next">${rows.map(([date, text, amount, act, id]) => html`<li><span class="when">${fmtDate(date)}</span><span>${text}</span><b>${money(amount)}</b><button type="button" class="icon-btn" data-act="${act}" data-id="${id}" aria-label="Eliminar">×</button></li>`)}</ul>`;
const newest = (l) => [...l].sort((a, b) => b.date.localeCompare(a.date));

export const receiptList = (files) => html`${files.map((f, i) => html`<li>${f.path ? html`<button type="button" class="link" data-act="file-open" data-i="${i}">${f.name}</button>` : html`<span>${f.name}</span>`}<button type="button" class="icon-btn" data-act="file-remove" data-i="${i}" aria-label="Quitar ${f.name}">×</button></li>`)}`;

export const txForm = (S, t, files) => frame(t.id ? 'Editar movimiento' : 'Nuevo movimiento', 'tx', html`${kindPick(t.kind)}${amountInp(t.amount)}
  ${t.estimated ? html`<p class="note">Importe estimado. Al guardar quedará como definitivo.</p>` : ''}
  ${inp('Concepto', 'description', t.description, 'maxlength="120" autocomplete="off" placeholder="Mercadona, luz, Spotify…"')}${cats(S, t.kind, t.category_id)}
  <div class="two">${inp('Fecha', 'date', t.date, 'type="date" required')}${who(S, t.paid_by)}</div>
  ${S.members.length > 1 ? check('shared', 'Gasto compartido: se reparte entre todos', t.split !== null, 'only-expense') : ''}
  ${t.id ? '' : check('repeat', 'Se repite cada mes', false)}
  <div class="field"><span>Tickets</span><ul class="files" id="files">${receiptList(files)}</ul><label class="btn ghost file">Adjuntar ticket<input type="file" id="file-input" accept="image/jpeg,image/png,image/webp,application/pdf" multiple></label><small>Foto o PDF de hasta 10 MB.</small></div>
  <label class="field">Notas<textarea name="notes" rows="2" maxlength="1000">${t.notes}</textarea></label>`, { id: t.id, del: 'tx-delete' });

export const recForm = (S, r) => frame(r.id ? 'Editar fijo' : 'Nuevo fijo', 'rec', html`${kindPick(r.kind)}${amountInp(r.amount)}
  ${inp('Nombre', 'name', r.name, 'maxlength="120" required autocomplete="off" placeholder="Alquiler, luz, Apple TV…"')}${cats(S, r.kind, r.category_id)}
  <div class="two"><label class="field">Se repite<select name="every_months">${options([...new Set([1, 2, 3, 6, 12, r.every_months])].sort((a, b) => a - b).map((n) => [String(n), every(n)]), String(r.every_months))}</select></label>${inp('Primera fecha', 'start_date', r.start_date, 'type="date" required')}</div>${who(S, r.paid_by)}
  ${check('variable', 'El importe cambia en cada recibo (luz, agua)', r.variable)}${S.members.length > 1 ? check('shared', 'Gasto compartido: se reparte entre todos', r.shared, 'only-expense') : ''}${r.id ? check('active', 'Activo', r.active) : ''}
  ${r.id ? html`<p class="note">Los cambios se aplican a las próximas fechas, no a lo ya anotado.</p>` : html`<p class="note">Si la primera fecha ya ha pasado, se anotarán también los meses anteriores.</p>`}`, { id: r.id, del: 'rec-delete' });

const iconName = (o) => html`<div class="two icon-name">${inp('Icono', 'icon', o.icon, 'maxlength="8" required')}${inp('Nombre', 'name', o.name, 'maxlength="60" required')}</div>`;
export const catForm = (c) => frame(c.id ? 'Editar categoría' : 'Nueva categoría', 'cat', html`${c.id ? html`<input type="hidden" name="kind" value="${c.kind}">` : kindPick(c.kind)}${iconName(c)}
  <div class="only-expense"><fieldset class="field"><legend>Para el análisis, este gasto es</legend><div class="chips"><label><input type="radio" name="bucket" value="needs" ${on(c.bucket === 'needs')}><span>Esencial</span></label><label><input type="radio" name="bucket" value="wants" ${on(c.bucket !== 'needs')}><span>Prescindible</span></label></div></fieldset>
  ${inp('Presupuesto al mes (opcional)', 'budget', c.budget ? numEs(c.budget) : '', 'inputmode="decimal" placeholder="Sin límite"')}</div>`, { id: c.id, del: 'cat-delete' });

export const goalForm = (g) => frame(g.id ? 'Editar hucha' : 'Nueva hucha', 'goal', html`${iconName(g)}${amountInp(g.target, 'Objetivo')}${inp('Para cuándo (opcional)', 'target_date', g.target_date ?? '', 'type="date"')}${check('is_emergency', 'Es el fondo de emergencia', g.is_emergency)}`, { id: g.id, del: 'goal-delete' });

export const contribForm = (S, g) => {
  const past = newest(S.contributions.filter((c) => c.goal_id === g.id));
  return frame(g.name, 'contrib', html`<fieldset class="seg"><legend class="sr">Operación</legend><label><input type="radio" name="dir" value="1" checked><span>Aportar</span></label><label><input type="radio" name="dir" value="-1"><span>Retirar</span></label></fieldset>${amountInp()}<div class="two">${inp('Fecha', 'date', today(), 'type="date" required')}${who(S, S.user.id)}</div>
  ${past.length ? html`<h3>Historial</h3>${history(past.map((c) => [c.date, nameOf(S, c.user_id), c.amount, 'contrib-delete', c.id]))}` : ''}`, { id: g.id });
};
export const settleForm = (S, d) => frame('Anotar pago', 'settle', html`<p>${nameOf(S, d.from)} paga a ${nameOf(S, d.to)}. Aquí solo se anota: el pago se hace por Bizum, transferencia o en mano.</p><input type="hidden" name="from" value="${d.from}"><input type="hidden" name="to" value="${d.to}">${amountInp(Number(d.amount))}${inp('Fecha', 'date', today(), 'type="date" required')}`, { submit: 'Anotar pago' });
export const settlementsList = (S) => html`<div>${top('Pagos anotados')}<div class="modal-body">${history(newest(S.settlements).map((s) => [s.date, `${nameOf(S, s.from_user)} a ${nameOf(S, s.to_user)}`, s.amount, 'settle-delete', s.id]))}</div></div>`;
export const sharesForm = (S) => frame('Reparto de lo compartido', 'shares', html`<p>Qué parte asume cada persona. Se aplica a los gastos nuevos; los ya anotados no cambian.</p>${S.members.map((m) => inp(`${m.name} (%)`, m.id, numEs(m.share), 'inputmode="decimal" required'))}<div class="btns"><button type="button" class="btn ghost" data-act="shares-equal">A partes iguales</button><button type="button" class="btn ghost" data-act="shares-income">Según ingresos</button></div>`);
export const textForm = (title, name, label, value) => frame(title, name, inp(label, 'name', value, 'maxlength="60" required'));
export const passwordForm = () => frame('Cambiar contraseña', 'password', inp('Contraseña nueva', 'password', '', 'type="password" autocomplete="new-password" minlength="8" required', 'Mínimo 8 caracteres.'));
export const inviteBox = (code) => html`<div>${top('Invitar a alguien')}<div class="modal-body"><p>Pásale este código. Después de crear su cuenta, lo escribe en «Código de invitación».</p><p class="code">${code}</p><p class="note">Sirve una sola vez y caduca en 7 días.</p></div><footer><button class="btn" data-act="copy" data-text="${code}">Copiar código</button></footer></div>`;
export const confirmBox = (title, text, label) => html`<div>${top(title)}<div class="modal-body"><p>${text}</p></div><footer><button class="link" data-act="close">Cancelar</button><button class="btn red" data-act="confirm">${label}</button></footer></div>`;
