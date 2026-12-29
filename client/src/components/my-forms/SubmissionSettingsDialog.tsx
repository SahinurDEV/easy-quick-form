import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { isAxiosError } from 'axios';
import toast from 'react-hot-toast';
import { format } from 'date-fns';
import { LockIcon } from 'lucide-react';

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/Dialog';
import { Button } from '@/components/ui/Button';
import Input from '@/components/ui/Input';
import { Label } from '@/components/ui/Label';
import { Switch } from '@/components/ui/Switch';
import { Textarea } from '@/components/ui/Textarea';
import LoadingSvg from '@/assets/loading.svg';
import useAxiosPrivate from '../../hooks/useAxiosPrivate';
import Error from '../../pages/Error';

export type SubmissionSettings = {
  turnstileEnabled: boolean;
  /** False when the server has no Turnstile keys. */
  turnstileAvailable: boolean;
  maxResponses: number | null;
  /** ISO date and time. */
  closesAt: string | null;
  closedMessage: string | null;
  defaultClosedMessage: string;
  /** Plain text shown after submitting; null for the default. */
  thankYouMessage: string | null;
  defaultThankYouMessage: string;
  /** Respondents are sent here after submitting; wins over the message. */
  redirectUrl: string | null;
  allowAnotherResponse: boolean;
  responseCount: number;
  closedReason: 'inactive' | 'date' | 'limit' | null;
};

interface Props {
  children: React.ReactNode;
  formId: string;
  closeHandler: () => void;
}

const MAX_RESPONSES = 1_000_000;
const MAX_MESSAGE_LENGTH = 500;
const MAX_URL_LENGTH = 2048;

const isWebAddress = (value: string) => {
  try {
    const { protocol, username, password } = new URL(value);
    return (
      (protocol === 'http:' || protocol === 'https:') && !username && !password
    );
  } catch {
    return false;
  }
};

const CLOSED_REASONS: Record<
  NonNullable<SubmissionSettings['closedReason']>,
  string
> = {
  inactive: 'it is switched off in My Forms',
  date: 'its closing time has passed',
  limit: 'it has reached its response limit',
};

const fieldError = (error: unknown, field: string, fallback: string) => {
  if (isAxiosError(error)) {
    const data = error.response?.data as
      { message?: string; errors?: Record<string, string[]> } | undefined;
    return data?.errors?.[field]?.[0] || data?.message || fallback;
  }
  return fallback;
};

/** ISO time -> the value of a datetime-local input, in the browser's zone. */
const toLocalInput = (iso: string | null) => {
  if (!iso) return '';
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? '' : format(date, "yyyy-MM-dd'T'HH:mm");
};

export default function SubmissionSettingsDialog({
  children,
  formId,
  closeHandler,
}: Props) {
  const [open, setOpen] = useState(false);

  return (
    <Dialog
      open={open}
      onOpenChange={next => {
        setOpen(next);
        if (!next) closeHandler();
      }}
    >
      <DialogTrigger asChild>{children}</DialogTrigger>
      <DialogContent className="max-h-[90vh] overflow-y-auto bg-background text-foreground">
        <DialogHeader>
          <DialogTitle>Limits &amp; protection</DialogTitle>
          <DialogDescription>
            Keep spam out, decide when this form stops taking responses and what
            people see after submitting.
          </DialogDescription>
        </DialogHeader>
        {open && <SubmissionSettingsForm formId={formId} />}
      </DialogContent>
    </Dialog>
  );
}

function SubmissionSettingsForm({ formId }: { formId: string }) {
  const axiosPrivate = useAxiosPrivate();
  const queryClient = useQueryClient();
  const queryKey = ['forms', formId, 'submission-settings'];
  const path = '/forms/' + formId + '/submission-settings';

  const { data, isPending, isError } = useQuery<SubmissionSettings>({
    queryKey,
    queryFn: () =>
      axiosPrivate('/forms/' + formId + '/submission-settings').then(
        res => res.data.data.settings,
      ),
  });

  if (isPending)
    return (
      <img src={LoadingSvg} alt="Loading Spinner" className="mx-auto h-20" />
    );
  if (isError) return <Error fullScreen={false} />;

  const store = (settings: SubmissionSettings) =>
    queryClient.setQueryData(queryKey, settings);

  return (
    <div className="space-y-6">
      {data.closedReason ? (
        <p
          role="status"
          className="flex items-start gap-2 rounded-lg border border-border bg-muted p-3 text-sm text-foreground"
        >
          <LockIcon aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0" />
          <span>
            This form is closed right now: {CLOSED_REASONS[data.closedReason]}.
          </span>
        </p>
      ) : null}
      <ProtectionSection settings={data} path={path} onSaved={store} />
      <LimitsSection
        // Start again from the saved values whenever they change.
        key={[data.maxResponses, data.closesAt, data.closedMessage].join('|')}
        settings={data}
        path={path}
        onSaved={store}
      />
      <AfterSubmitSection
        key={[
          'after',
          data.thankYouMessage,
          data.redirectUrl,
          data.allowAnotherResponse,
        ].join('|')}
        settings={data}
        path={path}
        onSaved={store}
      />
    </div>
  );
}

