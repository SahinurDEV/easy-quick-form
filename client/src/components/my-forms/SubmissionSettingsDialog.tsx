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
  /** Language of the form page's own texts, or 'auto'. */
  language?: string;
  responseCount: number;
  closedReason: 'inactive' | 'date' | 'limit' | null;
};

interface Props {
  children: React.ReactNode;
  formId: string;
  closeHandler: () => void;
}

import {
  FORM_LANGUAGES,
  LOCALE_NAMES,
  useFormT,
  useT,
  type AppKey,
  type FormLanguage,
} from '../../i18n';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '../ui/Select';

const isFormLanguage = (value: unknown): value is FormLanguage =>
  (FORM_LANGUAGES as readonly unknown[]).includes(value);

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
  AppKey
> = {
  inactive: 'limits.closedInactive',
  date: 'limits.closedDate',
  limit: 'limits.closedLimit',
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
  const { t } = useT();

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
          <DialogTitle>{t('actions.limits')}</DialogTitle>
          <DialogDescription>{t('limits.description')}</DialogDescription>
        </DialogHeader>
        {open && <SubmissionSettingsForm formId={formId} />}
      </DialogContent>
    </Dialog>
  );
}

function SubmissionSettingsForm({ formId }: { formId: string }) {
  const axiosPrivate = useAxiosPrivate();
  const queryClient = useQueryClient();
  const { t } = useT();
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
      <img
        src={LoadingSvg}
        alt={t('common.loading')}
        className="mx-auto h-20"
      />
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
          <span>{t(CLOSED_REASONS[data.closedReason])}</span>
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
      <LanguageSection settings={data} path={path} onSaved={store} />
    </div>
  );
}

interface SectionProps {
  settings: SubmissionSettings;
  path: string;
  onSaved: (settings: SubmissionSettings) => void;
}

/**
 * The language of the form page's own texts (never of the questions). This
 * is a setting of the form, for its respondents; the language of the app is
 * chosen in the header.
 */
