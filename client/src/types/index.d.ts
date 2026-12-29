import { FormElementsType } from '@form-builder/validation/types';

export interface PaginatedResponseType {
  total: number;
}

export type FormType = {
  _id: string;
  isActive: boolean;
  name: string;
  elements: FormElementsType[];
  user: string;
  responseCount: number;
  /** Only on a form fetched by id: it takes no responses right now. */
  closed?: boolean;
  /** The text to show instead of the questions while `closed`. */
  closedMessage?: string | null;
  /** Only on a form fetched by id: submitting needs a Turnstile token. */
  turnstileRequired?: boolean;
  /** Only on a form fetched by id: what happens after a response is sent. */
  afterSubmit?: {
    /** Plain text; null for the default. */
    message: string | null;
    redirectUrl: string | null;
    allowAnother: boolean;
  };
  createdAt: string;
  updatedAt: string;
};
