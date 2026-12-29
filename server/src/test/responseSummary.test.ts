import { describe, it, expect, beforeEach } from 'vitest';
import request from 'supertest';
import { Types } from 'mongoose';
import app from '../app';
import { createUser } from './helpers';
import Form from '../models/formModel';
import FormResponse from '../models/formResponseModel';
import {
  chartDays,
  summarizeResponses,
  type QuestionSummary,
  type ResponseSummary,
} from '../utils/responseSummary';

const auth = (token: string) => ({ Authorization: `Bearer ${token}` });

const elements = [
  { id: 'title', type: 'heading', label: '<h2>Workshop</h2>' },
  { id: 'name', type: 'single-line', label: '<p>Your name</p>' },
  {
    id: 'session',
    type: 'multi-choice',
    label: '<p>Which <strong>session</strong>?</p>',
    options: [
      { label: 'Morning', value: 'm' },
      { label: 'Afternoon', value: 'a' },
      { label: 'Evening', value: 'e' },
    ],
  },
  {
    id: 'topics',
    type: 'checklist',
    label: '<p>Topics</p>',
    options: [
      { label: 'React', value: 'r' },
      { label: 'Node', value: 'n' },
      { label: 'MongoDB', value: 'd' },
    ],
  },
  { id: 'lunch', type: 'switch', label: '<p>Lunch?</p>' },
  { id: 'age', type: 'number', label: '<p>Age</p>' },
  { id: 'arrival', type: 'date', label: '<p>Arrival</p>' },
  { id: 'stay', type: 'date-range', label: '<p>Stay</p>' },
  { id: 'bio', type: 'rich-text', label: '<p>About you</p>' },
  {
    id: 'cv',
    type: 'file-upload',
    label: '<p>CV</p>',
    fileUpload: { kinds: ['pdf'], maxSizeMb: 1, maxFiles: 2 },
  },
];

type Entry = {
  elementId?: string;
  elementType: string;
  question: string;
  answer: unknown;
};

let ownerToken: string;
let otherToken: string;
let formId: string;
let clock: number;

const entry = (elementId: string, answer: unknown): Entry => {
  const element = elements.find(({ id }) => id === elementId)!;
  return {
    elementId,
    elementType: element.type,
    question: element.label,
    answer,
  };
};

/** Stores responses directly, one minute apart unless a time is given. */
const store = (responses: Entry[][], at?: Date) =>
  FormResponse.insertMany(
    responses.map(response => {
      const createdAt = at ?? new Date((clock += 60_000));
      return { form: formId, response, createdAt, updatedAt: createdAt };
    }),
    { timestamps: false },
  );

const summaryUrl = () => `/api/v1/forms/${formId}/responses/summary`;

const getSummary = async (query = ''): Promise<ResponseSummary> => {
  const res = await request(app)
    .get(summaryUrl() + query)
    .set(auth(ownerToken));
  expect(res.status).toBe(200);
  return res.body.data.summary;
};

const question = (summary: ResponseSummary, elementId: string) => {
  const found = summary.questions.find(q => q.elementId === elementId);
  expect(found, `question ${elementId}`).toBeDefined();
  return found as QuestionSummary;
};

beforeEach(async () => {
  ownerToken = (await createUser('owner@example.com')).accessToken;
  otherToken = (await createUser('other@example.com')).accessToken;
  // Earlier today, so everything lands inside the 30-day chart.
  clock = Date.now() - 6 * 3_600_000;

  const res = await request(app)
    .post('/api/v1/forms')
    .set(auth(ownerToken))
    .send({ name: 'Workshop', elements });
  formId = res.body.data.form._id;
});