function LanguageSection({ settings, path, onSaved }: SectionProps) {
  const axiosPrivate = useAxiosPrivate();
  const { t } = useT();
  const value = isFormLanguage(settings.language) ? settings.language : 'auto';

  const { mutate, isPending } = useMutation({
    mutationFn: (language: FormLanguage) =>
      axiosPrivate
        .patch(path, { language })
        .then(res => res.data.data.settings as SubmissionSettings),
    onSuccess: saved => {
      onSaved(saved);
      toast.success(t('formLanguage.saved'));
    },
    onError: error =>
      toast.error(fieldError(error, 'language', t('limits.settingError'))),
  });

  return (
    <section className="rounded-lg border border-border bg-card p-4 text-card-foreground">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <Label htmlFor="form-language" className="text-sm font-medium">
          {t('formLanguage.title')}
        </Label>
        <Select
          value={value}
          disabled={isPending}
          onValueChange={next => {
            if (isFormLanguage(next) && next !== value) mutate(next);
          }}
        >
          <SelectTrigger
            id="form-language"
            className="w-auto min-w-[11rem] max-w-full gap-2"
            aria-describedby="form-language-help"
          >
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {FORM_LANGUAGES.map(language => (
              <SelectItem
                value={language}
                key={language}
                // Each language is named in its own words and script.
                lang={language === 'auto' ? undefined : language}
              >
                {language === 'auto'
                  ? t('formLanguage.auto')
                  : LOCALE_NAMES[language]}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      <p id="form-language-help" className="mt-2 text-sm text-muted-foreground">
        {t('formLanguage.help')}
      </p>
    </section>
  );
}

function ProtectionSection({ settings, path, onSaved }: SectionProps) {
  const axiosPrivate = useAxiosPrivate();
  const { t } = useT();
  const { mutate, isPending } = useMutation({
    mutationFn: (turnstileEnabled: boolean) =>
      axiosPrivate
        .patch(path, { turnstileEnabled })
        .then(res => res.data.data.settings as SubmissionSettings),
    onSuccess: saved => {
      onSaved(saved);
      toast.success(
        t(
          saved.turnstileEnabled ? 'limits.turnstileOn' : 'limits.turnstileOff',
        ),
      );
    },
    onError: error =>
      toast.error(
        fieldError(error, 'turnstileEnabled', t('limits.settingError')),
      ),
  });

  return (
    <section className="rounded-lg border border-border bg-card p-4 text-card-foreground">
      <h3 className="text-sm font-medium">{t('limits.spamTitle')}</h3>
      <p className="mt-2 text-sm text-muted-foreground">
        {t('limits.spamAlways')}
      </p>
      <div className="mt-4 flex items-center justify-between gap-4 border-t border-border pt-4">
        <Label htmlFor="protect-turnstile" className="text-sm font-medium">
          {t('limits.turnstileLabel')}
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
          ? t('limits.turnstileHelp')
          : t('limits.turnstileUnavailable')}
      </p>
    </section>
  );
}

function LimitsSection({ settings, path, onSaved }: SectionProps) {
  const axiosPrivate = useAxiosPrivate();
  const { t, number } = useT();
  // What respondents get without a text of the owner's own.
  const { t: f } = useFormT();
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
      toast.success(t('limits.saved'));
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
      else toast.error(fieldError(error, '', t('limits.saveError')));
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
      next.maxResponses = t('limits.maxInvalid', { max: MAX_RESPONSES });

    // A datetime-local value has no zone: it is read in the browser's zone.
    const date = closesAt ? new Date(closesAt) : null;
    if (date && Number.isNaN(date.getTime()))
      next.closesAt = t('limits.dateInvalid');

    if (closedMessage.trim().length > MAX_MESSAGE_LENGTH)
      next.closedMessage = t('limits.messageTooLong', {
        max: MAX_MESSAGE_LENGTH,
      });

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
      <h3 className="text-sm font-medium">{t('limits.title')}</h3>

      <div className="space-y-2">
        <Label htmlFor="limit-max-responses" className="text-sm font-medium">
          {t('limits.maxLabel')}
        </Label>
        <Input
          id="limit-max-responses"
          type="number"
          inputMode="numeric"
          min={1}
          max={MAX_RESPONSES}
          step={1}
          placeholder={t('limits.noLimit')}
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
          {t('limits.maxHelp', { count: settings.responseCount })}
        </p>
      </div>

      <div className="space-y-2 border-t border-border pt-4">
        <Label htmlFor="limit-closes-at" className="text-sm font-medium">
          {t('limits.closesAtLabel')}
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
            {t('limits.clear')}
          </Button>
        </div>
        {errors.closesAt ? (
          <p role="alert" className="text-sm text-destructive">
            {errors.closesAt}
          </p>
        ) : null}
        <p id="limit-closes-at-help" className="text-sm text-muted-foreground">
          {t('limits.closesAtHelp')}
        </p>
      </div>

      <div className="space-y-2 border-t border-border pt-4">
        <Label htmlFor="limit-closed-message" className="text-sm font-medium">
          {t('limits.closedMessageLabel')}
        </Label>
        <Textarea
          id="limit-closed-message"
          rows={3}
          maxLength={MAX_MESSAGE_LENGTH}
          placeholder={f('form.closed')}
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
          {t('limits.closedMessageHelp')} {number(closedMessage.trim().length)}/
          {number(MAX_MESSAGE_LENGTH)}
        </p>
      </div>

      <div className="flex justify-end">
        <Button type="submit" disabled={!isDirty} isLoading={isPending}>
          {t('limits.save')}
        </Button>
      </div>
    </form>
  );
}

function AfterSubmitSection({ settings, path, onSaved }: SectionProps) {
  const axiosPrivate = useAxiosPrivate();
  const { t, number } = useT();
  const { t: f } = useFormT();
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
      toast.success(t('after.saved'));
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
      else toast.error(fieldError(error, '', t('after.saveError')));
    },
  });

  const save = (event: React.FormEvent) => {
    event.preventDefault();
    const next: Record<string, string> = {};
    const url = redirectUrl.trim();

    if (thankYouMessage.trim().length > MAX_MESSAGE_LENGTH)
      next.thankYouMessage = t('limits.messageTooLong', {
        max: MAX_MESSAGE_LENGTH,
      });
    if (url && (url.length > MAX_URL_LENGTH || !isWebAddress(url)))
      next.redirectUrl = t('after.urlInvalid');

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
      <h3 className="text-sm font-medium">{t('after.title')}</h3>

      <div className="space-y-2">
        <Label htmlFor="after-message" className="text-sm font-medium">
          {t('after.messageLabel')}
        </Label>
        <Textarea
          id="after-message"
          rows={3}
          maxLength={MAX_MESSAGE_LENGTH}
          placeholder={f('form.thankYou')}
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
          {t('after.messageHelp')}{' '}
          {redirects ? t('after.messageHidden') + ' ' : ''}
          {number(thankYouMessage.trim().length)}/{number(MAX_MESSAGE_LENGTH)}
        </p>
      </div>

      <div className="space-y-2 border-t border-border pt-4">
        <Label htmlFor="after-redirect" className="text-sm font-medium">
          {t('after.redirectLabel')}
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
          {t('after.redirectHelp')}
        </p>
      </div>

      <div className="border-t border-border pt-4">
        <div className="flex items-center justify-between gap-4">
          <Label htmlFor="after-another" className="text-sm font-medium">
            {t('after.anotherLabel')}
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
          {t('after.anotherHelp')}
        </p>
      </div>

      <div className="flex justify-end">
        <Button type="submit" disabled={!isDirty} isLoading={isPending}>
          {t('common.save')}
        </Button>
      </div>
    </form>
  );
}
