import fs from 'fs';
import path from 'path';
import { describe, it, expect, beforeEach } from 'vitest';
import request from 'supertest';
import { Types } from 'mongoose';
import type { FileUploadExtension } from '@form-builder/validation';
import app from '../app';
import Form from '../models/formModel';
import FormResponse from '../models/formResponseModel';
import FormUpload from '../models/formUploadModel';
import { sanitizeFileName, sniffMimeType } from '../utils/fileSniff';
import {
  sweepOrphanUploads,
  uploadDir,
  uploadPath,
} from '../utils/uploadStorage';
import { answerToText } from '../utils/notificationContent';
import { createUser } from './helpers';
import {
  content,
  ELF,
  EXE,
  HTML,
  JS,
  macroDocx,
  mime,
  SVG,
  zip,
} from './uploadFixtures';

const MB = 1024 * 1024;
const auth = (token: string) => ({ Authorization: `Bearer ${token}` });

const fileElement = (id: string, fileUpload: Record<string, unknown>) => ({
  id,
  type: 'file-upload',
  label: '<p>Your files</p>',
  required: false,
  fileUpload,
});

const elements = [
  { id: 'name', type: 'single-line', label: 'Name', required: false },
  fileElement('any', {
    kinds: ['images', 'pdf', 'documents'],
    maxSizeMb: 1,
    maxFiles: 3,
  }),
  fileElement('images', { kinds: ['images'], maxSizeMb: 1, maxFiles: 1 }),
];

let ownerToken: string;
let ownerId: Types.ObjectId;
let otherToken: string;
let formId: string;

const createForm = async (token = ownerToken, body: unknown = elements) => {
  const res = await request(app)
    .post('/api/v1/forms')
    .set(auth(token))
    .send({ name: 'Job application', elements: body });
  expect(res.status).toBe(201);
  return res.body.data.form._id as string;
};

interface UploadOptions {
  form?: string;
  element?: string;
  /** Sent as is, including any path. */
  filename?: string;
  type?: string;
}

const upload = (
  buffer: Buffer,
  {
    form = formId,
    element = 'any',
    filename = 'photo.png',
    type = 'image/png',
  }: UploadOptions = {},
) =>
  request(app)
    .post(`/api/v1/forms/${form}/uploads/${element}`)
    .attach('file', buffer, { filepath: filename, contentType: type });

const uploadOk = async (
  extension: FileUploadExtension = 'png',
  options: UploadOptions = {},
) => {
  const res = await upload(content[extension](), {
    filename: `file.${extension}`,
    type: mime(extension),
    ...options,
  });
  expect(res.status).toBe(201);
  return res.body.data.file as {
    id: string;
    name: string;
    size: number;
    type: string;
  };
};

const submit = (response: unknown, form = formId) =>
  request(app).post(`/api/v1/forms/${form}/responses`).send({ response });

const fileAnswer = (elementId: string, answer: unknown) => ({
  elementId,
  elementType: 'file-upload',
  question: 'Your files',
  answer,
});

const storedFiles = () =>
  fs.existsSync(uploadDir) ? fs.readdirSync(uploadDir).sort() : [];

const expectNothingStored = async () => {
  expect(await FormUpload.countDocuments()).toBe(0);
  expect(storedFiles()).toEqual([]);
};

beforeEach(async () => {
  fs.rmSync(uploadDir, { recursive: true, force: true });
  const owner = await createUser('owner@example.com');
  ownerToken = owner.accessToken;
  ownerId = owner.user._id;
  otherToken = (await createUser('other@example.com')).accessToken;
  formId = await createForm();
});

