import { useEffect } from 'react';
import { useQuery } from '@tanstack/react-query';
import type { FormElementsType } from '@form-builder/validation/types';

import axios from '../../lib/axios';
import { useFormPlaygroundStore } from '../../stores/formPlaygroundStore';
import {
  FILE_UPLOAD_DEFAULT_SIZE_MB,
  FILE_UPLOAD_KINDS,
  FILE_UPLOAD_MAX_FILES,
  FILE_UPLOAD_SIZE_CHOICES_MB,
  getFileUploadSettings,
} from '../../utils/fileUpload';
import { Checkbox } from '../ui/Checkbox';
import { Label } from '../ui/Label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '../ui/Select';
import { useT, type AppKey } from '../../i18n';

const KIND_LABELS: Record<string, AppKey> = {
  images: 'fileSettings.images',
  pdf: 'fileSettings.pdf',
  documents: 'fileSettings.documents',
};

interface Props {
  formElement: FormElementsType;
}

/** Builder settings of a "File Upload" element. */
export default function FileUploadSettings({ formElement }: Props) {
  const { id } = formElement;
  const settings = getFileUploadSettings(formElement);
  const { t, number } = useT();
  const updateFileUpload = useFormPlaygroundStore(
    state => state.updateFileUpload,
  );

  // The server has its own limit for a single file; never offer more.
  const { data: knownLimitMb } = useQuery({
    queryKey: ['upload-config'],
    queryFn: () =>
      axios('/forms/upload-config').then(
        res => Number(res.data.data.maxFileSizeMb) || undefined,
      ),
    staleTime: Infinity,
    retry: false,
  });
  const serverLimitMb = knownLimitMb ?? FILE_UPLOAD_DEFAULT_SIZE_MB;

  // Bring a larger stored size down to the limit, so the preview and the saved
  // form show what respondents will really get.
  useEffect(() => {
    if (knownLimitMb && settings.maxSizeMb > knownLimitMb)
      updateFileUpload(id, { maxSizeMb: knownLimitMb });
  }, [id, knownLimitMb, settings.maxSizeMb, updateFileUpload]);

  const sizeChoices = [
    ...new Set([
      ...FILE_UPLOAD_SIZE_CHOICES_MB.filter(size => size <= serverLimitMb),
      serverLimitMb,
    ]),
  ].sort((a, b) => a - b);
  const maxSizeMb = Math.min(settings.maxSizeMb, serverLimitMb);

  return (
    <div className="space-y-4 rounded-md border border-border px-4 py-3">
      <fieldset className="space-y-2">
        <legend className="text-sm font-medium">
          {t('fileSettings.allowed')}
        </legend>
        <ul className="flex flex-wrap gap-x-8 gap-y-2">
          {FILE_UPLOAD_KINDS.map(({ kind, label: name, description }) => {
            const label = KIND_LABELS[kind] ? t(KIND_LABELS[kind]) : name;
            const checked = settings.kinds.includes(kind);
            const inputId = `kind-${kind}-${id}`;
            return (
              <li key={kind} className="flex items-start gap-2">
                <Checkbox
                  id={inputId}
                  className="mt-0.5"
                  checked={checked}
                  // At least one kind has to stay allowed.
                  disabled={checked && settings.kinds.length === 1}
                  onCheckedChange={value =>
                    updateFileUpload(id, {
                      kinds: FILE_UPLOAD_KINDS.map(item => item.kind).filter(
                        item =>
                          item === kind
                            ? value === true
                            : settings.kinds.includes(item),
                      ),
                    })
                  }
                />
                <Label htmlFor={inputId} className="cursor-pointer font-normal">
                  {label}
                  {description === label ? null : (
                    <span className="block pt-1 text-xs text-muted-foreground">
                      {description}
                    </span>
                  )}
                </Label>
              </li>
            );
          })}
        </ul>
      </fieldset>
      <div className="flex flex-wrap gap-x-8 gap-y-3">
        <div className="flex items-center gap-3">
          <Label htmlFor={`max-size-${id}`} className="font-normal">
            {t('fileSettings.maxSize')}
          </Label>
          <Select
            value={String(maxSizeMb)}
            onValueChange={value =>
              updateFileUpload(id, { maxSizeMb: Number(value) })
            }
          >
            <SelectTrigger id={`max-size-${id}`} className="w-24">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {sizeChoices.map(size => (
                <SelectItem value={String(size)} key={size}>
                  {number(size)} MB
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="flex items-center gap-3">
          <Label htmlFor={`max-files-${id}`} className="font-normal">
            {t('fileSettings.maxFiles')}
          </Label>
          <Select
            value={String(settings.maxFiles)}
            onValueChange={value =>
              updateFileUpload(id, { maxFiles: Number(value) })
            }
          >
            <SelectTrigger id={`max-files-${id}`} className="w-20">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {Array.from(
                { length: FILE_UPLOAD_MAX_FILES },
                (_, i) => i + 1,
              ).map(count => (
                <SelectItem value={String(count)} key={count}>
                  {number(count)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>
      <p className="text-xs text-muted-foreground">
        {t('fileSettings.private')}
      </p>
    </div>
  );
}