interface SectionProps {
  settings: SubmissionSettings;
  path: string;
  onSaved: (settings: SubmissionSettings) => void;
}

function ProtectionSection({ settings, path, onSaved }: SectionProps) {
  const axiosPrivate = useAxiosPrivate();
  const { mutate, isPending } = useMutation({
    mutationFn: (turnstileEnabled: boolean) =>
      axiosPrivate
        .patch(path, { turnstileEnabled })
        .then(res => res.data.data.settings as SubmissionSettings),
    onSuccess: saved => {
      onSaved(saved);
      toast.success(
        saved.turnstileEnabled
          ? 'The “I am human” check is on'
          : 'The “I am human” check is off',
      );
    },
    onError: error =>
      toast.error(
        fieldError(error, 'turnstileEnabled', 'Error saving the setting'),
      ),
  });

  return (
    <section className="rounded-lg border border-border bg-card p-4 text-card-foreground">
      <h3 className="text-sm font-medium">Spam protection</h3>
      <p className="mt-2 text-sm text-muted-foreground">
        Always on: a hidden field that catches simple bots, and a limit on how
        many responses one network can send in a short time.
      </p>
      <div className="mt-4 flex items-center justify-between gap-4 border-t border-border pt-4">
        <Label htmlFor="protect-turnstile" className="text-sm font-medium">
          Ask visitors to pass an “I am human” check
        </Label>
        <Switch
          id="protect-turnstile"
          checked={settings.turnstileEnabled}
          disabled={
            isPending ||
            // It can always be turned off, even after the keys were removed.
            (!settings.turnstileAvailable && !settings.turnstileEnabled)
          }
          aria-describedby="protect-turnstile-help"
          onCheckedChange={mutate}
        />
      </div>
      <p
        id="protect-turnstile-help"
        className="mt-2 text-sm text-muted-foreground"
      >
        {settings.turnstileAvailable
          ? 'Uses Cloudflare Turnstile. Most people pass without doing anything; a response is only accepted after the check.'
          : 'Cloudflare Turnstile is not set up on this server. The administrator needs to add the Turnstile keys before this can be turned on.'}
      </p>
    </section>
  );
}