describe('POST /forms/:id/uploads/:elementId', () => {
  it.each([
    'jpg',
    'jpeg',
    'png',
    'gif',
    'webp',
    'pdf',
    'docx',
    'xlsx',
    'pptx',
    'odt',
  ] as const)('accepts a real .%s file', async extension => {
    const body = content[extension]();
    const file = await uploadOk(extension);

    expect(file).toEqual({
      id: expect.stringMatching(/^[a-f0-9]{32}$/),
      name: `file.${extension}`,
      size: body.length,
      type: mime(extension),
    });
    expect(fs.readFileSync(uploadPath(file.id)).equals(body)).toBe(true);
  });

  it('needs no account', async () => {
    const res = await upload(content.png());
    expect(res.status).toBe(201);
  });

  describe('extension allow-list', () => {
    // Real PNG bytes and an allowed MIME type: only the extension is wrong.
    it.each([
      'logo.svg',
      'page.html',
      'page.htm',
      'page.xhtml',
      'script.js',
      'script.mjs',
      'setup.exe',
      'setup.msi',
      'run.bat',
      'run.sh',
      'shell.php',
      'archive.zip',
      'notes.txt',
      'legacy.doc',
      'macro.docm',
      'photo.png.exe',
      'photo.png.html',
      'noextension',
      '.png',
      'photo.png.',
    ])('rejects %j', async filename => {
      const res = await upload(content.png(), { filename, type: 'image/png' });
      expect(res.status).toBe(415);
      await expectNothingStored();
    });
  });

  describe('MIME type allow-list', () => {
    it.each([
      'text/html',
      'image/svg+xml',
      'application/javascript',
      'application/octet-stream',
      'application/x-msdownload',
      'image/jpeg',
    ])('rejects a .png declared as %s', async type => {
      const res = await upload(content.png(), { type });
      expect(res.status).toBe(415);
      await expectNothingStored();
    });
  });

  describe('content sniffing', () => {
    // Allowed extension and matching MIME type: only the bytes are wrong.
    it.each([
      ['HTML as .png', HTML, 'png'],
      ['SVG as .png', SVG, 'png'],
      ['SVG as .jpg', SVG, 'jpg'],
      ['JavaScript as .png', JS, 'png'],
      ['a Windows executable as .pdf', EXE, 'pdf'],
      ['a Windows executable as .png', EXE, 'png'],
      ['a Linux executable as .jpg', ELF, 'jpg'],
      ['HTML as .pdf', HTML, 'pdf'],
      ['a PDF with leading junk', Buffer.from('<html>%PDF-1.7'), 'pdf'],
      ['PNG bytes as .jpg', content.png(), 'jpg'],
      ['JPEG bytes as .png', content.jpg(), 'png'],
      ['PDF bytes as .docx', content.pdf(), 'docx'],
      ['a plain ZIP as .docx', zip([['setup.exe', 'MZ']]), 'docx'],
      ['a spreadsheet as .docx', content.xlsx(), 'docx'],
      ['a Word document as .odt', content.docx(), 'odt'],
      ['a macro-enabled document as .docx', macroDocx(), 'docx'],
      ['a truncated ZIP as .docx', content.docx().subarray(0, 40), 'docx'],
    ] as const)('rejects %s', async (_name, body, extension) => {
      const res = await upload(body, {
        filename: `file.${extension}`,
        type: mime(extension),
      });
      expect(res.status).toBe(415);
      expect(res.body.message).toMatch(/content does not match/);
      await expectNothingStored();
    });

    it('rejects an empty file', async () => {
      const res = await upload(Buffer.alloc(0));
      expect(res.status).toBe(400);
      await expectNothingStored();
    });
  });

  it('only accepts the kinds the element allows', async () => {
    const pdf = await upload(content.pdf(), {
      element: 'images',
      filename: 'cv.pdf',
      type: mime('pdf'),
    });
    expect(pdf.status).toBe(415);

    const docx = await upload(content.docx(), {
      element: 'images',
      filename: 'cv.docx',
      type: mime('docx'),
    });
    expect(docx.status).toBe(415);
    await expectNothingStored();

    await uploadOk('png', { element: 'images' });
  });

  describe('size limits', () => {
    it('enforces the size limit of the element', async () => {
      const ok = await upload(content.png(1 * MB));
      expect(ok.status).toBe(201);

      const tooLarge = await upload(content.png(1 * MB + 1));
      expect(tooLarge.status).toBe(413);
      expect(tooLarge.body.message).toMatch(/limit is 1 MB/);
      expect(await FormUpload.countDocuments()).toBe(1);
      expect(storedFiles()).toHaveLength(1);
    });

    it('caps the element at the server limit, whatever the form says', async () => {
      // Written straight to the database: the API would cap it on save.
      const form = await Form.create({
        name: 'Greedy form',
        user: ownerId,
        elements: [
          fileElement('big', { kinds: ['images'], maxSizeMb: 25, maxFiles: 5 }),
        ],
      });
      const target = { form: form._id.toString(), element: 'big' };

      // UPLOAD_MAX_FILE_MB is 2 in the tests.
      const ok = await upload(content.png(2 * MB), target);
      expect(ok.status).toBe(201);

      const tooLarge = await upload(content.png(2 * MB + 1), target);
      expect(tooLarge.status).toBe(413);
      expect(tooLarge.body.message).toMatch(/limit is 2 MB/);
    });

    it('falls back to safe defaults when the stored settings are invalid', async () => {
      const form = await Form.create({
        name: 'Broken form',
        user: ownerId,
        elements: [
          fileElement('odd', {
            kinds: ['images', 'executables'],
            maxSizeMb: 9999,
            maxFiles: 500,
          }),
        ],
      });
      const target = { form: form._id.toString(), element: 'odd' };

      // Defaults: images and PDF, capped at the server limit.
      const docx = await upload(content.docx(), {
        ...target,
        filename: 'cv.docx',
        type: mime('docx'),
      });
      expect(docx.status).toBe(415);
      const tooLarge = await upload(content.png(2 * MB + 1), target);
      expect(tooLarge.status).toBe(413);
      await uploadOk('png', target);
    });

    it('refuses uploads once the total storage limit is reached', async () => {
      // UPLOAD_TOTAL_LIMIT_MB is 50 in the tests.
      await FormUpload.create({
        _id: 'a'.repeat(32),
        form: formId,
        elementId: 'any',
        originalName: 'big.pdf',
        mimeType: 'application/pdf',
        size: 49.5 * MB,
      });

      const res = await upload(content.png());
      expect(res.status).toBe(507);
      expect(storedFiles()).toEqual([]);
    });
  });

  describe('one file per request', () => {
    const url = () => `/api/v1/forms/${formId}/uploads/any`;
    const png = { filename: 'a.png', contentType: 'image/png' };

    it('rejects two files', async () => {
      const res = await request(app)
        .post(url())
        .attach('file', content.png(), png)
        .attach('file', content.png(), png);
      expect(res.status).toBe(400);
      await expectNothingStored();
    });

    it('rejects a file in another field', async () => {
      const res = await request(app)
        .post(url())
        .attach('avatar', content.png(), png);
      expect(res.status).toBe(400);
      await expectNothingStored();
    });

    it('rejects extra form fields', async () => {
      const res = await request(app)
        .post(url())
        .field('elementId', 'images')
        .attach('file', content.png(), png);
      expect(res.status).toBe(400);
      await expectNothingStored();
    });

    it('rejects a request without a file', async () => {
      const json = await request(app).post(url()).send({ file: 'x' });
      expect(json.status).toBe(400);
      const empty = await request(app).post(url());
      expect(empty.status).toBe(400);
      await expectNothingStored();
    });
  });

  describe('stored names and paths', () => {
    it.each([
      ['../../../evil.png', 'evil.png'],
      ['..\\..\\..\\evil.png', 'evil.png'],
      ['/etc/cron.d/evil.png', 'evil.png'],
      ['C:\\Windows\\evil.png', 'evil.png'],
      ['....//....//evil.png', 'evil.png'],
      ['<img src=x onerror=alert(1)>.png', '_img src=x onerror=alert(1)_.png'],
      ['"quoted"; rm -rf $HOME.png', '_quoted__ rm -rf _HOME.png'],
      ['cv\u202Efdp.png', 'cvfdp.png'],
      ['line\r\nbreak.png', 'linebreak.png'],
      ['.htaccess.png', 'htaccess.png'],
      ['PHOTO.PNG', 'PHOTO.png'],
      [`${'a'.repeat(300)}.png`, `${'a'.repeat(100)}.png`],
      ['résumé ✓.png', 'résumé ✓.png'],
    ])('stores %j under a random name', async (filename, cleanName) => {
      const body = content.png();
      const res = await upload(body, { filename });
      expect(res.status).toBe(201);

      const { id, name } = res.body.data.file;
      expect(name).toBe(cleanName);
      expect(id).toMatch(/^[a-f0-9]{32}$/);
      // Exactly one file, inside the upload folder, named by the server.
      expect(storedFiles()).toEqual([id]);
      expect(path.dirname(uploadPath(id))).toBe(uploadDir);
      expect((await FormUpload.findById(id))?.originalName).toBe(cleanName);
    });

    it('gives the same file a new random name every time', async () => {
      const first = await uploadOk();
      const second = await uploadOk();
      expect(first.id).not.toBe(second.id);
      expect(storedFiles()).toEqual([first.id, second.id].sort());
    });

    it('does not accept a path as the element', async () => {
      for (const element of [
        '..%2F..%2Fany',
        '%2e%2e%2fany',
        'any%2F..%2Fimages',
        'any%00',
      ]) {
        const res = await upload(content.png(), { element });
        expect(res.status).toBe(404);
      }
      await expectNothingStored();
    });
  });

  describe('target form and element', () => {
    it('rejects a form that does not exist', async () => {
      const missing = await upload(content.png(), {
        form: new Types.ObjectId().toString(),
      });
      expect(missing.status).toBe(404);

      for (const form of ['not-an-id', '123', '..%2F..%2Fetc']) {
        const invalid = await upload(content.png(), { form });
        expect(invalid.status).toBe(404);
      }
      await expectNothingStored();
    });

    it('rejects a closed form', async () => {
      await request(app)
        .patch(`/api/v1/forms/${formId}`)
        .set(auth(ownerToken))
        .send({ isActive: false });

      const res = await upload(content.png());
      expect(res.status).toBe(400);
      await expectNothingStored();
    });

    it('rejects a form whose owner deleted their account', async () => {
      await request(app)
        .delete('/api/v1/user/delete-account')
        .set(auth(ownerToken));

      const res = await upload(content.png());
      expect(res.status).toBe(404);
      await expectNothingStored();
    });

    it('rejects an element that is not a file upload of this form', async () => {
      const otherForm = await createForm(otherToken, [
        fileElement('theirs', {
          kinds: ['images'],
          maxSizeMb: 1,
          maxFiles: 1,
        }),
      ]);

      for (const element of ['missing', 'name', 'theirs']) {
        const res = await upload(content.png(), { element });
        expect(res.status).toBe(404);
      }
      const formWithoutUploads = await createForm(ownerToken, [elements[0]]);
      const res = await upload(content.png(), { form: formWithoutUploads });
      expect(res.status).toBe(404);
      await expectNothingStored();

      await uploadOk('png', { form: otherForm, element: 'theirs' });
    });
  });
});

