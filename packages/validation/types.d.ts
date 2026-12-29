export interface FileUploadElementSettings {
  /** Allowed kinds of file, from a fixed list. */
  kinds: ('images' | 'pdf' | 'documents')[];
  /** Largest accepted file in megabytes; the server caps it. */
  maxSizeMb: number;
  /** How many files one response may attach (1-5). */
  maxFiles: number;
}

export interface FormElementsType {
  id: string;
  label: string;
  type: string;
  required: boolean;
  options?: { label: string; value: string }[];
  /** Only for the `file-upload` element. */
  fileUpload?: FileUploadElementSettings;
}

/** A stored answer of a `file-upload` element: one entry per attached file. */
export interface UploadedFileAnswer {
  id: string;
  name: string;
  size: number;
  type: string;
}
