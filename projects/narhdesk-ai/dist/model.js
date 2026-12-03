export const hourlyRate = 30;

export const services = {
  website: { name: 'طراحی و ساخت وب‌سایت', unit: 'صفحه', quantity: 3, base: [7, 10], per: [3, 5], extras: [['اتصال درگاه پرداخت', 5, 10], ['پنل مدیریت محتوا', 6, 12], ['نسخهٔ چندزبانه', 4, 9]] },
  chatbot: { name: 'طراحی چت‌بات', unit: 'سناریوی مکالمه', quantity: 3, base: [8, 14], per: [2, 4], extras: [['پایگاه دانش و RAG', 8, 18], ['اتصال به پیام‌رسان', 4, 10], ['انتقال به اپراتور', 4, 8]] },
  agent: { name: 'ساخت ایجنت هوش مصنوعی', unit: 'قابلیت ایجنت', quantity: 3, base: [12, 20], per: [4, 8], extras: [['اتصال به ابزار خارجی', 5, 11], ['تأیید انسانی', 4, 9], ['ثبت گزارش و ارزیابی', 6, 14]] },
  multi: { name: 'سیستم چندایجنتی', unit: 'ایجنت', quantity: 3, base: [18, 30], per: [7, 14], extras: [['هماهنگی و صف وظایف', 8, 17], ['تأیید انسانی', 4, 9], ['ارزیابی سرتاسری', 8, 18]] },
  video: { name: 'تولید ویدیو با هوش مصنوعی', unit: 'دقیقهٔ ویدیوی خروجی', quantity: 1, base: [3, 6], per: [5, 11], extras: [['سناریو و استوری‌بورد', 3, 7], ['گویندگی و زیرنویس', 2, 5], ['شخصیت ثابت در نماها', 4, 10]] },
  strategy: { name: 'استراتژی تولید محتوا', unit: 'کانال انتشار', quantity: 2, base: [5, 9], per: [4, 8], extras: [['تقویم محتوایی یک‌ماهه', 4, 8], ['تحلیل رقبا', 3, 6], ['نمونهٔ محتوا', 3, 7]] },
  workflow: { name: 'اتوماسیون و ساخت گردش‌کار', unit: 'گردش‌کار', quantity: 2, base: [5, 9], per: [4, 9], extras: [['اتصال به CRM', 4, 9], ['مدیریت خطا و تلاش مجدد', 4, 8], ['تأیید انسانی', 3, 6]] },
  custom: { name: 'خدمت سفارشی', extras: [] },
};

export const complexity = {
  simple: { factor: 0.75, hint: 'دامنهٔ مشخص، طراحی و اتصال‌های محدود' },
  standard: { factor: 1, hint: 'اجرای معمول با طراحی، پیاده‌سازی و تست' },
  advanced: { factor: 1.6, hint: 'نیازهای اختصاصی، وابستگی بیشتر یا تست گسترده' },
};

export const fa = (value, digits = 2) => new Intl.NumberFormat('fa-IR', { maximumFractionDigits: digits }).format(value);

export function number(text) {
  const normalized = String(text).trim()
    .replace(/[۰-۹]/g, char => '۰۱۲۳۴۵۶۷۸۹'.indexOf(char))
    .replace(/[٠-٩]/g, char => '٠١٢٣٤٥٦٧٨٩'.indexOf(char))
    .replace(/[٬,\s]/g, '').replace('٫', '.');
  return /^\d+(\.\d+)?$/.test(normalized) ? Number(normalized) : NaN;
}

export function estimate(service, quantity, factor, selected, manual) {
  const automatic = service.base && service.base.map((base, index) =>
    Math.ceil((base + quantity * service.per[index]) * factor)
    + selected.reduce((hours, extra) => hours + extra[index + 1], 0));
  const hours = manual.map((value, index) => value.trim() === '' ? automatic?.[index] : number(value));
  const valid = hours.every(value => Number.isFinite(value) && value > 0 && value <= 1e6) && hours[0] < hours[1];
  return { automatic, hours: valid ? hours : null };
}

export function convert(dollars, rate, digits) {
  const precision = 10 ** digits;
  const prices = dollars.map(amount => amount * rate);
  if (prices.some(price => !Number.isFinite(price) || price * precision > Number.MAX_SAFE_INTEGER)) return null;
  return [
    Math.max(1, Math.floor(prices[0] * precision + 1e-8)) / precision,
    Math.max(1, Math.ceil(prices[1] * precision - 1e-8)) / precision,
  ];
}

export function writeProposal({ client, service, details, scope, amount, currency }) {
  return [
    client ? `سلام ${client}، وقت‌تون بخیر.` : 'سلام، وقت‌تون بخیر.',
    `برای پروژهٔ «${service}»، پیشنهاد من شامل این موارد است:`,
    [...scope, ...(details ? [details] : [])].map(line => `• ${line}`).join('\n'),
    `مبلغ پیشنهادی برای اجرای این دامنه ${amount} ${currency} است. هزینه‌های جانبی مثل هاست، API یا اشتراک ابزار در صورت نیاز جداگانه محاسبه می‌شوند.`,
    'اگر این دامنه مورد تأیید شماست، می‌توانیم زمان تحویل و مراحل شروع همکاری را نهایی کنیم.',
  ].filter(Boolean).join('\n\n');
}