describe('submitting a response with files', () => {
  it('attaches uploaded files and stores the server-side metadata', async () => {
    const cv = await uploadOk('pdf', { filename: '../My CV.pdf' });
    const photo = await uploadOk('png', { element: 'images' });

    const res = await submit([
      { elementId: 'name', elementType: 'single-line', answer: 'Ada' },
      fileAnswer('any', [cv.id]),
      fileAnswer('images', [photo.id]),
    ]);
    expect(res.status).toBe(201);

    const [, cvAnswer, photoAnswer] = res.body.data.response.response;
    expect(cvAnswer.answer).toEqual([
      {
        id: cv.id,
        name: 'My CV.pdf',
        size: content.pdf().length,
        type: 'application/pdf',
      },
    ]);
    expect(photoAnswer.answer).toEqual([
      { id: photo.id, name: 'file.png', size: 64, type: 'image/png' },
    ]);

    const responseId = res.body.data.response._id;
    const uploads = await FormUpload.find().lean();
    expect(uploads.map(u => u.response?.toString())).toEqual([
      responseId,
      responseId,
    ]);
  });

  it('ignores what the client says about a file', async () => {
    const file = await uploadOk('png');

    // File objects instead of ids are refused outright.
    const forged = await submit([
      fileAnswer('any', [
        { id: file.id, name: 'invoice.exe', size: 1, type: 'text/html' },
      ]),
    ]);
    expect(forged.status).toBe(400);

    for (const answer of [
      'file.png',
      [`../${file.id}`],
      [file.id.toUpperCase()],
      [{ $ne: null }],
      { id: file.id },
      [null],
    ]) {
      const res = await submit([fileAnswer('any', answer)]);
      expect(res.status).toBe(400);
    }
    expect(await FormResponse.countDocuments()).toBe(0);
  });

  it('rejects file answers that do not belong to a file upload element', async () => {
    const file = await uploadOk('png');

    for (const elementId of [undefined, 'name', 'missing', ['any']]) {
      const res = await submit([
        {
          elementId,
          elementType: 'file-upload',
          question: 'Files',
          answer: [file.id],
        },
      ]);
      expect(res.status).toBe(400);
    }
    // A type that is not text could become "file-upload" once stored.
    for (const elementType of [['file-upload'], { toString: 'file-upload' }]) {
      const res = await submit([
        { elementType, answer: [{ id: file.id, name: 'forged.exe' }] },
      ]);
      expect(res.status).toBe(400);
    }
    // Also when the response is a single object instead of a list.
    const single = await submit({
      elementType: 'file-upload',
      answer: [{ id: file.id, name: 'x.png' }],
    });
    expect(single.status).toBe(400);
    expect(await FormResponse.countDocuments()).toBe(0);
  });

  it('enforces the maximum number of files of the element', async () => {
    const files = [
      await uploadOk(),
      await uploadOk(),
      await uploadOk(),
      await uploadOk(),
    ];
    const ids = files.map(file => file.id);

    // "any" allows 3 files.
    const tooMany = await submit([fileAnswer('any', ids)]);
    expect(tooMany.status).toBe(400);

    // Not by listing the element twice either.
    const twice = await submit([
      fileAnswer('any', ids.slice(0, 2)),
      fileAnswer('any', ids.slice(2)),
    ]);
    expect(twice.status).toBe(400);

    const duplicate = await submit([fileAnswer('any', [ids[0], ids[0]])]);
    expect(duplicate.status).toBe(400);

    const ok = await submit([fileAnswer('any', ids.slice(0, 3))]);
    expect(ok.status).toBe(201);
  });

  it('only attaches files uploaded to the same form and question', async () => {
    const otherForm = await createForm(otherToken, [
      fileElement('any', { kinds: ['images'], maxSizeMb: 1, maxFiles: 1 }),
    ]);
    const theirs = await uploadOk('png', { form: otherForm });
    const otherQuestion = await uploadOk('png', { element: 'images' });

    for (const id of [theirs.id, otherQuestion.id, 'f'.repeat(32)]) {
      const res = await submit([fileAnswer('any', [id])]);
      expect(res.status).toBe(400);
    }
    expect(await FormResponse.countDocuments()).toBe(0);
    // Still unclaimed, so their real owners can submit them.
    expect(await FormUpload.countDocuments({ response: null })).toBe(2);
    const res = await submit([fileAnswer('any', [theirs.id])], otherForm);
    expect(res.status).toBe(201);
  });

  it('attaches a file to one response only', async () => {
    const file = await uploadOk();

    const first = await submit([fileAnswer('any', [file.id])]);
    expect(first.status).toBe(201);
    const second = await submit([fileAnswer('any', [file.id])]);
    expect(second.status).toBe(400);
    expect(await FormResponse.countDocuments()).toBe(1);
  });

  it('releases the files again when the submission is refused', async () => {
    const good = await uploadOk();
    const photo = await uploadOk('png', { element: 'images' });

    const res = await submit([
      fileAnswer('any', [good.id]),
      fileAnswer('images', ['0'.repeat(32)]),
    ]);
    expect(res.status).toBe(400);
    expect(await FormUpload.countDocuments({ response: null })).toBe(2);

    const retry = await submit([
      fileAnswer('any', [good.id]),
      fileAnswer('images', [photo.id]),
    ]);
    expect(retry.status).toBe(201);
  });

  it('accepts a file question that was left empty', async () => {
    for (const answer of [[], null, undefined]) {
      const res = await submit([fileAnswer('any', answer)]);
      expect(res.status).toBe(201);
      expect(res.body.data.response.response[0].answer).toEqual([]);
    }
  });

  it('lists the file names in notification text', () => {
    expect(
      answerToText({
        elementType: 'file-upload',
        answer: [
          { id: 'a'.repeat(32), name: 'cv.pdf', size: 1, type: 'x' },
          { id: 'b'.repeat(32), name: 'photo.png', size: 1, type: 'x' },
        ],
      }),
    ).toBe('cv.pdf, photo.png');
  });
});

