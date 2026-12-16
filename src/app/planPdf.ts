// PDF плана лечения для пациента — по бумажному бланку врача.
// Файл собирается прямо на телефоне (библиотека pdfmake, шрифт Roboto с кириллицей), без интернета и без отправки данных.

import type { Content, TableCell, TDocumentDefinitions } from 'pdfmake/interfaces';
import type { AppData, Plan } from '../calc/types';
import { fullName, itemTotal, stepTotal } from './plans';
import { type Mark, MARK_COLOR, MARK_LABEL, isMilk, planMarks, sideChart } from './teeth';

export const DEFAULT_CONSENT =
  'После обследования и беседы с врачом мне понятен план, объём лечения, возможные осложнения на этапах лечения и с их учётом изменения плана лечения, этапов лечения, необходимость возможного дополнительного обследования, изменения сроков лечения, дополнительной оплаты. Я получил(а) ответы на все мои вопросы и доверяю квалификации врача.\n\n' +
  'На лечение согласен(на).\nС условиями оплаты согласен(на).\n\n' +
  'Оплата лечения пациентом происходит по прейскуранту клиники на день оказания услуг.';

/** 107000 → '107 000' (неразрывный пробел, чтобы сумма не разрывалась). */
const money = (n: number) => String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
const ddmmyyyy = (iso: string) => iso.split('-').reverse().join('.');

const square = (color: string) => `<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"><rect width="10" height="10" rx="2" fill="${color}"/></svg>`;

