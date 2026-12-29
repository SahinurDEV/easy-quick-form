import type { Types } from 'mongoose';
import Form, { type IFormSubmissionSettings } from '../models/formModel';
import FormResponse from '../models/formResponseModel';
import AppError from './appError';

export const DEFAULT_CLOSED_MESSAGE =
  'The form is no longer accepting submissions';

export type ClosedReason = 'inactive' | 'date' | 'limit';

interface AvailabilityFields {
  _id: Types.ObjectId;
  isActive: boolean;
  submission?: IFormSubmissionSettings;
  responseSlots?: number;
}

/** The owner's own text for a closed form, or null when there is none. */
export const customClosedMessage = (
  form: Pick<AvailabilityFields, 'submission'>,
) => form.submission?.closedMessage?.trim() || null;

/** The owner's own text for a closed form, or the default one. */
export const closedMessage = (form: Pick<AvailabilityFields, 'submission'>) =>
  customClosedMessage(form) ?? DEFAULT_CLOSED_MESSAGE;

/** The error a closed form answers a submission or an upload with. */
export const closedError = (form: Pick<AvailabilityFields, 'submission'>) => {
  const error = new AppError(
    closedMessage(form),
    400,
    undefined,
    'FORM_CLOSED',
  );
  // The owner's own text, so the form page can show it as it is and put
  // its own (translated) default in place of ours.
  error.data = { customClosedMessage: customClosedMessage(form) };
  return error;
};

/** Responses counted against the form's limit so far. */
export const usedResponseSlots = async (form: AvailabilityFields) =>
  form.responseSlots ?? (await FormResponse.countDocuments({ form: form._id }));

/**
 * Why the form takes no responses right now, or null when it is open. This is
 * a plain read, good for showing the closed state and for refusing uploads;
 * the limit itself is enforced by `reserveResponseSlot`.
 */
export const getClosedReason = async (
  form: AvailabilityFields,
  now = new Date(),
): Promise<ClosedReason | null> => {
  if (!form.isActive) return 'inactive';

  const { closesAt, maxResponses } = form.submission ?? {};
  if (closesAt && closesAt.getTime() <= now.getTime()) return 'date';
  if (
    typeof maxResponses === 'number' &&
    (await usedResponseSlots(form)) >= maxResponses
  )
    return 'limit';

  return null;
};

/**
 * Forms created before response limits existed have no counter. Give them one
 * from the responses they already have. Only the first writer wins, and every
 * submission passes through here before it takes a slot, so no response that
 * is stored later can be missed by the count.
 */
const ensureResponseSlots = async (form: AvailabilityFields) => {
  if (typeof form.responseSlots === 'number') return;

  const stored = await FormResponse.countDocuments({ form: form._id });
  await Form.updateOne(
    { _id: form._id, responseSlots: { $exists: false } },
    { $set: { responseSlots: stored } },
  );
};

/**
 * Takes one of the form's response slots, or returns false when the form is
 * inactive, past its closing time or full. The check and the increment are
 * one atomic update of the form document, so any number of submissions
 * arriving at the same time can never take more than `maxResponses` slots.
 * Call `releaseResponseSlot` when the response is not stored after all.
 */
export const reserveResponseSlot = async (
  form: AvailabilityFields,
  now = new Date(),
): Promise<boolean> => {
  await ensureResponseSlots(form);

  const reserved = await Form.findOneAndUpdate(
    {
      _id: form._id,
      isActive: true,
      $and: [
        {
          // `null` also matches forms where the field was never set.
          $or: [
            { 'submission.closesAt': null },
            { 'submission.closesAt': { $gt: now } },
          ],
        },
        {
          $or: [
            { 'submission.maxResponses': null },
            { $expr: { $lt: ['$responseSlots', '$submission.maxResponses'] } },
          ],
        },
      ],
    },
    { $inc: { responseSlots: 1 } },
  )
    .select('_id')
    .lean();

  return reserved !== null;
};

export const releaseResponseSlot = async (formId: Types.ObjectId) => {
  await Form.updateOne(
    { _id: formId, responseSlots: { $gt: 0 } },
    { $inc: { responseSlots: -1 } },
  );
};
