import type { NextFunction, Request, Response } from 'express';
import { formNotificationsSchema } from '@form-builder/validation';
import catchAsyncError from '../utils/catchAsyncError';
import Form, { NOTIFICATION_FIELDS } from '../models/formModel';
import User from '../models/userModel';
import AppError from '../utils/appError';
import { isEmailConfigured } from '../utils/mailer';
import { UnsafeUrlError } from '../utils/safeUrl';
import {
  deliverWebhook,
  generateWebhookSecret,
  webhookInternals,
} from '../utils/webhook';

// Every handler here looks the form up by id AND owner, so another user gets
// the same 404 as for a form that doesn't exist.
const findOwnedForm = (req: Request) =>
  Form.findOne({ _id: req.params.id, user: req.userId }).select(
    NOTIFICATION_FIELDS,
  );

type OwnedForm = NonNullable<Awaited<ReturnType<typeof findOwnedForm>>>;

const serialize = async (form: OwnedForm) => {
  const owner = await User.findById(form.user).select('email').lean().exec();

  return {
    emailOnResponse: Boolean(form.notifications?.emailOnResponse),
    // False when the server has no SMTP settings: the client disables the toggle.
    emailAvailable: isEmailConfigured(),
    email: owner?.email ?? null,
    webhookUrl: form.notifications?.webhookUrl || null,
    webhookSecret: form.notifications?.webhookUrl
      ? (form.notifications.webhookSecret ?? null)
      : null,
  };
};

const sendSettings = async (res: Response, form: OwnedForm) => {
  res.status(200).json({
    status: 'success',
    data: { notifications: await serialize(form) },
  });
};

export const getNotifications = catchAsyncError(
  async (req: Request, res: Response, next: NextFunction) => {
    const form = await findOwnedForm(req);
    if (!form) return next(new AppError('No form found with that ID', 404));

    await sendSettings(res, form);
  },
);

export const updateNotifications = catchAsyncError(
  async (req: Request, res: Response, next: NextFunction) => {
    const result = formNotificationsSchema.safeParse(req.body);
    if (!result.success)
      return next(
        new AppError(
          'Validation failed!',
          400,
          result.error.flatten().fieldErrors,
        ),
      );
    const { emailOnResponse, webhookUrl } = result.data;

    const form = await findOwnedForm(req);
    if (!form) return next(new AppError('No form found with that ID', 404));

    const notifications = form.notifications ?? (form.notifications = {});

    if (emailOnResponse !== undefined) {
      if (emailOnResponse && !isEmailConfigured())
        return next(
          new AppError('Validation failed!', 400, {
            emailOnResponse: ['Email is not set up on this server'],
          }),
        );
      notifications.emailOnResponse = emailOnResponse;
    }

    if (webhookUrl !== undefined) {
      if (!webhookUrl) {
        notifications.webhookUrl = null;
      } else {
        let href: string;
        try {
          // Resolves the host and refuses private, loopback, link-local and
          // similar addresses. Checked again before every delivery.
          href = (await webhookInternals.resolve(webhookUrl)).url.href;
        } catch (error) {
          if (!(error instanceof UnsafeUrlError)) throw error;
          return next(
            new AppError('Validation failed!', 400, {
              webhookUrl: [error.message],
            }),
          );
        }
        notifications.webhookUrl = href;
        if (!notifications.webhookSecret)
          notifications.webhookSecret = generateWebhookSecret();
      }
    }

    await form.save();
    await sendSettings(res, form);
  },
);

export const regenerateWebhookSecret = catchAsyncError(
  async (req: Request, res: Response, next: NextFunction) => {
    const form = await findOwnedForm(req);
    if (!form) return next(new AppError('No form found with that ID', 404));
    if (!form.notifications?.webhookUrl)
      return next(new AppError('This form has no webhook URL', 400));

    form.notifications.webhookSecret = generateWebhookSecret();
    await form.save();
    await sendSettings(res, form);
  },
);

export const testWebhook = catchAsyncError(
  async (req: Request, res: Response, next: NextFunction) => {
    const form = await findOwnedForm(req);
    if (!form) return next(new AppError('No form found with that ID', 404));

    const { webhookUrl, webhookSecret } = form.notifications ?? {};
    if (!webhookUrl || !webhookSecret)
      return next(new AppError('This form has no webhook URL', 400));

    // Only the saved (already validated) URL is called, once, and only the
    // HTTP status is reported back: never the response body.
    const { ok, status, error } = await deliverWebhook({
      url: webhookUrl,
      secret: webhookSecret,
      event: 'webhook.test',
      payload: {
        formId: form._id.toString(),
        formName: form.name,
        responseId: null,
        submittedAt: new Date().toISOString(),
        answers: [
          {
            question: 'Example question',
            type: 'single-line',
            answer: 'Example answer',
          },
        ],
      },
    });

    res.status(200).json({
      status: 'success',
      data: { result: { ok, status: status ?? null, error: error ?? null } },
    });
  },
);