describe('Response summary: access', () => {
  it('requires a login', async () => {
    expect((await request(app).get(summaryUrl())).status).toBe(401);
  });

  it('answers 404 to anyone but the owner', async () => {
    await store([[entry('name', 'Ada')]]);

    const res = await request(app).get(summaryUrl()).set(auth(otherToken));

    expect(res.status).toBe(404);
    expect(res.body.data).toBeUndefined();
  });

  it('answers 404 for a form that does not exist', async () => {
    const res = await request(app)
      .get(`/api/v1/forms/${new Types.ObjectId().toString()}/responses/summary`)
      .set(auth(ownerToken));

    expect(res.status).toBe(404);
  });

  it('rejects a time zone that does not exist', async () => {
    const res = await request(app)
      .get(summaryUrl() + '?tz=Mars/Olympus')
      .set(auth(ownerToken));

    expect(res.status).toBe(400);
  });

  it('only counts the responses of this form', async () => {
    const other = await request(app)
      .post('/api/v1/forms')
      .set(auth(ownerToken))
      .send({ name: 'Other', elements });
    await FormResponse.create({
      form: other.body.data.form._id,
      response: [entry('age', '99')],
    });
    await store([[entry('age', '20')]]);

    const summary = await getSummary();

    expect(summary.total).toBe(1);
    expect(question(summary, 'age').numbers).toMatchObject({ max: 20 });
  });
});

describe('Response summary: totals', () => {
  it('does not count submissions the honeypot dropped', async () => {
    const send = (extra: Record<string, unknown>) =>
      request(app)
        .post(`/api/v1/forms/${formId}/responses`)
        .send({ response: [entry('session', 'Morning')], ...extra });
    expect((await send({ website: 'https://spam.example' })).status).toBe(201);
    expect((await send({ website: '', elapsedMs: 10 })).status).toBe(201);
    expect((await send({ website: '', elapsedMs: 5000 })).status).toBe(201);

    const summary = await getSummary();
    const page = await request(app)
      .get(`/api/v1/forms/${formId}/responses?page=0`)
      .set(auth(ownerToken));

    expect(summary.total).toBe(1);
    expect(summary.perDay.reduce((sum, day) => sum + day.count, 0)).toBe(1);
    expect(question(summary, 'session')).toMatchObject({ answered: 1 });
    expect(page.body.data.total).toBe(1);
  });

  it('describes a form without responses', async () => {
    const summary = await getSummary();

    expect(summary).toMatchObject({
      total: 0,
      firstResponseAt: null,
      lastResponseAt: null,
      timeZone: 'UTC',
      questions: [],
      questionsTruncated: false,
    });
    expect(summary.perDay).toHaveLength(30);
    expect(summary.perDay.every(day => day.count === 0)).toBe(true);
  });

  it('counts responses and reports the first and the last', async () => {
    const first = new Date(Date.now() - 3 * 86_400_000);
    const last = new Date(Date.now() - 3_600_000);
    await store([[entry('name', 'Ada')]], first);
    await store([[entry('name', 'Grace')], [entry('name', 'Linus')]], last);

    const summary = await getSummary();

    expect(summary.total).toBe(3);
    expect(summary.firstResponseAt).toBe(first.toISOString());
    expect(summary.lastResponseAt).toBe(last.toISOString());
  });

  it('counts responses per day for the last 30 days, empty days included', async () => {
    const day = (ago: number) => new Date(Date.now() - ago * 86_400_000);
    await store([[entry('name', 'a')], [entry('name', 'b')]], day(0));
    await store([[entry('name', 'c')]], day(2));
    await store([[entry('name', 'old')]], day(45));

    const { perDay, total } = await getSummary();

    expect(total).toBe(4);
    expect(perDay.map(({ date }) => date)).toEqual(chartDays('UTC'));
    const count = (date: Date) =>
      perDay.find(d => d.date === date.toISOString().slice(0, 10))!.count;
    expect(count(day(0))).toBe(2);
    expect(count(day(1))).toBe(0);
    expect(count(day(2))).toBe(1);
    // The response from 45 days ago is in the total but not in the chart.
    expect(perDay.reduce((sum, d) => sum + d.count, 0)).toBe(3);
  });

  it('puts a response on the day it had in the viewer’s time zone', async () => {
    const form = (await Form.findById(formId))!;
    const now = new Date('2026-12-29T12:00:00Z');
    // 20:30 UTC on the 28th is already the 29th in Dhaka (UTC+6).
    await store([[entry('name', 'Ada')]], new Date('2026-12-28T20:30:00Z'));

    const utc = await summarizeResponses(form, 'UTC', now);
    const dhaka = await summarizeResponses(form, 'Asia/Dhaka', now);

    expect(utc.perDay.slice(-2)).toEqual([
      { date: '2026-12-28', count: 1 },
      { date: '2026-12-29', count: 0 },
    ]);
    expect(dhaka.perDay.slice(-2)).toEqual([
      { date: '2026-12-28', count: 0 },
      { date: '2026-12-29', count: 1 },
    ]);
    expect(dhaka.perDay[0].date).toBe('2026-11-30');
  });

  it('accepts the time zone as a query parameter', async () => {
    const summary = await getSummary('?tz=Asia/Dhaka');

    expect(summary.timeZone).toBe('Asia/Dhaka');
    expect(summary.perDay.map(({ date }) => date)).toEqual(
      chartDays('Asia/Dhaka'),
    );
  });
});

