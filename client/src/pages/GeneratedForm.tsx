import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import toast from 'react-hot-toast';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { isAxiosError } from 'axios';
import { CheckCircle2Icon, LockIcon } from 'lucide-react';

import { Button } from '../components/ui/Button';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from '../components/ui/AlertDialog';
import type { FormElementsType } from '@form-builder/validation/types';
import type { FormType } from '../types';
import axios from '../lib/axios';
import LoadingSvg from '../assets/loading.svg';
import Error from './Error';
import useTitle from '../hooks/useTitle';
import FormElementCard from '../components/create-form/FormElementCard';
import { Form, FormControl, FormField, FormItem } from '../components/ui/Form';
import { ThemeToggle } from '../components/header/ThemeToggle';
import {
  FILE_UPLOAD_ELEMENT_TYPE,
  isUploading,
  uploadedFileIds,
} from '../utils/fileUpload';
import {
  LAYOUT_ELEMENT_TYPES,
  answerOf,
  emptyFieldValue,
  isEmptyFieldValue,
  visibleElementIds,
} from '../utils/conditionalLogic';
import TurnstileWidget from '../components/shared/TurnstileWidget';
import {
  EMBED_HEIGHT_MESSAGE,
  isFramed,
  leaveTo,
  safeRedirectUrl,
  type EmbedHeightMessage,
} from '../utils/embed';
import { isStepSkipped, splitIntoSteps } from '../utils/steps';
import { cn } from '../lib/utils';
import {
  FormLanguageProvider,
  resolveFormLocale,
  useFormT,
  type FormKey,
} from '../i18n';

/** How long the destination is shown before the redirect. */
const REDIRECT_DELAY_MS = 1500;

/** What keeps a question from being passed: said in the form's language. */
type Problem = { id: string; kind: 'required' | 'uploading' };

const PROBLEM_MESSAGES: Record<Problem['kind'], FormKey> = {
  required: 'form.error.required',
  uploading: 'form.error.uploading',
};

/** Errors the server names by code, in the words of the form's language. */
const SUBMIT_ERROR_MESSAGES: Record<string, FormKey> = {
  FORM_CLOSED: 'form.closed',
  REQUIRED_FIELDS: 'form.error.required',
  TURNSTILE_FAILED: 'form.turnstile.failed',
  TURNSTILE_UNAVAILABLE: 'form.turnstile.unavailable',
  FILES_UNAVAILABLE: 'form.error.filesUnavailable',
};

/**
 * The text for a refused submission. The server's own message is English, so
 * it is never shown as it is: known cases are told apart by status and code.
 */
/** The owner's own text for a form that closed while it was filled in. */
const ownClosedMessage = (error: unknown) => {
  if (!isAxiosError(error)) return null;
  const body = error.response?.data as
    { code?: unknown; data?: { customClosedMessage?: unknown } } | undefined;
  const text = body?.code === 'FORM_CLOSED' && body.data?.customClosedMessage;
  return typeof text === 'string' && text ? text : null;
};

const submitErrorMessage = (error: unknown): FormKey => {
  if (!isAxiosError(error) || !error.response) return 'form.error.submit';
  if (error.response.status === 429) return 'form.error.rateLimit';
  const code = (error.response.data as { code?: unknown } | undefined)?.code;
  return (
    (typeof code === 'string' &&
    Object.prototype.hasOwnProperty.call(SUBMIT_ERROR_MESSAGES, code)
      ? SUBMIT_ERROR_MESSAGES[code]
      : undefined) ?? 'form.error.submit'
  );
};

/** The first of these elements that keeps the form from going on, if any. */
const findProblem = (
  elements: FormElementsType[],
  values: Record<string, unknown>,
): Problem | null => {
  for (const { id, required, type } of elements) {
    const value = values[id];
    if (type === FILE_UPLOAD_ELEMENT_TYPE && isUploading(value))
      return { id, kind: 'uploading' };
    if (
      required &&
      (!value ||
        (type === 'checklist' && (value as unknown[]).length === 0) ||
        (type === FILE_UPLOAD_ELEMENT_TYPE &&
          uploadedFileIds(value).length === 0))
    )
      return { id, kind: 'required' };
  }
  return null;
};

type ResponseEntry = {
  elementId: string;
  elementType: string;
  question: string;
  answer: unknown;
};