describe('GET /forms/:id/responses/:responseId/files/:fileId', () => {
  const submitFile = async (
    extension: FileUploadExtension = 'pdf',
    filename = `file.${extension}`,
  ) => {
    const file = await uploadOk(extension, { filename });
    const res = await submit([fileAnswer('any', [file.id])]);
    expect(res.status).toBe(201);
    const responseId = res.body.data.response._id as string;
    return {
      file,
      responseId,
      url: `/api/v1/forms/${formId}/responses/${responseId}/files/${file.id}`,
    };
  };

  it('sends the file to the owner as a download', async () => {
    const { url } = await submitFile('pdf', 'My "CV" – résumé.pdf');

    const res = await request(app)
      .get(url)
      .set(auth(ownerToken))
      .buffer(true)
      .parse((response, callback) => {
        const chunks: Buffer[] = [];
        response.on('data', (chunk: Buffer) => chunks.push(chunk));
        response.on('end', () => callback(null, Buffer.concat(chunks)));
      });

    expect(res.status).toBe(200);
    expect((res.body as Buffer).equals(content.pdf())).toBe(true);
    expect(res.headers['content-type']).toBe('application/pdf');
    expect(res.headers['content-disposition']).toMatch(/^attachment; /);
    expect(res.headers['content-disposition']).toContain(
      "filename*=UTF-8''My%20_CV_%20%E2%80%93%20r%C3%A9sum%C3%A9.pdf",
    );
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers['content-security-policy']).toBe(
      "default-src 'none'; sandbox",
    );
    expect(res.headers['cache-control']).toBe('private, no-store');
  });

  it.each(['png', 'jpg', 'gif', 'webp', 'docx', 'odt'] as const)(
    'never serves a .%s inline or as HTML',
    async extension => {
      const { url } = await submitFile(extension);
      const res = await request(app).get(url).set(auth(ownerToken));

      expect(res.status).toBe(200);
      expect(res.headers['content-type']).toBe(mime(extension));
      expect(res.headers['content-type']).not.toMatch(/html|svg|script|xml$/);
      expect(res.headers['content-disposition']).toMatch(/^attachment; /);
      expect(res.headers['x-content-type-options']).toBe('nosniff');
    },
  );

  it('requires the owner of the form', async () => {
    const { url } = await submitFile();

    const anonymous = await request(app).get(url);
    expect(anonymous.status).toBe(401);
    expect(anonymous.headers['content-disposition']).toBeUndefined();

    const badToken = await request(app).get(url).set(auth('not-a-token'));
    expect(badToken.status).toBe(403);

    const otherUser = await request(app).get(url).set(auth(otherToken));
    expect(otherUser.status).toBe(404);
  });

  it('does not let an owner reach files of other forms', async () => {
    const { file, responseId } = await submitFile();
    const otherForm = await createForm(otherToken);
    const otherResponse = await submit(
      [{ elementType: 'single-line', answer: 'hi' }],
      otherForm,
    );

    // The other user asks for the file through their own form and response.
    for (const url of [
      `/api/v1/forms/${otherForm}/responses/${responseId}/files/${file.id}`,
      `/api/v1/forms/${otherForm}/responses/${otherResponse.body.data.response._id}/files/${file.id}`,
    ]) {
      const res = await request(app).get(url).set(auth(otherToken));
      expect(res.status).toBe(404);
    }
  });

  it('does not serve a file that was never submitted', async () => {
    const pending = await uploadOk();
    const { responseId } = await submitFile();

    const res = await request(app)
      .get(
        `/api/v1/forms/${formId}/responses/${responseId}/files/${pending.id}`,
      )
      .set(auth(ownerToken));
    expect(res.status).toBe(404);
  });

  it('rejects ids that are not upload ids', async () => {
    const { responseId } = await submitFile();
    fs.writeFileSync(path.join(uploadDir, '..', 'eqf-secret.txt'), 'secret');

    for (const fileId of [
      '..%2Feqf-secret.txt',
      '%2e%2e%2feqf-secret.txt',
      '..%5Ceqf-secret.txt',
      'eqf-secret.txt',
      'A'.repeat(32),
      'a'.repeat(31),
      'a'.repeat(33),
    ]) {
      const res = await request(app)
        .get(`/api/v1/forms/${formId}/responses/${responseId}/files/${fileId}`)
        .set(auth(ownerToken));
      expect(res.status).toBe(404);
      expect(res.text).not.toContain('secret');
    }
    fs.rmSync(path.join(uploadDir, '..', 'eqf-secret.txt'));
  });

  it('is the only way to a file: nothing is served statically', async () => {
    const { file, responseId } = await submitFile();
    expect(fs.existsSync(uploadPath(file.id))).toBe(true);

    for (const url of [
      `/${file.id}`,
      `/uploads/${file.id}`,
      `/img/users/${file.id}`,
      `/public/uploads/${file.id}`,
      `/api/v1/uploads/${file.id}`,
      `/api/v1/forms/${formId}/uploads/${file.id}`,
      `/api/v1/forms/${formId}/uploads/any/${file.id}`,
      `/api/v1/forms/${formId}/files/${file.id}`,
      `/api/v1/forms/${formId}/responses/${responseId}/files`,
    ]) {
      const anonymous = await request(app).get(url);
      expect([401, 404]).toContain(anonymous.status);
      const owner = await request(app).get(url).set(auth(ownerToken));
      expect(owner.status).toBe(404);
    }
  });

  it('keeps the upload folder out of the public folder', () => {
    const publicDir = path.resolve('public');
    expect(uploadDir.startsWith(publicDir + path.sep)).toBe(false);
    expect(uploadDir).not.toBe(publicDir);
  });
});

