import { useState } from 'react';
import toast from 'react-hot-toast';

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
import { Textarea } from '@/components/ui/Textarea';
import { embedSnippet, formLink } from '../../utils/embed';
import { useT, type AppKey } from '../../i18n';

const code = (text: string) => (
  <code key={text} className="font-mono text-xs">
    {text}
  </code>
);

interface Props {
  children: React.ReactNode;
  formId: string;
  closeHandler: () => void;
}

export default function EmbedDialog({ children, formId, closeHandler }: Props) {
  const [open, setOpen] = useState(false);
  const { t, rich } = useT();

  const link = formLink(window.location.origin, formId);
  const snippet = embedSnippet(window.location.origin, formId);

  const copy = async (text: string, done: AppKey, failed: AppKey) => {
    try {
      await navigator.clipboard.writeText(text);
      toast.success(t(done));
    } catch {
      toast.error(t(failed));
    }
  };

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
          <DialogTitle>{t('embed.title')}</DialogTitle>
          <DialogDescription>{t('embed.description')}</DialogDescription>
        </DialogHeader>
        <div className="space-y-6">
          <section className="space-y-2 rounded-lg border border-border bg-card p-4 text-card-foreground">
            <Label htmlFor="embed-code" className="text-sm font-medium">
              {t('embed.code')}
            </Label>
            <Textarea
              id="embed-code"
              readOnly
              rows={8}
              spellCheck={false}
              wrap="off"
              className="resize-none font-mono text-xs"
              value={snippet}
              aria-describedby="embed-code-help"
              onFocus={e => e.currentTarget.select()}
            />
            <p id="embed-code-help" className="text-sm text-muted-foreground">
              {rich('embed.help', {
                dark: code('&theme=dark'),
                embed: code('embed=1'),
                auto: code('&theme=auto'),
                lang: code('&lang=bn'),
                langEn: code('&lang=en'),
              })}
            </p>
            <div className="flex justify-end">
              <Button
                type="button"
                onClick={() =>
                  copy(snippet, 'embed.codeCopied', 'embed.codeCopyError')
                }
              >
                {t('embed.copyCode')}
              </Button>
            </div>
          </section>
          <section className="space-y-2 rounded-lg border border-border bg-card p-4 text-card-foreground">
            <Label htmlFor="embed-link" className="text-sm font-medium">
              {t('embed.link')}
            </Label>
            <div className="flex gap-2">
              <Input
                id="embed-link"
                readOnly
                value={link}
                onFocus={e => e.currentTarget.select()}
              />
              <Button
                type="button"
                variant="outline"
                className="shrink-0"
                onClick={() =>
                  copy(link, 'actions.linkCopied', 'actions.linkCopyError')
                }
              >
                {t('embed.copyLink')}
              </Button>
            </div>
          </section>
        </div>
      </DialogContent>
    </Dialog>
  );
}
