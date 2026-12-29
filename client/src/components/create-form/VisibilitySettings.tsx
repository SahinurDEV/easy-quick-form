import { AlertTriangleIcon, EyeIcon, PlusIcon, XIcon } from 'lucide-react';
import {
  VISIBILITY_MAX_CONDITIONS,
  VISIBILITY_OPERATORS,
  VISIBILITY_VALUE_MAX_LENGTH,
  visibilityRuleProblems,
  visibilitySourceKind,
  type VisibilityProblem,
} from '@form-builder/validation/logic';
import type {
  FormElementsType,
  VisibilityCondition,
  VisibilityRule,
} from '@form-builder/validation/types';

import { useFormPlaygroundStore } from '../../stores/formPlaygroundStore';
import {
  LAYOUT_ELEMENT_TYPES,
  canBeVisibilitySource,
  labelText,
} from '../../utils/conditionalLogic';
import { PAGE_BREAK_ELEMENT_TYPE } from '../../utils/steps';
import { Button } from '../ui/Button';
import { Checkbox } from '../ui/Checkbox';
import Input from '../ui/Input';
import { Label } from '../ui/Label';
import Tooltip from '../ui/Tooltip';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '../ui/Select';
import { useT, type AppKey } from '../../i18n';

const PROBLEMS: Record<VisibilityProblem, AppKey> = {
  'source-missing': 'visibility.problem.source-missing',
  'source-later': 'visibility.problem.source-later',
  'source-type': 'visibility.problem.source-type',
  'option-missing': 'visibility.problem.option-missing',
  incomplete: 'visibility.problem.incomplete',
};

// The shared rules name their comparisons in English; symbols (=, <, ≥) are
// the same in every language and have no entry here.
const OPERATOR_LABELS: Partial<Record<string, AppKey>> = {
  is: 'visibility.op.is',
  is_not: 'visibility.op.is_not',
  is_any_of: 'visibility.op.is_any_of',
  includes: 'visibility.op.includes',
  is_checked: 'visibility.op.is_checked',
  is_not_checked: 'visibility.op.is_not_checked',
  is_empty: 'visibility.op.is_empty',
  is_not_empty: 'visibility.op.is_not_empty',
  equals: 'visibility.op.equals',
  contains: 'visibility.op.contains',
  before: 'visibility.op.before',
  after: 'visibility.op.after',
};

const operatorsOf = (source: FormElementsType | undefined) => {
  const kind = visibilitySourceKind(source?.type);
  return kind ? VISIBILITY_OPERATORS[kind] : [];
};

interface Props {
  formElement: FormElementsType;
}

/**
 * Builder settings for conditional logic: "show this question when ...".
 * Only questions above this one can be read, so rules can never go in
 * circles.
 */
