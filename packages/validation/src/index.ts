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
