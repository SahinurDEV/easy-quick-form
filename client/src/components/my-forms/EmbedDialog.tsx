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

interface Props {
  children: React.ReactNode;
  formId: string;
  closeHandler: () => void;
}

export default function EmbedDialog({ children, formId, closeHandler }: Props) {
  const [open, setOpen] = useState(false);

  const link = formLink(window.location.origin, formId);
  const snippet = embedSnippet(window.location.origin, formId);

  const copy = async (text: string, what: string) => {
    try {
      await navigator.clipboard.writeText(text);
      toast.success(`${what} copied to clipboard`);
    } catch {
      toast.error(`Error copying the ${what.toLowerCase()}`);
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
          <DialogTitle>Embed this form</DialogTitle>
          <DialogDescription>
            Show the form inside a page of your own site, or share its link.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-6">
          <section className="space-y-2 rounded-lg border border-border bg-card p-4 text-card-foreground">
            <Label htmlFor="embed-code" className="text-sm font-medium">
              Embed code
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
              Paste it into the HTML of your page where the form should appear.
              The short script keeps the frame as tall as the form; without it
              the form still works, at a fixed height. For a dark page, add{' '}
              <code className="font-mono text-xs">&amp;theme=dark</code> after{' '}
              <code className="font-mono text-xs">embed=1</code>;{' '}
              <code className="font-mono text-xs">&amp;theme=auto</code> follows
              the visitor’s device.
            </p>
            <div className="flex justify-end">
              <Button type="button" onClick={() => copy(snippet, 'Embed code')}>
                Copy code
              </Button>
            </div>
          </section>
          <section className="space-y-2 rounded-lg border border-border bg-card p-4 text-card-foreground">
            <Label htmlFor="embed-link" className="text-sm font-medium">
              Direct link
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
                onClick={() => copy(link, 'Form link')}
              >
                Copy link
              </Button>
            </div>
          </section>
        </div>
      </DialogContent>
    </Dialog>
  );
}
