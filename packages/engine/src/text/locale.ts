/** Words the engine itself writes on a slide, by language, and number formatting. */

export interface Labels {
  source: string;
  draft: string;
  back: string;
  details: string;
  today: string;
  /** Between two numbers, as in "72 of 100". */
  of: string;
  /** After a rate, as in "42% of the previous stage". */
  ofPrevious: string;
  yes: string;
  partial: string;
  no: string;
  good: string;
  attention: string;
  problem: string;
  done: string;
  'on-track': string;
  'at-risk': string;
  late: string;
}

const LABELS: Record<string, Labels> = {
  en: {
    source: 'Source',
    draft: 'Draft',
    back: 'Back',
    details: 'show details',
    today: 'Today',
    of: 'of',
    ofPrevious: 'of the previous stage',
    yes: 'Yes',
    partial: 'Partly',
    no: 'No',
    good: 'Good',
    attention: 'Attention',
    problem: 'Problem',
    done: 'Done',
    'on-track': 'On track',
    'at-risk': 'At risk',
    late: 'Late',
  },
  pt: {
    source: 'Fonte',
    draft: 'Rascunho',
    back: 'Voltar',
    details: 'ver detalhes',
    today: 'Hoje',
    of: 'de',
    ofPrevious: 'da etapa anterior',
    yes: 'Sim',
    partial: 'Em parte',
    no: 'Não',
    good: 'Bom',
    attention: 'Atenção',
    problem: 'Problema',
    done: 'Concluído',
    'on-track': 'No prazo',
    'at-risk': 'Em risco',
    late: 'Atrasado',
  },
  es: {
    source: 'Fuente',
    draft: 'Borrador',
    back: 'Volver',
    details: 'ver detalles',
    today: 'Hoy',
    of: 'de',
    ofPrevious: 'de la etapa anterior',
    yes: 'Sí',
    partial: 'En parte',
    no: 'No',
    good: 'Bien',
    attention: 'Atención',
    problem: 'Problema',
    done: 'Terminado',
    'on-track': 'En plazo',
    'at-risk': 'En riesgo',
    late: 'Atrasado',
  },
};

export const labelsFor = (language: string): Labels =>
  LABELS[language.toLowerCase().split('-')[0]] ?? LABELS.en;

export type NumberStyle = 'number' | 'percent' | 'currency';

export interface NumberFormat {
  style: NumberStyle;
  /** ISO 4217 code, used by the "currency" style. */
  currency: string;
  language: string;
  decimals: number;
}

/** All labels of one chart use the same number of decimals. */
export const decimalsFor = (values: readonly number[]): number =>
  values.every((v) => Number.isInteger(v)) ? 0 : 1;

/** Formats a chart value for the screen and the PDF. */
export function formatValue(value: number, format: NumberFormat): string {
  const text = new Intl.NumberFormat(format.language, {
    minimumFractionDigits: format.decimals,
    maximumFractionDigits: format.decimals,
    ...(format.style === 'currency' ? { style: 'currency', currency: format.currency } : {}),
  }).format(value);
  return format.style === 'percent' ? `${text}%` : text;
}

/** The same format as an Excel number format, for native PowerPoint charts. */
export function excelFormat(format: NumberFormat): string {
  const number = format.decimals ? `#,##0.${'0'.repeat(format.decimals)}` : '#,##0';
  if (format.style === 'percent') return `${number}"%"`;
  if (format.style === 'number') return number;
  const symbol = new Intl.NumberFormat(format.language, { style: 'currency', currency: format.currency })
    .formatToParts(1)
    .find((part) => part.type === 'currency');
  return `"${symbol?.value ?? format.currency} "${number}`;
}
