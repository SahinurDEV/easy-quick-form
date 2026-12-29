import type {
  FileUploadElementSettings,
  FormElementsType,
  UploadedFileAnswer,
} from '@form-builder/validation/types';

/**
 * Client-side copy of the server's upload allow-list (see
 * `packages/validation`). It only gives early feedback and builds the file
 * picker's filter; the server checks every file again, including its content.
 * `fileUpload.test.ts` fails if the two lists drift apart.
 */
export const FILE_UPLOAD_ELEMENT_TYPE = 'file-upload';

export type FileUploadKind = FileUploadElementSettings['kinds'][number];

export const FILE_UPLOAD_TYPES: Record<
  string,
  { kind: FileUploadKind; mime: string }
> = {
  jpg: { kind: 'images', mime: 'image/jpeg' },
  jpeg: { kind: 'images', mime: 'image/jpeg' },
  png: { kind: 'images', mime: 'image/png' },
  gif: { kind: 'images', mime: 'image/gif' },
  webp: { kind: 'images', mime: 'image/webp' },
  pdf: { kind: 'pdf', mime: 'application/pdf' },
  docx: {
    kind: 'documents',
    mime: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  },
  xlsx: {
    kind: 'documents',
    mime: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  },
  pptx: {
    kind: 'documents',
    mime: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  },
  odt: { kind: 'documents', mime: 'application/vnd.oasis.opendocument.text' },
};

export const FILE_UPLOAD_KINDS: {
  kind: FileUploadKind;
  label: string;
  description: string;
}[] = [
  { kind: 'images', label: 'Images', description: 'JPG, PNG, GIF, WebP' },
  { kind: 'pdf', label: 'PDF', description: 'PDF' },
  {
    kind: 'documents',
    label: 'Documents',
    description: 'DOCX, XLSX, PPTX, ODT',
  },
];

export const FILE_UPLOAD_MAX_FILES = 5;
export const FILE_UPLOAD_DEFAULT_SIZE_MB = 5;
/** Sizes the builder offers, up to what the server allows. */
export const FILE_UPLOAD_SIZE_CHOICES_MB = [1, 2, 5, 10, 25];

export const FILE_UPLOAD_DEFAULT_SETTINGS: FileUploadElementSettings = {
  kinds: ['images', 'pdf'],
  maxSizeMb: FILE_UPLOAD_DEFAULT_SIZE_MB,
  maxFiles: 1,
};

const KIND_NAMES = FILE_UPLOAD_KINDS.map(({ kind }) => kind);

/** The settings of an element, falling back to the defaults when malformed. */
export const getFileUploadSettings = (
  element: Pick<FormElementsType, 'fileUpload'>,
): FileUploadElementSettings => {
  const raw = element.fileUpload;
  const kinds = Array.isArray(raw?.kinds)
    ? KIND_NAMES.filter(kind => raw.kinds.includes(kind))
    : [];
  const number = (value: unknown, fallback: number, max: number) =>
    typeof value === 'number' && Number.isInteger(value) && value >= 1
      ? Math.min(value, max)
      : fallback;

  return {
    kinds: kinds.length > 0 ? kinds : FILE_UPLOAD_DEFAULT_SETTINGS.kinds,
    maxSizeMb: number(raw?.maxSizeMb, FILE_UPLOAD_DEFAULT_SIZE_MB, 25),
    maxFiles: number(raw?.maxFiles, 1, FILE_UPLOAD_MAX_FILES),
  };
};

export const allowedExtensions = (kinds: FileUploadKind[]) =>
  Object.keys(FILE_UPLOAD_TYPES).filter(extension =>
    kinds.includes(FILE_UPLOAD_TYPES[extension].kind),
  );

/** Value for `<input type="file" accept>`. */
export const acceptAttribute = (kinds: FileUploadKind[]) =>
  allowedExtensions(kinds)
    .map(extension => `.${extension}`)
    .join(',');