describe('Response summary: choice questions', () => {
  it('counts each option, keeps the form’s order and lists unused options with 0', async () => {
    await store([
      [entry('session', 'Afternoon')],
      [entry('session', 'Afternoon')],
      [entry('session', 'Morning')],
      [entry('session', null)],
      [entry('session', '')],
    ]);

    const session = question(await getSummary(), 'session');

    expect(session).toMatchObject({
      type: 'multi-choice',
      kind: 'choice',
      question: 'Which session?',
      inForm: true,
      answered: 3,
      moreOptions: 0,
    });
    expect(session.options).toEqual([
      { label: 'Morning', count: 1 },
      { label: 'Afternoon', count: 2 },
      { label: 'Evening', count: 0 },
    ]);
  });

  it('lists answers that are no longer an option after the form’s own', async () => {
    await store([
      [entry('session', 'Night')],
      [entry('session', 'Night')],
      [entry('session', 'Evening')],
    ]);

    expect(question(await getSummary(), 'session').options).toEqual([
      { label: 'Morning', count: 0 },
      { label: 'Afternoon', count: 0 },
      { label: 'Evening', count: 1 },
      { label: 'Night', count: 2 },
    ]);
  });

  it('counts every ticked box of a checklist', async () => {
    await store([
      [entry('topics', ['React', 'Node'])],
      [entry('topics', ['React'])],
      [entry('topics', [])],
      // The same label twice in one response counts once.
      [entry('topics', ['MongoDB', 'MongoDB', 7, ''])],
    ]);

    const topics = question(await getSummary(), 'topics');

    expect(topics.answered).toBe(3);
    expect(topics.options).toEqual([
      { label: 'React', count: 2 },
      { label: 'Node', count: 1 },
      { label: 'MongoDB', count: 1 },
    ]);
  });

  it('counts a switch as Yes and No', async () => {
    await store([
      [entry('lunch', true)],
      [entry('lunch', false)],
      [entry('lunch', false)],
    ]);

    const lunch = question(await getSummary(), 'lunch');

    expect(lunch.answered).toBe(3);
    expect(lunch.options).toEqual([
      { label: 'Yes', count: 1 },
      { label: 'No', count: 2 },
    ]);
  });

  it('caps the number of distinct answers it lists', async () => {
    await store(
      Array.from({ length: 60 }, (_unused, i) => [
        entry('session', `Made up ${i}`),
      ]),
    );

    const session = question(await getSummary(), 'session');

    expect(session.options).toHaveLength(50);
    // 3 options of the form + 47 of the 60 made-up ones are listed.
    expect(session.moreOptions).toBe(13);
  });
});

