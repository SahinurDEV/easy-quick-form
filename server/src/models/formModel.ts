import { Schema, Types, model } from 'mongoose';
import type { FormElementsType } from '@form-builder/validation/types';

export interface IFormNotifications {
  emailOnResponse?: boolean;
  webhookUrl?: string | null;
  webhookSecret?: string;
}

export interface IFormSubmissionSettings {
  /** Require a Cloudflare Turnstile challenge (when the server has keys). */
  turnstile?: boolean;
  /** Stop accepting responses once this many are stored. */
  maxResponses?: number | null;
  /** Stop accepting responses at this moment. */
  closesAt?: Date | null;
  /** Shown to visitors instead of the questions once the form is closed. */
  closedMessage?: string | null;
  /** Shown after a response was submitted, instead of the default text. */
  thankYouMessage?: string | null;
  /** Where respondents are sent after submitting; wins over the message. */
  redirectUrl?: string | null;
  /** Offer "Submit another response" after submitting. Default: yes. */
  allowAnother?: boolean;
  /** Language of the form page's own texts; missing means 'auto'. */
  language?: string;
}

interface IForm {
  name: string;
  elements: FormElementsType[];
  isActive: boolean;
  user: Types.ObjectId;
  notifications?: IFormNotifications;
  submission?: IFormSubmissionSettings;
  /**
   * Responses accepted so far. A slot is taken with an atomic update before a
   * response is stored, which is what keeps `maxResponses` exact. Missing on
   * forms from before the limits existed: see utils/formAvailability.
   */
  responseSlots?: number;
}

// Forms are readable by anyone with the link (GET /forms/:id), so the owner's
// notification settings, including the webhook secret, must never be part of
// a serialized form. They are only exposed by the owner-only
// /forms/:id/notifications endpoints. The owner's limits and the response
// counter are private too: visitors only learn whether the form is closed.
const stripPrivateFields = (_doc: unknown, ret: Record<string, unknown>) => {
  delete ret.notifications;
  delete ret.submission;
  delete ret.responseSlots;
  return ret;
};

const formSchema = new Schema<IForm>(
  {
    name: {
      type: String,
      required: true,
    },
    elements: Array,
    isActive: {
      type: Boolean,
      default: true,
    },
    user: {
      type: Schema.ObjectId,
      ref: 'User',
      required: true,
    },
    // `select: false` keeps these out of every query that doesn't ask for them.
    notifications: {
      emailOnResponse: { type: Boolean, default: false, select: false },
      webhookUrl: { type: String, select: false },
      webhookSecret: { type: String, select: false },
    },
    submission: {
      turnstile: { type: Boolean, default: false },
      maxResponses: Number,
      closesAt: Date,
      closedMessage: String,
      thankYouMessage: String,
      redirectUrl: String,
      allowAnother: { type: Boolean, default: true },
      language: String,
    },
    // No default on purpose: "missing" means "not counted yet".
    responseSlots: Number,
  },
  {
    timestamps: true,
    toJSON: { transform: stripPrivateFields },
  },
);

export const NOTIFICATION_FIELDS =
  '+notifications.emailOnResponse +notifications.webhookUrl +notifications.webhookSecret';

/** Fields that must never be part of a form sent to a client. */
export const PRIVATE_FORM_FIELDS = [
  'notifications',
  'submission',
  'responseSlots',
];

export default model<IForm>('Form', formSchema);
