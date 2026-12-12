import { isDay, lastDays, validateRange, type DateRange } from './dateRange';

/** Days by value in the URL. */
export const PRESETS = { '7': 7, '30': 30, '90': 90 } as const;
export type Preset = keyof typeof PRESETS;
const DEFAULT_PRESET: Preset = '30';
export const CUSTOM = 'custom';

// The largest id a PostgreSQL integer can hold.
const MAX_ID = 2_147_483_647;

export interface DashboardFilters {
  formId: number | null;
  range: Preset | typeof CUSTOM;
  dates: DateRange;
}

export const isPreset = (value: string | null): value is Preset =>
  value !== null && Object.hasOwn(PRESETS, value);

const parseFormId = (value: string | null): number | null => {
  const id = value !== null && /^\d+$/.test(value) ? Number(value) : 0;
  return id > 0 && id <= MAX_ID ? id : null;
};

/** Read the filters from the URL. Anything that makes no sense falls back to the default. */
export const readFilters = (params: URLSearchParams, today: string): DashboardFilters => {
  const formId = parseFormId(params.get('form'));
  const range = params.get('range');
  if (range === CUSTOM) {
    const from = params.get('from');
    const to = params.get('to');
    if (isDay(from) && isDay(to) && !validateRange({ from, to }, today)) {
      return { formId, range, dates: { from, to } };
    }
  }
  const preset = isPreset(range) ? range : DEFAULT_PRESET;
  return { formId, range: preset, dates: lastDays(PRESETS[preset], today) };
};

/** The URL parameters for the filters, without defaults. */
export const writeFilters = ({ formId, range, dates }: DashboardFilters): URLSearchParams => {
  const params = new URLSearchParams();
  if (formId !== null) params.set('form', String(formId));
  if (range !== DEFAULT_PRESET) params.set('range', range);
  if (range === CUSTOM) {
    params.set('from', dates.from);
    params.set('to', dates.to);
  }
  return params;
};
