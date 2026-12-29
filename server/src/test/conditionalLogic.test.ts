import { describe, expect, it } from 'vitest';
import {
  VISIBILITY_OPERATORS,
  answersByElementId,
  getVisibleElementIds,
  isMissingAnswer,
  parseVisibilityRule,
  visibilityRuleProblems,
  visibilitySourceKind,
} from '@form-builder/validation';
import type {
  FormElementsType,
  VisibilityCondition,
  VisibilityRule,
} from '@form-builder/validation/types';

// The evaluator shared by the builder, the form page and the server.

const element = (
  id: string,
  type: string,
  extra: Partial<FormElementsType> = {},
): FormElementsType => ({ id, type, label: id, required: false, ...extra });

const colours = [
  { label: 'Red', value: 'opt-red' },
  { label: 'Green', value: 'opt-green' },
  { label: 'Blue', value: 'opt-blue' },
];

const when = (
  ...conditions: VisibilityCondition[]
): { visibility: VisibilityRule } => ({
  visibility: { match: 'all', conditions },
});

/** Is a question that depends on `source` by `condition` shown for `answer`? */
const shown = (
  source: FormElementsType,
  condition: Omit<VisibilityCondition, 'source'>,
  answer: unknown,
) =>
  getVisibleElementIds(
    [
      source,
      element(
        'target',
        'single-line',
        when({ source: source.id, ...condition }),
      ),
    ],
    new Map([[source.id, answer]]),
  ).has('target');

