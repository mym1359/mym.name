import { data } from './data.js';
import { services, complexity, hourlyRate, fa, number, estimate, convert, writeProposal } from './model.js';

const get = id => document.getElementById(id);
const fields = Object.fromEntries([...document.querySelectorAll('[id]')].map(element => [element.id, element]));
const regions = new Intl.DisplayNames(['fa'], { type: 'region' });
const currencyNames = new Intl.DisplayNames(['fa'], { type: 'currency' });
const currencyName = code => ({ IRT: 'تومان ایران', IRR: 'ریال ایران' })[code] || currencyNames.of(code);
const dateFormatter = new Intl.DateTimeFormat('fa-IR', { dateStyle: 'medium', timeZone: 'Asia/Tehran' });
const descriptions = Object.entries(data.countries).map(([code]) => [code, regions.of(code)]);
const collator = new Intl.Collator('fa');
const option = (value, label) => new Option(label, value);
const options = (element, entries) => element.replaceChildren(...entries.map(([value, label]) => option(value, label)));
const formatRange = (values, digits) => values ? values.map(value => fa(value, digits)).join(' تا ') : '—';

options(fields.service, Object.entries(services).map(([key, value]) => [key, value.name]));
options(fields.country, [['', 'انتخاب کشور'], ...descriptions.sort((a, b) => collator.compare(a[1], b[1]))]);
const allCurrencies = new Set(['USD', 'IRT', ...Object.keys(data.snapshot.rates), ...Object.values(data.countries).flat()]);
const preferred = ['USD', 'EUR', 'GBP', 'CAD', 'AUD', 'AED', 'TRY', 'IRT', 'IRR'];
const ordered = [...preferred, ...[...allCurrencies].filter(code => !preferred.includes(code)).sort()];
options(fields.currency, ordered.map(code => [code, `${currencyName(code)} · ${code}`]));

let exchange = data.snapshot;
let exchangeSource = 'نسخهٔ ذخیره‌شده';
let fixedPrice = null;
let messageEdited = false;
let generatedMessage = '';
let displayedMessage = '';
let latestRange = null;
let currentDigits = 0;
let lastQuantity = 3;

function serviceChanged() {
  const service = services[fields.service.value];
  const custom = !service.unit;
  get('custom-service').hidden = !custom;
  get('service-size').hidden = custom;
  get('complexity-field').hidden = custom;
  get('extras-field').hidden = custom;
  fields['quantity-label'].textContent = service.unit ? `تعداد ${service.unit}` : '';
  fields['quantity-hint'].textContent = service.unit ? 'واحد حجم پروژه' : '';
  lastQuantity = service.quantity || 1;
  fields.quantity.value = fa(lastQuantity);
  fields.extras.replaceChildren(...service.extras.map((extra, index) => {
    const label = document.createElement('label');
    const checkbox = document.createElement('input');
    checkbox.type = 'checkbox';
    checkbox.value = index;
    const text = document.createElement('span');
    text.textContent = extra[0];
    label.append(checkbox, text);
    return label;
  }));
  fixedPrice = null;
  fields.position.value = 50;
  fields['min-hours'].value = '';
  fields['max-hours'].value = '';
  if (custom) document.querySelector('.breakdown').open = true;
  render();
}

