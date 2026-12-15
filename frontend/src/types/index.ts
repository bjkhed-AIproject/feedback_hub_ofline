/** Types for the shared API contract in PRPs/feedbackhub-prp.md. Field names match the JSON. */

// ---------- Enums ----------
export type FormStatus = 'draft' | 'published' | 'closed';
export type QuestionType = 'rating' | 'text' | 'single_choice' | 'multiple_choice';
export type SentimentStatus = 'pending' | 'completed' | 'failed' | 'skipped';
export type SentimentLabel = 'positive' | 'neutral' | 'negative';
export type QRImageFormat = 'png' | 'svg';

// ---------- Shared ----------
export interface Page<T> {
  items: T[];
  total: number;
  page: number;
  per_page: number;
}

export interface PageParams {
  page?: number;
  per_page?: number;
}

export interface ApiError {
  detail: string;
  code: string;
}

/** One entry of FastAPI's default 422 body. */
export interface ValidationErrorItem {
  loc: (string | number)[];
  msg: string;
  type: string;
}

export interface ValidationErrorBody {
  detail: ValidationErrorItem[];
}

// ---------- Auth ----------
export interface Token {
  access_token: string;
  refresh_token: string;
  token_type: string;
}

export interface User {
  id: number;
  email: string;
  full_name: string | null;
  avatar_url: string | null;
  is_verified: boolean;
  created_at: string;
}

export interface RegisterInput {
  email: string;
  password: string;
  full_name: string | null;
}

/** Sent as form data, not JSON. `username` holds the email. */
export interface LoginInput {
  username: string;
  password: string;
}

export interface RefreshInput {
  refresh_token: string;
}

export interface ProfileInput {
  full_name: string | null;
}

/** Sign-in methods offered besides email and password. */
export interface AuthProviders {
  google: boolean;
}

export interface GoogleAuthUrl {
  authorization_url: string;
  state: string;
}

export interface GoogleCallbackInput {
  code: string;
  state: string;
}

// ---------- Forms ----------
export interface QuestionInput {
  /** Omit for a new question. */
  id?: number;
  type: QuestionType;
  label: string;
  options: string[] | null;
  is_required: boolean;
}

export interface Question {
  id: number;
  type: QuestionType;
  label: string;
  options: string[] | null;
  is_required: boolean;
  position: number;
}

/** Order of `questions` sets their position. */
export interface FormInput {
  title: string;
  description: string | null;
  thank_you_message: string | null;
  collect_contact: boolean;
  questions: QuestionInput[];
}

export interface FormListItem {
  id: number;
  public_id: string;
  title: string;
  status: FormStatus;
  response_count: number;
  created_at: string;
}

export interface Form {
  id: number;
  public_id: string;
  title: string;
  description: string | null;
  status: FormStatus;
  thank_you_message: string | null;
  collect_contact: boolean;
  response_count: number;
  questions: Question[];
  created_at: string;
  updated_at: string;
}

export interface FormListParams extends PageParams {
  status?: FormStatus;
}

// ---------- QR codes ----------
export interface QRCode {
  id: number;
  form_id: number;
  label: string;
  url: string;
  scan_count: number;
  response_count: number;
  created_at: string;
}

export interface QRCodeInput {
  label: string;
}

// ---------- Public form ----------
export interface PublicForm {
  public_id: string;
  title: string;
  description: string | null;
  thank_you_message: string | null;
  collect_contact: boolean;
  questions: Question[];
}

export interface AnswerInput {
  question_id: number;
  rating_value?: number | null;
  text_value?: string | null;
  selected_options?: string[] | null;
}

export interface SubmitInput {
  src: string | null;
  customer_name: string | null;
  customer_email: string | null;
  answers: AnswerInput[];
}

export interface SubmitResult {
  thank_you_message: string | null;
}

export interface ScanInput {
  src: string | null;
}

// ---------- Responses ----------
export interface Sentiment {
  status: SentimentStatus;
  label: SentimentLabel | null;
  /** From -1 (negative) to 1 (positive). */
  score: number | null;
  analyzed_at: string | null;
}

export interface Answer {
  question_id: number;
  question_label: string;
  question_type: QuestionType;
  rating_value: number | null;
  text_value: string | null;
  selected_options: string[] | null;
}

/** Named after the contract. It shadows the global fetch `Response` where imported. */
export interface Response {
  id: number;
  form_id: number;
  form_title: string;
  qr_code_label: string | null;
  customer_name: string | null;
  customer_email: string | null;
  submitted_at: string;
  answers: Answer[];
  sentiment: Sentiment;
}

export interface ResponseListParams extends PageParams {
  sentiment?: SentimentLabel;
  rating?: number;
  date_from?: string;
  date_to?: string;
  qr_code_id?: number;
}

// ---------- Analytics ----------
export interface AnalyticsParams {
  form_id?: number;
  date_from?: string;
  date_to?: string;
}

export interface SentimentCounts {
  positive: number;
  neutral: number;
  negative: number;
}

export interface Summary {
  total_responses: number;
  average_rating: number | null;
  sentiment: SentimentCounts;
  pending_sentiment: number;
}

export interface TrendPoint extends SentimentCounts {
  date: string;
  responses: number;
  average_rating: number | null;
}

export interface QRStats {
  qr_code_id: number;
  label: string;
  form_title: string;
  scans: number;
  responses: number;
  conversion_rate: number | null;
}
