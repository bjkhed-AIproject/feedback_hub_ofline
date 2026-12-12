import type { ResponseListParams, SentimentLabel } from '../../types';

/** What the filter controls hold. An empty string means no filter. */
export interface ResponseFilterValues {
  sentiment: SentimentLabel | '';
  rating: string;
  dateFrom: string;
  dateTo: string;
  qrCodeId: string;
}

export const NO_FILTERS: ResponseFilterValues = {
  sentiment: '',
  rating: '',
  dateFrom: '',
  dateTo: '',
  qrCodeId: '',
};

export const hasFilters = (values: ResponseFilterValues): boolean =>
  Object.values(values).some((value) => value !== '');

/** A date input reports years such as 0002 while one is still being typed. */
const toDate = (value: string): string | undefined =>
  /^[12]\d{3}-\d\d-\d\d$/.test(value) ? value : undefined;

/** The server rejects a range that ends before it starts. */
export const isRangeReversed = ({ dateFrom, dateTo }: ResponseFilterValues): boolean => {
  const from = toDate(dateFrom);
  const to = toDate(dateTo);
  return from !== undefined && to !== undefined && from > to;
};

export const toParams = (values: ResponseFilterValues): ResponseListParams => {
  const from = toDate(values.dateFrom);
  const to = toDate(values.dateTo);
  return {
    ...(values.sentiment && { sentiment: values.sentiment }),
    ...(values.rating && { rating: Number(values.rating) }),
    ...(from && { date_from: from }),
    ...(to && { date_to: to }),
    ...(values.qrCodeId && { qr_code_id: Number(values.qrCodeId) }),
  };
};
