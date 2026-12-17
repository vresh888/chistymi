// PDF плана лечения для пациента — по бумажному бланку врача.
// Файл собирается прямо на телефоне (библиотека pdfmake, шрифт Roboto с кириллицей), без интернета и без отправки данных.

import type { Content, TableCell, TDocumentDefinitions } from 'pdfmake/interfaces';
import type { AppData, Plan } from '../calc/types';
import { fullName, itemTotal, stepTotal } from './plans';
import { sideChart } from './atlasChart';
import { type Mark, MARK_COLOR, MARK_LABEL, isMilk, planMarks } from './teeth';

export const DEFAULT_CONSENT =
  'После обследования и беседы с врачом мне понятен план, объём лечения, возможные осложнения на этапах лечения и с их учётом изменения плана лечения, этапов лечения, необходимость возможного дополнительного обследования, изменения сроков лечения, дополнительной оплаты. Я получил(а) ответы на все мои вопросы и доверяю квалификации врача.\n\n' +
  'На лечение согласен(на).\nС условиями оплаты согласен(на).\n\n' +
  'Оплата лечения пациентом происходит по прейскуранту клиники на день оказания услуг.';

/** 107000 → '107 000' (неразрывный пробел, чтобы сумма не разрывалась). */
const money = (n: number) => String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
const ddmmyyyy = (iso: string) => iso.split('-').reverse().join('.');

const square = (color: string) => `<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"><circle cx="5" cy="5" r="5" fill="${color}"/></svg>`;

