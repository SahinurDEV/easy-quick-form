import path from 'path';
import {
  FILE_UPLOAD_TYPES,
  type FileUploadExtension,
  type FileUploadKind,
} from '@form-builder/validation';
import AppError from './appError';

/**
 * Content checks for files uploaded through public forms. The client's file
 * name and MIME type are attacker-controlled, so a file is only accepted when
 * its extension, its declared type AND its actual bytes all agree on one entry
 * of the allow-list.
 */

const startsWith = (buffer: Buffer, bytes: number[], offset = 0) =>
  buffer.length >= offset + bytes.length &&
  bytes.every((byte, i) => buffer[offset + i] === byte);

const ascii = (text: string) => [...Buffer.from(text, 'latin1')];

const ZIP_LOCAL_HEADER = [0x50, 0x4b, 0x03, 0x04];
const ZIP_CENTRAL_HEADER = 0x02014b50;
const ZIP_END_OF_CENTRAL_DIR = 0x06054b50;
const MAX_ZIP_ENTRIES = 5000;

/** Entry names from the central directory of a ZIP file, or null if malformed. */
const zipEntryNames = (buffer: Buffer): string[] | null => {
  if (!startsWith(buffer, ZIP_LOCAL_HEADER)) return null;

  // The end-of-central-directory record is at the end, before an optional
  // comment of at most 65535 bytes.
  const searchFrom = Math.max(0, buffer.length - 22 - 0xffff);
  let end = -1;
  for (let i = buffer.length - 22; i >= searchFrom; i--) {
    if (buffer.readUInt32LE(i) === ZIP_END_OF_CENTRAL_DIR) {
      end = i;
      break;
    }
  }
  if (end < 0) return null;

  const entryCount = buffer.readUInt16LE(end + 10);
  let offset = buffer.readUInt32LE(end + 16);
  if (entryCount === 0 || entryCount > MAX_ZIP_ENTRIES) return null;

  const names: string[] = [];
  for (let i = 0; i < entryCount; i++) {
    if (
      offset + 46 > buffer.length ||
      buffer.readUInt32LE(offset) !== ZIP_CENTRAL_HEADER
    )
      return null;
    const nameLength = buffer.readUInt16LE(offset + 28);
    const extraLength = buffer.readUInt16LE(offset + 30);
    const commentLength = buffer.readUInt16LE(offset + 32);
    const nameEnd = offset + 46 + nameLength;
    if (nameEnd > buffer.length) return null;
    names.push(buffer.toString('utf8', offset + 46, nameEnd));
    offset = nameEnd + extraLength + commentLength;
  }
  return names;
};

const OOXML_MAIN_PART: Record<string, FileUploadExtension> = {
  'word/document.xml': 'docx',
  'xl/workbook.xml': 'xlsx',
  'ppt/presentation.xml': 'pptx',
};

const ODT_MIME = FILE_UPLOAD_TYPES.odt.mime;

/** Which allow-listed ZIP-based document this is, if any. */
const sniffZipDocument = (buffer: Buffer): FileUploadExtension | null => {
  const names = zipEntryNames(buffer);
  if (!names) return null;

  // OpenDocument: the first entry is an uncompressed file called "mimetype".
  if (
    startsWith(buffer, ascii('mimetype'), 30) &&
    buffer.readUInt16LE(8) === 0 &&
    buffer.readUInt16LE(26) === 8
  ) {
    const contentStart = 38 + buffer.readUInt16LE(28);
    // The next entry must follow directly, so "...text-template" and other
    // longer types do not pass as a text document.
    return startsWith(buffer, ascii(ODT_MIME), contentStart) &&
      startsWith(buffer, [0x50, 0x4b], contentStart + ODT_MIME.length)
      ? 'odt'
      : null;
  }

  // Office Open XML. Macro-enabled documents carry a vbaProject.bin part and
  // are refused, whatever they are named.
  if (!names.includes('[Content_Types].xml')) return null;
  if (names.some(name => /(^|\/)vbaProject\.bin$/i.test(name))) return null;
  const kinds = Object.keys(OOXML_MAIN_PART).filter(part =>
    names.includes(part),
  );
  return kinds.length === 1 ? OOXML_MAIN_PART[kinds[0]] : null;
};