describe('Response summary: number questions', () => {
  it('reports min, max, average and median (odd count)', async () => {
    await store([
      [entry('age', '40')],
      [entry('age', '18')],
      [entry('age', 25)],
      [entry('age', ' 31 ')],
      [entry('age', '21.5')],
    ]);

    const age = question(await getSummary(), 'age');

    expect(age.kind).toBe('number');
    expect(age.numbers).toEqual({
      count: 5,
      min: 18,
      max: 40,
      average: 27.1,
      median: 25,
    });
  });

  it('takes the mean of the two middle values for an even count', async () => {
    await store([
      [entry('age', '10')],
      [entry('age', '40')],
      [entry('age', '20')],
      [entry('age', '30')],
    ]);

    expect(question(await getSummary(), 'age').numbers).toMatchObject({
      count: 4,
      average: 25,
      median: 25,
    });
  });

  it('ignores answers that are not numbers', async () => {
    await store([
      [entry('age', 'old enough')],
      [entry('age', '')],
      [entry('age', null)],
      [entry('age', { $gt: 1 })],
      [entry('age', 'Infinity')],
      [entry('age', 'NaN')],
      [entry('age', '-3')],
    ]);

    const age = question(await getSummary(), 'age');

    expect(age.numbers).toEqual({
      count: 1,
      min: -3,
      max: -3,
      average: -3,
      median: -3,
    });
  });

  it('has no statistics when nobody gave a number', async () => {
    await store([[entry('age', null)]]);

    const age = question(await getSummary(), 'age');
    expect(age.numbers).toBeNull();
    expect(age.answered).toBe(0);
  });
});

describe('Response summary: dates, text and files', () => {
  it('reports the range of a date question', async () => {
    await store([
      [entry('arrival', '2027-03-10T00:00:00.000Z')],
      [entry('arrival', '2027-01-05T00:00:00.000Z')],
      [entry('arrival', '2027-02-01T00:00:00.000Z')],
      [entry('arrival', 'someday')],
      [entry('arrival', null)],
    ]);

    const arrival = question(await getSummary(), 'arrival');

    expect(arrival.kind).toBe('date');
    expect(arrival.dates).toEqual({
      earliest: '2027-01-05T00:00:00.000Z',
      latest: '2027-03-10T00:00:00.000Z',
    });
  });

  it('spans a date range question from the first start to the last end', async () => {
    await store([
      [
        entry('stay', {
          from: '2027-06-10T00:00:00.000Z',
          to: '2027-06-20T00:00:00.000Z',
        }),
      ],
      [entry('stay', { from: '2027-06-01T00:00:00.000Z' })],
      [entry('stay', { from: '2027-06-25T00:00:00.000Z' })],
    ]);

    expect(question(await getSummary(), 'stay').dates).toEqual({
      earliest: '2027-06-01T00:00:00.000Z',
      latest: '2027-06-25T00:00:00.000Z',
    });
  });

  it('has no range without a valid date', async () => {
    await store([[entry('arrival', null)]]);

    expect(question(await getSummary(), 'arrival').dates).toBeNull();
  });

  it('counts text answers and shows the latest few, newest first', async () => {
    await store([
      ...['one', 'two', 'three', 'four', 'five', 'six', 'seven'].map(name => [
        entry('name', name),
      ]),
      [entry('name', '')],
      [entry('name', null)],
    ]);

    const name = question(await getSummary(), 'name');

    expect(name.kind).toBe('text');
    expect(name.answered).toBe(7);
    expect(name.latest!.map(({ answer }) => answer)).toEqual([
      'seven',
      'six',
      'five',
      'four',
      'three',
    ]);
    expect(name.latest![0].submittedAt).toBe(
      new Date(clock - 120_000).toISOString(),
    );
  });

  it('shows rich text as plain text and shortens long answers', async () => {
    await store([
      [entry('bio', '<p>I <strong>love</strong> forms &amp; surveys</p>')],
      [entry('name', 'x'.repeat(1000))],
    ]);

    const summary = await getSummary();

    expect(question(summary, 'bio').latest![0].answer).toBe(
      'I love forms & surveys',
    );
    const long = question(summary, 'name').latest![0].answer;
    expect(long).toHaveLength(301);
    expect(long.endsWith('…')).toBe(true);
  });

  it('counts uploaded files and the responses that have any', async () => {
    const file = {
      id: 'a'.repeat(32),
      name: 'cv.pdf',
      size: 1,
      type: 'application/pdf',
    };
    await store([
      [entry('cv', [file, file])],
      [entry('cv', [file])],
      [entry('cv', [])],
      [entry('cv', null)],
    ]);

    const cv = question(await getSummary(), 'cv');

    expect(cv.kind).toBe('files');
    expect(cv.files).toEqual({ count: 3, responses: 2 });
    expect(cv.answered).toBe(2);
  });
});

