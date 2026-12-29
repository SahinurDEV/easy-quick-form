export interface FileUploadElementSettings {
  /** Allowed kinds of file, from a fixed list. */
  kinds: ('images' | 'pdf' | 'documents')[];
  /** Largest accepted file in megabytes; the server caps it. */
  maxSizeMb: number;
  /** How many files one response may attach (1-5). */
  maxFiles: number;
}

export type VisibilityOperator =
  // multi-choice, dropdown, combobox: `value` is an option id (a list of
  // them for is_any_of)
  | 'is'
  | 'is_not'
  | 'is_any_of'
  // checklist: `value` is an option id
  | 'includes'
  // checkbox, switch: no value
  | 'is_checked'
  | 'is_not_checked'
  // number: `value` is a number
  | 'eq'
  | 'neq'
  | 'lt'
  | 'lte'
  | 'gt'
  | 'gte'
  // single-line, multi-line, rich-text: no value, or text (case is ignored)
  | 'is_empty'
  | 'is_not_empty'
  | 'equals'
  | 'contains'
  // date: `value` is a day, YYYY-MM-DD
  | 'before'
  | 'after';

export interface VisibilityCondition {
  /** Id of an earlier element of the same form. */
  source: string;
  operator: VisibilityOperator;
  /** Options are named by their id (`options[].value`), never by label. */
  value?: string | number | string[];
}

/** "Show this element when all / any of these conditions hold." */
export interface VisibilityRule {
  match: 'all' | 'any';
  conditions: VisibilityCondition[];
}

export interface FormElementsType {
  id: string;
  label: string;
  type: string;
  required: boolean;
  options?: { label: string; value: string }[];
  /** Only for the `file-upload` element. */
  fileUpload?: FileUploadElementSettings;
  /** Conditional logic; without it the element is always shown. */
  visibility?: VisibilityRule;
}

/** A stored answer of a `file-upload` element: one entry per attached file. */
export interface UploadedFileAnswer {
  id: string;
  name: string;
  size: number;
  type: string;
}
