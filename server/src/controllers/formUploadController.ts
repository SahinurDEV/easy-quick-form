import fs from 'fs';
import type { NextFunction, Request, RequestHandler, Response } from 'express';
import { isValidObjectId } from 'mongoose';
import multer, { MulterError } from 'multer';
import {
  FILE_UPLOAD_KINDS,
  FILE_UPLOAD_MAX_FILES,
  FILE_UPLOAD_TYPES,
  type FileUploadExtension,
} from '@form-builder/validation';
import catchAsyncError from '../utils/catchAsyncError';
import AppError from '../utils/appError';
import Form from '../models/formModel';
import FormUpload from '../models/formUploadModel';
import User from '../models/userModel';
import { env } from '../utils/env';
import { closedError, getClosedReason } from '../utils/formAvailability';
import { inspectUpload, sanitizeFileName } from '../utils/fileSniff';
import {
  effectiveUploadSettings,
  isFileUploadElement,
  maxFileSizeMb,
} from '../utils/fileUploadElements';
import {
  isUploadId,
  newUploadId,
  removeUploadFile,
  totalUploadBytes,
  uploadPath,
  writeUploadFile,
} from '../utils/uploadStorage';

type UploadSettings = ReturnType<typeof effectiveUploadSettings>;

interface UploadTarget {
  formId: string;
  elementId: string;
  settings: UploadSettings;
}

const isObjectId = (value: unknown): value is string =>
  typeof value === 'string' && /^[a-f0-9]{24}$/i.test(value);

/** What the builder needs to know about this server's limits. Public. */
export const getUploadConfig = (_req: Request, res: Response) => {
  res.status(200).json({
    status: 'success',
    data: {
      maxFileSizeMb: maxFileSizeMb(),
      maxFiles: FILE_UPLOAD_MAX_FILES,
      kinds: FILE_UPLOAD_KINDS,
    },
  });
};

/**
 * Step 1 of a public upload, before a single byte of the body is read: the
 * target must be a file-upload element of an existing form that still takes
 * responses and whose owner still has an account.
 */
export const resolveUploadTarget = catchAsyncError(
  async (req: Request, res: Response, next: NextFunction) => {
    const { id, elementId } = req.params;
    if (!isObjectId(id) || !isValidObjectId(id))
      return next(new AppError('No form found with that ID', 404));

    const form = await Form.findById(id).select(
      'elements isActive user submission responseSlots',
    );
    if (!form || !(await User.exists({ _id: form.user })))
      return next(new AppError('No form found with that ID', 404));
    // A form that is switched off, past its closing time or full takes no
    // files either: they could never be submitted.
    if ((await getClosedReason(form)) !== null) return next(closedError(form));

    const element = form.elements.find(
      el => isFileUploadElement(el) && el.id === elementId,
    );
    if (!element)
      return next(
        new AppError('This form has no such file upload question', 404),
      );

    const settings = effectiveUploadSettings(element);
    const limitBytes = Number(env.UPLOAD_TOTAL_LIMIT_MB) * 1024 * 1024;
    if ((await totalUploadBytes()) + settings.maxBytes > limitBytes)
      return next(
        new AppError(
          'File uploads are temporarily unavailable. Please try again later.',
          507,
          undefined,
          'UPLOADS_UNAVAILABLE',
        ),
      );

    res.locals.uploadTarget = {
      formId: id,
      elementId: element.id,
      settings,
    } satisfies UploadTarget;
    next();
  },
);

const multerMessage = (err: MulterError, settings: UploadSettings) => {
  switch (err.code) {
    case 'LIMIT_FILE_SIZE':
      return new AppError(
        `The file is too large. The limit is ${settings.maxSizeMb} MB.`,
        413,
        undefined,
        'UPLOAD_TOO_LARGE',
      );
    case 'LIMIT_FILE_COUNT':
    case 'LIMIT_UNEXPECTED_FILE':
    case 'LIMIT_PART_COUNT':
    case 'LIMIT_FIELD_COUNT':
      return new AppError(
        'Send exactly one file per request, in the "file" field',
        400,
      );
    default:
      return new AppError('The upload could not be read', 400);
  }
};