describe('Response summary: forms that changed over time', () => {
  it('lists questions in the order of the form and skips headings', async () => {
    await store([
      [
        entry('cv', []),
        entry('age', '30'),
        entry('name', 'Ada'),
        entry('session', 'Morning'),
      ],
    ]);

    const summary = await getSummary();

    expect(summary.questions.map(q => q.elementId)).toEqual([
      'name',
      'session',
      'age',
      'cv',
    ]);
  });

  it('keeps one question when its wording changed, under the current wording', async () => {
    await store([
      [{ ...entry('session', 'Morning'), question: '<p>When?</p>' }],
      [{ ...entry('session', 'Morning'), question: '<p>Pick a slot</p>' }],
      [entry('session', 'Evening')],
    ]);

    const summary = await getSummary();
    const sessions = summary.questions.filter(q => q.type === 'multi-choice');

    expect(sessions).toHaveLength(1);
    expect(sessions[0]).toMatchObject({
      elementId: 'session',
      question: 'Which session?',
      answered: 3,
    });
    expect(sessions[0].options).toEqual([
      { label: 'Morning', count: 2 },
      { label: 'Afternoon', count: 0 },
      { label: 'Evening', count: 1 },
    ]);
  });

  it('joins answers stored without an element id to the question with the same wording', async () => {
    const { elementId: _unused, ...legacy } = entry('age', '10');
    await store([
      [legacy],
      [{ ...legacy, answer: '20' }],
      [entry('age', '60')],
    ]);

    const summary = await getSummary();
    const ages = summary.questions.filter(q => q.type === 'number');

    expect(ages).toHaveLength(1);
    expect(ages[0]).toMatchObject({ elementId: 'age', inForm: true });
    expect(ages[0].numbers).toMatchObject({ count: 3, median: 20, max: 60 });
  });

  it('groups other answers without an element id by type and wording, as the CSV export does', async () => {
    const old = (answer: string): Entry => ({
      elementType: 'single-line',
      question: '<p>Company</p>',
      answer,
    });
    await store([
      [old('Acme')],
      [old('Globex')],
      // Same wording, other type: another question.
      [{ elementType: 'number', question: '<p>Company</p>', answer: '7' }],
    ]);

    const summary = await getSummary();

    expect(summary.questions).toHaveLength(2);
    const text = summary.questions.find(q => q.type === 'single-line')!;
    expect(text).toMatchObject({
      elementId: null,
      question: 'Company',
      inForm: false,
      answered: 2,
    });
    expect(text.latest!.map(a => a.answer)).toEqual(['Globex', 'Acme']);
    expect(
      summary.questions.find(q => q.type === 'number')!.numbers,
    ).toMatchObject({ count: 1, median: 7 });
  });

  it('keeps a question that was removed from the form, after the current ones', async () => {
    await store([
      [
        {
          elementId: 'gone',
          elementType: 'dropdown',
          question: '<p>T-shirt size</p>',
          answer: 'M',
        },
        entry('name', 'Ada'),
      ],
    ]);

    const summary = await getSummary();

    expect(summary.questions.map(q => q.elementId)).toEqual(['name', 'gone']);
    expect(summary.questions[1]).toMatchObject({
      question: 'T-shirt size',
      inForm: false,
      kind: 'choice',
      options: [{ label: 'M', count: 1 }],
    });
  });

  it('caps the number of questions it lists', async () => {
    await store([
      Array.from({ length: 130 }, (_unused, i) => ({
        elementId: `forged-${i}`,
        elementType: 'single-line',
        question: `Question ${i}`,
        answer: 'x',
      })),
    ]);

    const summary = await getSummary();

    expect(summary.questions).toHaveLength(100);
    expect(summary.questionsTruncated).toBe(true);
  });
});

