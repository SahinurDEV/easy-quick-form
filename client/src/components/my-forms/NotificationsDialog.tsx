import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { isAxiosError } from 'axios';
import toast from 'react-hot-toast';
import {
  CheckCircle2Icon,
  CopyIcon,
  EyeIcon,
  EyeOffIcon,
  RefreshCwIcon,
  SendIcon,
  XCircleIcon,
} from 'lucide-react';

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
import LoadingSvg from '@/assets/loading.svg';
import useAxiosPrivate from '../../hooks/useAxiosPrivate';
import Error from '../../pages/Error';

export type NotificationSettings = {
  emailOnResponse: boolean;
  /** False when the server has no SMTP settings. */
  emailAvailable: boolean;
  email: string | null;
  webhookUrl: string | null;
  webhookSecret: string | null;
};

type WebhookTestResult = {
  ok: boolean;
  status: number | null;
  error: string | null;
};

interface Props {
  children: React.ReactNode;
  formId: string;
  closeHandler: () => void;
}

const isHttpUrl = (value: string) => {
  try {
    const { protocol } = new URL(value);
    return protocol === 'http:' || protocol === 'https:';
  } catch {
    return false;
  }
};

const fieldError = (error: unknown, field: string, fallback: string) => {
  if (isAxiosError(error)) {
    const data = error.response?.data as
      { message?: string; errors?: Record<string, string[]> } | undefined;
    return data?.errors?.[field]?.[0] || data?.message || fallback;
  }
  return fallback;
};

export default function NotificationsDialog({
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
          <DialogTitle>Notifications</DialogTitle>
          <DialogDescription>
            Get told when someone submits this form.
          </DialogDescription>
        </DialogHeader>
        {open && <NotificationSettingsForm formId={formId} />}
      </DialogContent>
    </Dialog>
  );
}

function NotificationSettingsForm({ formId }: { formId: string }) {
  const axiosPrivate = useAxiosPrivate();
  const queryClient = useQueryClient();
  const queryKey = ['forms', formId, 'notifications'];

  const { data, isPending, isError } = useQuery<NotificationSettings>({
    queryKey,
    queryFn: () =>
      axiosPrivate('/forms/' + formId + '/notifications').then(
        res => res.data.data.notifications,
      ),
  });
  const basePath = '/forms/' + formId + '/notifications';

  if (isPending)
    return (
      <img src={LoadingSvg} alt="Loading Spinner" className="mx-auto h-20" />
    );
  if (isError) return <Error fullScreen={false} />;

  const store = (settings: NotificationSettings) =>
    queryClient.setQueryData(queryKey, settings);

  return (
    <div className="space-y-6">
      <EmailSection settings={data} basePath={basePath} onSaved={store} />
      <WebhookSection
        // Start again from the saved URL whenever it changes.
        key={data.webhookUrl ?? ''}
        settings={data}
        basePath={basePath}
        onSaved={store}
      />
    </div>
  );
}

interface SectionProps {
  settings: NotificationSettings;
  basePath: string;
  onSaved: (settings: NotificationSettings) => void;
}

function EmailSection({ settings, basePath, onSaved }: SectionProps) {
  const axiosPrivate = useAxiosPrivate();
  const { mutate, isPending } = useMutation({
    mutationFn: (emailOnResponse: boolean) =>
      axiosPrivate
        .patch(basePath, { emailOnResponse })
        .then(res => res.data.data.notifications as NotificationSettings),
    onSuccess: saved => {
      onSaved(saved);
      toast.success(
        saved.emailOnResponse
          ? 'Email notifications turned on'
          : 'Email notifications turned off',
      );
    },
    onError: error =>
      toast.error(
        fieldError(error, 'emailOnResponse', 'Error saving notifications'),
      ),
  });

  return (
    <section className="rounded-lg border border-border bg-card p-4 text-card-foreground">
      <div className="flex items-center justify-between gap-4">
        <Label htmlFor="notify-email" className="text-sm font-medium">
          Email me new responses
        </Label>
        <Switch
          id="notify-email"
          checked={settings.emailOnResponse}
          disabled={!settings.emailAvailable || isPending}
          onCheckedChange={mutate}
        />
      </div>
      <p className="mt-2 text-sm text-muted-foreground">
        {settings.emailAvailable
          ? settings.email
            ? `The answers are sent to ${settings.email}.`
            : 'The answers are sent to your account email.'
          : 'Email is not set up on this server. The administrator needs to add SMTP settings before this can be turned on.'}
      </p>
    </section>
  );
}

