// قراءة ملف Ads Manager (csv أو xlsx، عربي أو إنجليزي)
import Papa from 'papaparse';
import { latinDigits, normalize } from './text.ts';

export type CampaignRow = {
  key: string; name: string; meta_id: string | null; running: boolean; spend: number;
  results: number | null; result_type: string | null; reach: number | null; impressions: number | null;
  budget: number | null; budget_type: 'daily' | 'lifetime' | null; starts_on: string | null; ends_on: string | null;
};
export type Sheet = { rows: CampaignRow[]; dataUntil: string | null };

export class SheetError extends Error {}

const COLS: Record<string, string[]> = {
  name: ['campaign name', 'اسم الحمله', 'campaign'],
  id: ['campaign id', 'معرف الحمله', 'معرف الحمله الاعلانيه'],
  spend: ['amount spent', 'المبلغ الذي تم انفاقه', 'المبلغ المنفق', 'المبلغ الذي انفق', 'spend'],
  delivery: ['campaign delivery', 'delivery status', 'delivery', 'توصيل الحمله', 'عرض الحمله', 'حاله التوصيل', 'التوصيل'],
  resultType: ['result indicator', 'result type', 'مؤشر النتيجه', 'مؤشر النتائج', 'نوع النتيجه'],
  results: ['results', 'النتائج'],
  reach: ['reach', 'الوصول'],
  impressions: ['impressions', 'مرات الظهور', 'مرات ظهور'],
  budget: ['campaign budget', 'ميزانيه الحمله'],
  budgetType: ['campaign budget type', 'نوع ميزانيه الحمله'],
  setBudget: ['ad set budget', 'ميزانيه المجموعه الاعلانيه', 'ميزانيه مجموعه الاعلانات'],
  setBudgetType: ['ad set budget type', 'نوع ميزانيه المجموعه الاعلانيه', 'نوع ميزانيه مجموعه الاعلانات'],
  starts: ['starts', 'start date', 'تاريخ البدء', 'تاريخ البدايه', 'البدايه', 'يبدا', 'تبدا'],
  ends: ['ends', 'end date', 'تاريخ الانتهاء', 'تاريخ النهايه', 'النهايه', 'ينتهي', 'تنتهي'],
  until: ['reporting ends', 'نهايه اعداد التقارير', 'نهايه التقرير', 'انتهاء اعداد التقارير', 'تاريخ انتهاء التقرير'],
};

function findCols(header: unknown[]) {
  const h = header.map((x) => normalize(String(x ?? '')));
  const out: Record<string, number> = {};
  for (const [k, names] of Object.entries(COLS)) {
    let i = -1;
    for (const n of names) if (i < 0) i = h.findIndex((x) => x === n);
    // "Amount spent (EGP)" وأخواتها
    if (i < 0 && k !== 'name' && k !== 'id') for (const n of names) if (i < 0) i = h.findIndex((x) => x.startsWith(n + ' ') && !x.startsWith(n + ' type'));
    out[k] = i;
  }
  return out;
}

const num = (v: unknown): number | null => {
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  const t = latinDigits(String(v ?? '')).replace(/٫/g, '.').replace(/[,٬\s]/g, '').replace(/[^\d.\-]/g, '');
  if (!t || !/\d/.test(t)) return null;
  const n = Number(t);
  return Number.isFinite(n) ? n : null;
};

const dateOf = (v: unknown): string | null => {
  if (v instanceof Date) return v.toISOString().slice(0, 10);
  const m = latinDigits(String(v ?? '')).match(/(\d{4})[-/](\d{1,2})[-/](\d{1,2})/);
  return m ? `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}` : null;
};

/** الميزانية من غير نوعها (في اليوم ولا كلها) ممكن تتفهم غلط، فمبناخدهاش */
function budgetOf(amount: unknown, type: unknown): Pick<CampaignRow, 'budget' | 'budget_type'> | null {
  const n = num(amount), t = normalize(String(type ?? ''));
  const kind = /daily|يومي/.test(t) ? 'daily' : /lifetime|مدي الحياه|اجمالي/.test(t) ? 'lifetime' : null;
  return n && n > 0 && kind ? { budget: n, budget_type: kind } : null;
}

export function resultType(raw: unknown): string | null {
  const s = String(raw ?? '').toLowerCase();
  if (!s) return null;
  if (/messag|رسائل|محادث/.test(s)) return 'messages';
  if (/purchase|شراء|مشتريات/.test(s)) return 'purchases';
  if (/lead|عملاء محتمل/.test(s)) return 'leads';
  if (/video|thruplay|فيديو/.test(s)) return 'views';
  if (/profile_visit|profile visit/.test(s)) return 'visits';
  if (/link_click|landing_page|نقر/.test(s)) return 'clicks';
  if (/(^|[:_ ])likes?$|اعجاب|إعجاب/.test(s)) return 'likes';
  if (/engagement|تفاعل/.test(s)) return 'engagement';
  if (/reach|وصول/.test(s)) return 'reach';
  return 'other';
}

