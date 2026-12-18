// Categorías con las que empieza cada grupo. Luego se editan en Hogar.
const c = (name, icon, bucket = null, tag = null, kind = 'expense') => ({ name, icon, kind, bucket, tag });
export const DEFAULT_CATEGORIES = [
  c('Alquiler o hipoteca', '🏠', 'needs', 'housing'),
  c('Supermercado', '🛒', 'needs'),
  c('Luz', '💡', 'needs'),
  c('Agua', '💧', 'needs'),
  c('Gas', '🔥', 'needs'),
  c('Basura y tasas', '🗑️', 'needs'),
  c('Internet y móvil', '📶', 'needs'),
  c('Comunidad y seguros', '🛡️', 'needs'),
  c('Transporte y coche', '🚗', 'needs'),
  c('Salud y farmacia', '💊', 'needs'),
  c('Suscripciones', '📺', 'wants', 'subscriptions'),
  c('Restaurantes y bares', '🍽️', 'wants'),
  c('Ocio y viajes', '🎟️', 'wants'),
  c('Ropa y compras', '🛍️', 'wants'),
  c('Casa y muebles', '🛋️', 'wants'),
  c('Regalos', '🎁', 'wants'),
  c('Otros gastos', '📦', 'wants'),
  c('Nómina', '💼', null, null, 'income'),
  c('Ingresos extra', '✨', null, null, 'income'),
  c('Devoluciones y ayudas', '↩️', null, null, 'income'),
];