function LimitsSection({ settings, path, onSaved }: SectionProps) {
  const axiosPrivate = useAxiosPrivate();
  const saved = {
    maxResponses: settings.maxResponses?.toString() ?? '',
    closesAt: toLocalInput(settings.closesAt),
    closedMessage: settings.closedMessage ?? '',
  };

  const [maxResponses, setMaxResponses] = useState(saved.maxResponses);
  const [closesAt, setClosesAt] = useState(saved.closesAt);
  const [closedMessage, setClosedMessage] = useState(saved.closedMessage);
  const [errors, setErrors] = useState<Record<string, string>>({});

  const isDirty =
    maxResponses.trim() !== saved.maxResponses ||
    closesAt !== saved.closesAt ||
    closedMessage.trim() !== saved.closedMessage;

  const { mutate, isPending } = useMutation({
    mutationFn: (body: {
      maxResponses: number | null;
      closesAt: string | null;
      closedMessage: string | null;
    }) =>
      axiosPrivate
        .patch(path, body)
        .then(res => res.data.data.settings as SubmissionSettings),
    onSuccess: next => {
      onSaved(next);
      toast.success('Limits saved');
    },
    onError: error => {
      const fields = ['maxResponses', 'closesAt', 'closedMessage'];
      const serverErrors = isAxiosError(error)
        ? ((error.response?.data as { errors?: Record<string, string[]> })
            ?.errors ?? {})
        : {};
      const next: Record<string, string> = {};
      for (const field of fields)
        if (serverErrors[field]?.[0]) next[field] = serverErrors[field][0];
      if (Object.keys(next).length > 0) setErrors(next);
      else toast.error(fieldError(error, '', 'Error saving the limits'));
    },
  });

  const save = (event: React.FormEvent) => {
    event.preventDefault();
    const next: Record<string, string> = {};

    const limit = maxResponses.trim() === '' ? null : Number(maxResponses);
    if (
      limit !== null &&
      (!Number.isInteger(limit) || limit < 1 || limit > MAX_RESPONSES)
    )
      next.maxResponses = `Enter a whole number from 1 to ${MAX_RESPONSES.toLocaleString('en')}, or leave it empty`;

    // A datetime-local value has no zone: it is read in the browser's zone.
    const date = closesAt ? new Date(closesAt) : null;
    if (date && Number.isNaN(date.getTime()))
      next.closesAt = 'Enter a valid date and time';

    if (closedMessage.trim().length > MAX_MESSAGE_LENGTH)
      next.closedMessage = `Keep the message under ${MAX_MESSAGE_LENGTH} characters`;

    setErrors(next);
    if (Object.keys(next).length > 0) return;

    mutate({
      maxResponses: limit,
      closesAt: date ? date.toISOString() : null,
      closedMessage: closedMessage.trim() || null,
    });
  };

  const clearError = (field: string) =>
    setErrors(({ [field]: _removed, ...rest }) => rest);

  return (
    <form
      onSubmit={save}
      noValidate
      className="space-y-4 rounded-lg border border-border bg-card p-4 text-card-foreground"
    >
      <h3 className="text-sm font-medium">Response limits</h3>

      <div className="space-y-2">
        <Label htmlFor="limit-max-responses" className="text-sm font-medium">
          Close after this many responses
        </Label>
        <Input
          id="limit-max-responses"
          type="number"
          inputMode="numeric"
          min={1}
          max={MAX_RESPONSES}
          step={1}
          placeholder="No limit"
          value={maxResponses}
          aria-invalid={Boolean(errors.maxResponses)}
          aria-describedby="limit-max-responses-help"
          onChange={e => {
            setMaxResponses(e.target.value);
            clearError('maxResponses');
          }}
        />
        {errors.maxResponses ? (
          <p role="alert" className="text-sm text-destructive">
            {errors.maxResponses}
          </p>
        ) : null}
        <p
          id="limit-max-responses-help"
          className="text-sm text-muted-foreground"
        >
          {settings.responseCount === 1
            ? '1 response so far.'
            : `${settings.responseCount} responses so far.`}{' '}
          Leave it empty for no limit.
        </p>
      </div>

      <div className="space-y-2 border-t border-border pt-4">
        <Label htmlFor="limit-closes-at" className="text-sm font-medium">
          Close at this date and time
        </Label>
        <div className="flex gap-2">
          <Input
            id="limit-closes-at"
            type="datetime-local"
            className="dark:[color-scheme:dark]"
            value={closesAt}
            aria-invalid={Boolean(errors.closesAt)}
            aria-describedby="limit-closes-at-help"
            onChange={e => {
              setClosesAt(e.target.value);
              clearError('closesAt');
            }}
          />
          <Button
            type="button"
            variant="outline"
            disabled={!closesAt}
            onClick={() => setClosesAt('')}
          >
            Clear
          </Button>
        </div>
        {errors.closesAt ? (
          <p role="alert" className="text-sm text-destructive">
            {errors.closesAt}
          </p>
        ) : null}
        <p id="limit-closes-at-help" className="text-sm text-muted-foreground">
          In your local time. Leave it empty to keep the form open.
        </p>
      </div>

      <div className="space-y-2 border-t border-border pt-4">
        <Label htmlFor="limit-closed-message" className="text-sm font-medium">
          Message shown when the form is closed
        </Label>
        <Textarea
          id="limit-closed-message"
          rows={3}
          maxLength={MAX_MESSAGE_LENGTH}
          placeholder={settings.defaultClosedMessage}
          value={closedMessage}
          aria-invalid={Boolean(errors.closedMessage)}
          aria-describedby="limit-closed-message-help"
          onChange={e => {
            setClosedMessage(e.target.value);
            clearError('closedMessage');
          }}
        />
        {errors.closedMessage ? (
          <p role="alert" className="text-sm text-destructive">
            {errors.closedMessage}
          </p>
        ) : null}
        <p
          id="limit-closed-message-help"
          className="text-sm text-muted-foreground"
        >
          Visitors see this instead of the questions, also when you switch the
          form off in My Forms. {closedMessage.trim().length}/
          {MAX_MESSAGE_LENGTH}
        </p>
      </div>

      <div className="flex justify-end">
        <Button type="submit" disabled={!isDirty} isLoading={isPending}>
          Save limits
        </Button>
      </div>
    </form>
  );
}