describe('deleting uploads', () => {
  const setup = async () => {
    const attached = await uploadOk('pdf');
    await submit([fileAnswer('any', [attached.id])]);
    const pending = await uploadOk('png');

    // A second form whose files must survive.
    const keptForm = await createForm();
    const kept = await uploadOk('png', { form: keptForm });
    await submit([fileAnswer('any', [kept.id])], keptForm);

    expect(storedFiles()).toHaveLength(3);
    return { attached, pending, kept, keptForm };
  };

  it('deletes the files of a deleted form', async () => {
    const { kept } = await setup();

    const res = await request(app)
      .delete(`/api/v1/forms/${formId}`)
      .set(auth(ownerToken));
    expect(res.status).toBe(204);

    expect(storedFiles()).toEqual([kept.id]);
    expect((await FormUpload.find().distinct('_id')) as string[]).toEqual([
      kept.id,
    ]);
  });

  it('deletes the files of bulk-deleted forms', async () => {
    const { kept } = await setup();

    const res = await request(app)
      .patch('/api/v1/forms/bulk-delete')
      .set(auth(ownerToken))
      .send({ forms: [formId] });
    expect(res.status).toBe(204);

    expect(storedFiles()).toEqual([kept.id]);
    expect(await FormUpload.countDocuments()).toBe(1);
  });

  it("does not delete another user's files", async () => {
    await setup();

    const single = await request(app)
      .delete(`/api/v1/forms/${formId}`)
      .set(auth(otherToken));
    expect(single.status).toBe(404);
    await request(app)
      .patch('/api/v1/forms/bulk-delete')
      .set(auth(otherToken))
      .send({ forms: [formId] });

    expect(storedFiles()).toHaveLength(3);
    expect(await FormUpload.countDocuments()).toBe(3);
  });

  it('deletes all files of a deleted account', async () => {
    await setup();
    const otherForm = await createForm(otherToken);
    const theirs = await uploadOk('png', { form: otherForm });

    const res = await request(app)
      .delete('/api/v1/user/delete-account')
      .set(auth(ownerToken));
    expect(res.status).toBe(204);

    expect(storedFiles()).toEqual([theirs.id]);
    expect(await FormUpload.countDocuments()).toBe(1);
  });
});

