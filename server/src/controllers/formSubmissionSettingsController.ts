import type { NextFunction, Request, Response } from 'express';
import { formSubmissionSettingsSchema } from '@form-builder/validation';
import catchAsyncError from '../utils/catchAsyncError';
import Form from '../models/formModel';
import FormResponse from '../models/formResponseModel';
import AppError from '../utils/appError';
import {
  DEFAULT_CLOSED_MESSAGE,
  getClosedReason,
} from '../utils/formAvailability';
import { isTurnstileConfigured, turnstileSiteKey } from '../utils/turnstile';

/**
 * What the public form page needs to know about this server's spam
 * protection. Public. Only the Turnstile site key is sent, never the secret.
 */
export const getProtectionConfig = (_req: Request, res: Response) => {
  res.status(200).json({
    status: 'success',
    data: { turnstileSiteKey: turnstileSiteKey() },
  });
};

// Looked up by id AND owner, so another user gets the same 404 as for a form
// that doesn't exist.
const findOwnedForm = (req: Request) =>
  Form.findOne({ _id: req.params.id, user: req.userId });

type OwnedForm = NonNullable<Awaited<ReturnType<typeof findOwnedForm>>>;

const serialize = async (form: OwnedForm) => {
  const { turnstile, maxResponses, closesAt, closedMessage } =
    form.submission ?? {};

  return {
    turnstileEnabled: Boolean(turnstile),
    // False when the server has no Turnstile keys: the client disables the toggle.
    turnstileAvailable: isTurnstileConfigured(),
    maxResponses: maxResponses ?? null,
    closesAt: closesAt ? closesAt.toISOString() : null,
    closedMessage: closedMessage || null,
    defaultClosedMessage: DEFAULT_CLOSED_MESSAGE,
    responseCount: await FormResponse.countDocuments({ form: form._id }),
    // 'inactive', 'date' or 'limit' while the form takes no responses.
    closedReason: await getClosedReason(form),
  };
};

const sendSettings = async (res: Response, form: OwnedForm) => {
  res.status(200).json({
    status: 'success',
    data: { settings: await serialize(form) },
  });
};

export const getSubmissionSettings = catchAsyncError(
  async (req: Request, res: Response, next: NextFunction) => {
    const form = await findOwnedForm(req);
    if (!form) return next(new AppError('No form found with that ID', 404));

    await sendSettings(res, form);
  },
);

export const updateSubmissionSettings = catchAsyncError(
  async (req: Request, res: Response, next: NextFunction) => {
    const result = formSubmissionSettingsSchema.safeParse(req.body);
    if (!result.success)
      return next(
        new AppError(
          'Validation failed!',
          400,
          result.error.flatten().fieldErrors,
        ),
      );
    const { turnstileEnabled, maxResponses, closesAt, closedMessage } =
      result.data;

    if (turnstileEnabled && !isTurnstileConfigured())
      return next(
        new AppError('Validation failed!', 400, {
          turnstileEnabled: ['Turnstile is not set up on this server'],
        }),
      );

    // Only the fields that were sent change. `$set` on single paths, so a
    // save here can never overwrite the response counter of a form that is
    // receiving responses at the same moment.
    const updates: Record<string, unknown> = {};
    if (turnstileEnabled !== undefined)
      updates['submission.turnstile'] = turnstileEnabled;
    if (maxResponses !== undefined)
      updates['submission.maxResponses'] = maxResponses;
    if (closesAt !== undefined)
      updates['submission.closesAt'] = closesAt ? new Date(closesAt) : null;
    if (closedMessage !== undefined)
      updates['submission.closedMessage'] = closedMessage || null;

    const form =
      Object.keys(updates).length > 0
        ? await Form.findOneAndUpdate(
            { _id: req.params.id, user: req.userId },
            { $set: updates },
            { returnDocument: 'after' },
          )
        : await findOwnedForm(req);
    if (!form) return next(new AppError('No form found with that ID', 404));

    await sendSettings(res, form);
  },
);
