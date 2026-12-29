import { v4 as uuid } from 'uuid';
import type { FormElementsType } from '@form-builder/validation/types';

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
  'checkbox',
  'switch',
];

/** Every element type the builder can render. */
export const FORM_ELEMENT_TYPES = [
  'heading',
  'description',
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
  }));
}
