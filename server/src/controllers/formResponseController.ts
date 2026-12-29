import type { NextFunction, Request, Response } from 'express';
import { Types } from 'mongoose';
import { FILE_UPLOAD_ELEMENT_TYPE } from '@form-builder/validation';
import type { UploadedFileAnswer } from '@form-builder/validation/types';
import catchAsyncError from '../utils/catchAsyncError';
import FormResponse from '../models/formResponseModel';
import FormUpload from '../models/formUploadModel';
import Form, { NOTIFICATION_FIELDS } from '../models/formModel';
import AppError from '../utils/appError';
import { queueResponseNotifications } from '../utils/responseNotifications';
import {
  effectiveUploadSettings,
  isFileUploadElement,
} from '../utils/fileUploadElements';
import { isUploadId } from '../utils/uploadStorage';
import { applyVisibility } from '../utils/conditionalLogic';
import { isValidTimeZone, summarizeResponses } from '../utils/responseSummary';
import logger from '../utils/logger';
import { honeypotReason } from '../utils/honeypot';
import { requiresTurnstile, verifyTurnstileToken } from '../utils/turnstile';
import {
  closedError,
  getClosedReason,
  releaseResponseSlot,
  reserveResponseSlot,
} from '../utils/formAvailability';

const MAX_PAGE_SIZE = 100;

export const getAllResponses = catchAsyncError(
  async (req: Request, res: Response, next: NextFunction) => {
    const form = await Form.findOne({ _id: req.params.id, user: req.userId });
    if (!form) return next(new AppError('No form found with that ID', 404));

    // Without `page` every response is returned, as before (the one-by-one
    // view and the CSV export need them all). With it, one page, newest first.
    if (req.query.page === undefined) {
      const responses = await FormResponse.find({ form: req.params.id }).exec();

      res.status(200).json({
        status: 'success',
        data: {
          responses,
        },
      });
      return;
    }

    const page = Number(req.query.page);
    const pageSize =
      req.query.pageSize === undefined ? 20 : Number(req.query.pageSize);
    if (
      !Number.isInteger(page) ||
      page < 0 ||
      !Number.isInteger(pageSize) ||
      pageSize < 1 ||
      pageSize > MAX_PAGE_SIZE
    )
      return next(
        new AppError(
          `page must be 0 or more and pageSize between 1 and ${MAX_PAGE_SIZE}`,
          400,
        ),
      );

    const [total, responses] = await Promise.all([
      FormResponse.countDocuments({ form: form._id }),
      FormResponse.find({ form: form._id })
        .sort({ createdAt: -1, _id: -1 })
        .skip(page * pageSize)
        .limit(pageSize)
        .exec(),
    ]);

    res.status(200).json({
      status: 'success',
      data: {
        responses,
        total,
        page,
        pageSize,
      },
    });
  },
);

/**
 * Counts and statistics over all responses of a form, for its owner. The
 * work is done by the database: no response is loaded into the server.
 */
export const getResponseSummary = catchAsyncError(
  async (req: Request, res: Response, next: NextFunction) => {
    const form = await Form.findOne({
      _id: req.params.id,
      user: req.userId,
    }).select('elements');
    if (!form) return next(new AppError('No form found with that ID', 404));

    // Days are counted in the viewer's time zone when the client names one.
    const { tz } = req.query;
    if (tz !== undefined && !isValidTimeZone(tz))
      return next(new AppError('tz must be an IANA time zone name', 400));

    res.status(200).json({
      status: 'success',
      data: {
        summary: await summarizeResponses(form, tz ?? 'UTC'),
      },
    });
  },
);

interface FileClaim {
  entry: Record<string, unknown>;
  elementId: string;
  fileIds: string[];
}

const isFileEntry = (entry: unknown): entry is Record<string, unknown> =>
  typeof entry === 'object' &&
  entry !== null &&
  (entry as { elementType?: unknown }).elementType === FILE_UPLOAD_ELEMENT_TYPE;

const invalidFiles = () =>
  new AppError('The attached files are not valid for this form', 400);

/**
 * Checks every file upload answer against the form: it must name a file
 * upload element of this form (each at most once) and list no more upload ids
 * than that element allows. Whether the ids are real is decided when they are
 * claimed.
 */
const collectFileClaims = (
  entries: unknown[],
  elements: unknown[],
): FileClaim[] => {
  const fileElements = new Map(
    elements.filter(isFileUploadElement).map(element => [element.id, element]),
  );
  const claimed = new Set<string>();

  // The type decides how an answer is shown to the owner, so it has to be
  // plain text: nothing that only turns into "file-upload" when it is stored.
  for (const entry of entries) {
    const type = (entry as { elementType?: unknown } | null)?.elementType;
    if (type !== undefined && type !== null && typeof type !== 'string')
      throw invalidFiles();
  }

  return entries.filter(isFileEntry).map(entry => {
    const element =
      typeof entry.elementId === 'string'
        ? fileElements.get(entry.elementId)
        : undefined;
    if (!element || claimed.has(element.id)) throw invalidFiles();
    claimed.add(element.id);

    const fileIds = entry.answer ?? [];
    if (
      !Array.isArray(fileIds) ||
      fileIds.length > effectiveUploadSettings(element).maxFiles ||
      !fileIds.every(isUploadId) ||
      new Set(fileIds).size !== fileIds.length
    )
      throw invalidFiles();

    return { entry, elementId: element.id, fileIds };
  });
};

