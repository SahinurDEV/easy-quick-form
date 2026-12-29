import {
  DEFAULT_FORM_LANGUAGE,
  isFormLanguage,
  isRedirectUrl,
  type FormLanguage,
} from '@form-builder/validation';
import type { IFormSubmissionSettings } from '../models/formModel';

export const DEFAULT_THANK_YOU_MESSAGE = 'Your response has been recorded.';

/**
 * The language of the form page's own texts (never of the questions): one
 * language, or 'auto' for the respondent's browser. Public: the form page
 * needs it. Anything else that got stored reads as 'auto'.
 */
export const formLanguage = (form: {
  submission?: IFormSubmissionSettings | null;
}): FormLanguage => {
  const language = form.submission?.language;
  return isFormLanguage(language) ? language : DEFAULT_FORM_LANGUAGE;
};

/**
 * What the form page does after a response was submitted. Public: every
 * respondent gets to see it anyway. The redirect address is checked again
 * here, so nothing but a stored http(s) address can ever be sent out.
 */
export const afterSubmitSettings = (form: {
  submission?: IFormSubmissionSettings | null;
}) => {
  const { thankYouMessage, redirectUrl, allowAnother } = form.submission ?? {};

  return {
    message: thankYouMessage?.trim() || null,
    redirectUrl: redirectUrl && isRedirectUrl(redirectUrl) ? redirectUrl : null,
    allowAnother: allowAnother !== false,
  };
};
