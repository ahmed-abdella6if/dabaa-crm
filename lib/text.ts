export const latinDigits = (s: string) =>
  s.replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x660)).replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x6f0));

/** توحيد العربي عشان المقارنة: تشكيل، همزات، علامات، مسافات */
export function normalize(s: string | null | undefined): string {
  return latinDigits(String(s ?? ''))
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[\u064B-\u065F\u0670\u0640\u200B-\u200F\u202A-\u202E\u2066-\u2069\uFEFF]/g, '')
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
}

/** 01xxxxxxxxx للمصري، وأرقام بس لغيره. null لو مش رقم تليفون */
export function normalizePhone(s: string | null | undefined): string | null {
  let d = latinDigits(String(s ?? '')).replace(/\D/g, '');
  if (d.startsWith('00')) d = d.slice(2);
  const eg = d.match(/^(?:20)?0?(1[0125]\d{8})$/);
  if (eg) return '0' + eg[1];
  return d.length >= 8 && d.length <= 15 ? d : null;
}

const INVISIBLE = /[\u200B-\u200F\u202A-\u202E\u2066-\u2069\uFEFF]/g;
const PHONE = /(?<!\d)(?:(?:\+|00)?20)?0?1[0125]\d{8}(?!\d)/;
const PHONE_SPACED = /(?<!\d)(?:(?:\+|00)?20[\s-]*)?0?1[\s-]*[0125](?:[\s-]*\d){8}(?!\d)/;
const clean = (s: string) => latinDigits(s).replace(INVISIBLE, '');
const findPhone = (s: string) => s.match(PHONE)?.[0] ?? s.match(PHONE_SPACED)?.[0];

/** رقم الموبايل المكتوب جوه اسم الحملة. لو زايد أو ناقص رقم بيرجع null بدل ما يخمن */
export const phoneIn = (name: string) => normalizePhone(findPhone(clean(name)) ?? '');
/** فيه أرقام شكلها تليفون بس مش مظبوطة */
export const badPhoneIn = (name: string) => !phoneIn(name) && /\d{7,}/.test(clean(name).replace(/(\d)[\s-]+(?=\d)/g, '$1'));
const LONG_NUMBER = /\d(?:[\s-]*\d){6,}/g;
/** الاسم من غير أي رقم تليفون، صح أو غلط */
export function withoutPhone(name: string) {
  const s = clean(name), p = findPhone(s);
  return (p ? s.replace(p, ' ') : s).replace(LONG_NUMBER, ' ').replace(/\s+/g, ' ').replace(/^[\s\-_|:]+|[\s\-_|:]+$/g, '').trim();
}

/** عشان نعرف إن الحملة هي هي لما الرقم بس يتغير */
export const nameBase = (name: string) => normalize(withoutPhone(name));

export const waPhone = (p: string) => (/^01\d{9}$/.test(p) ? '2' + p : p);

export function parseAmount(s: unknown): number | null {
  if (typeof s === 'number') return Number.isFinite(s) ? s : null;
  const t = latinDigits(String(s ?? '')).replace(/٫/g, '.').replace(/[,٬\s]/g, '');
  if (!/^-?\d+(\.\d+)?$/.test(t)) return null;
  return Number(t);
}

const nf = new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 });
export const money = (n: number | null | undefined) =>
  n == null ? '—' : (Math.round(n) < 0 ? '−' : '') + nf.format(Math.abs(Math.round(n)));

/** رسالة الواتساب اللي العميل بيبعتها عن إعلانه. to = الميزانية الجديدة، ومن غيرها يبقى إيقاف */
export const requestText = (a: { name: string; number: number | null }, phone: string, to?: number) => [
  to ? `السلام عليكم، عايز أزوّد ميزانية إعلاني لـ ${money(to)} جنيه.` : 'السلام عليكم، عايز أوقف إعلاني.',
  '', `الإعلان: ${a.name}`, ...(a.number ? [`رقم التفعيلة: ${a.number}`] : []), `رقم تليفوني: ${phone}`].join('\n');

const MONTHS = ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'];
export const monthLabel = (ym: string) => `${MONTHS[Number(ym.slice(5, 7)) - 1]} ${ym.slice(0, 4)}`;
export const shiftMonth = (ym: string, by: number) => {
  const d = new Date(Date.UTC(Number(ym.slice(0, 4)), Number(ym.slice(5, 7)) - 1 + by, 1));
  return d.toISOString().slice(0, 7);
};
export const dayLabel = (d: string) => `${Number(d.slice(8, 10))}/${Number(d.slice(5, 7))}`;
export const cairoToday = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Cairo' }).format(new Date());
export const timeLabel = (iso: string) =>
  new Intl.DateTimeFormat('ar-EG-u-nu-latn', { timeZone: 'Africa/Cairo', weekday: 'long', hour: 'numeric', minute: '2-digit' }).format(new Date(iso));

/** باقي 3 أيام / يوم واحد / يومين */
export const days = (n: number) => (n === 1 ? 'يوم' : n === 2 ? 'يومين' : n >= 3 && n <= 10 ? `${n} أيام` : `${n} يوم`);

export const SITE = 'https://www.aldab3marketingagency.com';
/** أي لينك بيتبعت لحد يبقى بدومين الشركة، حتى لو الموقع مفتوح من لينك فيرسل القديم */
export const siteOrigin = (o: string) => (o.endsWith('.vercel.app') ? SITE : o);

export const RESULT: Record<string, string> = { messages: 'رسالة', purchases: 'عملية شراء', leads: 'عميل محتمل', views: 'مشاهدة', visits: 'زيارة للصفحة',
  clicks: 'ضغطة على اللينك', engagement: 'تفاعل', likes: 'إعجاب بالصفحة', reach: 'شخص وصلهم', other: 'نتيجة' };
/** سعر النتيجة الواحدة: بالقروش لو صغير */
export const price = (n: number) => new Intl.NumberFormat('en-US', { maximumFractionDigits: n < 100 ? 2 : 0 }).format(n);
export const COST: Record<string, string> = { messages: 'سعر الرسالة', purchases: 'سعر البيع', leads: 'سعر العميل المحتمل', views: 'سعر المشاهدة', visits: 'سعر الزيارة',
  clicks: 'سعر الضغطة', engagement: 'سعر التفاعل', likes: 'سعر الإعجاب', reach: 'سعر الوصول للشخص', other: 'سعر النتيجة' };
export const weekday = (d: string) => new Intl.DateTimeFormat('ar-EG-u-nu-latn', { timeZone: 'UTC', weekday: 'long' }).format(new Date(`${d}T00:00:00Z`));
/** الإعلان ده لمين. client = إعلان قديم من قبل ما نقسم الأرقام */
export const FOR = { client: 'إعلان عميل', main: 'الرقم الأساسي', menna: 'رقم منة', dab3: 'تبع ضبع', khaled: 'تبع خالد' } as const;
