import { Schema, Types, model } from 'mongoose';

/**
 * One file uploaded through a public form. The document id is a random,
 * server-generated value and is also the name of the file on disk, so the
 * client's file name never touches the file system.
 */
export interface IFormUpload {
  _id: string;
  form: Types.ObjectId;
  /** The `file-upload` element of the form the file was uploaded for. */
  elementId: string;
  /** Null until a submitted response claims the file. */
  response: Types.ObjectId | null;
  /** Sanitised client file name. Metadata only, never used as a path. */
  originalName: string;
  /** From the allow-list, after the content was checked. */
  mimeType: string;
  size: number;
  createdAt: Date;
  updatedAt: Date;
}

const formUploadSchema = new Schema<IFormUpload>(
  {
    _id: { type: String, required: true },
    form: { type: Schema.ObjectId, ref: 'Form', required: true, index: true },
    elementId: { type: String, required: true },
    response: {
      type: Schema.ObjectId,
      ref: 'FormResponse',
      default: null,
      index: true,
    },
    originalName: { type: String, required: true },
    mimeType: { type: String, required: true },
    size: { type: Number, required: true },
  },
  { timestamps: true },
);

export default model<IFormUpload>('FormUpload', formUploadSchema);