/**
 * Detects the type of a file from its bytes alone. Returns the MIME type of
 * the matching allow-list entry, or null for anything else (HTML, SVG,
 * scripts, executables, plain ZIP archives, ...).
 */
export const sniffMimeType = (buffer: Buffer): string | null => {
  if (startsWith(buffer, [0xff, 0xd8, 0xff])) return FILE_UPLOAD_TYPES.jpg.mime;
  if (startsWith(buffer, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))
    return FILE_UPLOAD_TYPES.png.mime;
  if (
    startsWith(buffer, ascii('GIF87a')) ||
    startsWith(buffer, ascii('GIF89a'))
  )
    return FILE_UPLOAD_TYPES.gif.mime;
  if (
    startsWith(buffer, ascii('RIFF')) &&
    startsWith(buffer, ascii('WEBPVP8'), 8)
  )
    return FILE_UPLOAD_TYPES.webp.mime;
  if (startsWith(buffer, ascii('%PDF-'))) return FILE_UPLOAD_TYPES.pdf.mime;

  const zipDocument = sniffZipDocument(buffer);
  return zipDocument ? FILE_UPLOAD_TYPES[zipDocument].mime : null;
};

const MAX_NAME_LENGTH = 100;

/**
 * Reduces a client file name to something safe to store and to show: no path,
 * no control or text-direction characters, no characters that are special in
 * file systems, shells or HTML attributes, bounded length. The result is
 * metadata only; files are stored under a random name.
 */
export const sanitizeFileName = (
  rawName: unknown,
): { name: string; extension: string } => {
  const base =
    (typeof rawName === 'string' ? rawName : '').split(/[\\/]/).pop() ?? '';
  const clean = base
    .normalize('NFC')
    // Control characters, plus the invisible direction marks and overrides
    // that can make "cv\u202Efdp.exe" look like a PDF.
    .replace(
      /[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u202a-\u202e\u2066-\u2069\ufeff]/g,
      '',
    )
    .replace(/[<>:"'`|?*&;$%]/g, '_')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^\.+/, '');

  const parsed = path.posix.parse(clean);
  const extension = parsed.ext.slice(1).toLowerCase();
  const stem =
    parsed.name.slice(0, MAX_NAME_LENGTH).replace(/[. ]+$/, '') || 'file';
  return { name: extension ? `${stem}.${extension}` : stem, extension };
};

interface UploadCandidate {
  originalName: unknown;
  declaredMimeType: unknown;
  buffer: Buffer;
}

const notAllowed = (message: string) =>
  new AppError(message, 415, undefined, 'UPLOAD_TYPE_NOT_ALLOWED');

/**
 * Validates an uploaded file against the kinds an element allows. Throws an
 * AppError when the file is refused; otherwise returns what to store.
 */
export const inspectUpload = (
  { originalName, declaredMimeType, buffer }: UploadCandidate,
  allowedKinds: readonly FileUploadKind[],
) => {
  const { name, extension } = sanitizeFileName(originalName);

  const type = Object.prototype.hasOwnProperty.call(
    FILE_UPLOAD_TYPES,
    extension,
  )
    ? FILE_UPLOAD_TYPES[extension as FileUploadExtension]
    : undefined;
  if (!type || !allowedKinds.includes(type.kind))
    throw notAllowed('This type of file is not allowed here');

  if (declaredMimeType !== type.mime)
    throw notAllowed('The file type does not match its extension');

  if (buffer.length === 0)
    throw new AppError('The file is empty', 400, undefined, 'UPLOAD_EMPTY');

  if (sniffMimeType(buffer) !== type.mime)
    throw notAllowed('The file content does not match its type');

  return { name, mimeType: type.mime as string, size: buffer.length };
};
