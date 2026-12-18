// Acceso a datos. Dos implementaciones con la misma forma: Supabase y demostración.
import { SUPABASE_URL, SUPABASE_KEY } from './config.js';
import { uuid } from './util.js';

export const configured = Boolean(SUPABASE_URL && SUPABASE_KEY);
export const TABLES = ['categories', 'transactions', 'recurring', 'goals', 'contributions', 'settlements'];
const LIB = 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.120.1/dist/umd/supabase.js';
const SRI = 'sha384-FwcSWLQVADltHPNUvAcFYVAWQOxfo21+ooyn1d4/w2k41CctUzs4Fn9o3nO11RE7';

const loadLib = () => new Promise((ok, fail) => {
  const s = Object.assign(document.createElement('script'), { src: LIB, integrity: SRI, crossOrigin: 'anonymous', onload: ok });
  s.onerror = () => fail(new Error('No se ha podido cargar Supabase. Revisa tu conexión.'));
  document.head.append(s);
});

const MESSAGES = [
  [/invalid login credentials/i, 'El correo o la contraseña no son correctos.'],
  [/email not confirmed/i, 'Confirma tu correo antes de entrar: mira tu bandeja de entrada.'],
  [/already registered/i, 'Ya existe una cuenta con ese correo.'],
  [/signups? not allowed|signup.*disabled/i, 'El registro está cerrado en este proyecto de Supabase.'],
  [/rate limit/i, 'Demasiados intentos. Espera unos minutos.'],
  [/password should/i, 'La contraseña no cumple los requisitos de seguridad.'],
  [/different from the old/i, 'La contraseña nueva debe ser distinta de la anterior.'],
  [/failed to fetch|networkerror|load failed/i, 'No hay conexión con el servidor. Inténtalo de nuevo.'],
  [/relation .* does not exist|could not find the (table|function)|schema cache/i, 'Falta preparar la base de datos: ejecuta supabase/schema.sql en Supabase.'],
  [/duplicate key/i, 'Ya existe un registro igual para esa fecha.'],
];
const fail = (e) => {
  const m = e?.message ?? String(e);
  return new Error(MESSAGES.find(([r]) => r.test(m))?.[1] ?? m);
};
const ok = ({ data, error }) => { if (error) throw fail(error); return data; };

export async function supabaseStore() {
  await loadLib();
  const sb = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY);
  let onRecovery = () => {};
  let recovery = false;
  sb.auth.onAuthStateChange((ev) => { if (ev === 'PASSWORD_RECOVERY') { recovery = true; setTimeout(() => onRecovery(), 0); } });
  const here = location.origin + location.pathname;

  // Supabase devuelve como mucho 1000 filas por petición: se pide por páginas
  async function all(table, hid) {
    const out = [];
    for (;;) {
      const rows = ok(await sb.from(table).select('*').eq('household_id', hid).order('id').range(out.length, out.length + 999));
      out.push(...rows);
      if (rows.length < 1000) return out;
    }
  }
  return {
    demo: false,
    onRecovery(f) { onRecovery = f; if (recovery) f(); },
    async user() {
      const { data } = await sb.auth.getSession();
      return data.session ? { id: data.session.user.id, email: data.session.user.email } : null;
    },
    signIn: async (email, password) => void ok(await sb.auth.signInWithPassword({ email, password })),
    async signUp(name, email, password) {
      const d = ok(await sb.auth.signUp({ email, password, options: { data: { name }, emailRedirectTo: here } }));
      return Boolean(d.session); // false = hay que confirmar el correo
    },
    signOut: async () => void ok(await sb.auth.signOut({ scope: 'local' })),
    forgot: async (email) => void ok(await sb.auth.resetPasswordForEmail(email, { redirectTo: here })),
    setPassword: async (password) => void ok(await sb.auth.updateUser({ password })),
    async households() {
      return ok(await sb.from('households').select('id, name').order('created_at'));
    },
    async load(hid) {
      const [members, ...rest] = await Promise.all([
        sb.from('household_members').select('user_id, role, share, profiles(name)').eq('household_id', hid).order('joined_at').then(ok),
        ...TABLES.map((t) => all(t, hid)),
      ]);
      return {
        members: members.map((m) => ({ id: m.user_id, role: m.role, share: m.share, name: m.profiles?.name ?? '¿?' })),
        ...Object.fromEntries(TABLES.map((t, i) => [t, rest[i]])),
      };
    },
    insert: async (t, row) => ok(await sb.from(t).insert(row).select().single()),
    update: async (t, id, patch) => ok(await sb.from(t).update(patch).eq('id', id).select().single()),
    remove: async (t, id) => void ok(await sb.from(t).delete().eq('id', id)),
    rpc: async (name, args) => ok(await sb.rpc(name, args)),
    async upload(hid, file) {
      const ext = { 'application/pdf': 'pdf', 'image/png': 'png', 'image/webp': 'webp' }[file.type] ?? 'jpg';
      const path = `${hid}/${uuid()}.${ext}`;
      ok(await sb.storage.from('receipts').upload(path, file, { contentType: file.type }));
      return path;
    },
    fileUrl: async (path) => ok(await sb.storage.from('receipts').createSignedUrl(path, 300)).signedUrl,
    removeFiles: async (paths) => { if (paths.length) await sb.storage.from('receipts').remove(paths); },
  };
}

