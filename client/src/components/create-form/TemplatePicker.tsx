import { useState } from 'react';
import { LayoutTemplateIcon } from 'lucide-react';

import { Button } from '../ui/Button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '../ui/Dialog';
import { useFormPlaygroundStore } from '../../stores/formPlaygroundStore';
import {
  type FormTemplate,
  createTemplateElements,
  formTemplates,
} from '../../utils/formTemplates';

interface Props {
  onApply?: (template: FormTemplate) => void;
}

export default function TemplatePicker({ onApply }: Props) {
  const [open, setOpen] = useState(false);
  // Template waiting for the user to confirm replacing the current form.
  const [pendingTemplate, setPendingTemplate] = useState<FormTemplate | null>(
    null,
  );

  const elementCount = useFormPlaygroundStore(
    state => state.formElements.length,
  );
  const setFormElements = useFormPlaygroundStore(
    state => state.setFormElements,
  );

  const applyTemplate = (template: FormTemplate) => {
    setFormElements(createTemplateElements(template));
    onApply?.(template);
    setPendingTemplate(null);
    setOpen(false);
  };

  return (
    <Dialog
      open={open}
      onOpenChange={isOpen => {
        setOpen(isOpen);
        if (!isOpen) setPendingTemplate(null);
      }}
    >
      <DialogTrigger asChild>
        <Button type="button" variant="outline" className="gap-2">
          <LayoutTemplateIcon className="h-[18px] w-[18px]" />
          <span>Start from template</span>
        </Button>
      </DialogTrigger>
      <DialogContent className="max-w-2xl">
        {pendingTemplate ? (
          <>
            <DialogHeader>
              <DialogTitle>Replace the current form?</DialogTitle>
              <DialogDescription>
                Your form already has {elementCount}{' '}
                {elementCount === 1 ? 'element' : 'elements'}. Using the &quot;
                {pendingTemplate.name}&quot; template will remove{' '}
                {elementCount === 1 ? 'it' : 'them'} and start over.
              </DialogDescription>
            </DialogHeader>
            <DialogFooter className="gap-2 sm:space-x-0">
              <Button
                type="button"
                variant="outline"
                onClick={() => setPendingTemplate(null)}
              >
                Back
              </Button>
              <Button
                type="button"
                variant="destructive"
                onClick={() => applyTemplate(pendingTemplate)}
              >
                Yes, replace form
              </Button>
            </DialogFooter>
          </>
        ) : (
          <>
            <DialogHeader>
              <DialogTitle>Start from a template</DialogTitle>
              <DialogDescription>
                Pick a ready-made form. You can change every question
                afterwards.
              </DialogDescription>
            </DialogHeader>
            <ul className="grid gap-3 sm:grid-cols-2">
              {formTemplates.map(template => (
                <li key={template.id}>
                  <button
                    type="button"
                    className="flex h-full w-full flex-col gap-1 rounded-md border border-border bg-card p-4 text-left text-card-foreground shadow-sm transition-colors hover:border-primary focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
                    onClick={() => {
                      if (elementCount > 0) setPendingTemplate(template);
                      else applyTemplate(template);
                    }}
                  >
                    <span className="font-medium">{template.name}</span>
                    <span className="text-sm text-muted-foreground">
                      {template.description}
                    </span>
                    <span className="mt-auto pt-2 text-xs text-muted-foreground">
                      {template.elements.length} elements
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
