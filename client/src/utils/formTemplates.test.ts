import { beforeEach, describe, expect, it } from 'vitest';
import {
  FORM_ELEMENT_TYPES,
  NON_REQUIRABLE_ELEMENT_TYPES,
  OPTION_ELEMENT_TYPES,
  createTemplateElements,
  formTemplates,
} from './formTemplates';
import { useFormPlaygroundStore } from '../stores/formPlaygroundStore';
import { FILE_UPLOAD_DEFAULT_SETTINGS } from './fileUpload';
import { splitIntoSteps } from './steps';

const allIds = (elements: ReturnType<typeof createTemplateElements>) =>
  elements.flatMap(({ id, options }) => [
    id,
    ...(options?.map(({ value }) => value) ?? []),
  ]);

describe('form templates data', () => {
  it('offers the five starter templates with unique ids', () => {
    const ids = formTemplates.map(({ id }) => id);
    expect(ids).toEqual([
      'contact',
      'feedback',
      'event-registration',
      'quiz',
      'job-application',
    ]);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it.each(formTemplates)('$name is valid', template => {
    expect(template.name.trim()).not.toBe('');
    expect(template.description.trim()).not.toBe('');
    expect(template.elements.length).toBeGreaterThan(0);

    for (const { label, type, required, options } of template.elements) {
      expect(label.trim()).not.toBe('');
      expect(FORM_ELEMENT_TYPES).toContain(type);

      if (OPTION_ELEMENT_TYPES.includes(type)) {
        expect(options?.length).toBeGreaterThanOrEqual(2);
        expect(options?.every(option => option.trim() !== '')).toBe(true);
        expect(new Set(options).size).toBe(options?.length);
      } else expect(options).toBeUndefined();

      if (NON_REQUIRABLE_ELEMENT_TYPES.includes(type))
        expect(required ?? false).toBe(false);
    }
  });
});

describe('the multi-step template', () => {
  const template = formTemplates.find(({ id }) => id === 'job-application')!;

  it('is split into three titled steps, each with questions', () => {
    const steps = splitIntoSteps(createTemplateElements(template));

    expect(steps.map(({ title }) => title)).toEqual([
      'About you',
      'Your experience',
      'Last details',
    ]);
    for (const step of steps)
      expect(
        step.elements.some(
          ({ type }) => !NON_REQUIRABLE_ELEMENT_TYPES.includes(type),
        ),
      ).toBe(true);
  });

  it('gives its file upload question the settings the server asks for', () => {
    const upload = createTemplateElements(template).find(
      ({ type }) => type === 'file-upload',
    );
    expect(upload?.fileUpload).toEqual(FILE_UPLOAD_DEFAULT_SETTINGS);
    // Other elements carry none.
    expect(
      createTemplateElements(template).filter(element => element.fileUpload),
    ).toHaveLength(1);
  });

  it('is the only template with page breaks', () => {
    expect(
      formTemplates
        .filter(({ elements }) =>
          elements.some(({ type }) => type === 'page-break'),
        )
        .map(({ id }) => id),
    ).toEqual(['job-application']);
  });
});

describe('createTemplateElements', () => {
  it.each(formTemplates)('builds store elements for $name', template => {
    const elements = createTemplateElements(template);

    expect(elements).toHaveLength(template.elements.length);
    elements.forEach((element, i) => {
      const source = template.elements[i];
      expect(element.label).toBe(source.label);
      expect(element.type).toBe(source.type);
      expect(element.required).toBe(source.required ?? false);
      expect(element.options?.map(({ label }) => label)).toEqual(
        source.options,
      );
    });

    const ids = allIds(elements);
    expect(ids.every(id => typeof id === 'string' && id !== '')).toBe(true);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('generates new element and option ids on every use', () => {
    const [template] = formTemplates;
    const first = allIds(createTemplateElements(template));
    const second = allIds(createTemplateElements(template));
    expect(first.filter(id => second.includes(id))).toEqual([]);
  });
});

describe('applying a template to the playground store', () => {
  beforeEach(() => useFormPlaygroundStore.getState().removeAllFormElements());

  it('fills the store and keeps the elements editable', () => {
    const template = formTemplates.find(({ id }) => id === 'feedback')!;
    const { setFormElements } = useFormPlaygroundStore.getState();

    setFormElements(createTemplateElements(template));
    const applied = useFormPlaygroundStore.getState().formElements;
    expect(applied.map(({ label }) => label)).toEqual(
      template.elements.map(({ label }) => label),
    );

    const choice = applied.find(({ type }) => type === 'multi-choice')!;
    const store = useFormPlaygroundStore.getState();
    store.updateLabel(choice.id, 'Changed');
    store.addOption(choice.id);
    store.deleteOption(choice.id, choice.options![0].value);

    const updated = useFormPlaygroundStore
      .getState()
      .formElements.find(({ id }) => id === choice.id)!;
    expect(updated.label).toBe('Changed');
    expect(updated.options).toHaveLength(choice.options!.length);
    expect(updated.options![0].label).toBe(choice.options![1].label);
  });

  it('replaces the store with fresh ids when applied again', () => {
    const [template] = formTemplates;
    const { setFormElements } = useFormPlaygroundStore.getState();

    setFormElements(createTemplateElements(template));
    const first = allIds(useFormPlaygroundStore.getState().formElements);
    setFormElements(createTemplateElements(template));
    const second = allIds(useFormPlaygroundStore.getState().formElements);

    expect(second).toHaveLength(first.length);
    expect(first.filter(id => second.includes(id))).toEqual([]);
  });
});
