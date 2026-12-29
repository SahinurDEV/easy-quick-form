import { z } from 'zod';

/**
 * Zod v4 replacement for v3's `required_error`: only customise the message
 * when the value is missing, keep Zod's default message for wrong types.
 */
const required = (message: string) => ({
  error: (issue: { input?: unknown }) =>
    issue.input === undefined ? message : undefined,
});

const password = z
  .string({ ...required('Please provide a password') })
  .regex(new RegExp('.*[A-Z].*'), 'Must contain a uppercase character')
  .regex(new RegExp('.*[a-z].*'), 'Must contain a lowercase character')
  .regex(new RegExp('.*\\d.*'), 'Must contain a number')
  .regex(
    new RegExp('.*[`~<>?,./!@#$%^&*()\\-_+="\'|{}\\[\\];:\\\\].*'),
    'Must contain a special character',
  )
  .min(8, 'Password must be at least 8 characters');

export const registerSchema = z
  .object({
    name: z
      .string({ ...required('Please tell us your name') })
      .trim()
      .min(1, 'Please tell us your name')
      .max(30),
    email: z
      .string({ ...required('Please provide your email') })
      .email('Please enter a valid email'),
    password,
    cPassword: z.string({ ...required('Please confirm your password') }),
  })
  .refine(({ password, cPassword }) => password === cPassword, {
    path: ['cPassword'],
    message: 'Password and Confirm password must match',
  });

export const loginSchema = z.object({
  email: z
    .string({ ...required('Please provide your email') })
    .email('Please enter a valid email'),
  password: z
    .string({ ...required('Please provide a password') })
    .min(1, 'Please provide a password'),
});

export const forgotPasswordSchema = z.object({
  email: z
    .string({ ...required('Please provide your email') })
    .email('Please enter a valid email'),
});

export const resetPasswordSchema = z
  .object({
    newPassword: password,
    cNewPassword: z.string({
      ...required('Please confirm your new password'),
    }),
  })
  .refine(({ newPassword, cNewPassword }) => newPassword === cNewPassword, {
    path: ['cNewPassword'],
    message: 'New password and Confirm password must match',
  });

export const changePasswordSchema = z
  .object({
    oldPassword: z.string({ ...required('Please provide old password') }),
    newPassword: password,
    cNewPassword: z.string({
      ...required('Please confirm your new password'),
    }),
  })
  .refine(({ newPassword, cNewPassword }) => newPassword === cNewPassword, {
    path: ['cNewPassword'],
    message: 'New password and Confirm password must match',
  });

export const userProfileSchema = z.object({
  name: z
    .string({ ...required('Please tell us your name') })
    .trim()
    .min(1, 'Please tell us your name')
    .max(30)
    .optional(),
  email: z
    .string({ ...required('Please provide your email') })
    .email('Please enter a valid email')
    .optional(),
});

export const createFormSchema = z.object({
  name: z
    .string({ ...required('Please provide a form name') })
    .trim()
    .min(1, 'Please provide a form name'),
  elements: z
    .array(z.unknown(), {
      ...required('Please provide form elements'),
    })
    .min(1, 'Please provide at least one form element'),
});

const isHttpUrl = (value: string) => {
  try {
    const { protocol } = new URL(value);
    return protocol === 'http:' || protocol === 'https:';
  } catch {
    return false;
  }
};

// Per-form owner notifications. An empty (or null) webhookUrl removes the
// webhook. The server additionally checks that the URL points to a public
// address before saving it.
export const formNotificationsSchema = z.object({
  emailOnResponse: z.boolean().optional(),
  webhookUrl: z
    .string()
    .trim()
    .max(2048, 'The URL is too long')
    .refine(
      value => value === '' || isHttpUrl(value),
      'Enter a valid URL starting with http:// or https://',
    )
    .nullable()
    .optional(),
});

// Per-form submission settings (owner only): spam protection and limits on
// how many responses a form takes and until when. `null` removes a limit.
export const FORM_MAX_RESPONSES_LIMIT = 1_000_000;
export const FORM_CLOSED_MESSAGE_MAX_LENGTH = 500;
export const FORM_THANK_YOU_MESSAGE_MAX_LENGTH = 500;
export const FORM_REDIRECT_URL_MAX_LENGTH = 2048;

/**
 * The language of a form's own texts on its public page (buttons, messages;
 * never the owner's questions): one of the languages the interface is
 * translated into, or `auto` for the language of the respondent's browser.
 */
export const FORM_LANGUAGES = ['auto', 'en', 'bn'] as const;
export type FormLanguage = (typeof FORM_LANGUAGES)[number];
export const DEFAULT_FORM_LANGUAGE: FormLanguage = 'auto';

export const isFormLanguage = (value: unknown): value is FormLanguage =>
  typeof value === 'string' &&
  (FORM_LANGUAGES as readonly string[]).includes(value);

/**
 * A page respondents may be sent to after submitting: an absolute http(s)
 * address without a user name or password in it.
 */
export const isRedirectUrl = (value: string) => {
  try {
    const { protocol, username, password, hostname } = new URL(value);
    return (
      (protocol === 'http:' || protocol === 'https:') &&
      hostname !== '' &&
      username === '' &&
      password === ''
    );
  } catch {
    return false;
  }
};