export function fromTable(table: unknown[][]): Sheet {
  const at = table.slice(0, 15).findIndex((r) => { const c = findCols(r); return c.name >= 0 && c.spend >= 0; });
  if (at < 0) throw new SheetError('الملف مفيهوش عمود اسم الحملة وعمود المبلغ المصروف. نزّله من تبويب Campaigns.');
  const c = findCols(table[at]);
  const byKey = new Map<string, CampaignRow & { top: number }>();
  let dataUntil: string | null = null;
  for (const r of table.slice(at + 1)) {
    const name = String(r[c.name] ?? '').trim();
    const key = normalize(name) || name;
    if (!name) continue; // سطر الإجمالي
    const get = (k: string) => (c[k] >= 0 ? r[c[k]] : undefined);
    const until = dateOf(get('until'));
    if (until && (!dataUntil || until > dataUntil)) dataUntil = until;
    const state = String(get('delivery') ?? '').trim();
    const spend = num(get('spend')) ?? 0;
    const row: CampaignRow = {
      key, name, spend, meta_id: String(get('id') ?? '').replace(/\D/g, '') || null,
      running: !state || /^(active|recently|learning|in_?process|نشط)/i.test(state),
      results: num(get('results')), result_type: resultType(get('resultType')),
      reach: num(get('reach')), impressions: num(get('impressions')),
      ...(budgetOf(get('budget'), get('budgetType')) ?? budgetOf(get('setBudget'), get('setBudgetType')) ?? { budget: null, budget_type: null }),
      starts_on: dateOf(get('starts')), ends_on: dateOf(get('ends')),
    };
    const old = byKey.get(key);
    if (!old) { byKey.set(key, { ...row, top: spend }); continue; }
    // حملتين بنفس الاسم: الصرف بيتجمع، ولو الهدف مختلف ناخد نتايج اللي صرفت أكتر
    const add = (a: number | null, b: number | null) => (a == null ? b : b == null ? a : a + b);
    if (old.result_type === row.result_type) old.results = add(old.results, row.results);
    else if (spend > old.top) { old.results = row.results; old.result_type = row.result_type; }
    // الميزانية والتواريخ من الشغالة. لو الاتنين زي بعض تتجمع، ولو واحدة مش معروفة يبقى المجموع مش معروف
    if (row.running && !old.running) Object.assign(old, { budget: row.budget, budget_type: row.budget_type, starts_on: row.starts_on, ends_on: row.ends_on });
    else if (row.running === old.running) {
      const same = old.budget != null && row.budget != null && old.budget_type === row.budget_type;
      old.budget = same ? old.budget! + row.budget! : null;
      if (!same) old.budget_type = null;
      old.starts_on = old.starts_on && row.starts_on ? (old.starts_on < row.starts_on ? old.starts_on : row.starts_on) : null;
      old.ends_on = old.ends_on && row.ends_on ? (old.ends_on > row.ends_on ? old.ends_on : row.ends_on) : null;
    }
    old.top = Math.max(old.top, spend);
    old.meta_id = null; // حملتين في سطر واحد
    old.spend += spend;
    old.running ||= row.running;
    old.reach = add(old.reach, row.reach);
    old.impressions = add(old.impressions, row.impressions);
  }
  const rows = [...byKey.values()].map(({ top: _, ...r }) => ({ ...r, spend: Math.round(r.spend * 100) / 100 }));
  if (!rows.length) throw new SheetError('الملف مفيهوش ولا حملة.');
  return { rows, dataUntil };
}

export function parseCsv(text: string): Sheet {
  const { data } = Papa.parse<string[]>(text.replace(/^\uFEFF/, ''), { skipEmptyLines: 'greedy' });
  return fromTable(data);
}

export async function parseFile(name: string, buf: Uint8Array): Promise<Sheet> {
  if (buf[0] === 0x50 && buf[1] === 0x4b) {
    const { readSheet } = await import('read-excel-file/node');
    return fromTable((await readSheet(Buffer.from(buf))) as unknown[][]);
  }
  if (!/\.(csv|txt|tsv)$/i.test(name)) throw new SheetError('الملف لازم يكون ‎.csv أو ‎.xlsx');
  const enc = buf[0] === 0xff && buf[1] === 0xfe ? 'utf-16le' : 'utf-8';
  return parseCsv(new TextDecoder(enc).decode(buf));
}
