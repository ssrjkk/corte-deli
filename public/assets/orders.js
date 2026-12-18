import {validWeight} from './checkout.js';

export const rates = {freeFrom:5000, deliveryOptions:[
  {id:'cdek', cost:290, freeEligible:true},
  {id:'yandex', cost:490}, {id:'drivee', cost:790}
]};
export function shipping(carrier, subtotal) {
  if (carrier === 'pickup') return 0;
  const rate = rates.deliveryOptions.find(x => x.id === carrier);
  if (!rate) throw Error('Выберите способ доставки');
  return rate.freeEligible && subtotal >= rates.freeFrom ? 0 : rate.cost;
}

export const stock = (product, orders) => {
  const weighted = product.kind === 'weight';
  let left = weighted ? 5000 : 20;
  for (const order of orders) {
    if (order.state === 'cancelled') continue;
    for (const line of order.lines) {
      if (line.id === product.id) left -= line.qty * (weighted ? line.grams : 1);
    }
  }
  return left;
};

export function purchase(products, orders, cart, carrier, payment, declined = false) {
  if (!cart.length || !['card','sbp','pay_on_pickup'].includes(payment) ||
      (payment === 'pay_on_pickup' && carrier !== 'pickup')) throw Error('Проверьте способ оплаты');
  const seen = new Set();
  const lines = cart.map(({id, qty, weightG}) => {
    const product = products.get(id);
    if (!product || seen.has(id) || !Number.isInteger(qty) || qty < 1 || qty > 20)
      throw Error('Проверьте товары в корзине');
    seen.add(id);
    const grams = product.kind === 'weight' ? weightG : null;
    if (product.kind === 'weight' && !validWeight(grams)) throw Error('Проверьте вес порции');
    const left = stock(product, orders);
    if (qty * (grams || 1) > left)
      throw Error(product.displayTitle + ' · осталось ' + left + (grams ? ' г' : ' шт.'));
    const sum = qty * (grams ? Math.round(product.perKg * grams / 1000) : product.price);
    if (!Number.isSafeInteger(sum) || sum < 1) throw Error('Проверьте цену');
    return {id, qty, grams, sum};
  });
  const subtotal = lines.reduce((sum, item) => sum + item.sum, 0);
  const delivery = shipping(carrier, subtotal);
  const deferred = payment === 'pay_on_pickup';
  return {number:(orders[0]?.number ?? 1000)+1, date:Date.now(), lines, delivery,
    total:subtotal+delivery, carrier, payment,
    state:declined && !deferred ? 'declined' : 'new',
    paid:!declined && !deferred};
}

export function transition(order, action) {
  const next = {declined:'new', new:'packing', packing:'ready', ready:'done'};
  const cancel = action === 'cancelled';
  if (!next[order.state] || (!cancel && next[order.state] !== action))
    throw Error('Статус уже изменился. Обновите страницу.');
  return {...order, state:action, refunded:cancel && order.paid,
    paid:!cancel && (order.payment !== 'pay_on_pickup' || action === 'done')};
}
