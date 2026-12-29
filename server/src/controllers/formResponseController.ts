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
import { isValidTimeZone, summarizeResponses } from '../utils/responseSummary';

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

export const createResponse = catchAsyncError(
  async (req: Request, res: Response, next: NextFunction) => {
    const { response } = req.body;

    if (!response)
      return next(new AppError('Please provide response of the form!', 400));

    const form = await Form.findById(req.params.id).select(NOTIFICATION_FIELDS);
    if (!form) return next(new AppError('No form found with that ID', 404));
    if (!form.isActive)
      return next(
        new AppError('The form is no longer accepting submissions', 400),
      );

    const entries: unknown[] = Array.isArray(response) ? response : [response];
    const claims = collectFileClaims(entries, form.elements);
    const responseId = new Types.ObjectId();

    const releaseFiles = () =>
      FormUpload.updateMany({ response: responseId }, { response: null });

    // Claim the files for this response. Only files that were uploaded to
    // this form and this question, and that no other response has taken,
    // match; the stored answer is then rebuilt from the server's own records,
    // so nothing the client says about a file is kept.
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
      if (modifiedCount !== fileIds.length) {
        await releaseFiles();
        return next(
          new AppError(
            'One or more attached files are no longer available. Please upload them again.',
            400,
          ),
        );
      }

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

    let newResponse;
    try {
      newResponse = await FormResponse.create({
        _id: responseId,
        form: req.params.id,
        // Cast by the schema, as before; file answers were rebuilt above.
        response: entries as { elementType: string; question: string }[],
      });
    } catch (err) {
      if (claims.length > 0) await releaseFiles();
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
