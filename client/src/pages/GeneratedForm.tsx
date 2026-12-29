import { useEffect, useRef, useState } from 'react';
import toast from 'react-hot-toast';
import { Link, useParams } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { isAxiosError } from 'axios';
import { LockIcon } from 'lucide-react';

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
import TurnstileWidget from '../components/shared/TurnstileWidget';

const DEFAULT_CLOSED_MESSAGE = 'The form is no longer accepting submissions';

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
      toast.success('Form submitted successfully');
      // An uploaded file belongs to one response, so it can't be sent again.
      data?.elements.forEach(({ id, type }) => {
        if (type === FILE_UPLOAD_ELEMENT_TYPE) form.setValue(id, []);
      });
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

  useEffect(() => {
    if (!data) return;
    const defaultValues: { [x: string]: unknown } = {};
    data.elements.forEach(({ id, type }) => {
      if (['switch', 'checkbox'].includes(type)) defaultValues[id] = false;
      else if (type === 'checklist' || type === FILE_UPLOAD_ELEMENT_TYPE)
        defaultValues[id] = [];
      else defaultValues[id] = null;
    });
    form.reset(defaultValues);
  }, [data, form]);

  const onSubmit = (values: { [x: string]: string }) => {
    if (!data) return;

    for (const { id, required, type } of data.elements) {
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

    const response = data.elements
      .filter(({ type }) => !['heading', 'description'].includes(type))
      .map(({ id, label, options, type }) => ({
        elementId: id,
        elementType: type,
        question: label,
        answer:
          type === FILE_UPLOAD_ELEMENT_TYPE
            ? uploadedFileIds(values[id])
            : options && type !== 'checklist'
              ? (options.find(({ value }) => value === values[id])?.label ??
                null)
              : (values[id] ?? null),
      }));

    if (needsTurnstile && !turnstileToken) {
      toast.error('Please complete the “I am human” check first');
      return;
    }

    mutation.mutate(response);
  };

  return (
    <Form {...form}>
      <form
        className="flex min-h-[100dvh] flex-col bg-muted"
        onSubmit={form.handleSubmit(onSubmit)}
      >
        <header className="fixed left-0 right-0 top-0 z-30 border-b bg-background/80 backdrop-blur-sm">
          <div className="mx-auto flex h-16 w-full max-w-[1440px] items-center justify-between px-6">
            <Link to="/">
              <h1 className="font-cursive text-3xl font-bold text-primary">
                Easy Quick Form
              </h1>
            </Link>
            <div className="flex items-center gap-6">
              <ThemeToggle />
              {isClosed ? null : (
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
        {isPending ? (
          <img
            src={LoadingSvg}
            alt="Loading Spinner"
            className="mx-auto mt-24 h-20"
          />
        ) : isError ? (
          <div className="mt-24">
            <Error fullScreen={false} />
          </div>
        ) : isClosed ? (
          <main className="mx-auto mt-16 h-full w-full max-w-[720px] p-5">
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
          <main className="mx-auto mt-16 h-full w-full max-w-[720px] p-5">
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
              {data.elements.map(element => (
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
