// Search the language of the shop and the names used in the supplier price list.
const aliases = new Map([
  ['оливки', 'оливка оливки оливок оливкой'],
  ['маслины', 'маслина маслины маслин'],
  ['мес', 'месяц месяца месяцев мес'],
  ['гриссини', 'грицини гриссини грисини grissini'],
  ['kreola', 'креола kreola'],
  ['bernal', 'бернал берналь bernal'],
  ['gordal', 'гордаль гордал gordal'],
  ['хамон', 'хамон хамона jamon jamón'],
  ['окорок', 'окорок окорока ножка ножки нога ногу'],
  ['подарок', 'подарки подарок подарочный подарочная подарочные'],
  ['сыр', 'сыр сыры сыром сыра'],
  ['г', 'г гр грамм граммов'],
  ['перец', 'перец перцы перчики перчик перчиком перчинки перчиками'],
  ['томат', 'томат томаты томатами томатом томатов помидоры помидор'],
].flatMap(([key, words]) => words.split(' ').map(word => [word, key])));

function tokens(text) {
  return text.toLowerCase().replace(/ё/g, 'е')
    .replace(/без\s+косточ(?:ки|ек)|б\s*\/\s*к(?=[^а-я]|$)/g, ' безкосточки ')
    .replace(/с\s+косточ(?:кой|ками)|с\s*\/\s*к(?=[^а-я]|$)/g, ' скосточкой ')
    .replace(/(\d)(мес|гр?|мл|кг)/g, '$1 $2')
    .split(/[^a-zа-я0-9ó]+/).filter(Boolean).map(word => aliases.get(word) || word);
}

export function buildSearch(data) {
  const categories = new Map(data.categories.map(c => [c.cat, c.title]));
  const index = new Map(data.products.map(p => {
    const tags = [
      p.title, p.displayTitle, p.label, p.id, p.id.replace(/^ct-/, 'КТ-'),
      p.cat === 'olives' ? 'антипасти' : categories.get(p.cat),
      ['sliced', 'piece', 'leg'].includes(p.cat) ? 'CORTE' : '',
      p.cat === 'piece' ? 'кусок весовой' : '',
      p.cat === 'sliced' ? 'нарезка' : '',
      p.aging ? p.aging + ' мес' : '',
    ];
    return [p.id, tokens(tags.join(' '))];
  }));

  return (query, products) => {
    const words = tokens(query);
    const matches = values => words.length > 0 && words.every(word =>
      values.some(value => /^\d+$/.test(word) ? value === word : value.startsWith(word)));
    return {
      products: products.filter(p => matches(index.get(p.id))),
      kits: data.kits.filter(k => matches(tokens(['набор', k.title, k.label, k.id === 'self' ? 'три выдержки' : ''].join(' ')))),
    };
  };
}

export function catalogHash({ cat = 'all', q = '', kit } = {}) {
  const params = new URLSearchParams();
  if (kit) params.set('kit', kit);
  else {
    if (cat !== 'all') params.set('cat', cat);
    if (q.trim()) params.set('q', q.trim());
  }
  return '#/catalog' + (params.toString() ? '?' + params : '');
}

export function catalogState(hash, data) {
  const params = new URLSearchParams(hash.split('?')[1]);
  const kit = data.kits.find(k => k.id === params.get('kit'))?.id || null;
  const cat = params.get('cat');
  const valid = cat === 'jamon' || data.categories.some(c => c.cat === cat);
  return { kit, cat: !kit && valid ? cat : 'all', q: kit ? '' : (params.get('q') || '').slice(0, 120) };
}

// Prefer the exact companions of a kit, then one available product per complementary category.
const pairings = {
  piece: ['cheese', 'olives', 'snacks', 'extras'],
  sliced: ['olives', 'cheese', 'snacks', 'oils'],
  leg: ['extras', 'cheese', 'olives', 'snacks'],
  cheese: ['sliced', 'sweets', 'olives', 'snacks'],
  olives: ['sliced', 'cheese', 'snacks', 'oils'],
  snacks: ['cheese', 'olives', 'sliced', 'sweets'],
  oils: ['olives', 'spices', 'cheese', 'snacks'],
  spices: ['oils', 'olives', 'snacks', 'cheese'],
  sweets: ['cheese', 'sweets', 'snacks', 'sliced'],
  chocolate: ['sweets', 'cheese', 'snacks', 'sliced'],
  extras: ['piece', 'sliced', 'cheese', 'olives'],
  certificate: ['sliced', 'cheese', 'sweets', 'olives'],
};
export function recommendations(product, data) {
  const kit = data.kits.find(k => k.items.some(i => i.id === product.id));
  const related = [];
  for (const cat of pairings[product.cat] || []) {
    const candidates = data.products.filter(p => p.cat === cat && p.image && p.kind !== 'quote'
      && p.id !== product.id && !/для наборов/i.test(p.title));
    const pick = candidates.find(p => kit?.items.some(i => i.id === p.id))
      || candidates.find(p => p.aging && p.aging === product.aging)
      || candidates[0];
    if (pick) related.push(pick);
  }
  return { kit, related };
}

export function ingredient(title) {
  if (/перец|перчик|перцы/i.test(title)) return 'pepper';
  if (/томат|помидор/i.test(title)) return 'tomato';
  if (/слив[ауы]|сливами/i.test(title)) return 'plum';
  if (/оливк|маслин/i.test(title)) return 'olive';
  return '';
}