describe('conditional logic: operators', () => {
  it.each(['multi-choice', 'dropdown', 'combobox'])(
    '%s: is / is not / is any of, by option id',
    type => {
      const source = element('colour', type, { options: colours });

      expect(shown(source, { operator: 'is', value: 'opt-red' }, 'Red')).toBe(
        true,
      );
      expect(shown(source, { operator: 'is', value: 'opt-red' }, 'Blue')).toBe(
        false,
      );
      expect(shown(source, { operator: 'is', value: 'opt-red' }, null)).toBe(
        false,
      );

      expect(
        shown(source, { operator: 'is_not', value: 'opt-red' }, 'Red'),
      ).toBe(false);
      expect(
        shown(source, { operator: 'is_not', value: 'opt-red' }, 'Blue'),
      ).toBe(true);
      // Nothing picked yet is "not Red" too.
      expect(
        shown(source, { operator: 'is_not', value: 'opt-red' }, null),
      ).toBe(true);

      const anyOf = {
        operator: 'is_any_of' as const,
        value: ['opt-red', 'opt-green'],
      };
      expect(shown(source, anyOf, 'Green')).toBe(true);
      expect(shown(source, anyOf, 'Blue')).toBe(false);
      expect(shown(source, anyOf, null)).toBe(false);
    },
  );

  it('follows an option through a rename, because rules hold ids', () => {
    const renamed = element('colour', 'dropdown', {
      options: [{ label: 'Crimson', value: 'opt-red' }, ...colours.slice(1)],
    });
    const rule = { operator: 'is' as const, value: 'opt-red' };

    expect(shown(renamed, rule, 'Crimson')).toBe(true);
    expect(shown(renamed, rule, 'Red')).toBe(false);
  });

  it('never takes an answer for an option id', () => {
    const source = element('colour', 'dropdown', { options: colours });
    expect(shown(source, { operator: 'is', value: 'opt-red' }, 'opt-red')).toBe(
      false,
    );
  });

  it('checklist: includes', () => {
    const source = element('colours', 'checklist', { options: colours });
    const rule = { operator: 'includes' as const, value: 'opt-green' };

    expect(shown(source, rule, ['Red', 'Green'])).toBe(true);
    expect(shown(source, rule, ['Red'])).toBe(false);
    expect(shown(source, rule, [])).toBe(false);
    expect(shown(source, rule, null)).toBe(false);
  });

  it.each(['checkbox', 'switch'])('%s: is checked / is not checked', type => {
    const source = element('agree', type);

    expect(shown(source, { operator: 'is_checked' }, true)).toBe(true);
    expect(shown(source, { operator: 'is_checked' }, false)).toBe(false);
    expect(shown(source, { operator: 'is_checked' }, undefined)).toBe(false);
    expect(shown(source, { operator: 'is_not_checked' }, false)).toBe(true);
    expect(shown(source, { operator: 'is_not_checked' }, undefined)).toBe(true);
    expect(shown(source, { operator: 'is_not_checked' }, true)).toBe(false);
  });

  it('number: = ≠ < ≤ > ≥, for answers typed as text or sent as numbers', () => {
    const source = element('age', 'number');
    const cases: [VisibilityCondition['operator'], unknown, boolean][] = [
      ['eq', '18', true],
      ['eq', 18, true],
      ['eq', '18.0', true],
      ['eq', '19', false],
      ['neq', '19', true],
      ['neq', '18', false],
      ['lt', '17', true],
      ['lt', '18', false],
      ['lte', '18', true],
      ['lte', '18.5', false],
      ['gt', '19', true],
      ['gt', '18', false],
      ['gte', '18', true],
      ['gte', '-3', false],
    ];
    for (const [operator, answer, expected] of cases)
      expect(shown(source, { operator, value: 18 }, answer), operator).toBe(
        expected,
      );
  });

  it('number: an empty or unreadable answer only satisfies ≠', () => {
    const source = element('age', 'number');
    for (const answer of [null, undefined, '', '  ', 'abc', {}, [18], NaN]) {
      for (const operator of ['eq', 'lt', 'lte', 'gt', 'gte'] as const)
        expect(shown(source, { operator, value: 0 }, answer)).toBe(false);
      expect(shown(source, { operator: 'neq', value: 0 }, answer)).toBe(true);
    }
  });

  it.each(['single-line', 'multi-line'])(
    '%s: is empty / is not empty / equals / contains',
    type => {
      const source = element('city', type);

      expect(shown(source, { operator: 'is_empty' }, null)).toBe(true);
      expect(shown(source, { operator: 'is_empty' }, '   ')).toBe(true);
      expect(shown(source, { operator: 'is_empty' }, 'Dhaka')).toBe(false);
      expect(shown(source, { operator: 'is_not_empty' }, 'Dhaka')).toBe(true);
      expect(shown(source, { operator: 'is_not_empty' }, '')).toBe(false);

      const equals = { operator: 'equals' as const, value: 'Dhaka' };
      expect(shown(source, equals, 'Dhaka')).toBe(true);
      expect(shown(source, equals, '  dhaka ')).toBe(true);
      expect(shown(source, equals, 'Dhaka North')).toBe(false);
      expect(shown(source, equals, null)).toBe(false);

      const contains = { operator: 'contains' as const, value: 'hak' };
      expect(shown(source, contains, 'DHAKA')).toBe(true);
      expect(shown(source, contains, 'Khulna')).toBe(false);
      expect(shown(source, contains, null)).toBe(false);
    },
  );

  it('rich text is compared without its markup', () => {
    const source = element('story', 'rich-text');

    expect(shown(source, { operator: 'is_empty' }, '<p></p>')).toBe(true);
    expect(shown(source, { operator: 'is_empty' }, '<p>&nbsp;</p>')).toBe(true);
    expect(
      shown(
        source,
        { operator: 'equals', value: 'Tom & Jerry' },
        '<p><strong>Tom</strong> &amp; Jerry</p>',
      ),
    ).toBe(true);
    expect(
      shown(
        source,
        { operator: 'contains', value: 'strong' },
        '<p><strong>x</strong></p>',
      ),
    ).toBe(false);
  });

  it('date: before / after, by calendar day', () => {
    const source = element('day', 'date');
    const before = { operator: 'before' as const, value: '2027-03-15' };
    const after = { operator: 'after' as const, value: '2027-03-15' };

    expect(shown(source, before, '2027-03-14')).toBe(true);
    expect(shown(source, before, '2027-03-15')).toBe(false);
    expect(shown(source, after, '2027-03-16')).toBe(true);
    expect(shown(source, after, '2027-03-15')).toBe(false);
    expect(shown(source, before, null)).toBe(false);
    expect(shown(source, after, null)).toBe(false);
    expect(shown(source, after, 'next week')).toBe(false);
  });

  it('date: reads the day the respondent picked out of local midnight', () => {
    const source = element('day', 'date');
    const before = { operator: 'before' as const, value: '2027-03-15' };
    const after = { operator: 'after' as const, value: '2027-03-15' };

    // 15 March picked in Dhaka (UTC+6), Auckland in summer (UTC+13),
    // London (UTC+0), New York (UTC-4) and Honolulu (UTC-10).
    for (const midnight of [
      '2027-03-14T18:00:00.000Z',
      '2027-03-14T11:00:00.000Z',
      '2027-03-15T00:00:00.000Z',
      '2027-03-15T04:00:00.000Z',
      '2027-03-15T10:00:00.000Z',
    ]) {
      expect(shown(source, before, midnight), midnight).toBe(false);
      expect(shown(source, after, midnight), midnight).toBe(false);
      // The form page evaluates the Date itself, the server its JSON form.
      expect(shown(source, after, new Date(midnight)), midnight).toBe(false);
    }
    // 16 March in Dhaka, 14 March in New York.
    expect(shown(source, after, '2027-03-15T18:00:00.000Z')).toBe(true);
    expect(shown(source, before, '2027-03-14T04:00:00.000Z')).toBe(true);
  });

  it('offers the operators the feature promises for each source type', () => {
    const operators = (type: string) =>
      VISIBILITY_OPERATORS[visibilitySourceKind(type)!].map(
        ({ operator }) => operator,
      );

    expect(operators('dropdown')).toEqual(['is', 'is_not', 'is_any_of']);
    expect(operators('checklist')).toEqual(['includes']);
    expect(operators('switch')).toEqual(['is_checked', 'is_not_checked']);
    expect(operators('number')).toEqual([
      'eq',
      'neq',
      'lt',
      'lte',
      'gt',
      'gte',
    ]);
    expect(operators('single-line')).toEqual([
      'is_empty',
      'is_not_empty',
      'equals',
      'contains',
    ]);
    expect(operators('date')).toEqual(['before', 'after']);
    for (const type of [
      'heading',
      'description',
      'file-upload',
      'time',
      'date-range',
      'nope',
      42,
    ])
      expect(visibilitySourceKind(type)).toBeNull();
  });
});