export const pdfFileName = (plan: Plan) => 'План лечения ' + plan.patient.replace(/[\\/:*?"<>|]/g, '') + '.pdf';

/** Шрифт как на бланке (Arial). Arimo — его свободная копия с теми же размерами букв (лицензия OFL). */
const FONT = 'Arimo';

/** Описание документа для pdfmake. Отдельно от сборки файла, чтобы проверять тестами. */
export function planDocument(data: AppData, plan: Plan, today: string): TDocumentDefinitions {
  const name = (id: string) => data.services.find((s) => s.id === id)?.name ?? 'Услуга';
  const steps = plan.steps.filter((s) => s.items.length > 0);
  const total = steps.reduce((sum, s) => sum + stepTotal(s), 0);
  const marks = planMarks(data, plan);
  const numbers = [...marks.keys()];
  const hasMilk = numbers.some(isMilk);
  const hasPermanent = numbers.some((n) => !isMilk(n));

  const chart = (milk: boolean): Content => {
    const c = sideChart(marks, milk);
    // Как на бланке: схема в середине, примерно три четверти ширины текста.
    return { svg: c.svg, width: milk ? 270 : 380, alignment: 'center', margin: [0, 10, 0, 0], font: FONT } as unknown as Content;
  };

  // На бланке только зелёный квадрат и красный крест; подпись нужна, если есть другие метки.
  const used = [...new Set([...marks.values()].flat())] as Mark[];
  const legend: Content = used.some((m) => m !== 'fill' && m !== 'out')
    ? {
        columns: [
          { width: '*', text: '' },
          ...used.map(
            (m) =>
              ({
                width: 'auto',
                columns: [
                  { svg: square(MARK_COLOR[m]), width: 8, margin: [0, 2, 0, 0] },
                  { text: MARK_LABEL[m], width: 'auto', margin: [4, 0, 14, 0], color: '#444444', fontSize: 9 },
                ],
              }) as unknown as Content,
          ),
          { width: '*', text: '' },
        ],
        margin: [0, 6, 0, 0],
      }
    : { text: '' };

  const greetName = [plan.firstName, plan.middleName].filter((x) => x && x.trim()).join(' ');

  const content: Content[] = [
    // Размеры поменьше и жирного меньше (решил владелец 17.12.2026): жирные только заголовок, «N Этап» и итог.
    { text: 'План лечения', fontSize: 17, bold: true, alignment: 'center', margin: [0, 0, 0, 18] },
    {
      columns: [
        { text: 'Пациент:   ' + (fullName(plan) || plan.patient) },
        { text: ddmmyyyy(today), alignment: 'right', width: 'auto' },
      ],
    },
    {
      text: 'Уважаемый(ая) ' + (greetName || 'пациент') + ',\nПредставляем Вашему вниманию план лечения ваших зубов:',
      fontSize: 11,
      margin: [0, 20, 0, 8],
    },
  ];
  if (hasPermanent || !hasMilk) content.push(chart(false));
  if (hasMilk) content.push(chart(true));
  content.push(legend);

  const head = (text: string, alignment: 'left' | 'center' = 'center'): TableCell => ({ text, alignment, fontSize: 9, color: '#555555' });
  steps.forEach((s, i) => {
    content.push({
      columns: [
        { text: i + 1 + ' Этап', bold: true, fontSize: 11.5 },
        { text: money(stepTotal(s)), bold: true, fontSize: 11.5, alignment: 'right', width: 'auto', margin: [0, 0, 6, 0] },
      ],
      margin: [0, i === 0 ? 30 : 18, 0, 6],
      unbreakable: true,
    });
    content.push({
      table: {
        headerRows: 1,
        dontBreakRows: true,
        widths: [16, '*', 74, 56, 58],
        body: [
          [head('№', 'left'), head('Услуга', 'left'), head('Цена за ед.'), head('Кол-во'), head('Всего')],
          ...s.items.map((it, j): TableCell[] => [
            String(j + 1),
            { stack: [name(it.serviceId), { text: it.teeth }] },
            { text: money(it.price), alignment: 'center' },
            { text: String(it.qty), alignment: 'center' },
            { text: money(itemTotal(it)), alignment: 'center' },
          ]),
        ],
      },
      layout: {
        hLineWidth: () => 0,
        vLineWidth: () => 0,
        paddingLeft: (col) => (col === 0 ? 0 : 4),
        paddingTop: (row) => (row === 1 ? 6 : 2),
        paddingBottom: () => 2,
      },
    });
  });

  content.push({ text: 'ИТОГО ПО ПРАЙСУ: ' + money(total) + ' ₽', bold: true, fontSize: 12.5, margin: [0, 22, 0, 18] });

  const consent = (data.settings.planConsent?.trim() || DEFAULT_CONSENT).split(/\n\s*\n/);
  content.push({
    stack: consent.map((p): Content => ({ text: p.trim(), fontSize: 10, margin: [0, 0, 0, 10], lineHeight: 1.15 })),
  });

  // Отдельный объект на каждую линию: pdfmake меняет описание при сборке.
  const line = (): Content => ({ canvas: [{ type: 'line', x1: 0, y1: 0, x2: 220, y2: 0, lineWidth: 0.8 }] });
  content.push({
    columns: [
      { stack: [line(), { text: 'Пациент: подпись, расшифровка', fontSize: 9, color: '#444444', margin: [0, 4, 0, 0] }] },
      { stack: [line(), { text: 'Врач: подпись', fontSize: 9, color: '#444444', margin: [0, 4, 0, 0] }] },
    ],
    columnGap: 40,
    margin: [0, 30, 0, 0],
    unbreakable: true,
  });

  return {
    pageSize: 'A4',
    pageMargins: [56, 40, 56, 40],
    info: { title: 'План лечения — ' + plan.patient },
    defaultStyle: { font: FONT, fontSize: 10, color: '#000000' },
    content,
    footer: (page, pages) => (pages > 1 ? { text: page + ' / ' + pages, alignment: 'center', fontSize: 8, color: '#888888' } : ''),
  };
}

/** Файлы шрифта лежат рядом с приложением и после первой загрузки сохраняются для работы без интернета. */
async function fontVfs(): Promise<Record<string, string>> {
  const [{ default: regular }, { default: bold }] = await Promise.all([
    import('../assets/fonts/Arimo-Regular.ttf?url'),
    import('../assets/fonts/Arimo-Bold.ttf?url'),
  ]);
  const b64 = async (url: string) => {
    const bytes = new Uint8Array(await (await fetch(url)).arrayBuffer());
    let s = '';
    for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    return btoa(s);
  };
  const [r, b] = await Promise.all([b64(regular), b64(bold)]);
  return { 'Arimo-Regular.ttf': r, 'Arimo-Bold.ttf': b };
}

let vfsReady: Promise<Record<string, string>> | null = null;
const loadFonts = () => (vfsReady ??= fontVfs().catch((e) => ((vfsReady = null), Promise.reject(e))));

/** Загрузить библиотеку и шрифт заранее (их файлы сохранятся для работы без интернета). */
export async function preloadPdf(): Promise<void> {
  await Promise.all([import('pdfmake/build/pdfmake'), loadFonts()]);
}

/** Собрать PDF. Библиотека грузится отдельно от приложения, чтобы оно открывалось быстро. */
export async function planPdfBlob(data: AppData, plan: Plan, today: string): Promise<Blob> {
  const [{ default: pdfMake }, vfs] = await Promise.all([import('pdfmake/build/pdfmake'), loadFonts()]);
  const fonts = { [FONT]: { normal: 'Arimo-Regular.ttf', bold: 'Arimo-Bold.ttf', italics: 'Arimo-Regular.ttf', bolditalics: 'Arimo-Bold.ttf' } };
  const doc = planDocument(data, plan, today);
  return new Promise((resolve, reject) => {
    try {
      pdfMake.createPdf(doc, undefined, fonts, vfs).getBlob((b: Blob) => resolve(b));
    } catch (e) {
      reject(e);
    }
  });
}
/** На iPhone — меню «Поделиться» (Файлы, WhatsApp, Telegram, печать); на компьютере — скачать. Вызывать из нажатия. */
export async function sharePdf(blob: Blob, name: string): Promise<'shared' | 'downloaded' | 'cancelled'> {
  const file = new File([blob], name, { type: 'application/pdf' });
  if (navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title: name.replace(/\.pdf$/, '') });
      return 'shared';
    } catch (e) {
      if (e instanceof DOMException && e.name === 'AbortError') return 'cancelled';
      throw e;
    }
  }
  const url = URL.createObjectURL(file);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
  return 'downloaded';
}
