// Datos inventados para probar la app sin base de datos.
import { uuid, today, ymOf, addYm, addMonths, lastDay, round2 } from './util.js';
import { indexFrom } from './finance.js';
import { DEFAULT_CATEGORIES } from './defaults.js';

export function seed() {
  let s = 7;
  const rnd = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
  const now = today(), hid = uuid(), A = uuid(), B = uuid();
  const base = { household_id: hid };
  const categories = DEFAULT_CATEGORIES.map((c) => ({ id: uuid(), ...base, budget: null, ...c }));
  const cat = (n) => categories.find((c) => c.name === n);
  Object.entries({ Supermercado: 420, 'Restaurantes y bares': 180, 'Ocio y viajes': 150, 'Ropa y compras': 120 }).forEach(([n, b]) => { cat(n).budget = b; });
  const split = { [A]: 50, [B]: 50 };
  const start = addYm(ymOf(now), -7);
  const recurring = [], transactions = [];
  const tx = (o) => transactions.push({ id: uuid(), ...base, kind: 'expense', notes: '', receipts: [], estimated: false, recurring_id: null, split: null, ...o, category_id: cat(o.category).id, category: undefined });
  const fixed = (name, amount, category, paid_by, day, o = {}) => {
    const r = { id: uuid(), ...base, kind: 'expense', name, amount, category_id: cat(category).id, paid_by, shared: true, variable: false, start_date: `${start}-${day}`, every_months: 1, active: true, ...o };
    r.next_index = indexFrom(r.start_date, r.every_months, now);
    if (addMonths(r.start_date, r.every_months * r.next_index) === now) r.next_index++;
    for (let i = 0; i < r.next_index; i++) {
      tx({ kind: r.kind, description: name, amount: r.variable ? round2(amount * (0.8 + rnd() * 0.45)) : amount, date: addMonths(r.start_date, r.every_months * i), category, paid_by, split: r.shared && r.kind === 'expense' ? split : null, recurring_id: r.id });
    }
    recurring.push(r);
  };
  fixed('Nómina Alex', 1650, 'Nómina', A, '01', { kind: 'income', shared: false });
  fixed('Nómina Sam', 1480, 'Nómina', B, '02', { kind: 'income', shared: false });
  fixed('Alquiler', 850, 'Alquiler o hipoteca', A, '03');
  fixed('Luz', 62, 'Luz', B, '08', { variable: true });
  fixed('Agua', 38, 'Agua', B, '12', { variable: true, every_months: 2 });
  fixed('Tasa de basura', 31.5, 'Basura y tasas', A, '15', { every_months: 3 });
  fixed('Internet y móviles', 49.9, 'Internet y móvil', A, '05');
  fixed('Apple TV', 9.99, 'Suscripciones', A, '10');
  fixed('Spotify Duo', 16.99, 'Suscripciones', B, '18');
  fixed('Seguro del hogar', 14.2, 'Comunidad y seguros', B, '20');
  fixed('Gimnasio Sam', 34.9, 'Salud y farmacia', B, '04', { shared: false });

  const pool = [
    ['Supermercado', ['Mercadona', 'Lidl', 'Consum', 'Carrefour'], 28, 72, 6],
    ['Restaurantes y bares', ['Cena fuera', 'Tapas', 'Café y desayuno', 'Pizza'], 9, 52, 4],
    ['Transporte y coche', ['Gasolina', 'Autobús'], 12, 55, 2],
    ['Ocio y viajes', ['Cine', 'Escapada', 'Concierto'], 14, 85, 1.5],
    ['Ropa y compras', ['Zapatillas', 'Ropa', 'Regalo para casa'], 18, 75, 1],
    ['Salud y farmacia', ['Farmacia'], 6, 28, 1],
  ];
  for (let m = 0; m <= 7; m++) {
    const ym = addYm(start, m);
    for (const [category, names, lo, hi, per] of pool) {
      const n = Math.floor(per + rnd());
      for (let i = 0; i < n; i++) {
        const date = `${ym}-${String(1 + Math.floor(rnd() * lastDay(ym))).padStart(2, '0')}`;
        const row = { category, description: names[Math.floor(rnd() * names.length)], amount: round2(lo + rnd() * (hi - lo)), date, paid_by: rnd() < 0.5 ? A : B, split: rnd() < 0.85 ? split : null };
        if (date <= now) tx(row);
      }
    }
  }
  transactions.filter((t) => t.description === 'Luz').sort((a, b) => b.date.localeCompare(a.date))[0].estimated = true;
  const goals = [
    { id: uuid(), ...base, name: 'Fondo de emergencia', icon: '🏦', target: 5000, target_date: null, is_emergency: true },
    { id: uuid(), ...base, name: 'Viaje de verano', icon: '🏖️', target: 1800, target_date: `${Number(now.slice(0, 4)) + 1}-07-01`, is_emergency: false },
  ];
  const contributions = [];
  for (let m = 0; m < 7; m++) {
    const date = `${addYm(start, m)}-25`;
    contributions.push({ id: uuid(), ...base, goal_id: goals[0].id, amount: 250, date, user_id: A });
    if (m > 2) contributions.push({ id: uuid(), ...base, goal_id: goals[1].id, amount: 120, date, user_id: B });
  }
  return {
    household: { id: hid, name: 'Casa de Alex y Sam' },
    members: [{ id: A, role: 'owner', share: 50, name: 'Alex' }, { id: B, role: 'member', share: 50, name: 'Sam' }],
    categories, transactions, recurring, goals, contributions,
    settlements: Array.from({ length: 7 }, (_, m) => ({ id: uuid(), ...base, from_user: B, to_user: A, amount: 420, date: `${addYm(start, m)}-28` })),
  };
}