describe('conditional logic: ALL and ANY', () => {
  const form = (match: 'all' | 'any') => [
    element('colour', 'dropdown', { options: colours }),
    element('age', 'number'),
    element('target', 'single-line', {
      visibility: {
        match,
        conditions: [
          { source: 'colour', operator: 'is', value: 'opt-red' },
          { source: 'age', operator: 'gte', value: 18 },
        ],
      },
    }),
  ];
  const visible = (match: 'all' | 'any', colour: unknown, age: unknown) =>
    getVisibleElementIds(
      form(match),
      new Map([
        ['colour', colour],
        ['age', age],
      ]),
    ).has('target');

  it('ALL needs every condition', () => {
    expect(visible('all', 'Red', '20')).toBe(true);
    expect(visible('all', 'Red', '10')).toBe(false);
    expect(visible('all', 'Blue', '20')).toBe(false);
    expect(visible('all', null, null)).toBe(false);
  });

  it('ANY needs one', () => {
    expect(visible('any', 'Red', '10')).toBe(true);
    expect(visible('any', 'Blue', '20')).toBe(true);
    expect(visible('any', 'Blue', '10')).toBe(false);
    expect(visible('any', null, null)).toBe(false);
  });

  it('always shows elements without a rule, whatever is answered', () => {
    expect([...getVisibleElementIds(form('all'), new Map())]).toEqual([
      'colour',
      'age',
    ]);
  });
});