function render({ keepPrice = false } = {}) {
  const service = services[fields.service.value];
  const selected = [...fields.extras.querySelectorAll('input:checked')].map(input => service.extras[input.value]);
  const level = complexity[document.querySelector('input[name="complexity"]:checked').value];
  const quantity = Math.min(100, Math.max(1, Math.trunc(number(fields.quantity.value) || lastQuantity)));
  const manualHours = [fields['min-hours'].value, fields['max-hours'].value];
  const { hours, automatic } = estimate(service, quantity, level.factor, selected, manualHours);
  const dollars = hours?.map(hour => hour * hourlyRate);
  const code = fields.currency.value;
  const currency = currencyName(code);
  const manual = fields['manual-rate'].value.trim();
  const rate = code === 'USD' ? 1 : manual ? number(manual) : code === 'IRT' || code === 'IRR' ? NaN : exchange.rates[code];
  const validRate = Number.isFinite(rate) && rate > 0;
  const precision = new Intl.NumberFormat('fa-IR', { style: 'currency', currency: code }).resolvedOptions().maximumFractionDigits;
  currentDigits = code === 'IRT' || code === 'IRR' ? 0 : precision;
  latestRange = dollars && validRate ? convert(dollars, rate, currentDigits) : null;
  const serviceName = service.unit ? service.name : fields['custom-name'].value.trim() || service.name;

  fields['complexity-hint'].textContent = level.hint;
  fields['estimate-description'].textContent = `${serviceName} · ${fa(hourlyRate)} دلار به‌ازای هر ساعت`;
  fields.hours.textContent = formatRange(hours);
  fields['usd-range'].textContent = formatRange(dollars);
  fields['local-range'].textContent = formatRange(latestRange, currentDigits);
  fields['local-currency'].textContent = currency;
  fields['price-unit'].textContent = code;
  fields['manual-label'].textContent = `معادل یک دلار به ${currency}`;
  fields['manual-field'].hidden = code === 'USD';
  fields['rate-summary'].textContent = code === 'USD' ? ''
    : !validRate ? '· نیازمند نرخ دستی'
      : manual ? '· دستی' : `· ${exchangeSource}، ${dateFormatter.format(exchange.time * 1000)}`;
  fields['rate-status'].textContent = code === 'USD' ? 'مبلغ مستقیماً به دلار محاسبه می‌شود.'
    : !validRate ? 'برای محاسبه، نرخ تبدیل معتبر وارد کن.'
      : `هر دلار = ${fa(rate, 8)} ${currency} · ${manual ? 'نرخ دستی' : `${exchangeSource}، ${dateFormatter.format(exchange.time * 1000)}`}`;
  fields.formula.textContent = automatic
    ? `تخمین خودکار ${formatRange(automatic)} ساعت است. هزینهٔ ساعتی ${fa(hourlyRate)} دلار است.`
    : 'برای خدمت سفارشی، بازهٔ ساعت مورد انتظار را وارد کن.';
  if (manualHours.some(value => value.trim()) && !hours) fields.formula.textContent += ' حداقل و حداکثر باید مثبت باشند و حداکثر از حداقل بیشتر باشد.';

  const canPrice = Boolean(latestRange);
  fields.position.disabled = !canPrice;
  fields.price.disabled = !canPrice;
  let price;
  if (canPrice) {
    const [low, high] = latestRange;
    const position = +fields.position.value / 100;
    const factor = 10 ** currentDigits;
    price = fixedPrice === null ? Math.round((low + (high - low) * position) * factor) / factor : fixedPrice;
    if (fixedPrice !== null && Number.isFinite(fixedPrice) && high > low) {
      fields.position.value = Math.round(Math.max(0, Math.min(1, (fixedPrice - low) / (high - low))) * 100);
    }
  }
  const validPrice = canPrice && Number.isFinite(price) && price > 0 && price * 10 ** currentDigits <= Number.MAX_SAFE_INTEGER;
  if (!keepPrice) fields.price.value = validPrice ? fa(price, currentDigits) : '';
  fields['price-note'].textContent = !hours ? 'برای نمایش بازه، ساعت‌های معتبر وارد کن.'
    : !validRate ? 'برای دیدن قیمت ارزی، نرخ تبدیل را وارد کن.'
      : !canPrice ? 'نرخ تبدیل یا مبلغ خارج از محدودهٔ قابل محاسبه است.'
        : !validPrice ? 'مبلغ نهاییِ معتبر وارد کن.'
          : price < latestRange[0] || price > latestRange[1] ? 'مبلغ انتخابی خارج از بازهٔ برآورد است.'
            : 'میان بازه انتخاب کن یا مبلغ دلخواهت را وارد کن.';

  const scope = [...(service.unit ? [`${fa(quantity)} ${service.unit}`] : []), ...selected.map(extra => extra[0])];
  generatedMessage = validPrice ? writeProposal({
    client: fields.client.value.trim(), service: serviceName, details: fields.details.value.trim(),
    scope, amount: fa(price, currentDigits), currency,
  }) : '';
  if (!messageEdited) {
    fields.message.value = generatedMessage;
    displayedMessage = generatedMessage;
  }
  fields['message-status'].textContent = messageEdited && displayedMessage !== generatedMessage
    ? 'برآورد تغییر کرده است. متن ویرایش‌شده را بررسی کن یا آن را بازسازی کن.' : '';
  fields.copy.disabled = !fields.message.value.trim();
  fields.regenerate.disabled = !generatedMessage;
}

