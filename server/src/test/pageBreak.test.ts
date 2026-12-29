import { beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import { PAGE_BREAK_ELEMENT_TYPE } from '@form-builder/validation';
import app from '../app';
import { createUser } from './helpers';
import FormResponse from '../models/formResponseModel';

const auth = (token: string) => ({ Authorization: `Bearer ${token}` });

const name = {
  id: 'name',
  type: 'single-line',
  label: '<p>Name</p>',
  required: true,
};
const company = {
  id: 'company',
  type: 'checkbox',
  label: '<p>I represent a company</p>',
  required: false,
};
const step2 = {
  id: 'step-2',
  type: 'page-break',
  label: '<p>Company</p>',
  required: false,
};
const employees = {
  id: 'employees',
  type: 'number',
  label: '<p>Employees</p>',
  required: true,
  visibility: {
    match: 'all',
    conditions: [{ source: 'company', operator: 'is_checked' }],
  },
};
const step3 = { id: 'step-3', type: 'page-break', label: '', required: false };
const notes = {
  id: 'notes',
  type: 'multi-line',
  label: '<p>Notes</p>',
  required: false,
};
const elements = [name, company, step2, employees, step3, notes];

const entry = (
  element: { id: string; type: string; label: string },
  answer: unknown,
) => ({
  elementId: element.id,
  elementType: element.type,
  question: element.label,
  answer,
});

describe('Page breaks (multi-step forms)', () => {
  let token: string;

  beforeEach(async () => {
    token = (await createUser('owner@example.com')).accessToken;
  });

  const createForm = (formElements: unknown[]) =>
    request(app)
      .post('/api/v1/forms')
      .set(auth(token))
      .send({ name: 'Sign up', elements: formElements });
  const formWith = async (formElements: unknown[]) =>
    (await createForm(formElements)).body.data.form._id as string;
  const submit = (formId: string, response: unknown) =>
    request(app).post(`/api/v1/forms/${formId}/responses`).send({ response });
  const stored = async (formId: string) =>
    (await FormResponse.find({ form: formId }).lean()).map(({ response }) =>
      response.map(({ elementId, answer }) => [elementId, answer]),
    );

  it('is the type the shared package names', () => {
    expect(PAGE_BREAK_ELEMENT_TYPE).toBe('page-break');
  });

  it('accepts page breaks in a form and gives them to the form page', async () => {
    const res = await createForm(elements);
    expect(res.status).toBe(201);

    const view = await request(app).get(
      `/api/v1/forms/${res.body.data.form._id}`,
    );
    expect(
      view.body.data.form.elements.map(({ type }: { type: string }) => type),
    ).toEqual([
      'single-line',
      'checkbox',
      'page-break',
      'number',
      'page-break',
      'multi-line',
    ]);
    expect(view.body.data.form.elements[2]).toEqual(step2);
  });

  it('never stores a page break as required or conditional', async () => {
    const res = await createForm([
      name,
      company,
      { ...step2, required: true, visibility: employees.visibility },
      notes,
    ]);

    expect(res.status).toBe(201);
    expect(res.body.data.form.elements[2]).toEqual(step2);

    const updated = await request(app)
      .patch(`/api/v1/forms/${res.body.data.form._id}`)
      .set(auth(token))
      .send({ elements: [name, { ...step3, required: true }, notes] });
    expect(updated.status).toBe(200);
    expect(updated.body.data.form.elements[1]).toEqual(step3);
  });

  it('stores the answers of every step and nothing for the page breaks', async () => {
    const formId = await formWith(elements);

    const res = await submit(formId, [
      entry(name, 'Ada'),
      entry(company, true),
      entry(step2, 'a step is not a question'),
      entry(employees, '40'),
      // Whatever a client calls it.
      { ...entry(step3, null), elementType: 'single-line' },
      { elementType: 'page-break', question: 'No id', answer: 'x' },
      entry(notes, 'Hello'),
    ]);

    expect(res.status).toBe(201);
    expect(await stored(formId)).toEqual([
      [
        ['name', 'Ada'],
        ['company', true],
        ['employees', '40'],
        ['notes', 'Hello'],
      ],
    ]);
    expect(
      res.body.data.response.response.map(
        (item: { elementType: string }) => item.elementType,
      ),
    ).not.toContain('page-break');
  });

  it('does not ask for an answer to a page break', async () => {
    // Stored by an older or foreign client as required: still not a question.
    const formId = await formWith([name, step2, notes]);
    await request(app)
      .patch(`/api/v1/forms/${formId}`)
      .set(auth(token))
      .send({ elements: [name, { ...step2, required: true }, notes] });

    expect((await submit(formId, [entry(name, 'Ada')])).status).toBe(201);
  });

  it('applies required and conditional logic across steps as on one page', async () => {
    const formId = await formWith(elements);

    // "Employees" on step 2 is shown and required for a company.
    const missing = await submit(formId, [
      entry(name, 'Ada'),
      entry(company, true),
    ]);
    expect(missing.status).toBe(400);
    expect(missing.body.errors).toEqual({
      response: ['Element employees is required'],
    });

    // Not a company: the whole step is skipped and its answer dropped.
    const skipped = await submit(formId, [
      entry(name, 'Ada'),
      entry(company, false),
      entry(employees, '40'),
    ]);
    expect(skipped.status).toBe(201);
    expect(await stored(formId)).toEqual([
      [
        ['name', 'Ada'],
        ['company', false],
      ],
    ]);
  });

  it('keeps page breaks out of the summary', async () => {
    const formId = await formWith(elements);
    await submit(formId, [entry(name, 'Ada'), entry(notes, 'Hi')]).expect(201);
    // Even one that got into the database some other way.
    await FormResponse.create({
      form: formId,
      response: [entry(name, 'Bob'), entry(step2, 'stray')],
    });

    const res = await request(app)
      .get(`/api/v1/forms/${formId}/responses/summary`)
      .set(auth(token));

    expect(res.status).toBe(200);
    expect(res.body.data.summary.total).toBe(2);
    expect(
      res.body.data.summary.questions.map(
        (question: { elementId: string; answered: number }) => [
          question.elementId,
          question.answered,
        ],
      ),
    ).toEqual([
      ['name', 2],
      ['notes', 1],
    ]);
  });

  it('leaves a form without page breaks as it was', async () => {
    const formId = await formWith([name, notes]);

    const res = await submit(formId, [entry(name, 'Ada'), entry(notes, null)]);
    expect(res.status).toBe(201);
    expect(await stored(formId)).toEqual([
      [
        ['name', 'Ada'],
        ['notes', null],
      ],
    ]);
  });
});