// ---------- Demostración: todo se guarda en este navegador ----------
const KEY = 'nido-demo-v1';
export async function demoStore() {
  const { seed } = await import('./demo.js');
  const { occurrence } = await import('./finance.js');
  let db = null;
  try { db = JSON.parse(localStorage.getItem(KEY)); } catch { /* datos dañados: se regeneran */ }
  const save = () => {
    try { localStorage.setItem(KEY, JSON.stringify(db)); }
    catch { throw new Error('El navegador no tiene más espacio para la demostración. Con Supabase no tendrás este límite.'); }
  };
  if (!db) { db = seed(); save(); }
  const H = () => db.household;
  const clone = (x) => JSON.parse(JSON.stringify(x));
  const rpcs = {
    set_shares({ p_shares }) { db.members.forEach((m) => { m.share = p_shares[m.id]; }); },
    generate_recurring({ p_today }) {
      const split = Object.fromEntries(db.members.map((m) => [m.id, m.share]));
      for (const r of db.recurring) {
        if (!r.active) continue;
        for (let d; (d = occurrence(r, r.next_index)) <= p_today; r.next_index++) {
          if (db.transactions.some((t) => t.recurring_id === r.id && t.date === d)) continue;
          db.transactions.push({ id: uuid(), household_id: H().id, kind: r.kind, amount: r.amount, date: d, description: r.name, notes: '', category_id: r.category_id, paid_by: r.paid_by, split: r.shared && r.kind === 'expense' ? split : null, receipts: [], estimated: r.variable, recurring_id: r.id });
        }
      }
    },
    create_invite: () => 'DEMO123456',
  };
  return {
    demo: true,
    onRecovery() {},
    user: async () => ({ id: db.members[0].id, email: 'demo@ejemplo.es' }),
    signOut: async () => {},
    reset() { localStorage.removeItem(KEY); },
    households: async () => [clone(H())],
    load: async () => clone(Object.fromEntries(['members', ...TABLES].map((t) => [t, db[t]]))),
    async insert(t, row) {
      const r = { id: uuid(), created_at: new Date().toISOString(), ...clone(row) };
      db[t].push(r); save(); return clone(r);
    },
    async update(t, id, patch) {
      const r = t === 'households' ? H() : t === 'profiles' ? db.members.find((m) => m.id === id) : db[t].find((x) => x.id === id);
      Object.assign(r, clone(patch)); save(); return clone(r);
    },
    async remove(t, id) {
      db[t] = db[t].filter((x) => x.id !== id);
      if (t === 'categories') for (const x of [...db.transactions, ...db.recurring]) if (x.category_id === id) x.category_id = null;
      if (t === 'recurring') for (const x of db.transactions) if (x.recurring_id === id) x.recurring_id = null;
      if (t === 'goals') db.contributions = db.contributions.filter((x) => x.goal_id !== id);
      save();
    },
    async rpc(name, args) {
      if (!rpcs[name]) throw new Error('Esto solo funciona con Supabase conectado.');
      const r = rpcs[name](args); save(); return r;
    },
    upload: (_h, file) => new Promise((res, rej) => {
      const f = new FileReader(); f.onload = () => res(f.result); f.onerror = () => rej(new Error('No se ha podido leer el archivo.')); f.readAsDataURL(file);
    }),
    fileUrl: async (path) => URL.createObjectURL(await (async () => {
      const [head, b64] = path.split(',');
      return new Blob([Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))], { type: head.slice(5).split(';')[0] });
    })()),
    removeFiles: async () => {},
  };
}
