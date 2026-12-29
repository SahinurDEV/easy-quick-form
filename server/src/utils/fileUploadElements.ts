import {
  FILE_UPLOAD_DEFAULT_SETTINGS,
  FILE_UPLOAD_ELEMENT_TYPE,
  fileUploadSettingsSchema,
  type FileUploadSettings,
} from '@form-builder/validation';
import type { FormElementsType } from '@form-builder/validation/types';
import AppError from './appError';
import { env } from './env';
import { prepareVisibility } from './conditionalLogic';

const MB = 1024 * 1024;

/** The server-wide limit for one file, in megabytes. */
export const maxFileSizeMb = () => Number(env.UPLOAD_MAX_FILE_MB) || 5;

export const isFileUploadElement = (
  element: unknown,
): element is FormElementsType =>
  typeof element === 'object' &&
  element !== null &&
  (element as FormElementsType).type === FILE_UPLOAD_ELEMENT_TYPE &&
  typeof (element as FormElementsType).id === 'string';

/**
 * The limits that apply to an element right now. Stored settings are never
 * trusted: anything invalid falls back to the defaults and the size is capped
 * by the server's own limit, whatever the form says.
 */
export const effectiveUploadSettings = (element: FormElementsType) => {
  const parsed = fileUploadSettingsSchema.safeParse(element.fileUpload);
  const settings: FileUploadSettings = parsed.success
    ? parsed.data
    : FILE_UPLOAD_DEFAULT_SETTINGS;
  const maxSizeMb = Math.min(settings.maxSizeMb, maxFileSizeMb());

  return { ...settings, maxSizeMb, maxBytes: maxSizeMb * MB };
};

/**
 * Validates the settings of every file-upload element before a form is saved
 * and caps their size at the server limit, and the shape of every "show when"
 * rule. Other elements pass through as is.
 */
export const prepareFormElements = (elements: unknown[]): unknown[] => {
  const seenIds = new Set<string>();

  return elements.map(prepareVisibility).map(element => {
    if (
      typeof element !== 'object' ||
      element === null ||
      (element as FormElementsType).type !== FILE_UPLOAD_ELEMENT_TYPE
    )
      return element;

    const { id, fileUpload } = element as FormElementsType;
    if (typeof id !== 'string' || !/^[\w-]{1,64}$/.test(id) || seenIds.has(id))
      throw new AppError('A file upload element has an invalid id', 400);
    seenIds.add(id);

    const parsed = fileUploadSettingsSchema.safeParse(fileUpload);
    if (!parsed.success)
      throw new AppError(
        'A file upload element has invalid settings: allowed kinds are images, pdf and documents, 1-5 files, and a whole number of megabytes',
        400,
      );

    return {
      ...element,
      fileUpload: {
        ...parsed.data,
        maxSizeMb: Math.min(parsed.data.maxSizeMb, maxFileSizeMb()),
      },
    };
  });
};