/**
 * What a stored response would look like, without storing it: the answer a
 * bot gets must not differ from a real one.
 */
const lookalikeResponse = (
  id: Types.ObjectId,
  formId: Types.ObjectId,
  entries: unknown[],
) => {
  const now = new Date();
  try {
    return {
      ...new FormResponse({
        _id: id,
        form: formId,
        response: entries as { elementType: string; question: string }[],
      }).toJSON(),
      createdAt: now,
      updatedAt: now,
      __v: 0,
    };
  } catch {
    return { _id: id, form: formId, response: [], createdAt: now, __v: 0 };
  }
};

export const createResponse = catchAsyncError(
  async (req: Request, res: Response, next: NextFunction) => {
    const { response } = req.body;

    if (!response)
      return next(new AppError('Please provide response of the form!', 400));

    const form = await Form.findById(req.params.id).select(NOTIFICATION_FIELDS);
    if (!form) return next(new AppError('No form found with that ID', 404));
    if ((await getClosedReason(form)) !== null) return next(closedError(form));

    const submitted: unknown[] = Array.isArray(response)
      ? response
      : [response];
    const responseId = new Types.ObjectId();

    // A bot that fills the hidden field, or submits faster than a person can,
    // is told that all went well. Nothing is stored and nobody is notified.
    const trap = honeypotReason(req.body);
    if (trap) {
      logger.info(
        { formId: form._id.toString(), reason: trap, ip: req.ip },
        'Submission dropped by the honeypot',
      );
      res.status(201).json({
        status: 'success',
        data: { response: lookalikeResponse(responseId, form._id, submitted) },
      });
      return;
    }

    // Conditional logic: answers to questions the respondent was not shown are
    // dropped (so no file is claimed for them either), and the questions they
    // were shown must be answered where the form requires it.
    const entries = applyVisibility(submitted, form.elements);
    const claims = collectFileClaims(entries, form.elements);

    if (requiresTurnstile(form)) {
      const outcome = await verifyTurnstileToken(
        req.body.turnstileToken,
        req.ip,
      );
      if (outcome === 'invalid')
        return next(
          new AppError(
            'The "I am human" check was not completed. Please try it again.',
            400,
            { turnstileToken: ['The verification failed or has expired'] },
            'TURNSTILE_FAILED',
          ),
        );
      if (outcome === 'unavailable')
        return next(
          new AppError(
            'The "I am human" check could not be confirmed right now. Your answers were not sent. Please try again in a moment.',
            503,
            undefined,
            'TURNSTILE_UNAVAILABLE',
          ),
        );
    }

    // From here on the response counts against the form's limit. The slot is
    // given back if the response is not stored after all.
    if (!(await reserveResponseSlot(form))) return next(closedError(form));
    const releaseSlot = () =>
      releaseResponseSlot(form._id).catch(err =>
        logger.error({ err }, 'Could not release a response slot'),
      );

    const releaseFiles = () =>
      FormUpload.updateMany({ response: responseId }, { response: null });

    // Claim the files for this response. Only files that were uploaded to
    // this form and this question, and that no other response has taken,
    // match; the stored answer is then rebuilt from the server's own records,
    // so nothing the client says about a file is kept.
    let newResponse;
    try {
      for (const { entry, elementId, fileIds } of claims) {
        const { modifiedCount } = await FormUpload.updateMany(
          {
            _id: { $in: fileIds },
            form: form._id,
            elementId,
            response: null,
          },
          { response: responseId },
        );
        if (modifiedCount !== fileIds.length)
          throw new AppError(
            'One or more attached files are no longer available. Please upload them again.',
            400,
            undefined,
            'FILES_UNAVAILABLE',
          );

        const uploads = await FormUpload.find({ _id: { $in: fileIds } }).lean();
        const byId = new Map(uploads.map(upload => [upload._id, upload]));
        entry.answer = fileIds.map((id): UploadedFileAnswer => {
          const upload = byId.get(id)!;
          return {
            id,
            name: upload.originalName,
            size: upload.size,
            type: upload.mimeType,
          };
        });
      }

      newResponse = await FormResponse.create({
        _id: responseId,
        form: req.params.id,
        // Cast by the schema, as before; file answers were rebuilt above.
        response: entries as { elementType: string; question: string }[],
      });
    } catch (err) {
      if (claims.length > 0) await releaseFiles();
      await releaseSlot();
      throw err;
    }

    res.status(201).json({
      status: 'success',
      data: {
        response: newResponse,
      },
    });

    // After the respondent has their answer: email / webhook for the owner
    // run in the background and can never fail or delay the submission.
    queueResponseNotifications(form, newResponse);
  },
);