export default function VisibilitySettings({ formElement }: Props) {
  const { id, type, visibility } = formElement;
  const formElements = useFormPlaygroundStore(state => state.formElements);
  const setVisibility = useFormPlaygroundStore(state => state.setVisibility);
  const { t, number } = useT();

  // A page break is not shown or hidden: it only separates steps.
  if (type === PAGE_BREAK_ELEMENT_TYPE) return null;

  const index = formElements.findIndex(element => element.id === id);
  const sources = formElements
    .slice(0, Math.max(index, 0))
    .map((element, position) => ({ element, position }))
    .filter(({ element }) => canBeVisibilitySource(element.type));

  const newCondition = (): VisibilityCondition => {
    // The nearest question above is the likeliest one to depend on.
    const source = sources[sources.length - 1].element;
    return { source: source.id, operator: operatorsOf(source)[0].operator };
  };

  if (!visibility) {
    // Nothing above to depend on: no rule to offer.
    if (sources.length === 0) return null;
    return (
      <div>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="-ml-3 gap-2 text-muted-foreground"
          onClick={() =>
            setVisibility(id, { match: 'all', conditions: [newCondition()] })
          }
        >
          <EyeIcon className="h-4 w-4" />
          <span>{t('visibility.add')}</span>
        </Button>
      </div>
    );
  }

  const rule: VisibilityRule = {
    match: visibility.match === 'any' ? 'any' : 'all',
    conditions: Array.isArray(visibility.conditions)
      ? visibility.conditions
      : [],
  };
  const problems = visibilityRuleProblems(formElements, index);
  const isOff = problems.some(problem => problem !== null);
  // Not finished yet is no reason for alarm; pointing at nothing is.
  const isBroken = problems.some(
    problem => problem !== null && problem !== 'incomplete',
  );
  const update = (position: number, changes: Partial<VisibilityCondition>) =>
    setVisibility(id, {
      ...rule,
      conditions: rule.conditions.map((condition, i) =>
        i === position ? { ...condition, ...changes } : condition,
      ),
    });
  const isLayout = LAYOUT_ELEMENT_TYPES.includes(type);

  return (
    <fieldset
      className={`space-y-3 rounded-md border px-4 py-3 ${
        isBroken ? 'border-destructive' : 'border-border'
      }`}
    >
      <legend className="sr-only">{t('visibility.legend')}</legend>
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <EyeIcon className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
        <span className="font-medium">
          {t(
            isLayout
              ? 'visibility.showElementWhen'
              : 'visibility.showQuestionWhen',
          )}
        </span>
        {rule.conditions.length > 1 ? (
          <>
            <Select
              value={rule.match}
              onValueChange={match =>
                setVisibility(id, {
                  ...rule,
                  match: match === 'any' ? 'any' : 'all',
                })
              }
            >
              <SelectTrigger
                aria-label={t('visibility.matchLabel')}
                className="h-8 w-auto min-w-[5rem] gap-1"
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">{t('visibility.matchAll')}</SelectItem>
                <SelectItem value="any">{t('visibility.matchAny')}</SelectItem>
              </SelectContent>
            </Select>
            <span>{t('visibility.ofTheseAreTrue')}</span>
          </>
        ) : null}
      </div>

      <ul className="space-y-3">
        {rule.conditions.map((condition, position) => {
          const source = sources.find(
            ({ element }) => element.id === condition.source,
          )?.element;
          const operators = operatorsOf(source);
          const operator = operators.find(
            item => item.operator === condition.operator,
          );
          const problem = problems[position] ?? null;
          const name = t('visibility.condition', { number: position + 1 });

          return (
            <li key={position} className="space-y-1.5">
              <div className="flex flex-wrap items-center gap-2">
                <Select
                  value={source ? condition.source : ''}
                  onValueChange={sourceId => {
                    const next = sources.find(
                      ({ element }) => element.id === sourceId,
                    )?.element;
                    setVisibility(id, {
                      ...rule,
                      conditions: rule.conditions.map((item, i) =>
                        i === position
                          ? {
                              source: sourceId,
                              operator: operatorsOf(next)[0].operator,
                            }
                          : item,
                      ),
                    });
                  }}
                >
                  <SelectTrigger
                    aria-label={t('visibility.ariaQuestion', {
                      condition: name,
                    })}
                    className="h-8 w-52 max-w-full [&>span]:truncate"
                  >
                    <SelectValue placeholder={t('visibility.pickQuestion')} />
                  </SelectTrigger>
                  <SelectContent className="max-w-[min(24rem,90vw)]">
                    {sources.map(({ element, position: place }) => (
                      <SelectItem value={element.id} key={element.id}>
                        {number(place + 1)}.{' '}
                        {labelText(element.label) || element.type}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>

                {source ? (
                  <Select
                    value={operator ? condition.operator : ''}
                    onValueChange={value =>
                      setVisibility(id, {
                        ...rule,
                        conditions: rule.conditions.map((item, i) => {
                          if (i !== position) return item;
                          const next = operators.find(
                            candidate => candidate.operator === value,
                          );
                          if (!next) return item;
                          // The value stays when the new operator compares
                          // with the same kind of thing.
                          return next.value === operator?.value
                            ? { ...item, operator: next.operator }
                            : { source: item.source, operator: next.operator };
                        }),
                      })
                    }
                  >
                    <SelectTrigger
                      aria-label={t('visibility.ariaComparison', {
                        condition: name,
                      })}
                      className="h-8 w-auto min-w-[9rem] max-w-full gap-1"
                    >
                      <SelectValue placeholder={t('visibility.pickOne')} />
                    </SelectTrigger>
                    <SelectContent>
                      {operators.map(item => (
                        <SelectItem value={item.operator} key={item.operator}>
                          {OPERATOR_LABELS[item.operator]
                            ? t(OPERATOR_LABELS[item.operator]!)
                            : item.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                ) : null}

                {!source || !operator ? null : operator.value === 'option' ? (
                  <Select
                    value={
                      source.options?.some(
                        option => option.value === condition.value,
                      )
                        ? (condition.value as string)
                        : ''
                    }
                    onValueChange={value => update(position, { value })}
                  >
                    <SelectTrigger
                      aria-label={t('visibility.ariaOption', {
                        condition: name,
                      })}
                      className="h-8 w-44 max-w-full [&>span]:truncate"
                    >
                      <SelectValue placeholder={t('visibility.pickOption')} />
                    </SelectTrigger>
                    <SelectContent className="max-w-[min(24rem,90vw)]">
                      {source.options?.map(option => (
                        <SelectItem value={option.value} key={option.value}>
                          {option.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                ) : operator.value === 'number' ? (
                  <Input
                    type="number"
                    aria-label={t('visibility.ariaNumber', { condition: name })}
                    placeholder={t('visibility.number')}
                    className="h-8 w-28"
                    value={
                      typeof condition.value === 'number' ? condition.value : ''
                    }
                    onChange={e =>
                      update(position, {
                        value:
                          e.target.value === '' ||
                          !Number.isFinite(Number(e.target.value))
                            ? undefined
                            : Number(e.target.value),
                      })
                    }
                  />
                ) : operator.value === 'text' ? (
                  <Input
                    aria-label={t('visibility.ariaText', { condition: name })}
                    placeholder={t('visibility.text')}
                    className="h-8 w-44 max-w-full"
                    maxLength={VISIBILITY_VALUE_MAX_LENGTH}
                    value={
                      typeof condition.value === 'string' ? condition.value : ''
                    }
                    onChange={e => update(position, { value: e.target.value })}
                  />
                ) : operator.value === 'date' ? (
                  <Input
                    type="date"
                    aria-label={t('visibility.ariaDate', { condition: name })}
                    className="h-8 w-40 dark:[color-scheme:dark]"
                    value={
                      typeof condition.value === 'string' ? condition.value : ''
                    }
                    onChange={e => update(position, { value: e.target.value })}
                  />
                ) : null}

                <Tooltip asChild title={t('visibility.remove')}>
                  <Button
                    type="button"
                    size="icon"
                    variant="ghost"
                    className="ml-auto h-8 w-8 shrink-0 rounded-full"
                    aria-label={t('visibility.removeNumbered', {
                      number: position + 1,
                    })}
                    onClick={() =>
                      setVisibility(id, {
                        ...rule,
                        conditions: rule.conditions.filter(
                          (_item, i) => i !== position,
                        ),
                      })
                    }
                  >
                    <XIcon className="h-5 w-5" />
                  </Button>
                </Tooltip>
              </div>

              {source && operator?.value === 'options' ? (
                <ul className="flex flex-wrap gap-x-6 gap-y-2 pt-1">
                  {source.options?.map(option => {
                    const picked = Array.isArray(condition.value)
                      ? condition.value
                      : [];
                    const inputId = `rule-${id}-${position}-${option.value}`;
                    return (
                      <li
                        key={option.value}
                        className="flex items-center gap-2"
                      >
                        <Checkbox
                          id={inputId}
                          checked={picked.includes(option.value)}
                          onCheckedChange={checked =>
                            update(position, {
                              // Options that were deleted drop out here.
                              value: (source.options ?? [])
                                .map(item => item.value)
                                .filter(value =>
                                  value === option.value
                                    ? checked === true
                                    : picked.includes(value),
                                ),
                            })
                          }
                        />
                        <Label
                          htmlFor={inputId}
                          className="cursor-pointer font-normal"
                        >
                          {option.label}
                        </Label>
                      </li>
                    );
                  })}
                </ul>
              ) : null}

              {problem ? (
                <p
                  className={`flex items-start gap-1.5 text-xs ${
                    problem === 'incomplete'
                      ? 'text-muted-foreground'
                      : 'text-destructive'
                  }`}
                >
                  <AlertTriangleIcon
                    className="mt-px h-3.5 w-3.5 shrink-0"
                    aria-hidden="true"
                  />
                  <span>{t(PROBLEMS[problem])}</span>
                </p>
              ) : null}
            </li>
          );
        })}
      </ul>

      {isOff ? (
        <p role="status" className="text-xs text-muted-foreground">
          {t(isLayout ? 'visibility.offElement' : 'visibility.offQuestion')}
        </p>
      ) : null}

      {rule.conditions.length < VISIBILITY_MAX_CONDITIONS &&
      sources.length > 0 ? (
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="-ml-3 gap-2"
          onClick={() =>
            setVisibility(id, {
              ...rule,
              conditions: [...rule.conditions, newCondition()],
            })
          }
        >
          <PlusIcon className="h-4 w-4" />
          <span>{t('visibility.addMore')}</span>
        </Button>
      ) : null}
    </fieldset>
  );
}
