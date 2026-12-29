import type { Types } from 'mongoose';
import User from '../models/userModel';
import type { IFormNotifications } from '../models/formModel';
import { env } from './env';
import logger from './logger';
import { isEmailConfigured, mailer } from './mailer';
import {
  buildResponseEmail,
  questionToText,
  type ResponseEntry,
} from './notificationContent';
import { deliverWebhook } from './webhook';

interface NotifiableForm {
  _id: Types.ObjectId;
  name: string;
  user: Types.ObjectId;
  notifications?: IFormNotifications;
}

interface NotifiableResponse {
  _id: Types.ObjectId;
  response: ResponseEntry[];
  createdAt?: Date;
}

// Anyone can submit a public form, so cap what a burst of submissions can
// make the server do on the owner's behalf.
const MAX_IN_FLIGHT = 20;
const MAX_EMAILS_PER_FORM_PER_HOUR = 30;
const HOUR_MS = 60 * 60 * 1000;

const inFlight = new Set<Promise<void>>();
const emailLog = new Map<string, number[]>();

const emailAllowed = (formId: string, now = Date.now()) => {
  const recent = (emailLog.get(formId) ?? []).filter(
    time => now - time < HOUR_MS,
  );
  const allowed = recent.length < MAX_EMAILS_PER_FORM_PER_HOUR;
  if (allowed) recent.push(now);
  emailLog.set(formId, recent);

  // Keep the map from growing without bound on a long-running server.
  if (emailLog.size > 5000)
    for (const [id, times] of emailLog)
      if (!times.some(time => now - time < HOUR_MS)) emailLog.delete(id);

  return allowed;
};

export const webhookAnswers = (entries: ResponseEntry[]) =>
  entries.map(entry => ({
    question: questionToText(entry),
    type: typeof entry.elementType === 'string' ? entry.elementType : null,
    answer: entry.answer ?? null,
  }));

const sendEmail = async (
  form: NotifiableForm,
  response: NotifiableResponse,
  submittedAt: Date,
) => {
  if (!form.notifications?.emailOnResponse || !isEmailConfigured()) return;

  const formId = form._id.toString();
  if (!emailAllowed(formId)) {
    logger.warn({ formId }, 'Response email skipped: hourly limit reached');
    return;
  }

  const owner = await User.findById(form.user).select('email').lean().exec();
  if (!owner?.email) return;

  await mailer.send({
    to: owner.email,
    ...buildResponseEmail({
      formName: form.name,
      entries: response.response,
      submittedAt,
      appUrl: env.CLIENT_URL
        ? `${env.CLIENT_URL.replace(/\/+$/, '')}/my-forms`
        : undefined,
    }),
  });
};

const sendWebhook = async (
  form: NotifiableForm,
  response: NotifiableResponse,
  submittedAt: Date,
) => {
  const { webhookUrl, webhookSecret } = form.notifications ?? {};
  if (!webhookUrl || !webhookSecret) return;

  const result = await deliverWebhook({
    url: webhookUrl,
    secret: webhookSecret,
    event: 'response.created',
    retry: true,
    payload: {
      formId: form._id.toString(),
      formName: form.name,
      responseId: response._id.toString(),
      submittedAt: submittedAt.toISOString(),
      answers: webhookAnswers(response.response),
    },
  });

  if (!result.ok)
    logger.warn(
      { formId: form._id.toString(), ...result },
      'Response webhook was not delivered',
    );
};

const notify = async (form: NotifiableForm, response: NotifiableResponse) => {
  const submittedAt = response.createdAt ?? new Date();
  const formId = form._id.toString();

  // Each channel fails on its own; neither may throw out of here.
  await Promise.all([
    sendEmail(form, response, submittedAt).catch(err =>
      logger.error({ err, formId }, 'Response email failed'),
    ),
    sendWebhook(form, response, submittedAt).catch(err =>
      logger.error({ err, formId }, 'Response webhook failed'),
    ),
  ]);
};

/**
 * Tells the form owner about a new response. Fire-and-forget: it returns
 * immediately, runs after the current tick (so after the HTTP response has
 * been written) and never throws or rejects.
 */
export const queueResponseNotifications = (
  form: NotifiableForm,
  response: NotifiableResponse,
): void => {
  const { emailOnResponse, webhookUrl } = form.notifications ?? {};
  if (!emailOnResponse && !webhookUrl) return;

  if (inFlight.size >= MAX_IN_FLIGHT) {
    logger.warn(
      { formId: form._id.toString() },
      'Response notifications skipped: too many in progress',
    );
    return;
  }

  const job: Promise<void> = new Promise<void>(resolve => setImmediate(resolve))
    .then(() => notify(form, response))
    .catch(err => logger.error({ err }, 'Response notifications failed'))
    .finally(() => inFlight.delete(job));
  inFlight.add(job);
};

/** Resolves once all queued notifications have finished (used by tests). */
export const notificationsSettled = async () => {
  while (inFlight.size) await Promise.all([...inFlight]);
};

export const resetNotificationLimits = () => emailLog.clear();
