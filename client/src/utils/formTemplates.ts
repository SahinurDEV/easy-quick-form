import { v4 as uuid } from 'uuid';
import type { FormElementsType } from '@form-builder/validation/types';
import {
  FILE_UPLOAD_DEFAULT_SETTINGS,
  FILE_UPLOAD_ELEMENT_TYPE,
} from './fileUpload';

/** Element types that carry a list of options. */
export const OPTION_ELEMENT_TYPES = [
  'checklist',
  'multi-choice',
  'dropdown',
  'combobox',
];

/** Element types the builder has no "Required" toggle for. */
export const NON_REQUIRABLE_ELEMENT_TYPES = [
  'heading',
  'description',
  'page-break',
  'checkbox',
  'switch',
];

/** Every element type the builder can render. */
export const FORM_ELEMENT_TYPES = [
  'heading',
  'description',
  // Starts a new step; its label is the title of that step.
  'page-break',
  'single-line',
  'number',
  'multi-line',
  'rich-text',
  ...OPTION_ELEMENT_TYPES,
  'checkbox',
  'switch',
  'date',
  'date-range',
  'time',
  'file-upload',
];

export interface TemplateElement {
  label: string;
  type: string;
  required?: boolean;
  /** Option labels, only for the types in `OPTION_ELEMENT_TYPES`. */
  options?: string[];
}

export interface FormTemplate {
  id: string;
  name: string;
  description: string;
  elements: TemplateElement[];
}

/**
 * Ready-made starting points for the builder. They hold no ids on purpose:
 * `createTemplateElements` generates fresh ones each time a template is used.
 */
export const formTemplates: FormTemplate[] = [
  {
    id: 'contact',
    name: 'Contact form',
    description: 'Name, email and a message, for a "get in touch" page.',
    elements: [
      { label: 'Contact us', type: 'heading' },
      {
        label: 'Send us a message and we will get back to you soon.',
        type: 'description',
      },
      { label: 'Full name', type: 'single-line', required: true },
      { label: 'Email address', type: 'single-line', required: true },
      { label: 'Phone number', type: 'single-line' },
      {
        label: 'What is your message about?',
        type: 'dropdown',
        options: ['General question', 'Support', 'Sales', 'Other'],
      },
      { label: 'Message', type: 'multi-line', required: true },
    ],
  },
  {
    id: 'feedback',
    name: 'Feedback survey',
    description: 'Ask people how satisfied they are and what to improve.',
    elements: [
      { label: 'Share your feedback', type: 'heading' },
      {
        label: 'It takes about two minutes and helps us improve.',
        type: 'description',
      },
      {
        label: 'How satisfied are you overall?',
        type: 'multi-choice',
        required: true,
        options: [
          'Very satisfied',
          'Satisfied',
          'Neutral',
          'Unsatisfied',
          'Very unsatisfied',
        ],
      },
      {
        label: 'What did you like?',
        type: 'checklist',
        options: ['Quality', 'Price', 'Ease of use', 'Customer support'],
      },
      { label: 'What could we do better?', type: 'multi-line' },
      {
        label: 'How likely are you to recommend us? (0 to 10)',
        type: 'number',
      },
      { label: 'You may contact me about my feedback', type: 'checkbox' },
    ],
  },
  {
    id: 'event-registration',
    name: 'Event registration',
    description: 'Collect attendee details, ticket type and preferences.',
    elements: [
      { label: 'Event registration', type: 'heading' },
      {
        label: 'Fill in your details to reserve your place.',
        type: 'description',
      },
      { label: 'Full name', type: 'single-line', required: true },
      { label: 'Email address', type: 'single-line', required: true },
      {
        label: 'Ticket type',
        type: 'dropdown',
        required: true,
        options: ['General admission', 'Student', 'VIP'],
      },
      { label: 'Number of guests', type: 'number' },
      { label: 'Which day will you attend?', type: 'date', required: true },
      {
        label: 'Dietary requirements',
        type: 'checklist',
        options: ['Vegetarian', 'Vegan', 'Halal', 'Gluten-free'],
      },
      { label: 'Anything else we should know?', type: 'multi-line' },
      { label: 'Send me updates about future events', type: 'switch' },
    ],
  },
  {
    id: 'quiz',
    name: 'Simple quiz',
    description: 'A short general-knowledge quiz you can rewrite.',
    elements: [
      { label: 'General knowledge quiz', type: 'heading' },
      {
        label: 'Answer every question. Good luck!',
        type: 'description',
      },
      { label: 'Your name', type: 'single-line', required: true },
      {
        label: 'Which planet is known as the Red Planet?',
        type: 'multi-choice',
        required: true,
        options: ['Venus', 'Mars', 'Jupiter', 'Saturn'],
      },
      {
        label: 'How many continents are there?',
        type: 'multi-choice',
        required: true,
        options: ['5', '6', '7', '8'],
      },
      {
        label: 'Which of these are prime numbers?',
        type: 'checklist',
        required: true,
        options: ['2', '9', '11', '15'],
      },
      { label: 'What is 12 × 12?', type: 'number', required: true },
    ],
  },
  {
    id: 'job-application',
    name: 'Job application in 3 steps',
    description:
      'A multi-step form: about you, your experience, then the details.',
    elements: [
      { label: 'About you', type: 'page-break' },
      {
        label: 'Tell us who you are. It takes about five minutes.',
        type: 'description',
      },
      { label: 'Full name', type: 'single-line', required: true },
      { label: 'Email address', type: 'single-line', required: true },
      { label: 'Phone number', type: 'single-line' },
      { label: 'Your experience', type: 'page-break' },
      {
        label: 'Which role are you applying for?',
        type: 'dropdown',
        required: true,
        options: ['Design', 'Engineering', 'Marketing', 'Support'],
      },
      { label: 'Years of experience', type: 'number', required: true },
      {
        label: 'Why do you want to work with us?',
        type: 'multi-line',
        required: true,
      },
      { label: 'Last details', type: 'page-break' },
      { label: 'When could you start?', type: 'date' },
      {
        label: 'How did you hear about us?',
        type: 'multi-choice',
        options: ['A friend', 'Social media', 'Job board', 'Other'],
      },
      { label: 'Your CV', type: 'file-upload' },
      { label: 'You may keep my application on file', type: 'checkbox' },
    ],
  },
];

/** Builds store-ready elements from a template, with new ids on every call. */
export function createTemplateElements(
  template: FormTemplate,
): FormElementsType[] {
  return template.elements.map(({ label, type, required, options }) => ({
    id: uuid(),
    label,
    type,
    required: required ?? false,
    options: options?.map(optionLabel => ({
      label: optionLabel,
      value: uuid(),
    })),
    // The same settings a File Upload element gets when it is dragged in.
    ...(type === FILE_UPLOAD_ELEMENT_TYPE
      ? { fileUpload: { ...FILE_UPLOAD_DEFAULT_SETTINGS } }
      : {}),
  }));
}