export const pdfFileName = (plan: Plan) => 'План лечения ' + plan.patient.replace(/[\\/:*?"<>|]/g, '') + '.pdf';

/** Описание документа для pdfmake. Отдельно от сборки файла, чтобы проверять тестами. */
export function planDocument(data: AppData, plan: Plan, today: string): TDocumentDefinitions {
  const name = (id: string) => data.services.find((s) => s.id === id)?.name ?? 'Услуга';
  const steps = plan.steps.filter((s) => s.items.length > 0);
  const total = steps.reduce((sum, s) => sum + stepTotal(s), 0);
  const marks = planMarks(data, plan);
  const numbers = [...marks.keys()];
  const hasMilk = numbers.some(isMilk);
  const hasPermanent = numbers.some((n) => !isMilk(n));
  const W = 499; // ширина листа A4 без полей

  const chart = (milk: boolean): Content => {
    const c = sideChart(marks, milk);
    return { svg: c.svg, width: W, alignment: 'center', margin: [0, 6, 0, 0] };
  };

  const used = [...new Set([...marks.values()].flat())] as Mark[];
  const legend: Content = used.length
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
        margin: [0, 4, 0, 0],
      }
    : { text: '' };

  const greetName = [plan.firstName, plan.middleName].filter((x) => x && x.trim()).join(' ');

  const content: Content[] = [
    { text: 'План лечения', fontSize: 20, bold: true, alignment: 'center', margin: [0, 0, 0, 14] },
    {
      columns: [
        { text: [{ text: 'Пациент:  ' }, { text: fullName(plan) || plan.patient, bold: true }] },
        { text: ddmmyyyy(today), alignment: 'right', width: 'auto' },
      ],
    },
    {
      text: 'Уважаемый(ая) ' + (greetName || 'пациент') + ',\nпредставляем вашему вниманию план лечения ваших зубов:',
      bold: true,
      fontSize: 12,
      margin: [0, 16, 0, 4],
    },
  ];
  if (hasPermanent || !hasMilk) content.push(chart(false));
  if (hasMilk) content.push(chart(true));
  content.push(legend);

  steps.forEach((s, i) => {
    content.push({
      columns: [
        { text: i + 1 + ' этап', bold: true, fontSize: 13 },
        { text: money(stepTotal(s)) + ' ₽', bold: true, fontSize: 13, alignment: 'right', width: 'auto' },
      ],
      margin: [0, 16, 0, 4],
      unbreakable: true,
    });
    content.push({
      table: {
        headerRows: 1,
        dontBreakRows: true,
        widths: [16, '*', 68, 44, 64],
        body: [
          [
            { text: '№', bold: true } as TableCell,
            { text: 'Услуга', bold: true },
            { text: 'Цена за ед.', bold: true, alignment: 'right' },
            { text: 'Кол-во', bold: true, alignment: 'center' },
            { text: 'Всего', bold: true, alignment: 'right' },
          ],
          ...s.items.map((it, j): TableCell[] => [
            String(j + 1),
            { stack: [name(it.serviceId), { text: it.teeth, color: '#555555', fontSize: 9, margin: [0, 1, 0, 0] }] },
            { text: money(it.price), alignment: 'right' },
            { text: String(it.qty), alignment: 'center' },
            { text: money(itemTotal(it)), alignment: 'right' },
          ]),
        ],
      },
      layout: {
        hLineWidth: (row) => (row === 1 ? 1 : row === 0 ? 0 : 0.5),
        hLineColor: (row) => (row === 1 ? '#222222' : '#dddddd'),
        vLineWidth: () => 0,
        paddingTop: () => 4,
        paddingBottom: () => 4,
      },
    });
  });

  content.push({
    table: {
      widths: ['*', 'auto'],
      body: [
        [
          { text: 'ИТОГО ПО ПРАЙСУ', bold: true, fontSize: 14 },
          { text: money(total) + ' ₽', bold: true, fontSize: 14, alignment: 'right' },
        ],
      ],
    },
    layout: {
      fillColor: () => '#f1f2ff',
      hLineWidth: () => 0,
      vLineWidth: () => 0,
      paddingLeft: () => 12,
      paddingRight: () => 12,
      paddingTop: () => 9,
      paddingBottom: () => 9,
    },
    margin: [0, 16, 0, 12],
  });

  const consent = (data.settings.planConsent?.trim() || DEFAULT_CONSENT).split(/\n\s*\n/);
  content.push({
    stack: consent.map((p): Content => ({ text: p.trim(), bold: true, margin: [0, 0, 0, 8], lineHeight: 1.2 })),
  });

  // Отдельный объект на каждую линию: pdfmake меняет описание при сборке.
  const line = (): Content => ({ canvas: [{ type: 'line', x1: 0, y1: 0, x2: 220, y2: 0, lineWidth: 0.8 }] });
  content.push({
    columns: [
      { stack: [line(), { text: 'Пациент: подпись, расшифровка', fontSize: 9, color: '#444444', margin: [0, 4, 0, 0] }] },
      { stack: [line(), { text: 'Врач: подпись', fontSize: 9, color: '#444444', margin: [0, 4, 0, 0] }] },
    ],
    columnGap: 40,
    margin: [0, 28, 0, 0],
    unbreakable: true,
  });

  return {
    pageSize: 'A4',
    pageMargins: [48, 40, 48, 40],
    info: { title: 'План лечения — ' + plan.patient },
    defaultStyle: { font: 'Roboto', fontSize: 10.5 },
    content,
    footer: (page, pages) => (pages > 1 ? { text: page + ' / ' + pages, alignment: 'center', fontSize: 8, color: '#888888' } : ''),
  };
}

/** Загрузить библиотеку заранее (её файлы сохранятся для работы без интернета). */
export async function preloadPdf(): Promise<void> {
  await Promise.all([import('pdfmake/build/pdfmake'), import('pdfmake/build/vfs_fonts')]);
}

/** Собрать PDF. Библиотека грузится отдельно от приложения, чтобы оно открывалось быстро. */
export async function planPdfBlob(data: AppData, plan: Plan, today: string): Promise<Blob> {
  const [{ default: pdfMake }, fonts] = await Promise.all([import('pdfmake/build/pdfmake'), import('pdfmake/build/vfs_fonts')]);
  const f = (fonts as { default?: unknown }).default ?? fonts;
  const vfs = (f as { pdfMake?: { vfs: Record<string, string> } }).pdfMake?.vfs ?? (f as Record<string, string>);
  const doc = planDocument(data, plan, today);
  return new Promise((resolve, reject) => {
    try {
      pdfMake.createPdf(doc, undefined, undefined, vfs).getBlob((b: Blob) => resolve(b));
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
