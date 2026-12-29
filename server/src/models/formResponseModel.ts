import { Schema, Types, model } from 'mongoose';

interface IFormResponse {
  form: Types.ObjectId;
  response: {
    /** Id of the form element; file upload answers are checked against it. */
    elementId?: string;
    elementType: string;
    question: string;
    answer: any;
  }[];
}

const formResponseSchema = new Schema<IFormResponse>(
  {
    form: {
      type: Schema.ObjectId,
      ref: 'Form',
      required: true,
    },
    response: [
      {
        elementId: String,
        elementType: String,
        question: String,
        answer: Schema.Types.Mixed,
      },
    ],
  },
  {
    timestamps: true,
  },
);

export default model<IFormResponse>('FormResponse', formResponseSchema);