describe('Response summary: many responses', () => {
  it('summarises 5,000 responses in the database', async () => {
    const sessions = ['Morning', 'Afternoon', 'Evening'];
    await store(
      Array.from({ length: 5000 }, (_unused, i) => [
        entry('name', `Person ${i}`),
        entry('session', sessions[i % 3]),
        entry('topics', i % 2 ? ['React', 'Node'] : ['MongoDB']),
        entry('lunch', i % 4 === 0),
        entry('age', String(18 + (i % 50))),
      ]),
      new Date(Date.now() - 3_600_000),
    );

    const summary = await getSummary();

    expect(summary.total).toBe(5000);
    expect(question(summary, 'session').options).toEqual([
      { label: 'Morning', count: 1667 },
      { label: 'Afternoon', count: 1667 },
      { label: 'Evening', count: 1666 },
    ]);
    expect(question(summary, 'topics').options).toEqual([
      { label: 'React', count: 2500 },
      { label: 'Node', count: 2500 },
      { label: 'MongoDB', count: 2500 },
    ]);
    expect(question(summary, 'lunch').options).toEqual([
      { label: 'Yes', count: 1250 },
      { label: 'No', count: 3750 },
    ]);
    expect(question(summary, 'age').numbers).toEqual({
      count: 5000,
      min: 18,
      max: 67,
      average: 42.5,
      median: 42.5,
    });
    expect(question(summary, 'name').answered).toBe(5000);
    expect(question(summary, 'name').latest).toHaveLength(5);
  });
});

describe('Responses list: pages', () => {
  const listUrl = () => `/api/v1/forms/${formId}/responses`;
  const names = (res: request.Response) =>
    res.body.data.responses.map(
      (r: { response: Entry[] }) => r.response[0].answer,
    );

  beforeEach(async () => {
    await store(
      Array.from({ length: 45 }, (_unused, i) => [entry('name', `n${i}`)]),
    );
  });

  it('still returns every response when no page is asked for', async () => {
    const res = await request(app).get(listUrl()).set(auth(ownerToken));

    expect(res.status).toBe(200);
    expect(res.body.data.responses).toHaveLength(45);
    expect(res.body.data.total).toBeUndefined();
  });

  it('returns one page, newest first, with the total', async () => {
    const first = await request(app)
      .get(listUrl() + '?page=0&pageSize=20')
      .set(auth(ownerToken));

    expect(first.status).toBe(200);
    expect(first.body.data).toMatchObject({
      total: 45,
      page: 0,
      pageSize: 20,
    });
    expect(names(first)).toHaveLength(20);
    expect(names(first)[0]).toBe('n44');
    expect(names(first)[19]).toBe('n25');

    const last = await request(app)
      .get(listUrl() + '?page=2&pageSize=20')
      .set(auth(ownerToken));
    expect(names(last)).toEqual(['n4', 'n3', 'n2', 'n1', 'n0']);

    const beyond = await request(app)
      .get(listUrl() + '?page=9&pageSize=20')
      .set(auth(ownerToken));
    expect(beyond.body.data.responses).toEqual([]);
    expect(beyond.body.data.total).toBe(45);
  });

  it('uses 20 per page by default', async () => {
    const res = await request(app)
      .get(listUrl() + '?page=1')
      .set(auth(ownerToken));

    expect(res.body.data.pageSize).toBe(20);
    expect(names(res)[0]).toBe('n24');
  });

  it.each([
    'page=-1',
    'page=x',
    'page=0&pageSize=0',
    'page=0&pageSize=101',
    'page=1.5',
  ])('rejects %s', async query => {
    const res = await request(app)
      .get(`${listUrl()}?${query}`)
      .set(auth(ownerToken));

    expect(res.status).toBe(400);
  });

  it('stays owner only', async () => {
    const res = await request(app)
      .get(listUrl() + '?page=0')
      .set(auth(otherToken));

    expect(res.status).toBe(404);
    expect((await request(app).get(listUrl() + '?page=0')).status).toBe(401);
  });
});