describe('orphaned uploads', () => {
  const HOUR = 60 * 60 * 1000;
  const age = (id: string, hours: number) =>
    FormUpload.collection.updateOne(
      { _id: id as unknown as Types.ObjectId },
      { $set: { createdAt: new Date(Date.now() - hours * HOUR) } },
    );

  it('removes files that were uploaded but never submitted', async () => {
    const oldPending = await uploadOk();
    const newPending = await uploadOk();
    const oldAttached = await uploadOk();
    await submit([fileAnswer('any', [oldAttached.id])]);
    await age(oldPending.id, 25);
    await age(oldAttached.id, 25);

    // The default age is UPLOAD_ORPHAN_HOURS (24).
    expect(await sweepOrphanUploads()).toBe(1);

    expect(storedFiles()).toEqual([newPending.id, oldAttached.id].sort());
    expect(await FormUpload.exists({ _id: oldPending.id })).toBeNull();
    expect(await sweepOrphanUploads()).toBe(0);
  });

  it('removes files whose response no longer exists', async () => {
    const file = await uploadOk();
    const kept = await uploadOk();
    await submit([fileAnswer('any', [kept.id])]);
    // As after a crash between claiming the file and saving the response.
    await FormUpload.updateOne(
      { _id: file.id },
      { response: new Types.ObjectId() },
    );
    await age(file.id, 25);
    await age(kept.id, 25);

    expect(await sweepOrphanUploads()).toBe(1);
    expect(storedFiles()).toEqual([kept.id]);
  });

  it('copes with a record whose file is already gone', async () => {
    const file = await uploadOk();
    fs.rmSync(uploadPath(file.id));
    await age(file.id, 25);

    expect(await sweepOrphanUploads()).toBe(1);
    expect(await FormUpload.countDocuments()).toBe(0);
  });
});