interface Props {
  onClear: () => void;
  disabled?: boolean;
}

const ClearFormButton = ({ onClear, disabled = false }: Props) => {
  const { t } = useFormT();

  return (
    <AlertDialog>
      <AlertDialogTrigger asChild>
        <Button
          type="button"
          variant="ghost"
          disabled={disabled}
          className="text-primary hover:bg-primary/10 hover:text-primary"
        >
          {t('form.clear')}
        </Button>
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{t('form.clearTitle')}</AlertDialogTitle>
          <AlertDialogDescription>
            {t('form.clearDescription')}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter className="sm:space-x-4">
          <AlertDialogAction onClick={onClear} type="reset">
            {t('form.clearConfirm')}
          </AlertDialogAction>
          <AlertDialogCancel>{t('form.cancel')}</AlertDialogCancel>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
};

/** The frame of the page: the same with and without the texts of the form. */
const PageHeader = ({ children }: { children?: ReactNode }) => (
  <header className="fixed left-0 right-0 top-0 z-30 border-b bg-background/80 backdrop-blur-sm">
    <div className="mx-auto flex h-16 w-full max-w-[1440px] items-center justify-between gap-3 px-4 sm:px-6">
      <Link to="/" className="shrink-0">
        {/* The name of the app is not translated. */}
        <h1
          lang="en"
          className="font-cursive text-2xl font-bold text-primary sm:text-3xl"
        >
          Easy Quick Form
        </h1>
      </Link>
      {children}
    </div>
  </header>
);

export default function GeneratedForm() {
  const { id } = useParams();
  const [searchParams] = useSearchParams();
  // Embedded in another page: no app header, no page background, and the
  // page around it is told how tall the form is. A form that is framed
  // without the parameter is treated the same way.
  const [embedded] = useState(
    () => searchParams.get('embed') === '1' || isFramed(),
  );

  const { data, isPending, isError } = useQuery<FormType>({
    queryKey: ['forms', id],
    queryFn: () => axios('/forms/' + id).then(res => res.data.data.form),
  });

  useTitle(data?.name || 'Easy Quick Form');

  // The page around an embedded form shows through between the questions.
  useEffect(() => {
    if (!embedded) return;
    // index.html sets this before the first paint for ?embed=1.
    document.documentElement.classList.add('embed');
    return () => document.documentElement.classList.remove('embed');
  }, [embedded]);

  // No text until the form says which language its page is in: that way a
  // respondent loads the texts of one language only.
  const spinner = (
    <div
      aria-busy="true"
      className={cn(
        'flex flex-col',
        embedded ? 'bg-transparent' : 'min-h-[100dvh] bg-muted',
      )}
    >
      {embedded ? null : <PageHeader />}
      <img
        src={LoadingSvg}
        alt=""
        data-testid="form-loading"
        className={cn('mx-auto h-20', embedded ? 'my-6' : 'mt-24')}
      />
    </div>
  );
  if (isPending) return spinner;

  return (
    <FormLanguageProvider
      // The owner chooses the language of the form's own texts; the page an
      // embedded form sits in may ask for another one with ?lang=.
      locale={resolveFormLocale(
        data?.language,
        embedded ? searchParams.get('lang') : null,
      )}
      fallback={spinner}
    >
      <FormPage id={id} data={data} isError={isError} embedded={embedded} />
    </FormLanguageProvider>
  );
}

interface FormPageProps {
  id?: string;
  /** Missing when the form could not be loaded. */
  data?: FormType;
  isError: boolean;
  embedded: boolean;
}

function FormPage({ id, data, isError, embedded }: FormPageProps) {
  const { t, rich } = useFormT();
  const [submitted, setSubmitted] = useState(false);
  // A form with page breaks shows one step at a time: this is the one.
  const [stepIndex, setStepIndex] = useState(0);
  // The question that stopped "Next", named under it until it is answered.
  const [invalid, setInvalid] = useState<Problem | null>(null);
  const rootRef = useRef<HTMLFormElement>(null);

  const isClosed = data ? (data.closed ?? !data.isActive) : false;
  const needsTurnstile = Boolean(data?.turnstileRequired) && !isClosed;

  // Only forms that ask for the challenge fetch the key and load the widget.
  const { data: siteKey, isError: isConfigError } = useQuery<string | null>({
    queryKey: ['forms', 'protection-config'],
    queryFn: () =>
      axios('/forms/protection-config').then(
        res => res.data.data.turnstileSiteKey ?? null,
      ),
    enabled: needsTurnstile,
    staleTime: Infinity,
  });
  const [turnstileToken, setTurnstileToken] = useState<string | null>(null);
  const [turnstileResetKey, setTurnstileResetKey] = useState(0);

  // Spam traps: a field people never see, and how long the form was on screen.
  const honeypotRef = useRef<HTMLInputElement>(null);
  const shownAtRef = useRef<number | null>(null);
  useEffect(() => {
    if (data && shownAtRef.current === null)
      shownAtRef.current = performance.now();
  }, [data]);

  const queryClient = useQueryClient();
  const mutation = useMutation({
    mutationFn: (response: ResponseEntry[]) =>
      axios.post('/forms/' + id + '/responses', {
        response,
        website: honeypotRef.current?.value ?? '',
        elapsedMs: Math.round(
          performance.now() - (shownAtRef.current ?? performance.now()),
        ),
        ...(turnstileToken ? { turnstileToken } : {}),
      }),
    onSettled: () => {
      // A Turnstile token is good for one request, whatever its outcome.
      if (!needsTurnstile) return;
      setTurnstileToken(null);
      setTurnstileResetKey(key => key + 1);
    },
    onSuccess: () => {
      // The answers are gone from the page: an uploaded file belongs to one
      // response, and "Submit another response" starts from an empty form.
      form.reset();
      setStepIndex(0);
      setSubmitted(true);
    },
    onError: error => {
      toast.error(ownClosedMessage(error) ?? t(submitErrorMessage(error)));
      // The form may have closed while it was being filled in.
      if (isAxiosError(error) && error.response?.status === 400)
        queryClient.invalidateQueries({ queryKey: ['forms', id] });
    },
  });

  const form = useForm();

  // Where to go after submitting comes from the form's stored settings only,
  // never from the address of this page.
  const redirectUrl = safeRedirectUrl(data?.afterSubmit?.redirectUrl);
  const redirectHref = redirectUrl?.href;
  useEffect(() => {
    if (!submitted || !redirectHref) return;
    const timer = setTimeout(
      () => leaveTo(new URL(redirectHref), embedded),
      REDIRECT_DELAY_MS,
    );
    return () => clearTimeout(timer);
  }, [submitted, redirectHref, embedded]);

  const submitAnother = () => {
    shownAtRef.current = performance.now();
    setStepIndex(0);
    setSubmitted(false);
  };

  // An embedded form reports its height, so the frame can fit it.
  useEffect(() => {
    const root = rootRef.current;
    if (!embedded || !root || !id || window.parent === window) return;

    let last = -1;
    const report = () => {
      const height = Math.ceil(root.getBoundingClientRect().height);
      if (height === last) return;
      last = height;
      const message: EmbedHeightMessage = {
        type: EMBED_HEIGHT_MESSAGE,
        formId: id,
        height,
      };
      // Any page may embed a form, and a height is no secret: hence '*'.
      window.parent.postMessage(message, '*');
    };

    report();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(report);
    observer.observe(root);
    return () => observer.disconnect();
  }, [embedded, id]);

  useEffect(() => {
    if (!data) return;
    const defaultValues: { [x: string]: unknown } = {};
    data.elements.forEach(({ id, type }) => {
      defaultValues[id] = emptyFieldValue(type);
    });
    form.reset(defaultValues);
  }, [data, form]);

  // Conditional logic: which questions the answers so far bring up. The
  // rules are looked at on every change of an answer, but the page only
  // renders again when a question appears or disappears.
  const [visibility, setVisibility] = useState<{
    elements: FormElementsType[];
    ids: Set<string>;
  } | null>(null);
  useEffect(() => {
    if (!data) return;
    const { elements } = data;
    const update = (values: Record<string, unknown>) => {
      const ids = visibleElementIds(elements, values);
      // Whatever was wrong may have been put right.
      setInvalid(null);
      setVisibility(current =>
        current?.elements === elements &&
        current.ids.size === ids.size &&
        [...ids].every(id => current.ids.has(id))
          ? current
          : { elements, ids },
      );
    };
    update(form.getValues());
    const subscription = form.watch(values => update(values));
    return () => subscription.unsubscribe();
  }, [data, form]);
  const visibleIds = useMemo(
    () =>
      visibility && visibility.elements === data?.elements
        ? visibility.ids
        : visibleElementIds(data?.elements ?? [], form.getValues()),
    [visibility, data, form],
  );

  // Steps: a form with page breaks shows one step at a time. Steps that
  // conditional logic leaves empty are passed over in both directions.
  const steps = useMemo(() => splitIntoSteps(data?.elements ?? []), [data]);
  const isMultiStep = steps.length > 1;
  const shownSteps = steps.filter(step => !isStepSkipped(step, visibleIds));
  const currentStep =
    shownSteps.find(step => step.index >= stepIndex) ??
    shownSteps[shownSteps.length - 1];
  const position = currentStep ? shownSteps.indexOf(currentStep) : 0;
  const isLastStep = !isMultiStep || position >= shownSteps.length - 1;
  const visibleElements = (
    (isMultiStep ? currentStep : steps[0])?.elements ?? []
  ).filter(({ id }) => visibleIds.has(id));

  // Keyboard and screen reader users are taken along: to the heading of the
  // step they arrive on, or to the question that still needs an answer.
  const stepHeadingRef = useRef<HTMLHeadingElement>(null);
  const [focusRequest, setFocusRequest] = useState<{
    target: 'heading' | { question: string };
  } | null>(null);
  useEffect(() => {
    if (!focusRequest) return;
    const { target } = focusRequest;
    if (target === 'heading') {
      // Past the fixed header of the page, which the heading would end under.
      if (!embedded) window.scrollTo?.({ top: 0 });
      stepHeadingRef.current?.focus();
      return;
    }
    const question = [
      ...(rootRef.current?.querySelectorAll<HTMLElement>('[data-question]') ??
        []),
    ].find(item => item.dataset.question === target.question);
    const control = question?.querySelector<HTMLElement>(
      'input:not([type="hidden"]):not([disabled]), textarea:not([disabled]), button:not([disabled]), [contenteditable="true"]',
    );
    question?.scrollIntoView?.({ block: 'center' });
    control?.focus({ preventScroll: true });
  }, [focusRequest, embedded]);

  const goToStep = (index: number) => {
    setInvalid(null);
    setStepIndex(index);
    setFocusRequest({ target: 'heading' });
  };

  /** Stops at a problem: says what it is, where, and puts the cursor there. */
  const showProblem = (problem: Problem) => {
    toast.error(t(PROBLEM_MESSAGES[problem.kind]));
    if (!isMultiStep) return;
    const step = steps.find(({ elements }) =>
      elements.some(({ id }) => id === problem.id),
    );
    if (step) setStepIndex(step.index);
    setInvalid(problem);
    setFocusRequest({ target: { question: problem.id } });
  };

  const goNext = () => {
    if (!data || !currentStep) return;
    const values = form.getValues();
    const shown = visibleElementIds(data.elements, values);
    // Only this step is checked; the ones before it were on their "Next".
    const problem = findProblem(
      currentStep.elements.filter(({ id }) => shown.has(id)),
      values,
    );
    if (problem) return showProblem(problem);
    const next = shownSteps[position + 1];
    if (next) goToStep(next.index);
  };

  const goBack = () => {
    if (!currentStep) return;
    // An upload that is still running would lose its place on the page.
    const uploading = currentStep.elements.find(
      ({ id, type }) =>
        type === FILE_UPLOAD_ELEMENT_TYPE && isUploading(form.getValues(id)),
    );
    if (uploading) return showProblem({ id: uploading.id, kind: 'uploading' });
    const previous = shownSteps[position - 1];
    if (previous) goToStep(previous.index);
  };

  const clearForm = () => {
    form.reset();
    setInvalid(null);
    setStepIndex(0);
  };

  // A question that gets hidden loses its answer: coming back, it is empty,
  // and nothing of it is submitted.
  useEffect(() => {
    for (const { id, type } of data?.elements ?? []) {
      if (!visibleIds.has(id) && !isEmptyFieldValue(form.getValues(id)))
        form.setValue(id, emptyFieldValue(type));
    }
  }, [data, visibleIds, form]);

  const onSubmit = (values: { [x: string]: string }) => {
    if (!data) return;

    // Only the last step submits; anything else that gets here moves on.
    if (!isLastStep) return goNext();

    // Hidden questions are not checked and not sent.
    const shown = visibleElementIds(data.elements, values);
    const elements = data.elements.filter(({ id }) => shown.has(id));

    const problem = findProblem(elements, values);
    if (problem) return showProblem(problem);

    const response = elements
      .filter(({ type }) => !LAYOUT_ELEMENT_TYPES.includes(type))
      .map(element => ({
        elementId: element.id,
        elementType: element.type,
        question: element.label,
        answer: answerOf(element, values[element.id]),
      }));

    if (needsTurnstile && !turnstileToken) {
      toast.error(t('form.turnstile.first'));
      return;
    }

    mutation.mutate(response);
  };

  const mainClass = cn(
    'mx-auto h-full w-full max-w-[720px]',
    embedded ? 'p-1' : 'mt-16 p-5',
  );
  const stepText = t('form.step', {
    current: position + 1,
    total: shownSteps.length,
  });

  return (
    <Form {...form}>
      <form
        ref={rootRef}
        className={cn(
          'flex flex-col',
          embedded ? 'bg-transparent' : 'min-h-[100dvh] bg-muted',
        )}
        onSubmit={form.handleSubmit(onSubmit)}
        onKeyDown={event => {
          // Enter in a field of an earlier step moves on, like "Next". (A
          // step has no submit button, so the browser would do nothing.)
          if (
            event.key !== 'Enter' ||
            isLastStep ||
            event.nativeEvent.isComposing ||
            !(event.target instanceof HTMLInputElement) ||
            ['checkbox', 'radio', 'file', 'button', 'submit'].includes(
              event.target.type,
            )
          )
            return;
          event.preventDefault();
          goNext();
        }}
      >
        {embedded ? null : (
          <PageHeader>
            <div className="flex items-center gap-2 sm:gap-6">
              <ThemeToggle />
              {isClosed || submitted || !data ? null : (
                // On a phone the same two buttons are below the questions.
                <div className="hidden items-center gap-6 sm:flex">
                  <ClearFormButton
                    disabled={mutation.isPending}
                    onClear={clearForm}
                  />
                  {/* Submitting belongs to the last step. */}
                  {isLastStep ? (
                    <Button isLoading={mutation.isPending}>
                      {t('form.submit')}
                    </Button>
                  ) : null}
                </div>
              )}
            </div>
          </PageHeader>
        )}
        {isError || !data ? (
          <div className={embedded ? 'my-6' : 'mt-24'}>
            <Error fullScreen={false} />
          </div>
        ) : submitted ? (
          <main className={mainClass}>
            <section
              role="status"
              className="flex flex-col items-center gap-4 rounded-md border border-border bg-background px-5 py-12 text-center text-foreground"
            >
              <CheckCircle2Icon
                aria-hidden="true"
                className="h-10 w-10 text-primary"
              />
              <h2 className="text-2xl font-medium">{data.name}</h2>
              {redirectUrl ? (
                <>
                  <p className="max-w-prose break-words text-muted-foreground">
                    {rich('form.redirecting', {
                      host: (
                        <span
                          key="host"
                          className="font-medium text-foreground"
                        >
                          {redirectUrl.host}
                        </span>
                      ),
                    })}
                  </p>
                  <a
                    href={redirectUrl.href}
                    target={embedded ? '_top' : undefined}
                    rel="noopener noreferrer"
                    className="text-sm font-medium text-primary underline underline-offset-4"
                  >
                    {t('form.continueNow')}
                  </a>
                </>
              ) : (
                <>
                  {/* Plain text: React escapes it, so markup stays text. */}
                  <p className="max-w-prose whitespace-pre-line break-words text-muted-foreground">
                    {data.afterSubmit?.message || t('form.thankYou')}
                  </p>
                  {(data.afterSubmit?.allowAnother ?? true) ? (
                    <Button
                      type="button"
                      variant="link"
                      className="h-auto p-0"
                      onClick={submitAnother}
                    >
                      {t('form.submitAnother')}
                    </Button>
                  ) : null}
                </>
              )}
            </section>
          </main>
        ) : isClosed ? (
          <main className={mainClass}>
            <section
              role="status"
              className="flex flex-col items-center gap-4 rounded-md border border-border bg-background px-5 py-12 text-center text-foreground"
            >
              <LockIcon
                aria-hidden="true"
                className="h-10 w-10 text-muted-foreground"
              />
              <h2 className="text-2xl font-medium">{data.name}</h2>
              <p className="max-w-prose whitespace-pre-line break-words text-muted-foreground">
                {/* The owner's own text as it is; the default is translated. */}
                {data.customClosedMessage !== undefined
                  ? data.customClosedMessage || t('form.closed')
                  : data.closedMessage || t('form.closed')}
              </p>
            </section>
          </main>
        ) : (
          <main className={mainClass}>
            {/* Not for people: hidden from sight, the keyboard and screen
                readers. Bots that fill in every field give themselves away. */}
            <div
              aria-hidden="true"
              className="absolute -left-[9999px] h-px w-px overflow-hidden"
            >
              <label htmlFor="eqf-website">Leave this field empty</label>
              <input
                ref={honeypotRef}
                id="eqf-website"
                name="website"
                type="text"
                tabIndex={-1}
                autoComplete="off"
                defaultValue=""
                data-1p-ignore
                data-lpignore="true"
                data-bwignore
                data-form-type="other"
              />
            </div>
            <ul className="space-y-5">
              <li className="rounded-md bg-background px-5 py-3 text-2xl font-medium">
                {data.name}
              </li>
              {isMultiStep ? (
                <li className="rounded-md bg-background px-5 py-4">
                  <h2
                    ref={stepHeadingRef}
                    tabIndex={-1}
                    className="scroll-mt-20 outline-none"
                  >
                    <span className="block text-sm text-muted-foreground">
                      {stepText}
                    </span>
                    {currentStep?.title ? (
                      <span className="block break-words pt-1 text-lg font-medium text-foreground">
                        {currentStep.title}
                      </span>
                    ) : null}
                  </h2>
                  <div
                    role="progressbar"
                    aria-label={t('form.progress')}
                    aria-valuemin={0}
                    aria-valuemax={shownSteps.length}
                    aria-valuenow={position + 1}
                    aria-valuetext={stepText}
                    className="mt-3 h-2 overflow-hidden rounded-full bg-muted"
                  >
                    <div
                      className="h-full rounded-full bg-primary transition-[width] duration-200"
                      style={{
                        width: `${((position + 1) / shownSteps.length) * 100}%`,
                      }}
                    />
                  </div>
                </li>
              ) : null}
              {visibleElements.map(element => (
                <li key={element.id} data-question={element.id}>
                  <FormField
                    control={form.control}
                    name={element.id}
                    render={({ field }) => (
                      <FormItem>
                        <FormControl>
                          <FormElementCard
                            formElement={element}
                            isView
                            field={field}
                          />
                        </FormControl>
                      </FormItem>
                    )}
                  />
                  {invalid?.id === element.id ? (
                    <p
                      role="alert"
                      className="px-1 pt-2 text-sm text-destructive"
                    >
                      {t(
                        invalid.kind === 'required'
                          ? 'form.error.requiredHere'
                          : PROBLEM_MESSAGES[invalid.kind],
                      )}
                    </p>
                  ) : null}
                </li>
              ))}
              {/* The check is for submitting, so it waits on the last step. */}
              {needsTurnstile && isLastStep ? (
                <li>
                  {siteKey ? (
                    <TurnstileWidget
                      siteKey={siteKey}
                      onToken={setTurnstileToken}
                      resetKey={turnstileResetKey}
                    />
                  ) : siteKey === null || isConfigError ? (
                    <p role="alert" className="text-sm text-destructive">
                      {t('form.turnstile.notLoaded')}
                    </p>
                  ) : null}
                </li>
              ) : null}
              <li className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  {isMultiStep && position > 0 ? (
                    <Button
                      type="button"
                      variant="outline"
                      className="bg-background"
                      disabled={mutation.isPending}
                      onClick={goBack}
                    >
                      {t('form.back')}
                    </Button>
                  ) : null}
                  <ClearFormButton
                    onClear={clearForm}
                    disabled={mutation.isPending}
                  />
                </div>
                {/* Keys keep "Next" and "Submit" apart: one button turning
                    into the other mid-click would submit the form. */}
                {isLastStep ? (
                  <Button key="submit" isLoading={mutation.isPending}>
                    {t('form.submit')}
                  </Button>
                ) : (
                  <Button key="next" type="button" onClick={goNext}>
                    {t('form.next')}
                  </Button>
                )}
              </li>
            </ul>
          </main>
        )}
      </form>
    </Form>
  );
}