function WebhookSection({ settings, basePath, onSaved }: SectionProps) {
  const axiosPrivate = useAxiosPrivate();
  const savedUrl = settings.webhookUrl ?? '';

  const [url, setUrl] = useState(savedUrl);
  const [urlError, setUrlError] = useState('');
  const [showSecret, setShowSecret] = useState(false);
  const [confirmRegenerate, setConfirmRegenerate] = useState(false);
  const [testResult, setTestResult] = useState<WebhookTestResult | null>(null);

  const trimmedUrl = url.trim();
  const isDirty = trimmedUrl !== savedUrl;

  const saveMutation = useMutation({
    mutationFn: (webhookUrl: string) =>
      axiosPrivate
        .patch(basePath, { webhookUrl })
        .then(res => res.data.data.notifications as NotificationSettings),
    onSuccess: saved => {
      onSaved(saved);
      toast.success(saved.webhookUrl ? 'Webhook saved' : 'Webhook removed');
    },
    onError: error =>
      setUrlError(fieldError(error, 'webhookUrl', 'Error saving the webhook')),
  });

  const regenerateMutation = useMutation({
    mutationFn: () =>
      axiosPrivate
        .post(basePath + '/webhook-secret')
        .then(res => res.data.data.notifications as NotificationSettings),
    onSuccess: saved => {
      onSaved(saved);
      setConfirmRegenerate(false);
      toast.success('New signing secret created');
    },
    onError: () => toast.error('Error creating a new secret'),
  });

  const testMutation = useMutation({
    mutationFn: () =>
      axiosPrivate
        .post(basePath + '/webhook-test')
        .then(res => res.data.data.result as WebhookTestResult),
    onMutate: () => setTestResult(null),
    onSuccess: setTestResult,
    onError: error =>
      setTestResult({
        ok: false,
        status: null,
        error: fieldError(error, 'webhookUrl', 'The test could not be sent'),
      }),
  });

  const save = (event: React.FormEvent) => {
    event.preventDefault();
    if (trimmedUrl && !isHttpUrl(trimmedUrl)) {
      setUrlError('Enter a valid URL starting with http:// or https://');
      return;
    }
    setUrlError('');
    saveMutation.mutate(trimmedUrl);
  };

  const copySecret = async () => {
    try {
      await navigator.clipboard.writeText(settings.webhookSecret ?? '');
      toast.success('Secret copied to clipboard');
    } catch {
      toast.error('Error copying the secret');
    }
  };

  return (
    <section className="space-y-4 rounded-lg border border-border bg-card p-4 text-card-foreground">
      <form onSubmit={save} className="space-y-2" noValidate>
        <Label htmlFor="notify-webhook-url" className="text-sm font-medium">
          Webhook URL
        </Label>
        <div className="flex gap-2">
          <Input
            id="notify-webhook-url"
            type="url"
            inputMode="url"
            autoComplete="off"
            spellCheck={false}
            placeholder="https://example.com/hooks/forms"
            value={url}
            aria-invalid={Boolean(urlError)}
            aria-describedby="notify-webhook-help"
            onChange={e => {
              setUrl(e.target.value);
              setUrlError('');
            }}
          />
          <Button
            type="submit"
            disabled={!isDirty}
            isLoading={saveMutation.isPending}
          >
            {savedUrl && !trimmedUrl ? 'Remove' : 'Save'}
          </Button>
        </div>
        {urlError ? (
          <p role="alert" className="text-sm text-destructive">
            {urlError}
          </p>
        ) : null}
        <p id="notify-webhook-help" className="text-sm text-muted-foreground">
          Each new response is sent to this address as a JSON POST request. It
          must be a public http(s) address. Leave it empty to turn the webhook
          off.
        </p>
      </form>

      {settings.webhookUrl && settings.webhookSecret ? (
        <>
          <div className="space-y-2 border-t border-border pt-4">
            <Label htmlFor="notify-webhook-secret" className="font-medium">
              Signing secret
            </Label>
            <div className="flex flex-wrap gap-2">
              <Input
                id="notify-webhook-secret"
                readOnly
                type={showSecret ? 'text' : 'password'}
                value={settings.webhookSecret}
                className="min-w-0 flex-1 font-mono"
                onFocus={e => e.target.select()}
              />
              <Button
                type="button"
                variant="outline"
                size="icon"
                aria-label={showSecret ? 'Hide secret' : 'Show secret'}
                onClick={() => setShowSecret(prev => !prev)}
              >
                {showSecret ? (
                  <EyeOffIcon className="h-4 w-4" />
                ) : (
                  <EyeIcon className="h-4 w-4" />
                )}
              </Button>
              <Button
                type="button"
                variant="outline"
                size="icon"
                aria-label="Copy secret"
                onClick={copySecret}
              >
                <CopyIcon className="h-4 w-4" />
              </Button>
            </div>
            <p className="text-sm text-muted-foreground">
              Every request has an{' '}
              <code className="font-mono text-foreground">X-EQF-Signature</code>{' '}
              header: <code className="font-mono text-foreground">sha256=</code>{' '}
              followed by the HMAC-SHA256 of the request body with this secret.
              Check it to be sure a request really comes from this form.
            </p>
            <div className="flex flex-wrap items-center gap-2">
              <Button
                type="button"
                variant={confirmRegenerate ? 'destructive' : 'outline'}
                size="sm"
                isLoading={regenerateMutation.isPending}
                onClick={() =>
                  confirmRegenerate
                    ? regenerateMutation.mutate()
                    : setConfirmRegenerate(true)
                }
              >
                {!regenerateMutation.isPending && (
                  <RefreshCwIcon className="mr-2 h-4 w-4" />
                )}
                {confirmRegenerate ? 'Yes, replace the secret' : 'Regenerate'}
              </Button>
              {confirmRegenerate ? (
                <>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    disabled={regenerateMutation.isPending}
                    onClick={() => setConfirmRegenerate(false)}
                  >
                    Cancel
                  </Button>
                  <span className="text-sm text-muted-foreground">
                    The current secret stops working at once.
                  </span>
                </>
              ) : null}
            </div>
          </div>

          <div className="space-y-2 border-t border-border pt-4">
            <div className="flex flex-wrap items-center gap-3">
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={isDirty}
                isLoading={testMutation.isPending}
                onClick={() => testMutation.mutate()}
              >
                {!testMutation.isPending && (
                  <SendIcon className="mr-2 h-4 w-4" />
                )}
                Send test
              </Button>
              {isDirty ? (
                <span className="text-sm text-muted-foreground">
                  Save the URL first.
                </span>
              ) : null}
            </div>
            {testResult ? (
              <p
                role="status"
                className={
                  'flex items-start gap-2 text-sm ' +
                  (testResult.ok ? 'text-foreground' : 'text-destructive')
                }
              >
                {testResult.ok ? (
                  <CheckCircle2Icon className="mt-0.5 h-4 w-4 shrink-0" />
                ) : (
                  <XCircleIcon className="mt-0.5 h-4 w-4 shrink-0" />
                )}
                <span>{describeTestResult(testResult)}</span>
              </p>
            ) : null}
          </div>
        </>
      ) : null}
    </section>
  );
}

function describeTestResult({ ok, status, error }: WebhookTestResult) {
  if (ok) return `Delivered. The endpoint answered with HTTP ${status}.`;
  if (status !== null)
    return `Not accepted. The endpoint answered with HTTP ${status}${
      status >= 300 && status < 400 ? ' (redirects are not followed)' : ''
    }.`;
  return `Not delivered. ${error ?? 'The endpoint could not be reached'}.`;
}