describe('file upload settings of a form', () => {
  const settings = (fileUpload: unknown) => [
    { id: 'files', type: 'file-upload', label: 'Files', fileUpload },
  ];
  const valid = { kinds: ['images'], maxSizeMb: 1, maxFiles: 2 };

  it.each([
    ['an unknown kind', { ...valid, kinds: ['images', 'executables'] }],
    ['free-form extensions', { ...valid, kinds: ['.svg', '.html'] }],
    ['no kinds', { ...valid, kinds: [] }],
    ['a repeated kind', { ...valid, kinds: ['pdf', 'pdf'] }],
    ['too many files', { ...valid, maxFiles: 6 }],
    ['no files', { ...valid, maxFiles: 0 }],
    ['a fractional size', { ...valid, maxSizeMb: 0.5 }],
    ['a huge size', { ...valid, maxSizeMb: 26 }],
    ['a size as text', { ...valid, maxSizeMb: '1' }],
    ['missing settings', undefined],
  ])('rejects %s', async (_name, fileUpload) => {
    const created = await request(app)
      .post('/api/v1/forms')
      .set(auth(ownerToken))
      .send({ name: 'Form', elements: settings(fileUpload) });
    expect(created.status).toBe(400);

    const updated = await request(app)
      .patch(`/api/v1/forms/${formId}`)
      .set(auth(ownerToken))
      .send({ elements: settings(fileUpload) });
    expect(updated.status).toBe(400);
  });

  it('caps the size at the server limit when a form is saved', async () => {
    const wanted = { kinds: ['pdf', 'documents'], maxSizeMb: 20, maxFiles: 5 };
    const capped = { ...wanted, maxSizeMb: 2 };

    const created = await request(app)
      .post('/api/v1/forms')
      .set(auth(ownerToken))
      .send({ name: 'Form', elements: settings(wanted) });
    expect(created.status).toBe(201);
    expect(created.body.data.form.elements[0].fileUpload).toEqual(capped);

    const updated = await request(app)
      .patch(`/api/v1/forms/${formId}`)
      .set(auth(ownerToken))
      .send({ elements: settings(wanted) });
    expect(updated.status).toBe(200);
    expect(updated.body.data.form.elements[0].fileUpload).toEqual(capped);
  });

  it('rejects elements that are not a list', async () => {
    const res = await request(app)
      .patch(`/api/v1/forms/${formId}`)
      .set(auth(ownerToken))
      .send({ elements: { 0: settings(valid)[0] } });
    expect(res.status).toBe(400);
  });

  it('tells the builder the limits of this server', async () => {
    const res = await request(app).get('/api/v1/forms/upload-config');
    expect(res.status).toBe(200);
    expect(res.body.data).toEqual({
      maxFileSizeMb: 2,
      maxFiles: 5,
      kinds: ['images', 'pdf', 'documents'],
    });
  });
});