/** "JPG, PNG, GIF, WebP, PDF" */
export const describeKinds = (kinds: FileUploadKind[]) =>
  FILE_UPLOAD_KINDS.filter(({ kind }) => kinds.includes(kind))
    .map(({ description }) => description)
    .join(', ');

/** "1.5 MB"; with a language, in its digits ("১.৫ MB"). */
export const formatFileSize = (bytes: number, locale?: string) => {
  if (!Number.isFinite(bytes) || bytes < 0) return '';
  const show = (value: number, digits = 0) =>
    locale
      ? new Intl.NumberFormat(locale, {
          minimumFractionDigits: digits,
          maximumFractionDigits: digits,
          useGrouping: false,
        }).format(value)
      : value.toFixed(digits);
  if (bytes < 1024) return `${show(bytes)} B`;
  if (bytes < 1024 * 1024) return `${show(Math.round(bytes / 1024))} KB`;
  return `${show(bytes / (1024 * 1024), 1)} MB`;
};

const extensionOf = (name: string) => {
  const dot = name.lastIndexOf('.');
  return dot > 0 ? name.slice(dot + 1).toLowerCase() : '';
};

/** Why a file cannot be accepted: a text of the form page and its values. */
export interface FileProblem {
  key: 'upload.notAllowed' | 'upload.empty' | 'upload.tooLarge';
  params: Record<string, string | number>;
}

/**
 * Early check before uploading. Returns what to tell the respondent (in the
 * language of the form) when the file cannot be accepted, otherwise null.
 */
export const checkFile = (
  file: { name: string; size: number },
  settings: FileUploadElementSettings,
): FileProblem | null => {
  const type = FILE_UPLOAD_TYPES[extensionOf(file.name)];
  if (!type || !settings.kinds.includes(type.kind))
    return {
      key: 'upload.notAllowed',
      params: { name: file.name, types: describeKinds(settings.kinds) },
    };
  if (file.size === 0)
    return { key: 'upload.empty', params: { name: file.name } };
  if (file.size > settings.maxSizeMb * 1024 * 1024)
    return {
      key: 'upload.tooLarge',
      params: { name: file.name, size: settings.maxSizeMb },
    };
  return null;
};

/**
 * The server only accepts a file whose declared type matches its extension.
 * Some browsers leave the type empty for formats the system does not know
 * (often Office documents), so always send the type that belongs to the
 * extension. The server decides from the content anyway.
 */
export const toUploadFormData = (file: File) => {
  const type = FILE_UPLOAD_TYPES[extensionOf(file.name)]?.mime ?? file.type;
  const body = new FormData();
  body.append('file', new File([file], file.name, { type }));
  return body;
};

/** A file in a form field: uploaded (has an id) or still on its way. */
export type FileFieldItem =
  | (UploadedFileAnswer & { uploading?: false })
  | { key: string; name: string; size: number; uploading: true };

export const isUploading = (value: unknown) =>
  Array.isArray(value) &&
  value.some((item: FileFieldItem | null) => item?.uploading === true);

/** The ids to submit as the answer of a file upload element. */
export const uploadedFileIds = (value: unknown): string[] =>
  Array.isArray(value)
    ? value.flatMap((item: FileFieldItem | null) =>
        item && !item.uploading && typeof item.id === 'string' ? [item.id] : [],
      )
    : [];

export const isUploadedFile = (value: unknown): value is UploadedFileAnswer =>
  typeof value === 'object' &&
  value !== null &&
  typeof (value as UploadedFileAnswer).id === 'string' &&
  typeof (value as UploadedFileAnswer).name === 'string';

/** Saves a downloaded file without ever opening it in the browser. */
export const saveBlob = (data: BlobPart, filename: string) => {
  // A generic type: even if the link were opened, nothing would be rendered.
  const url = URL.createObjectURL(
    new Blob([data], { type: 'application/octet-stream' }),
  );
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
};