export const formSubmissionSettingsSchema = z.object({
  turnstileEnabled: z.boolean().optional(),
  maxResponses: z
    .number()
    .int('Enter a whole number')
    .min(1, 'Enter a number of at least 1')
    .max(
      FORM_MAX_RESPONSES_LIMIT,
      `Enter a number up to ${FORM_MAX_RESPONSES_LIMIT}`,
    )
    .nullable()
    .optional(),
  // An ISO 8601 date and time, e.g. "2027-01-31T17:00:00.000Z".
  closesAt: z
    .string()
    .max(40)
    .refine(
      value =>
        /^\d{4}-\d{2}-\d{2}T/.test(value) && !Number.isNaN(Date.parse(value)),
      'Enter a valid date and time',
    )
    .nullable()
    .optional(),
  closedMessage: z
    .string()
    .trim()
    .max(
      FORM_CLOSED_MESSAGE_MAX_LENGTH,
      `Keep the message under ${FORM_CLOSED_MESSAGE_MAX_LENGTH} characters`,
    )
    .nullable()
    .optional(),
  // What respondents see after submitting: this text, or (when set) a
  // redirect to another page. null or '' brings back the default.
  thankYouMessage: z
    .string()
    .trim()
    .max(
      FORM_THANK_YOU_MESSAGE_MAX_LENGTH,
      `Keep the message under ${FORM_THANK_YOU_MESSAGE_MAX_LENGTH} characters`,
    )
    .nullable()
    .optional(),
  redirectUrl: z
    .string()
    .trim()
    .max(FORM_REDIRECT_URL_MAX_LENGTH, 'The URL is too long')
    .refine(
      value => value === '' || isRedirectUrl(value),
      'Enter a full address starting with http:// or https://',
    )
    .nullable()
    .optional(),
  // Offer a "Submit another response" link after submitting.
  allowAnotherResponse: z.boolean().optional(),
  // The language of the form page's own texts.
  language: z
    .enum(FORM_LANGUAGES, 'Choose one of the listed languages')
    .optional(),
});

// ---------------------------------------------------------------------------
// "File upload" form element
// ---------------------------------------------------------------------------

export const FILE_UPLOAD_ELEMENT_TYPE = 'file-upload';

/**
 * Every file type a respondent may upload: extension -> kind and the one MIME
 * type it is accepted and served with. This is a fixed allow-list. Anything
 * that a browser could run or render as a page (svg, html, js, executables)
 * is deliberately absent, and so are formats without a recognisable signature
 * (txt, csv) or that cannot be told apart from installers (legacy doc/xls/ppt).
 */
export const FILE_UPLOAD_TYPES = {
  jpg: { kind: 'images', mime: 'image/jpeg' },
  jpeg: { kind: 'images', mime: 'image/jpeg' },
  png: { kind: 'images', mime: 'image/png' },
  gif: { kind: 'images', mime: 'image/gif' },
  webp: { kind: 'images', mime: 'image/webp' },
  pdf: { kind: 'pdf', mime: 'application/pdf' },
  docx: {
    kind: 'documents',
    mime: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  },
  xlsx: {
    kind: 'documents',
    mime: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  },
  pptx: {
    kind: 'documents',
    mime: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  },
  odt: {
    kind: 'documents',
    mime: 'application/vnd.oasis.opendocument.text',
  },
} as const;

export type FileUploadExtension = keyof typeof FILE_UPLOAD_TYPES;

export const FILE_UPLOAD_KINDS = ['images', 'pdf', 'documents'] as const;
export type FileUploadKind = (typeof FILE_UPLOAD_KINDS)[number];

export const FILE_UPLOAD_MIN_FILES = 1;
export const FILE_UPLOAD_MAX_FILES = 5;
export const FILE_UPLOAD_MIN_SIZE_MB = 1;
/** Upper bound for the server's own limit (UPLOAD_MAX_FILE_MB). */
export const FILE_UPLOAD_MAX_SIZE_MB = 25;
export const FILE_UPLOAD_DEFAULT_SIZE_MB = 5;

export interface FileUploadSettings {
  kinds: FileUploadKind[];
  maxSizeMb: number;
  maxFiles: number;
}

export const FILE_UPLOAD_DEFAULT_SETTINGS: FileUploadSettings = {
  kinds: ['images', 'pdf'],
  maxSizeMb: FILE_UPLOAD_DEFAULT_SIZE_MB,
  maxFiles: 1,
};

export const fileUploadSettingsSchema = z.object({
  kinds: z
    .array(z.enum(FILE_UPLOAD_KINDS))
    .min(1, 'Allow at least one kind of file')
    .max(FILE_UPLOAD_KINDS.length)
    .refine(kinds => new Set(kinds).size === kinds.length, 'Duplicate kind'),
  maxSizeMb: z
    .number()
    .int()
    .min(FILE_UPLOAD_MIN_SIZE_MB)
    .max(FILE_UPLOAD_MAX_SIZE_MB),
  maxFiles: z
    .number()
    .int()
    .min(FILE_UPLOAD_MIN_FILES)
    .max(FILE_UPLOAD_MAX_FILES),
});

/** The extensions (without the dot) allowed for the given kinds. */
export const fileUploadExtensions = (
  kinds: readonly FileUploadKind[],
): FileUploadExtension[] =>
  (Object.keys(FILE_UPLOAD_TYPES) as FileUploadExtension[]).filter(extension =>
    kinds.includes(FILE_UPLOAD_TYPES[extension].kind),
  );

// ---------------------------------------------------------------------------
// "Page break" form element
// ---------------------------------------------------------------------------

/**
 * Splits a form into steps: the elements after a page break are the next
 * step, and its label, when it has one, is the title of that step. It is
 * never a question: it takes no answer and is not part of a response.
 */
export const PAGE_BREAK_ELEMENT_TYPE = 'page-break';

export * from './conditionalLogic.js';