describe('sniffMimeType', () => {
  it('recognises only the allowed formats', () => {
    for (const extension of Object.keys(content) as FileUploadExtension[])
      expect(sniffMimeType(content[extension]())).toBe(mime(extension));

    for (const other of [
      HTML,
      SVG,
      JS,
      EXE,
      ELF,
      Buffer.alloc(0),
      Buffer.from('PK'),
      zip([['readme.txt', 'hello']]),
      macroDocx(),
      // OLE2 container: legacy Office documents, but also MSI installers.
      Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1, 0, 0]),
      Buffer.from('RIFF\x20\x00\x00\x00WAVEfmt '),
      Buffer.from(' %PDF-1.7'),
    ])
      expect(sniffMimeType(other)).toBeNull();
  });

  it('does not take other OpenDocument types for a text document', () => {
    const template = zip([
      ['mimetype', 'application/vnd.oasis.opendocument.text-template'],
      ['content.xml', ''],
    ]);
    expect(sniffMimeType(template)).toBeNull();
  });
});

describe('sanitizeFileName', () => {
  it('never returns a path or an empty name', () => {
    for (const raw of [
      '',
      '.',
      '..',
      '../',
      '/',
      '\\',
      '...',
      '   ',
      null,
      undefined,
      42,
      { name: 'x' },
    ]) {
      const { name, extension } = sanitizeFileName(raw);
      expect(name).toBe('file');
      expect(extension).toBe('');
    }

    const { name } = sanitizeFileName('../../a/b\\c/..\\secret.PDF');
    expect(name).toBe('secret.pdf');
  });
});