/**
 * Step 2: read at most one file into memory. The limits come from the element
 * and the server, never from the client; multer aborts as soon as one is hit.
 */
export const receiveUpload: RequestHandler = (req, res, next) => {
  const { settings } = res.locals.uploadTarget as UploadTarget;

  multer({
    storage: multer.memoryStorage(),
    limits: {
      fileSize: settings.maxBytes,
      files: 1,
      fields: 0,
      parts: 1,
      fieldNameSize: 100,
      headerPairs: 20,
    },
    // Browsers send non-ASCII file names as UTF-8.
    defParamCharset: 'utf8',
  }).single('file')(req, res, err => {
    if (!err) return next();
    if (err instanceof MulterError) return next(multerMessage(err, settings));
    if (err instanceof AppError) return next(err);
    next(new AppError('The upload could not be read', 400));
  });
};

/** Step 3: check the content and store the file under a random name. */
export const storeUpload = catchAsyncError(
  async (req: Request, res: Response, next: NextFunction) => {
    const { formId, elementId, settings } = res.locals
      .uploadTarget as UploadTarget;
    if (!req.file) return next(new AppError('Please attach a file', 400));

    const { name, mimeType, size } = inspectUpload(
      {
        originalName: req.file.originalname,
        declaredMimeType: req.file.mimetype,
        buffer: req.file.buffer,
      },
      settings.kinds,
    );

    // Record first, then write: if the write fails the record is removed, and
    // a crash in between leaves a record that the orphan sweep cleans up.
    const id = newUploadId();
    await FormUpload.create({
      _id: id,
      form: formId,
      elementId,
      originalName: name,
      mimeType,
      size,
    });
    try {
      await writeUploadFile(id, req.file.buffer);
    } catch (err) {
      await FormUpload.deleteOne({ _id: id });
      await removeUploadFile(id);
      throw err;
    }

    res.status(201).json({
      status: 'success',
      data: { file: { id, name, size, type: mimeType } },
    });
  },
);

/**
 * Sends a file of a response to the owner of the form. Always a download:
 * never rendered inline, never with a type the browser may guess.
 */
export const downloadResponseFile = catchAsyncError(
  async (req: Request, res: Response, next: NextFunction) => {
    const { id, responseId, fileId } = req.params;
    const notFound = () =>
      next(new AppError('No file found with that ID', 404));
    if (!isObjectId(id) || !isObjectId(responseId) || !isUploadId(fileId))
      return notFound();

    const form = await Form.exists({ _id: id, user: req.userId });
    if (!form) return notFound();

    const upload = await FormUpload.findOne({
      _id: fileId,
      form: id,
      response: responseId,
    }).lean();
    if (!upload) return notFound();

    const filePath = uploadPath(upload._id);
    const stat = await fs.promises.stat(filePath).catch(() => null);
    if (!stat?.isFile()) return notFound();

    // The stored values were checked on upload; derive them again anyway so
    // nothing but an allow-listed type and a clean name can reach a header.
    const { name, extension } = sanitizeFileName(upload.originalName);
    const type = Object.prototype.hasOwnProperty.call(
      FILE_UPLOAD_TYPES,
      extension,
    )
      ? FILE_UPLOAD_TYPES[extension as FileUploadExtension].mime
      : 'application/octet-stream';

    res.attachment(name);
    res.set({
      'Content-Type': type,
      'Content-Length': String(stat.size),
      'X-Content-Type-Options': 'nosniff',
      'Content-Security-Policy': "default-src 'none'; sandbox",
      'Cache-Control': 'private, no-store',
    });

    const stream = fs.createReadStream(filePath);
    stream.on('error', () => {
      if (res.headersSent) res.destroy();
      else notFound();
    });
    stream.pipe(res);
  },
);
