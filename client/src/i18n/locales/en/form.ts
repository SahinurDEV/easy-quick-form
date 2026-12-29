/**
 * Everything a public form page can show: its buttons and messages, and the
 * widgets of the questions (which the builder's preview shows too). English
 * is the source; keep the keys of every other language identical.
 *
 * `{{name}}` is filled in. A text that depends on a number has `_one` and
 * `_other` forms and gets the number as `{{count}}`.
 */
const form = {
  // The form page
  'form.submit': 'Submit Form',
  'form.next': 'Next',
  'form.back': 'Back',
  'form.clear': 'Clear Form',
  'form.clearTitle': 'Clear Form?',
  'form.clearDescription':
    'Are you sure you want to clear the form? This action is irreversible and will permanently remove all the progress in the current form.',
  'form.clearConfirm': 'Yes, clear form',
  'form.cancel': 'Cancel',
  'form.loading': 'Loading',
  'form.step': 'Step {{current}} of {{total}}',
  'form.progress': 'Progress',
  'form.required': '* Required',
  'form.nextStep': 'Next step',
  'form.nextStepNamed': 'Next step: {{title}}',
  'form.conditional': 'Shown only when its condition is met',

  // Messages of the form page
  'form.error.required': 'Please fill all required fields',
  'form.error.requiredHere': 'This question needs an answer before you go on.',
  'form.error.uploading': 'Please wait until your files are uploaded',
  'form.error.submit': 'Error submitting form',
  'form.error.rateLimit':
    'Too many responses from this network. Please try again in a few minutes.',
  'form.error.filesUnavailable':
    'One or more attached files are no longer available. Please upload them again.',
  'form.turnstile.first': 'Please complete the “I am human” check first',
  'form.turnstile.notLoaded':
    'The “I am human” check could not be loaded. Please reload the page.',
  'form.turnstile.blocked':
    'The “I am human” check could not be loaded. Check your connection, turn off content blockers for this page and reload it.',
  'form.turnstile.failed':
    'The “I am human” check was not completed. Please try it again.',
  'form.turnstile.unavailable':
    'The “I am human” check could not be confirmed right now. Your answers were not sent. Please try again in a moment.',

  // After submitting, and a closed form
  'form.thankYou': 'Your response has been recorded.',
  'form.redirecting': 'Thank you. Taking you to {{host}}…',
  'form.continueNow': 'Continue now',
  'form.submitAnother': 'Submit another response',
  'form.closed': 'The form is no longer accepting submissions',

  // Questions
  'field.singleLine': 'Single line text',
  'field.number': 'Number',
  'field.multiLine': 'Multi line text...',
  'field.select': 'Select an option...',
  'field.search': 'Search an option...',
  'field.noOption': 'No option found.',
  'field.pickDate': 'Pick a date',
  'field.pickDateRange': 'Pick a date range',
  'calendar.previousMonth': 'Go to previous month',
  'calendar.nextMonth': 'Go to next month',
  'calendar.month': 'Month: ',
  'calendar.year': 'Year: ',

  // File upload question
  'upload.choose_one': 'Choose file',
  'upload.choose_other': 'Choose files',
  'upload.hint': '{{types}} · up to {{size}} MB',
  'upload.hintMany':
    '{{types}} · up to {{size}} MB each · at most {{count}} files',
  'upload.uploading': 'Uploading…',
  'upload.remove': 'Remove {{name}}',
  'upload.tooMany_one': 'You can attach at most {{count}} file here',
  'upload.tooMany_other': 'You can attach at most {{count}} files here',
  'upload.notAllowed': '"{{name}}" is not an allowed type of file ({{types}})',
  'upload.empty': '"{{name}}" is empty',
  'upload.tooLarge': '"{{name}}" is larger than {{size}} MB',
  'upload.failed': 'Could not upload "{{name}}". {{reason}}',
  'upload.reason.retry': 'Please try again.',
  'upload.reason.tooLarge': 'The file is too large. The limit is {{size}} MB.',
  'upload.reason.type': 'This type of file is not allowed here.',
  'upload.reason.empty': 'The file is empty.',
  'upload.reason.rateLimit':
    'Too many uploads from this network. Please try again in a few minutes.',
  'upload.reason.unavailable':
    'File uploads are temporarily unavailable. Please try again later.',
  'upload.reason.closed': 'The form is no longer accepting submissions.',

  // Rich text answer
  'editor.placeholder': 'Write something …',
  'editor.undo': 'Undo',
  'editor.redo': 'Redo',
  'editor.textStyle': 'Text style',
  'editor.paragraph': 'Paragraph',
  'editor.heading': 'Heading {{level}}',
  'editor.bold': 'Bold',
  'editor.italic': 'Italic',
  'editor.underline': 'Underline',
  'editor.strikethrough': 'Strikethrough',
  'editor.blockquote': 'Blockquote',
  'editor.code': 'Code',
  'editor.codeBlock': 'Code block',
  'editor.bulletList': 'Bullet list',
  'editor.orderedList': 'Ordered list',
  'editor.horizontalLine': 'Horizontal line',
  'editor.clearFormatting': 'Clear formatting',

  // Shared pieces
  'theme.toggle': 'Toggle theme',
  'theme.light': 'Light',
  'theme.dark': 'Dark',
  'theme.system': 'System',
  'dialog.close': 'Close',
  'error.notFound': 'Page Not Found',
  'error.goHome': 'Go Home',
  'error.generic':
    'Oops! Something went wrong. Please refresh or try again later!',
  'error.image': 'Error',
};

export default form;