function AfterSubmitSection({ settings, path, onSaved }: SectionProps) {
  const axiosPrivate = useAxiosPrivate();
  const saved = {
    thankYouMessage: settings.thankYouMessage ?? '',
    redirectUrl: settings.redirectUrl ?? '',
    allowAnother: settings.allowAnotherResponse,
  };

  const [thankYouMessage, setThankYouMessage] = useState(saved.thankYouMessage);
  const [redirectUrl, setRedirectUrl] = useState(saved.redirectUrl);
  const [allowAnother, setAllowAnother] = useState(saved.allowAnother);
  const [errors, setErrors] = useState<Record<string, string>>({});

  const isDirty =
    thankYouMessage.trim() !== saved.thankYouMessage ||
    redirectUrl.trim() !== saved.redirectUrl ||
    allowAnother !== saved.allowAnother;
  const redirects = redirectUrl.trim() !== '';

  const { mutate, isPending } = useMutation({
    mutationFn: (body: {
      thankYouMessage: string | null;
      redirectUrl: string | null;
      allowAnotherResponse: boolean;
    }) =>
      axiosPrivate
        .patch(path, body)
        .then(res => res.data.data.settings as SubmissionSettings),
    onSuccess: next => {
      onSaved(next);
      toast.success('After-submit settings saved');
    },
    onError: error => {
      const serverErrors = isAxiosError(error)
        ? ((error.response?.data as { errors?: Record<string, string[]> })
            ?.errors ?? {})
        : {};
      const next: Record<string, string> = {};
      for (const field of ['thankYouMessage', 'redirectUrl'])
        if (serverErrors[field]?.[0]) next[field] = serverErrors[field][0];
      if (Object.keys(next).length > 0) setErrors(next);
      else toast.error(fieldError(error, '', 'Error saving the settings'));
    },
  });

  const save = (event: React.FormEvent) => {
    event.preventDefault();
    const next: Record<string, string> = {};
    const url = redirectUrl.trim();

    if (thankYouMessage.trim().length > MAX_MESSAGE_LENGTH)
      next.thankYouMessage = `Keep the message under ${MAX_MESSAGE_LENGTH} characters`;
    if (url && (url.length > MAX_URL_LENGTH || !isWebAddress(url)))
      next.redirectUrl =
        'Enter a full address starting with http:// or https://';

    setErrors(next);
    if (Object.keys(next).length > 0) return;

    mutate({
      thankYouMessage: thankYouMessage.trim() || null,
      redirectUrl: url || null,
      allowAnotherResponse: allowAnother,
    });
  };

  const clearError = (field: string) =>
    setErrors(({ [field]: _removed, ...rest }) => rest);

  return (
    <form
      onSubmit={save}
      noValidate
      className="space-y-4 rounded-lg border border-border bg-card p-4 text-card-foreground"
    >
      <h3 className="text-sm font-medium">After submitting</h3>

      <div className="space-y-2">
        <Label htmlFor="after-message" className="text-sm font-medium">
          Thank-you message
        </Label>
        <Textarea
          id="after-message"
          rows={3}
          maxLength={MAX_MESSAGE_LENGTH}
          placeholder={settings.defaultThankYouMessage}
          value={thankYouMessage}
          aria-invalid={Boolean(errors.thankYouMessage)}
          aria-describedby="after-message-help"
          onChange={e => {
            setThankYouMessage(e.target.value);
            clearError('thankYouMessage');
          }}
        />
        {errors.thankYouMessage ? (
          <p role="alert" className="text-sm text-destructive">
            {errors.thankYouMessage}
          </p>
        ) : null}
        <p id="after-message-help" className="text-sm text-muted-foreground">
          Shown as plain text once a response is sent.{' '}
          {redirects ? 'Not shown while a redirect address is set. ' : ''}
          {thankYouMessage.trim().length}/{MAX_MESSAGE_LENGTH}
        </p>
      </div>

      <div className="space-y-2 border-t border-border pt-4">
        <Label htmlFor="after-redirect" className="text-sm font-medium">
          Or send people to this page
        </Label>
        <Input
          id="after-redirect"
          type="url"
          inputMode="url"
          maxLength={MAX_URL_LENGTH}
          placeholder="https://example.com/thank-you"
          value={redirectUrl}
          aria-invalid={Boolean(errors.redirectUrl)}
          aria-describedby="after-redirect-help"
          onChange={e => {
            setRedirectUrl(e.target.value);
            clearError('redirectUrl');
          }}
        />
        {errors.redirectUrl ? (
          <p role="alert" className="text-sm text-destructive">
            {errors.redirectUrl}
          </p>
        ) : null}
        <p id="after-redirect-help" className="text-sm text-muted-foreground">
          People see the name of the site for a moment and are then taken there.
          Leave it empty to show the message instead.
        </p>
      </div>

      <div className="border-t border-border pt-4">
        <div className="flex items-center justify-between gap-4">
          <Label htmlFor="after-another" className="text-sm font-medium">
            Offer “Submit another response”
          </Label>
          <Switch
            id="after-another"
            checked={allowAnother}
            aria-describedby="after-another-help"
            onCheckedChange={setAllowAnother}
          />
        </div>
        <p
          id="after-another-help"
          className="mt-2 text-sm text-muted-foreground"
        >
          A link under the thank-you message that brings back the empty form.
        </p>
      </div>

      <div className="flex justify-end">
        <Button type="submit" disabled={!isDirty} isLoading={isPending}>
          Save
        </Button>
      </div>
    </form>
  );
}
