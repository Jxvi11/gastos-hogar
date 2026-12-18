// Plantillas con escape automático: todo lo que se interpola es texto, salvo html`` anidado.
class Raw { constructor(s) { this.s = s; } toString() { return this.s; } }
const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
export const esc = (v) => String(v).replace(/[&<>"']/g, (c) => ESC[c]);
const val = (v) => v == null || v === false || v === true ? '' : Array.isArray(v) ? v.map(val).join('') : v instanceof Raw ? v.s : esc(v);
export const html = (st, ...v) => new Raw(st.reduce((o, s, i) => o + s + (i < v.length ? val(v[i]) : ''), ''));
export const raw = (s) => new Raw(s);

// ---- Dinero ----
export const round2 = (n) => Math.round((n + Number.EPSILON * Math.sign(n)) * 100) / 100;
const eur2 = new Intl.NumberFormat('es-ES', { style: 'currency', currency: 'EUR', useGrouping: 'always' });
const eur0 = new Intl.NumberFormat('es-ES', { style: 'currency', currency: 'EUR', maximumFractionDigits: 0, useGrouping: 'always' });
export const money = (n) => eur2.format(round2(n) || 0);
export const money0 = (n) => eur0.format(Math.round(n) || 0);
export const pct = (n) => `${Math.round(n * 100) || 0} %`;
export const numEs = (n) => String(round2(n)).replace('.', ',');
/** Acepta "12,50", "1.234,56", "12.5" y "1.234". Devuelve NaN si no es un importe. */
export function parseAmount(s) {
  s = String(s ?? '').replace(/[\s€]/g, '');
  if (s.includes(',')) s = s.replace(/\./g, '').replace(',', '.');
  else if (/^-?\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, '');
  return /^-?\d*\.?\d+$|^-?\d+\.$/.test(s) ? round2(Number(s)) : NaN;
}

// ---- Fechas: siempre texto 'AAAA-MM-DD' y meses 'AAAA-MM', para evitar líos de zona horaria ----
const p2 = (n) => String(n).padStart(2, '0');
export const today = () => { const d = new Date(); return `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`; };
export const ymOf = (date) => date.slice(0, 7);
export const lastDay = (ym) => { const [y, m] = ym.split('-').map(Number); return new Date(Date.UTC(y, m, 0)).getUTCDate(); };
export function addYm(ym, n) {
  const [y, m] = ym.split('-').map(Number);
  const t = y * 12 + m - 1 + n;
  return `${Math.floor(t / 12)}-${p2((t % 12) + 1)}`;
}
/** Suma meses respetando el fin de mes: 31 ene + 1 mes = 28/29 feb. */
export function addMonths(date, n) {
  const ym = addYm(ymOf(date), n);
  return `${ym}-${p2(Math.min(Number(date.slice(8)), lastDay(ym)))}`;
}
export function addDays(date, n) {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}
export const daysBetween = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / 864e5);
const df = (o) => { const f = new Intl.DateTimeFormat('es-ES', { timeZone: 'UTC', ...o }); return (d) => f.format(new Date(`${d.length === 7 ? `${d}-01` : d}T00:00:00Z`)); };
const cap = (f) => (d) => { const s = f(d); return s[0].toUpperCase() + s.slice(1); };
export const fmtMonth = cap(df({ month: 'long', year: 'numeric' }));
export const fmtMon = cap(df({ month: 'short' }));
export const fmtDay = cap(df({ weekday: 'long', day: 'numeric', month: 'long' }));
export const fmtShort = df({ day: 'numeric', month: 'short' });
export const fmtDate = df({ day: '2-digit', month: '2-digit', year: 'numeric' });

export const uuid = () => crypto.randomUUID();
export const sum = (a, f = (x) => x) => a.reduce((t, x) => t + f(x), 0);

/** Reduce las fotos de tickets antes de subirlas (ahorra espacio en Supabase). */
export async function shrinkImage(file, max = 1600) {
  if (!file.type.startsWith('image/')) return file;
  let bmp;
  try { bmp = await createImageBitmap(file); } catch { throw new Error('No se puede leer esta imagen. Prueba con JPG, PNG o PDF.'); }
  const k = Math.min(1, max / Math.max(bmp.width, bmp.height));
  const c = document.createElement('canvas');
  c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
  const g = c.getContext('2d');
  g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(bmp, 0, 0, c.width, c.height);
  const blob = await new Promise((r) => c.toBlob(r, 'image/jpeg', 0.8));
  return new File([blob], `${file.name.replace(/\.[^.]+$/, '')}.jpg`, { type: 'image/jpeg' });
}
