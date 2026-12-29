import { type NextFunction, type Request, type Response } from 'express';
import { Types, type PipelineStage } from 'mongoose';
import { createFormSchema } from '@form-builder/validation';
import type { FormElementsType } from '@form-builder/validation/types';
import catchAsyncError from '../utils/catchAsyncError';
import Form, { PRIVATE_FORM_FIELDS } from '../models/formModel';
import FormResponse from '../models/formResponseModel';
import AppError from '../utils/appError';
import { prepareFormElements } from '../utils/fileUploadElements';
import { deleteUploadsForForms } from '../utils/uploadStorage';
import {
  closedMessage,
  customClosedMessage,
  getClosedReason,
} from '../utils/formAvailability';
import { requiresTurnstile } from '../utils/turnstile';
import { afterSubmitSettings, formLanguage } from '../utils/afterSubmit';

const SORTABLE_FIELDS = new Set([
  'name',
  'isActive',
  'createdAt',
  'updatedAt',
  'responseCount',
]);

const parseSort = (value?: string): Record<string, 1 | -1> | undefined => {
  if (!value) return undefined;

  const desc = value.startsWith('-');
  const field = desc ? value.slice(1) : value;

  if (!SORTABLE_FIELDS.has(field)) return undefined;

  return { [field]: desc ? -1 : 1 };
};

export const getAllForms = catchAsyncError(
  async (req: Request, res: Response, next: NextFunction) => {
    if (!req.userId) return next(new AppError('Unauthorized', 401));

    const page = Number(req.query.page) || 0;
    const pageSize = Number(req.query.pageSize) || 10;
    const skip = page * pageSize;
    const searchQuery =
      typeof req.query.search === 'string' ? req.query.search : undefined;

    const query = searchQuery
      ? {
          user: new Types.ObjectId(req.userId),
          name: { $regex: searchQuery, $options: 'i' },
        }
      : { user: new Types.ObjectId(req.userId) };
    const total = await Form.countDocuments(query);

    if (req.query.page && req.query.page !== '0' && skip >= total)
      return next(new AppError('This page does not exist', 404));

    const responseCountStages: PipelineStage[] = [
      {
        $lookup: {
          from: FormResponse.collection.name,
          let: { formId: '$_id' },
          pipeline: [
            { $match: { $expr: { $eq: ['$form', '$$formId'] } } },
            { $count: 'count' },
          ],
          as: 'responseStats',
        },
      },
      {
        $addFields: {
          responseCount: {
            $ifNull: [{ $arrayElemAt: ['$responseStats.count', 0] }, 0],
          },
        },
      },
      { $project: { responseStats: 0 } },
    ];

    const sort = parseSort(req.query.sort?.toString());
    const pagination: PipelineStage[] = [{ $skip: skip }, { $limit: pageSize }];

    // Counting responses requires a lookup per form, so only do it before
    // pagination when the result is sorted by the count itself.
    // Aggregations bypass the schema's `select: false` and `toJSON`, so drop
    // the private fields (webhook secret, limits) explicitly.
    const pipeline: PipelineStage[] = [
      { $match: query },
      { $unset: PRIVATE_FORM_FIELDS },
    ];

    if (sort && 'responseCount' in sort) {
      pipeline.push(...responseCountStages, { $sort: sort }, ...pagination);
    } else {
      if (sort) pipeline.push({ $sort: sort });
      pipeline.push(...pagination, ...responseCountStages);
    }

    const forms = await Form.aggregate(pipeline);

    res.status(200).json({
      status: 'success',
      data: {
        forms,
        total,
      },
    });
  },
);

export const deleteForms = catchAsyncError(
  async (req: Request, res: Response, next: NextFunction) => {
    const { forms } = req.body;
    if (!forms)
      return next(new AppError('Please provide list of form id!', 400));

    // Only touch forms the user owns, and remove their responses too.
    const ownedForms = await Form.find({
      _id: { $in: forms },
      user: req.userId,
    }).distinct('_id');

    await Form.deleteMany({ _id: { $in: ownedForms } });
    await FormResponse.deleteMany({ form: { $in: ownedForms } });
    await deleteUploadsForForms(ownedForms);

    res.sendStatus(204);
  },
);

export const getForm = catchAsyncError(
  async (req: Request, res: Response, next: NextFunction) => {
    const form = await Form.findById(req.params.id);
    if (!form) return next(new AppError('No form found with that ID', 404));

    // Anyone with the link can read a form, so visitors are told whether it
    // still takes responses, never the limits themselves.
    const closed = (await getClosedReason(form)) !== null;

    res.status(200).json({
      status: 'success',
      data: {
        form: {
          ...form.toJSON(),
          closed,
          closedMessage: closed ? closedMessage(form) : null,
          // The owner's own text only: without one the form page shows its
          // default in the language of the form.
          customClosedMessage: closed ? customClosedMessage(form) : null,
          // The language of the page's own texts, or 'auto'.
          language: formLanguage(form),
          turnstileRequired: requiresTurnstile(form),
          // What the form page does once a response was sent.
          afterSubmit: afterSubmitSettings(form),
        },
      },
    });
  },
);

export const createForm = catchAsyncError(
  async (req: Request, res: Response, next: NextFunction) => {
    const result = await createFormSchema.safeParseAsync(req.body);

    if (!result.success) {
      const fieldErrors = result.error.flatten().fieldErrors;
      return next(new AppError('Validation failed!', 400, fieldErrors));
    }

    const { name, elements } = result.data;

    const newForm = await Form.create({
      name,
      // Validation only checks that elements is a non-empty array; the
      // settings of file upload elements are checked and capped here.
      elements: prepareFormElements(elements) as FormElementsType[],
      user: req.userId,
      responseSlots: 0,
    });

    res.status(201).json({
      status: 'success',
      data: {
        form: newForm,
      },
    });
  },
);

export const updateForm = catchAsyncError(
  async (req: Request, res: Response, next: NextFunction) => {
    // Only these fields can be edited here. In particular the owner can't be
    // reassigned, and notification settings (webhook URL and secret) can only
    // change through /forms/:id/notifications, where the URL is validated.
    const { name, isActive } = req.body ?? {};
    let { elements } = req.body ?? {};
    if (elements !== undefined) {
      if (!Array.isArray(elements))
        return next(new AppError('Form elements must be a list', 400));
      elements = prepareFormElements(elements);
    }
    const updates = Object.fromEntries(
      Object.entries({ name, elements, isActive }).filter(
        ([, value]) => value !== undefined,
      ),
    );
    const form = await Form.findOneAndUpdate(
      { _id: req.params.id, user: req.userId },
      updates,
      { returnDocument: 'after' },
    );
    if (!form) return next(new AppError('No form found with that ID', 404));

    res.status(200).json({
      status: 'success',
      data: {
        form,
      },
    });
  },
);

export const deleteForm = catchAsyncError(
  async (req: Request, res: Response, next: NextFunction) => {
    const form = await Form.findOneAndDelete({
      _id: req.params.id,
      user: req.userId,
    });
    if (!form) return next(new AppError('No form found with that ID', 404));

    await FormResponse.deleteMany({ form: req.params.id });
    await deleteUploadsForForms([form._id]);

    res.sendStatus(204);
  },
);
