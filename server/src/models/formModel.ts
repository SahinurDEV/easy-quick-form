import { Schema, Types, model } from 'mongoose';
import type { FormElementsType } from '@form-builder/validation/types';

export interface IFormNotifications {
  emailOnResponse?: boolean;
  webhookUrl?: string | null;
  webhookSecret?: string;
}

interface IForm {
  name: string;
  elements: FormElementsType[];
  isActive: boolean;
  user: Types.ObjectId;
  notifications?: IFormNotifications;
}

// Forms are readable by anyone with the link (GET /forms/:id), so the owner's
// notification settings, including the webhook secret, must never be part of
// a serialized form. They are only exposed by the owner-only
// /forms/:id/notifications endpoints.
const stripPrivateFields = (_doc: unknown, ret: Record<string, unknown>) => {
  delete ret.notifications;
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
  },
  {
    timestamps: true,
    toJSON: { transform: stripPrivateFields },
  },
);

export const NOTIFICATION_FIELDS =
  '+notifications.emailOnResponse +notifications.webhookUrl +notifications.webhookSecret';

export default model<IForm>('Form', formSchema);