describe('conditional logic: chains', () => {
  // B is shown when A is ticked; C is shown when B is empty, which would
  // hold for a hidden B if hidden questions were read as "empty".
  const chain = [
    element('a', 'checkbox'),
    element('b', 'single-line', when({ source: 'a', operator: 'is_checked' })),
    element('c', 'single-line', when({ source: 'b', operator: 'is_empty' })),
    element('d', 'single-line', when({ source: 'c', operator: 'is_empty' })),
  ];
  const visible = (answers: Record<string, unknown>) =>
    [...getVisibleElementIds(chain, new Map(Object.entries(answers)))].join('');

  it('hides everything that hangs off a hidden question', () => {
    expect(visible({ a: false })).toBe('a');
    expect(visible({})).toBe('a');
  });

  it('shows the chain link by link', () => {
    expect(visible({ a: true })).toBe('abcd');
    expect(visible({ a: true, b: 'x' })).toBe('ab');
    expect(visible({ a: true, c: 'x' })).toBe('abc');
  });

  it('ignores a stale answer of a hidden question', () => {
    // B was answered, then A was unticked: B's old text must not show C.
    const stale = [
      chain[0],
      chain[1],
      element(
        'c',
        'single-line',
        when({ source: 'b', operator: 'is_not_empty' }),
      ),
    ];
    expect([
      ...getVisibleElementIds(
        stale,
        new Map<string, unknown>([
          ['a', false],
          ['b', 'old'],
        ]),
      ),
    ]).toEqual(['a']);
  });

  it('with ANY, a hidden source only fails its own condition', () => {
    const elements = [
      element('a', 'checkbox'),
      element('b', 'checkbox', when({ source: 'a', operator: 'is_checked' })),
      element('c', 'single-line', {
        visibility: {
          match: 'any',
          conditions: [
            { source: 'b', operator: 'is_not_checked' },
            { source: 'a', operator: 'is_not_checked' },
          ],
        },
      }),
    ];
    expect(
      getVisibleElementIds(elements, new Map([['a', false]])).has('c'),
    ).toBe(true);
    expect(
      getVisibleElementIds(
        elements,
        new Map([
          ['a', true],
          ['b', true],
        ]),
      ).has('c'),
    ).toBe(false);
  });
});

