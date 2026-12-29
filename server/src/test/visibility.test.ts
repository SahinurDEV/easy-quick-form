import { beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import app from '../app';
import { createUser } from './helpers';
import FormResponse from '../models/formResponseModel';

const auth = (token: string) => ({ Authorization: `Bearer ${token}` });

const plan = {
  id: 'plan',
  type: 'dropdown',
  label: '<p>Plan</p>',
  required: true,
  options: [
    { label: 'Free', value: 'opt-free' },
    { label: 'Team', value: 'opt-team' },
  ],
};
const seats = {
  id: 'seats',
  type: 'number',
  label: '<p>Seats</p>',
  required: true,
  visibility: {
    match: 'all',
    conditions: [{ source: 'plan', operator: 'is', value: 'opt-team' }],
  },
};
const invoice = {
  id: 'invoice',
  type: 'single-line',
  label: '<p>Invoice address</p>',
  required: true,
  visibility: {
    match: 'all',
    conditions: [{ source: 'seats', operator: 'gte', value: 10 }],
  },
};
const note = {
  id: 'note',
  type: 'multi-line',
  label: '<p>Note</p>',
  required: false,
};

const entry = (
  element: { id: string; type: string; label: string },
  answer: unknown,
) => ({
  elementId: element.id,
  elementType: element.type,
  question: element.label,
  answer,
});

describe('Conditional logic API', () => {
  let token: string;

  beforeEach(async () => {
    token = (await createUser('owner@example.com')).accessToken;
  });

  const createForm = (elements: unknown[]) =>
    request(app)
      .post('/api/v1/forms')
      .set(auth(token))
      .send({ name: 'Order', elements });
  const formWith = async (elements: unknown[]) =>
    (await createForm(elements)).body.data.form._id as string;
  const submit = (formId: string, response: unknown) =>
    request(app).post(`/api/v1/forms/${formId}/responses`).send({ response });
  const stored = async (formId: string) =>
    (await FormResponse.find({ form: formId }).lean()).map(({ response }) =>
      Object.fromEntries(
        response.map(({ elementId, answer }) => [elementId, answer]),
      ),
    );

  describe('saving a form', () => {
    it('stores a rule and gives it to the form page', async () => {
      const formId = await formWith([plan, seats]);

      const res = await request(app).get(`/api/v1/forms/${formId}`);
      expect(res.body.data.form.elements[1].visibility).toEqual(
        seats.visibility,
      );
      expect(res.body.data.form.elements[0]).not.toHaveProperty('visibility');
    });

    it('keeps only the fields of a rule it knows', async () => {
      const res = await createForm([
        plan,
        {
          ...seats,
          visibility: {
            ...seats.visibility,
            conditions: [{ ...seats.visibility.conditions[0], script: 'x' }],
            then: 'hide',
          },
        },
      ]);

      expect(res.status).toBe(201);
      expect(res.body.data.form.elements[1].visibility).toEqual(
        seats.visibility,
      );
    });

    it.each([
      ['not an object', 'always'],
      ['an unknown match', { match: 'none', conditions: [] }],
      ['no conditions', { match: 'all', conditions: [] }],
      [
        'an unknown operator',
        { match: 'all', conditions: [{ source: 'plan', operator: 'eval' }] },
      ],
      [
        'nested groups',
        { match: 'all', conditions: [{ match: 'any', conditions: [] }] },
      ],
      [
        'too many conditions',
        {
          match: 'any',
          conditions: Array.from({ length: 11 }, () => ({
            source: 'plan',
            operator: 'is',
            value: 'opt-team',
          })),
        },
      ],
    ])('refuses a rule with %s', async (_name, visibility) => {
      const created = await createForm([plan, { ...seats, visibility }]);
      expect(created.status).toBe(400);
      expect(created.body.message).toMatch(/invalid visibility rule/);

      const formId = await formWith([plan, seats]);
      const updated = await request(app)
        .patch(`/api/v1/forms/${formId}`)
        .set(auth(token))
        .send({ elements: [plan, { ...seats, visibility }] });
      expect(updated.status).toBe(400);
    });

    it('accepts a rule whose source is gone: the question is just shown', async () => {
      const formId = await formWith([seats, note]);

      // Shown, so its "required" counts.
      expect((await submit(formId, [entry(note, 'hi')])).status).toBe(400);
      const res = await submit(formId, [entry(seats, '3'), entry(note, 'hi')]);
      expect(res.status).toBe(201);
      expect(await stored(formId)).toEqual([{ seats: '3', note: 'hi' }]);
    });

    it('removes a rule that is sent as null', async () => {
      const formId = await formWith([plan, seats]);
      const res = await request(app)
        .patch(`/api/v1/forms/${formId}`)
        .set(auth(token))
        .send({ elements: [plan, { ...seats, visibility: null }] });

      expect(res.status).toBe(200);
      expect(res.body.data.form.elements[1]).not.toHaveProperty('visibility');
    });
  });

  describe('submitting', () => {
    it('drops answers to questions that are hidden for the given answers', async () => {
      const formId = await formWith([plan, seats, invoice, note]);

      // "Free" hides Seats, and with it Invoice address.
      const res = await submit(formId, [
        entry(plan, 'Free'),
        entry(seats, '50'),
        entry(invoice, 'Sneaked in'),
        entry(note, 'hello'),
      ]);

      expect(res.status).toBe(201);
      expect(
        res.body.data.response.response.map(
          (item: { elementId: string }) => item.elementId,
        ),
      ).toEqual(['plan', 'note']);
      expect(await stored(formId)).toEqual([{ plan: 'Free', note: 'hello' }]);
    });

    it('keeps the answers of every question that is shown', async () => {
      const formId = await formWith([plan, seats, invoice, note]);

      const res = await submit(formId, [
        entry(plan, 'Team'),
        entry(seats, '12'),
        entry(invoice, '1 Main St'),
        entry(note, null),
      ]);

      expect(res.status).toBe(201);
      expect(await stored(formId)).toEqual([
        { plan: 'Team', seats: '12', invoice: '1 Main St', note: null },
      ]);
    });

    it('does not ask for a required question that is hidden', async () => {
      const formId = await formWith([plan, seats, invoice]);

      expect((await submit(formId, [entry(plan, 'Free')])).status).toBe(201);
      // Seats is shown and answered; below 10 seats Invoice stays hidden.
      expect(
        (await submit(formId, [entry(plan, 'Team'), entry(seats, '3')])).status,
      ).toBe(201);
      expect(await stored(formId)).toEqual([
        { plan: 'Free' },
        { plan: 'Team', seats: '3' },
      ]);
    });

    it('asks for a required question that is shown', async () => {
      const formId = await formWith([plan, seats, invoice]);

      for (const response of [
        [entry(plan, 'Team')],
        [entry(plan, 'Team'), entry(seats, '')],
        [entry(plan, 'Team'), entry(seats, null)],
        [entry(plan, 'Team'), entry(seats, '10')],
        [entry(plan, 'Team'), entry(seats, '10'), entry(invoice, '')],
        [entry(plan, null)],
        [],
      ]) {
        const res = await submit(formId, response);
        expect(res.status, JSON.stringify(response)).toBe(400);
        expect(res.body.message).toBe('Please fill all required fields');
      }
      expect(await FormResponse.countDocuments({ form: formId })).toBe(0);
    });

    it('names the questions that are missing', async () => {
      const formId = await formWith([plan, seats, invoice]);
      const res = await submit(formId, [
        entry(plan, 'Team'),
        entry(seats, '10'),
      ]);

      expect(res.body.errors).toEqual({
        response: ['Element invoice is required'],
      });
    });

    it('does not let an answer to a hidden question satisfy a rule', async () => {
      const formId = await formWith([plan, seats, invoice]);

      // Seats is hidden for "Free", so its 50 must not show Invoice address,
      // and the answer given there is not stored.
      const res = await submit(formId, [
        entry(plan, 'Free'),
        entry(seats, '50'),
        entry(invoice, 'x'),
      ]);
      expect(res.status).toBe(201);
      expect(await stored(formId)).toEqual([{ plan: 'Free' }]);
    });

    it('reads a renamed option by its id', async () => {
      const formId = await formWith([plan, seats]);
      await request(app)
        .patch(`/api/v1/forms/${formId}`)
        .set(auth(token))
        .send({
          elements: [
            {
              ...plan,
              options: [
                plan.options[0],
                { label: 'Business', value: 'opt-team' },
              ],
            },
            seats,
          ],
        })
        .expect(200);

      expect((await submit(formId, [entry(plan, 'Business')])).status).toBe(
        400,
      );
      expect(
        (await submit(formId, [entry(plan, 'Business'), entry(seats, '4')]))
          .status,
      ).toBe(201);
    });

    it('does not claim files for a hidden file question', async () => {
      const upload = {
        id: 'cv',
        type: 'file-upload',
        label: '<p>CV</p>',
        required: true,
        fileUpload: { kinds: ['pdf'], maxSizeMb: 1, maxFiles: 1 },
        visibility: seats.visibility,
      };
      const formId = await formWith([plan, upload]);

      // The id names no upload: claiming it would fail the submission.
      const res = await submit(formId, [
        entry(plan, 'Free'),
        entry(upload, ['a'.repeat(32)]),
      ]);
      expect(res.status).toBe(201);
      expect(await stored(formId)).toEqual([{ plan: 'Free' }]);

      const shown = await submit(formId, [
        entry(plan, 'Team'),
        entry(upload, ['a'.repeat(32)]),
      ]);
      expect(shown.status).toBe(400);
    });

    it('leaves entries alone that name no element of the form', async () => {
      const formId = await formWith([{ ...plan, required: false }, seats]);

      const res = await submit(formId, [
        { elementType: 'text', question: 'Old client', answer: 'no id' },
        {
          elementId: 'elsewhere',
          elementType: 'text',
          question: 'Q',
          answer: 1,
        },
      ]);
      expect(res.status).toBe(201);
      expect(res.body.data.response.response).toHaveLength(2);
    });

    it('enforces "required" on a form without any rule too', async () => {
      const formId = await formWith([plan, note]);

      expect((await submit(formId, [entry(note, 'hi')])).status).toBe(400);
      expect((await submit(formId, [entry(plan, 'Free')])).status).toBe(201);
    });

    it('never requires layout elements or elements that are not required', async () => {
      const formId = await formWith([
        { id: 'h', type: 'heading', label: 'Title', required: true },
        { id: 'agree', type: 'checkbox', label: 'Agree', required: false },
        note,
      ]);

      expect((await submit(formId, [entry(note, null)])).status).toBe(201);
    });
  });

  describe('responses that lack some questions', () => {
    it('are summarised per question, by the answers that exist', async () => {
      const formId = await formWith([plan, seats, invoice]);
      await submit(formId, [entry(plan, 'Free')]).expect(201);
      await submit(formId, [entry(plan, 'Free')]).expect(201);
      await submit(formId, [entry(plan, 'Team'), entry(seats, '4')]).expect(
        201,
      );

      const res = await request(app)
        .get(`/api/v1/forms/${formId}/responses/summary`)
        .set(auth(token));

      expect(res.status).toBe(200);
      const { total, questions } = res.body.data.summary;
      expect(total).toBe(3);
      expect(
        questions.map((question: { elementId: string; answered: number }) => [
          question.elementId,
          question.answered,
        ]),
      ).toEqual([
        ['plan', 3],
        ['seats', 1],
      ]);
      expect(questions[0].options).toEqual([
        { label: 'Free', count: 2 },
        { label: 'Team', count: 1 },
      ]);
      expect(questions[1].numbers).toMatchObject({ count: 1, min: 4, max: 4 });
    });
  });
});
