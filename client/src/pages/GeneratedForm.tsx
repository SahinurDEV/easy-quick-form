import { useEffect, useMemo, useRef, useState } from 'react';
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
import { cn } from '../lib/utils';

const DEFAULT_CLOSED_MESSAGE = 'The form is no longer accepting submissions';
const DEFAULT_THANK_YOU_MESSAGE = 'Your response has been recorded.';
/** How long the destination is shown before the redirect. */
const REDIRECT_DELAY_MS = 1500;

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

const ClearFormButton = ({ onClear, disabled = false }: Props) => (
  <AlertDialog>
    <AlertDialogTrigger asChild>
      <Button
        type="button"
        variant="ghost"
        disabled={disabled}
        className="text-primary hover:bg-primary/10 hover:text-primary"
      >
        Clear Form
      </Button>
    </AlertDialogTrigger>
    <AlertDialogContent>
      <AlertDialogHeader>
        <AlertDialogTitle>Clear Form?</AlertDialogTitle>
        <AlertDialogDescription>
          Are you sure you want to clear the form? This action is irreversible
          and will permanently remove all the progress in the current form.
        </AlertDialogDescription>
      </AlertDialogHeader>
      <AlertDialogFooter className="sm:space-x-4">
        <AlertDialogAction onClick={onClear} type="reset">
          Yes, clear form
        </AlertDialogAction>
        <AlertDialogCancel>Cancel</AlertDialogCancel>
      </AlertDialogFooter>
    </AlertDialogContent>
  </AlertDialog>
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
  const [submitted, setSubmitted] = useState(false);
  const rootRef = useRef<HTMLFormElement>(null);

  const { data, isPending, isError } = useQuery<FormType>({
    queryKey: ['forms', id],
    queryFn: () => axios('/forms/' + id).then(res => res.data.data.form),
  });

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
      setSubmitted(true);
    },
    onError: error => {
      const message = isAxiosError(error)
        ? (error.response?.data as { message?: unknown } | undefined)?.message
        : undefined;
      toast.error(
        typeof message === 'string' && message
          ? message
          : 'Error submitting form',
      );
      // The form may have closed while it was being filled in.
      if (isAxiosError(error) && error.response?.status === 400)
        queryClient.invalidateQueries({ queryKey: ['forms', id] });
    },
  });

  useTitle(data?.name || 'Easy Quick Form');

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
    setSubmitted(false);
  };

  // The page around an embedded form shows through between the questions.
  useEffect(() => {
    if (!embedded) return;
    // index.html sets this before the first paint for ?embed=1.
    document.documentElement.classList.add('embed');
    return () => document.documentElement.classList.remove('embed');
  }, [embedded]);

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
  const visibleElements = (data?.elements ?? []).filter(({ id }) =>
    visibleIds.has(id),
  );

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

    // Hidden questions are not checked and not sent.
    const shown = visibleElementIds(data.elements, values);
    const elements = data.elements.filter(({ id }) => shown.has(id));

    for (const { id, required, type } of elements) {
      if (type === FILE_UPLOAD_ELEMENT_TYPE && isUploading(values[id])) {
        toast.error('Please wait until your files are uploaded');
        return;
      }
      if (
        required &&
        (!values[id] ||
          (type === 'checklist' && values[id].length === 0) ||
          (type === FILE_UPLOAD_ELEMENT_TYPE &&
            uploadedFileIds(values[id]).length === 0))
      ) {
        toast.error('Please fill all required fields');
        return;
      }
    }

    const response = elements
      .filter(({ type }) => !LAYOUT_ELEMENT_TYPES.includes(type))
      .map(element => ({
        elementId: element.id,
        elementType: element.type,
        question: element.label,
        answer: answerOf(element, values[element.id]),
      }));

    if (needsTurnstile && !turnstileToken) {
      toast.error('Please complete the “I am human” check first');
      return;
    }

    mutation.mutate(response);
  };

  const mainClass = cn(
    'mx-auto h-full w-full max-w-[720px]',
    embedded ? 'p-1' : 'mt-16 p-5',
  );

  return (
    <Form {...form}>
      <form
        ref={rootRef}
        className={cn(
          'flex flex-col',
          embedded ? 'bg-transparent' : 'min-h-[100dvh] bg-muted',
        )}
        onSubmit={form.handleSubmit(onSubmit)}
      >
        {embedded ? null : (
          <header className="fixed left-0 right-0 top-0 z-30 border-b bg-background/80 backdrop-blur-sm">
            <div className="mx-auto flex h-16 w-full max-w-[1440px] items-center justify-between px-6">
              <Link to="/">
                <h1 className="font-cursive text-3xl font-bold text-primary">
                  Easy Quick Form
                </h1>
              </Link>
              <div className="flex items-center gap-6">
                <ThemeToggle />
                {isClosed || submitted ? null : (
                  <>
                    <ClearFormButton
                      disabled={isPending || mutation.isPending}
                      onClear={() => form.reset()}
                    />
                    <Button disabled={isPending} isLoading={mutation.isPending}>
                      Submit Form
                    </Button>
                  </>
                )}
              </div>
            </div>
          </header>
        )}
        {isPending ? (
          <img
            src={LoadingSvg}
            alt="Loading Spinner"
            className={cn('mx-auto h-20', embedded ? 'my-6' : 'mt-24')}
          />
        ) : isError ? (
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
                    Thank you. Taking you to{' '}
                    <span className="font-medium text-foreground">
                      {redirectUrl.host}
                    </span>
                    …
                  </p>
                  <a
                    href={redirectUrl.href}
                    target={embedded ? '_top' : undefined}
                    rel="noopener noreferrer"
                    className="text-sm font-medium text-primary underline underline-offset-4"
                  >
                    Continue now
                  </a>
                </>
              ) : (
                <>
                  {/* Plain text: React escapes it, so markup stays text. */}
                  <p className="max-w-prose whitespace-pre-line break-words text-muted-foreground">
                    {data.afterSubmit?.message || DEFAULT_THANK_YOU_MESSAGE}
                  </p>
                  {(data.afterSubmit?.allowAnother ?? true) ? (
                    <Button
                      type="button"
                      variant="link"
                      className="h-auto p-0"
                      onClick={submitAnother}
                    >
                      Submit another response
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
                {data.closedMessage || DEFAULT_CLOSED_MESSAGE}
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
              {visibleElements.map(element => (
                <li key={element.id}>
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
                </li>
              ))}
              {needsTurnstile ? (
                <li>
                  {siteKey ? (
                    <TurnstileWidget
                      siteKey={siteKey}
                      onToken={setTurnstileToken}
                      resetKey={turnstileResetKey}
                    />
                  ) : siteKey === null || isConfigError ? (
                    <p role="alert" className="text-sm text-destructive">
                      The “I am human” check could not be loaded. Please reload
                      the page.
                    </p>
                  ) : null}
                </li>
              ) : null}
              <li className="flex justify-between">
                <ClearFormButton
                  onClear={() => form.reset()}
                  disabled={mutation.isPending}
                />
                <Button isLoading={mutation.isPending}>Submit Form</Button>
              </li>
            </ul>
          </main>
        )}
      </form>
    </Form>
  );
}