describe('conditional logic: rules that no longer fit the form', () => {
  const source = element('colour', 'dropdown', { options: colours });
  const target = (...conditions: VisibilityCondition[]) =>
    element('target', 'single-line', when(...conditions));
  const isRed: VisibilityCondition = {
    source: 'colour',
    operator: 'is',
    value: 'opt-red',
  };
  const alwaysShown = (elements: unknown[]) =>
    getVisibleElementIds(elements, new Map()).has('target');

  it('finds nothing wrong with a rule that fits', () => {
    const elements = [source, target(isRed)];
    expect(visibilityRuleProblems(elements, 1)).toEqual([null]);
    expect(visibilityRuleProblems(elements, 0)).toEqual([]);
    expect(alwaysShown(elements)).toBe(false);
  });

  it('a deleted source: flagged, and the question is always shown', () => {
    const elements = [target(isRed)];
    expect(visibilityRuleProblems(elements, 0)).toEqual(['source-missing']);
    expect(alwaysShown(elements)).toBe(true);
  });

  it('a source moved below the question: flagged, always shown', () => {
    const elements = [target(isRed), source];
    expect(visibilityRuleProblems(elements, 0)).toEqual(['source-later']);
    expect(
      getVisibleElementIds(elements, new Map([['colour', 'Blue']])).has(
        'target',
      ),
    ).toBe(true);
  });

  it('a question can never depend on itself', () => {
    const self = element(
      'target',
      'checkbox',
      when({ source: 'target', operator: 'is_checked' }),
    );
    expect(visibilityRuleProblems([self], 0)).toEqual(['source-later']);
    expect(alwaysShown([self])).toBe(true);
  });

  it('a source whose type changed or has no such operator: flagged', () => {
    for (const elements of [
      [element('colour', 'single-line'), target(isRed)],
      [element('colour', 'file-upload'), target(isRed)],
      [element('colour', 'heading'), target(isRed)],
      [source, target({ source: 'colour', operator: 'gt', value: 3 })],
    ]) {
      expect(visibilityRuleProblems(elements, 1)).toEqual(['source-type']);
      expect(alwaysShown(elements)).toBe(true);
    }
  });

  it('a deleted option: flagged, always shown', () => {
    const elements = [
      element('colour', 'dropdown', { options: colours.slice(1) }),
      target(isRed),
    ];
    expect(visibilityRuleProblems(elements, 1)).toEqual(['option-missing']);
    expect(alwaysShown(elements)).toBe(true);
  });

  it('"is any of" survives while one of its options is left', () => {
    const anyOf = (value: string[]): VisibilityCondition => ({
      source: 'colour',
      operator: 'is_any_of',
      value,
    });
    const some = [source, target(anyOf(['gone', 'opt-blue']))];
    expect(visibilityRuleProblems(some, 1)).toEqual([null]);
    expect(
      getVisibleElementIds(some, new Map([['colour', 'Blue']])).has('target'),
    ).toBe(true);
    expect(alwaysShown(some)).toBe(false);

    expect(
      visibilityRuleProblems([source, target(anyOf(['gone']))], 1),
    ).toEqual(['option-missing']);
    expect(visibilityRuleProblems([source, target(anyOf([]))], 1)).toEqual([
      'incomplete',
    ]);
  });

  it('a value of the wrong kind: flagged, always shown', () => {
    const cases: [FormElementsType, Omit<VisibilityCondition, 'source'>][] = [
      [source, { operator: 'is' }],
      [source, { operator: 'is', value: 3 }],
      [source, { operator: 'is_any_of', value: 'opt-red' }],
      [element('colour', 'number'), { operator: 'gt' }],
      [element('colour', 'number'), { operator: 'gt', value: '18' }],
      [element('colour', 'number'), { operator: 'gt', value: Infinity }],
      [element('colour', 'single-line'), { operator: 'equals', value: '  ' }],
      [element('colour', 'single-line'), { operator: 'contains', value: 4 }],
      [element('colour', 'date'), { operator: 'before', value: '15/03/2027' }],
      [element('colour', 'date'), { operator: 'after', value: '2027-13-45' }],
    ];
    for (const [first, condition] of cases) {
      const elements = [first, target({ source: 'colour', ...condition })];
      expect(
        visibilityRuleProblems(elements, 1),
        JSON.stringify(condition),
      ).toEqual(['incomplete']);
      expect(alwaysShown(elements)).toBe(true);
    }
  });

  it('one bad condition switches the whole rule off', () => {
    const elements = [
      source,
      target(isRed, { source: 'gone', operator: 'is_checked' }),
    ];
    expect(visibilityRuleProblems(elements, 1)).toEqual([
      null,
      'source-missing',
    ]);
    expect(alwaysShown(elements)).toBe(true);
  });

  it('stored nonsense in place of a rule: flagged, always shown, no throw', () => {
    for (const visibility of [
      'yes',
      42,
      [],
      {},
      { match: 'all', conditions: [] },
      { match: 'sometimes', conditions: [isRed] },
      {
        match: 'all',
        conditions: [{ source: 'colour', operator: 'smells_like' }],
      },
      { match: 'all', conditions: 'colour' },
    ]) {
      const elements = [
        source,
        { ...element('target', 'single-line'), visibility },
      ];
      expect(visibilityRuleProblems(elements, 1)).toEqual(['incomplete']);
      expect(alwaysShown(elements)).toBe(true);
    }
    expect(visibilityRuleProblems([{ id: 'x', visibility: null }], 0)).toEqual(
      [],
    );
  });

  it('copes with elements that are not elements', () => {
    const elements = [
      null,
      'text',
      7,
      { type: 'number' },
      source,
      target(isRed),
    ];
    expect([...getVisibleElementIds(elements, new Map())]).toEqual(['colour']);
    expect([
      ...getVisibleElementIds(elements, new Map([['colour', 'Red']])),
    ]).toEqual(['colour', 'target']);
  });

  it('with a duplicated id, only the first element counts', () => {
    const elements = [source, element('colour', 'number'), target(isRed)];
    expect(
      getVisibleElementIds(elements, new Map([['colour', 'Red']])).has(
        'target',
      ),
    ).toBe(true);
  });
});

