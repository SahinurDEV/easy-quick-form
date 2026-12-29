import {
  FILE_UPLOAD_TYPES,
  type FileUploadExtension,
} from '@form-builder/validation';

const filler = (size: number) => Buffer.alloc(Math.max(0, size), 0x20);

/** A minimal ZIP archive with uncompressed entries (enough for the sniffer). */
export const zip = (files: [name: string, content: string][]) => {
  const locals: Buffer[] = [];
  const centrals: Buffer[] = [];
  let offset = 0;

  for (const [name, content] of files) {
    const nameBytes = Buffer.from(name, 'utf8');
    const data = Buffer.from(content, 'utf8');

    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt32LE(data.length, 18);
    local.writeUInt32LE(data.length, 22);
    local.writeUInt16LE(nameBytes.length, 26);

    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt32LE(data.length, 20);
    central.writeUInt32LE(data.length, 24);
    central.writeUInt16LE(nameBytes.length, 28);
    central.writeUInt32LE(offset, 42);

    locals.push(local, nameBytes, data);
    centrals.push(central, nameBytes);
    offset += local.length + nameBytes.length + data.length;
  }

  const centralDir = Buffer.concat(centrals);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(files.length, 8);
  end.writeUInt16LE(files.length, 10);
  end.writeUInt32LE(centralDir.length, 12);
  end.writeUInt32LE(offset, 16);

  return Buffer.concat([...locals, centralDir, end]);
};

const ooxml = (mainPart: string, extra: [string, string][] = []) =>
  zip([
    ['[Content_Types].xml', '<Types/>'],
    ['_rels/.rels', '<Relationships/>'],
    [mainPart, '<document/>'],
    ...extra,
  ]);

/** Valid-looking content for every allowed type. */
export const content: Record<FileUploadExtension, (size?: number) => Buffer> = {
  jpg: (size = 64) =>
    Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), filler(size - 4)]),
  jpeg: (size = 64) => content.jpg(size),
  png: (size = 64) =>
    Buffer.concat([
      Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
      filler(size - 8),
    ]),
  gif: (size = 64) => Buffer.concat([Buffer.from('GIF89a'), filler(size - 6)]),
  webp: (size = 64) =>
    Buffer.concat([
      Buffer.from('RIFF'),
      Buffer.from([0x20, 0, 0, 0]),
      Buffer.from('WEBPVP8 '),
      filler(size - 16),
    ]),
  pdf: (size = 64) =>
    Buffer.concat([Buffer.from('%PDF-1.7\n'), filler(size - 9)]),
  docx: () => ooxml('word/document.xml'),
  xlsx: () => ooxml('xl/workbook.xml'),
  pptx: () => ooxml('ppt/presentation.xml'),
  odt: () =>
    zip([
      ['mimetype', FILE_UPLOAD_TYPES.odt.mime],
      ['content.xml', '<office:document-content/>'],
    ]),
};

export const macroDocx = () =>
  ooxml('word/document.xml', [['word/vbaProject.bin', 'macro']]);

export const mime = (extension: FileUploadExtension): string =>
  FILE_UPLOAD_TYPES[extension].mime;

export const HTML = Buffer.from(
  '<!doctype html><html><body><script>alert(document.domain)</script></body></html>',
);
export const SVG = Buffer.from(
  '<?xml version="1.0"?><svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"/>',
);
export const JS = Buffer.from('alert(document.cookie);');
/** DOS/PE header of a Windows executable. */
export const EXE = Buffer.concat([
  Buffer.from([0x4d, 0x5a, 0x90, 0x00, 0x03, 0x00, 0x00, 0x00]),
  filler(120),
]);
/** ELF header of a Linux executable. */
export const ELF = Buffer.concat([
  Buffer.from([0x7f, 0x45, 0x4c, 0x46, 0x02, 0x01, 0x01, 0x00]),
  filler(120),
]);
