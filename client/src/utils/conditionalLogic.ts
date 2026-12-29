import {
  getVisibleElementIds,
  visibilitySourceKind,
} from '@form-builder/validation/logic';
import type { FormElementsType } from '@form-builder/validation/types';

import { FILE_UPLOAD_ELEMENT_TYPE, uploadedFileIds } from './fileUpload';

/** Element types that only lay the form out and take no answer. */
export const LAYOUT_ELEMENT_TYPES = ['heading', 'description', 'page-break'];

/** The value of a form field nobody has touched. */
export const emptyFieldValue = (type: string): unknown =>
  ['switch', 'checkbox'].includes(type)
    ? false
    : type === 'checklist' || type === FILE_UPLOAD_ELEMENT_TYPE
      ? []
      : null;

export const isEmptyFieldValue = (value: unknown) =>
  value === null ||
  value === undefined ||
  value === false ||
  (Array.isArray(value) && value.length === 0);

/**
 * The answer a response carries for a field of the form page: the label of a
 * chosen option (the field holds its id), the ids of uploaded files, and the
 * field's value as it is for everything else.
 */
export const answerOf = (
  { options, type }: FormElementsType,
  value: unknown,
): unknown =>
  type === FILE_UPLOAD_ELEMENT_TYPE
    ? uploadedFileIds(value)
    : options && type !== 'checklist'
      ? (options.find(option => option.value === value)?.label ?? null)
      : (value ?? null);

/**
 * The ids of the elements to show for the current values of the form page.
 * The rules are evaluated on the answers as they would be submitted, by the
 * same code the server runs on them: both always agree on what is hidden.
 */
export const visibleElementIds = (
  elements: FormElementsType[],
  values: Record<string, unknown>,
) =>
  getVisibleElementIds(
    elements,
    new Map(
      elements.map(element => [
        element.id,
        answerOf(element, values[element.id]),
      ]),
    ),
  );

/** Whether a question of this type can be the source of a rule. */
export const canBeVisibilitySource = (type: string) =>
  visibilitySourceKind(type) !== null;

/** Element labels are stored as HTML; this is their text. */
export const labelText = (label: string) =>
  new DOMParser()
    .parseFromString(label ?? '', 'text/html')
    .body.textContent?.replace(/\s+/g, ' ')
    .trim() ?? '';
