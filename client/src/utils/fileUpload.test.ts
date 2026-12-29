import { describe, expect, it } from 'vitest';
import {
  FILE_UPLOAD_DEFAULT_SETTINGS as SERVER_DEFAULTS,
  FILE_UPLOAD_ELEMENT_TYPE as SERVER_ELEMENT_TYPE,
  FILE_UPLOAD_KINDS as SERVER_KINDS,
  FILE_UPLOAD_MAX_FILES as SERVER_MAX_FILES,
  FILE_UPLOAD_TYPES as SERVER_TYPES,
} from '@form-builder/validation';

import {
  acceptAttribute,
  checkFile,
  describeKinds,
  FILE_UPLOAD_DEFAULT_SETTINGS,
  FILE_UPLOAD_ELEMENT_TYPE,
  FILE_UPLOAD_KINDS,
  FILE_UPLOAD_MAX_FILES,
  FILE_UPLOAD_TYPES,
  formatFileSize,
  getFileUploadSettings,
  isUploading,
  toUploadFormData,
  uploadedFileIds,
} from './fileUpload';

const MB = 1024 * 1024;

describe('upload allow-list', () => {
  it('is the same list the server enforces', () => {
    expect(FILE_UPLOAD_TYPES).toEqual(SERVER_TYPES);
    expect(FILE_UPLOAD_KINDS.map(({ kind }) => kind)).toEqual([
      ...SERVER_KINDS,
    ]);
    expect(FILE_UPLOAD_ELEMENT_TYPE).toBe(SERVER_ELEMENT_TYPE);
    expect(FILE_UPLOAD_MAX_FILES).toBe(SERVER_MAX_FILES);
    expect(FILE_UPLOAD_DEFAULT_SETTINGS).toEqual(SERVER_DEFAULTS);
  });

  it('has nothing a browser could run', () => {
    for (const extension of ['svg', 'html', 'htm', 'js', 'exe', 'zip', 'doc'])
      expect(FILE_UPLOAD_TYPES[extension]).toBeUndefined();
  });
});

describe('getFileUploadSettings', () => {
  it('returns valid settings unchanged', () => {
    const fileUpload = {
      kinds: ['pdf' as const, 'documents' as const],
      maxSizeMb: 2,
      maxFiles: 3,
    };
    expect(getFileUploadSettings({ fileUpload })).toEqual(fileUpload);
  });

  it('falls back to safe values for missing or malformed settings', () => {
    expect(getFileUploadSettings({})).toEqual(FILE_UPLOAD_DEFAULT_SETTINGS);
    expect(
      getFileUploadSettings({
        fileUpload: {
          kinds: ['executables', 'images'],
          maxSizeMb: 9999,
          maxFiles: 50,
        } as never,
      }),
    ).toEqual({ kinds: ['images'], maxSizeMb: 25, maxFiles: 5 });
    expect(
      getFileUploadSettings({
        fileUpload: { kinds: 'images', maxSizeMb: '5', maxFiles: 0 } as never,
      }),
    ).toEqual(FILE_UPLOAD_DEFAULT_SETTINGS);
  });
});

describe('checkFile', () => {
  const settings = {
    kinds: ['images' as const, 'pdf' as const],
    maxSizeMb: 2,
    maxFiles: 1,
  };

  it('accepts allowed files', () => {
    expect(checkFile({ name: 'cv.pdf', size: 2 * MB }, settings)).toBeNull();
    expect(checkFile({ name: 'PHOTO.JPG', size: 10 }, settings)).toBeNull();
  });

  it('rejects other types, kinds that are switched off, and bad sizes', () => {
    for (const name of [
      'page.html',
      'logo.svg',
      'setup.exe',
      'cv.docx',
      'photo.png.exe',
      'noextension',
      '.png',
    ])
      expect(checkFile({ name, size: 10 }, settings)?.key).toBe(
        'upload.notAllowed',
      );

    expect(checkFile({ name: 'a.png', size: 0 }, settings)).toEqual({
      key: 'upload.empty',
      params: { name: 'a.png' },
    });
    expect(checkFile({ name: 'a.png', size: 2 * MB + 1 }, settings)).toEqual({
      key: 'upload.tooLarge',
      params: { name: 'a.png', size: 2 },
    });
  });
});

describe('helpers', () => {
  it('builds the file picker filter and description from the kinds', () => {
    expect(acceptAttribute(['pdf'])).toBe('.pdf');
    expect(acceptAttribute(['images', 'pdf'])).toBe(
      '.jpg,.jpeg,.png,.gif,.webp,.pdf',
    );
    expect(describeKinds(['documents', 'pdf'])).toBe(
      'PDF, DOCX, XLSX, PPTX, ODT',
    );
  });

  it('formats sizes', () => {
    expect(formatFileSize(512)).toBe('512 B');
    expect(formatFileSize(2048)).toBe('2 KB');
    expect(formatFileSize(1.5 * MB)).toBe('1.5 MB');
  });

  it('submits only the ids of finished uploads', () => {
    const value = [
      { id: 'a'.repeat(32), name: 'a.png', size: 1, type: 'image/png' },
      { key: 'k', name: 'b.png', size: 1, uploading: true },
    ];
    expect(uploadedFileIds(value)).toEqual(['a'.repeat(32)]);
    expect(isUploading(value)).toBe(true);
    expect(isUploading(value.slice(0, 1))).toBe(false);
    expect(uploadedFileIds(null)).toEqual([]);
    expect(isUploading(null)).toBe(false);
  });

  it('sends the type that belongs to the extension', () => {
    const untyped = new File(['x'], 'cv.docx', { type: '' });
    const sent = toUploadFormData(untyped).get('file') as File;
    expect(sent.name).toBe('cv.docx');
    expect(sent.type).toBe(FILE_UPLOAD_TYPES.docx.mime);
  });
});