fields.service.addEventListener('change', serviceChanged);
fields.country.addEventListener('change', () => {
  const country = fields.country.value;
  const currencies = data.countries[country] || [];
  fields.currency.value = country === 'IR' ? 'IRT' : currencies[0] || 'USD';
  currencyChanged();
});
fields.currency.addEventListener('change', currencyChanged);
function currencyChanged() {
  fields['manual-rate'].value = '';
  fixedPrice = null;
  if (['IRT', 'IRR'].includes(fields.currency.value) || !exchange.rates[fields.currency.value]) fields['rate-details'].open = true;
  render();
}
for (const id of ['manual-rate', 'custom-name', 'client', 'details', 'min-hours', 'max-hours']) {
  fields[id].addEventListener('input', () => render());
}
for (const input of document.querySelectorAll('input[name="complexity"]')) input.addEventListener('change', () => render());
fields.extras.addEventListener('change', () => render());

fields.quantity.addEventListener('input', () => render());
fields.quantity.addEventListener('blur', () => adjustQuantity(0));
fields.increase.addEventListener('click', () => adjustQuantity(1));
fields.decrease.addEventListener('click', () => adjustQuantity(-1));
function adjustQuantity(change) {
  const value = number(fields.quantity.value);
  lastQuantity = Math.min(100, Math.max(1, Math.trunc(Number.isFinite(value) ? value : lastQuantity) + change));
  fields.quantity.value = fa(lastQuantity);
  render();
}
fields['reset-hours'].addEventListener('click', () => {
  fields['min-hours'].value = '';
  fields['max-hours'].value = '';
  render();
});
fields.position.addEventListener('input', () => {
  fixedPrice = null;
  render();
});
fields.price.addEventListener('input', () => {
  const value = number(fields.price.value);
  const factor = 10 ** currentDigits;
  fixedPrice = Math.round(value * factor) / factor;
  render({ keepPrice: true });
});
fields.price.addEventListener('blur', () => render());
fields.message.addEventListener('input', () => {
  messageEdited = true;
  fields.copy.disabled = !fields.message.value.trim();
});
fields.regenerate.addEventListener('click', () => {
  messageEdited = false;
  render();
  fields['message-status'].textContent = 'متن پیشنهاد به‌روز شد.';
});
fields.copy.addEventListener('click', async () => {
  try {
    await navigator.clipboard.writeText(fields.message.value);
    fields['message-status'].textContent = 'متن پیشنهاد کپی شد.';
  } catch {
    fields.message.focus();
    fields.message.select();
    fields['message-status'].textContent = document.execCommand('copy') ? 'متن پیشنهاد کپی شد.' : 'متن انتخاب شد. آن را از منوی مرورگر کپی کن.';
  }
});

serviceChanged();
try {
  const response = await fetch('https://open.er-api.com/v6/latest/USD', { signal: AbortSignal.timeout(6500) });
  if (!response.ok) throw Error('Rate request failed');
  const payload = await response.json();
  if (payload.result === 'success' && payload.rates?.USD === 1 && payload.time_last_update_unix >= exchange.time) {
    exchange = { rates: payload.rates, time: payload.time_last_update_unix };
    exchangeSource = 'نرخ خودکار';
    render();
  }
} catch {
  // Keep the dated snapshot visible and allow a manual quote.
}