describe('conditional logic: type mismatches in answers', () => {
  it('never throws and never matches on answers of the wrong shape', () => {
    const odd = [{}, [], [[]], 12, true, 'x'.repeat(5000), { label: 'Red' }];
    const choice = element('q', 'dropdown', { options: colours });
    const list = element('q', 'checklist', { options: colours });

    for (const answer of odd) {
      expect(shown(choice, { operator: 'is', value: 'opt-red' }, answer)).toBe(
        false,
      );
      expect(
        shown(list, { operator: 'includes', value: 'opt-red' }, answer),
      ).toBe(false);
      expect(
        shown(element('q', 'checkbox'), { operator: 'is_checked' }, answer),
      ).toBe(answer === true);
      expect(
        shown(
          element('q', 'date'),
          { operator: 'before', value: '2027-01-01' },
          answer,
        ),
      ).toBe(false);
    }
    // A list of labels given to a single-choice question still names options.
    expect(shown(choice, { operator: 'is', value: 'opt-red' }, ['Red'])).toBe(
      true,
    );
    expect(
      shown(element('q', 'single-line'), { operator: 'is_empty' }, {}),
    ).toBe(true);
    expect(
      shown(
        element('q', 'single-line'),
        { operator: 'equals', value: '12' },
        12,
      ),
    ).toBe(true);
  });
});

describe('conditional logic: helpers', () => {
  it('reads answers out of response entries, first one per element', () => {
    const answers = answersByElementId([
      { elementId: 'a', answer: 'one' },
      { elementId: 'a', answer: 'two' },
      { elementId: 'b' },
      { answer: 'no id' },
      { elementId: 5, answer: 'bad id' },
      null,
      'text',
    ]);
    expect([...answers]).toEqual([
      ['a', 'one'],
      ['b', undefined],
    ]);
  });

  it('knows an unanswered question', () => {
    for (const answer of [null, undefined, '', false, []])
      expect(isMissingAnswer(answer)).toBe(true);
    for (const answer of [0, '0', ' ', true, ['x'], {}, 'text'])
      expect(isMissingAnswer(answer)).toBe(false);
  });

  it('limits the shape of a stored rule', () => {
    const condition = { source: 'q', operator: 'is_checked' };
    const rule = (changes: object) => ({
      match: 'all',
      conditions: [condition],
      ...changes,
    });

    expect(parseVisibilityRule(rule({}))).toEqual(rule({}));
    for (const bad of [
      null,
      'all',
      [],
      rule({ match: 'none' }),
      rule({ conditions: [] }),
      rule({ conditions: 'q' }),
      rule({ conditions: Array.from({ length: 11 }, () => condition) }),
      rule({ conditions: [null] }),
      rule({ conditions: [{ operator: 'is_checked' }] }),
      rule({ conditions: [{ ...condition, source: '' }] }),
      rule({ conditions: [{ ...condition, source: 'x'.repeat(65) }] }),
      rule({ conditions: [{ ...condition, operator: 'constructor' }] }),
      rule({ conditions: [{ ...condition, value: 'x'.repeat(201) }] }),
      rule({ conditions: [{ ...condition, value: { $gt: '' } }] }),
      rule({ conditions: [{ ...condition, value: [1] }] }),
      rule({ conditions: [{ ...condition, value: Infinity }] }),
      // No nested groups.
      rule({ conditions: [rule({})] }),
    ])
      expect(parseVisibilityRule(bad), JSON.stringify(bad)).toBeNull();

    // Unknown fields are not kept, and null stands for "no value".
    expect(
      parseVisibilityRule({
        match: 'any',
        conditions: [{ ...condition, value: null, extra: 1 }],
        nested: { match: 'all' },
      }),
    ).toEqual({ match: 'any', conditions: [condition] });
  });
});
