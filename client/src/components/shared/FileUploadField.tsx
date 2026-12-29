import { useRef, useState } from 'react';
import toast from 'react-hot-toast';
import { useParams } from 'react-router-dom';
import { isAxiosError } from 'axios';
import { v4 as uuid } from 'uuid';
import { FileIcon, Loader2Icon, UploadIcon, XIcon } from 'lucide-react';
import {
  type ControllerRenderProps,
  type FieldValues,
  useFormContext,
} from 'react-hook-form';
import type {
  FormElementsType,
  UploadedFileAnswer,
} from '@form-builder/validation/types';

import axios from '../../lib/axios';
import {
  acceptAttribute,
  checkFile,
  describeKinds,
  type FileFieldItem,
  formatFileSize,
  getFileUploadSettings,
  toUploadFormData,
} from '../../utils/fileUpload';
import { Button } from '../ui/Button';
import { useFormT, type FormKey } from '../../i18n';

/** Why the server refused a file, in the words of the form's language. */
const UPLOAD_ERROR_REASONS: Record<string, FormKey> = {
  FORM_CLOSED: 'upload.reason.closed',
  UPLOAD_TOO_LARGE: 'upload.reason.tooLarge',
  UPLOAD_TYPE_NOT_ALLOWED: 'upload.reason.type',
  UPLOAD_EMPTY: 'upload.reason.empty',
  UPLOADS_UNAVAILABLE: 'upload.reason.unavailable',
};

const UPLOAD_STATUS_REASONS: Record<number, FormKey> = {
  413: 'upload.reason.tooLarge',
  415: 'upload.reason.type',
  429: 'upload.reason.rateLimit',
  507: 'upload.reason.unavailable',
};

/** The server's message is English: the reason is told by code and status. */
const uploadErrorReason = (error: unknown): FormKey => {
  if (!isAxiosError(error) || !error.response) return 'upload.reason.retry';
  const { status, data } = error.response;
  const code = (data as { code?: unknown } | undefined)?.code;
  if (
    typeof code === 'string' &&
    Object.prototype.hasOwnProperty.call(UPLOAD_ERROR_REASONS, code)
  )
    return UPLOAD_ERROR_REASONS[code];
  return UPLOAD_STATUS_REASONS[status] ?? 'upload.reason.retry';
};

interface Props {
  formElement: FormElementsType;
  /** Missing in the builder preview, where nothing can be uploaded. */
  field?: ControllerRenderProps<FieldValues, string>;
}

const itemKey = (item: FileFieldItem) => (item.uploading ? item.key : item.id);

/**
 * The respondent's side of a "File Upload" element. Each chosen file is sent
 * to the server right away; the field value is the list of stored files, and
 * the form submits their ids.
 */
export default function FileUploadField({ formElement, field }: Props) {
  const { id: formId } = useParams();
  const { t, locale } = useFormT();
  const settings = getFileUploadSettings(formElement);
  const inputRef = useRef<HTMLInputElement>(null);
  const [isDragOver, setIsDragOver] = useState(false);

  // The form owns the value (so "Clear Form" works). Uploads finish later and
  // out of order, so every change starts from the form's current value, which
  // react-hook-form updates synchronously, not from what was last rendered.
  const form = useFormContext();
  const currentItems = (): FileFieldItem[] => {
    const value: unknown = field && form ? form.getValues(field.name) : null;
    return Array.isArray(value) ? value : [];
  };
  const items: FileFieldItem[] = Array.isArray(field?.value) ? field.value : [];

  const commit = (update: (items: FileFieldItem[]) => FileFieldItem[]) =>
    field?.onChange(update(currentItems()));

  const disabled = !field || !form || !formId;
  const isFull = items.length >= settings.maxFiles;

  const uploadFile = async (file: File, key: string) => {
    const isThisUpload = (item: FileFieldItem) =>
      item.uploading === true && item.key === key;
    try {
      const res = await axios.post(
        `/forms/${formId}/uploads/${encodeURIComponent(formElement.id)}`,
        toUploadFormData(file),
      );
      const uploaded = res.data.data.file as UploadedFileAnswer;
      commit(items =>
        items.map(item => (isThisUpload(item) ? uploaded : item)),
      );
    } catch (error) {
      commit(items => items.filter(item => !isThisUpload(item)));
      toast.error(
        t('upload.failed', {
          name: file.name,
          reason: t(uploadErrorReason(error), { size: settings.maxSizeMb }),
        }),
      );
    }
  };

  const addFiles = (files: File[]) => {
    if (disabled) return;
    let room = settings.maxFiles - currentItems().length;

    for (const file of files) {
      if (room <= 0) {
        toast.error(t('upload.tooMany', { count: settings.maxFiles }));
        break;
      }
      const problem = checkFile(file, settings);
      if (problem) {
        toast.error(t(problem.key, problem.params));
        continue;
      }
      room--;
      const key = uuid();
      commit(items => [
        ...items,
        { key, name: file.name, size: file.size, uploading: true },
      ]);
      void uploadFile(file, key);
    }
  };

  return (
    <div className="space-y-3">
      <div
        className={`rounded-md border border-dashed px-4 py-5 text-center transition-colors ${
          isDragOver ? 'border-primary bg-primary/5' : 'border-border'
        }`}
        onDragOver={e => {
          e.preventDefault();
          if (!disabled && !isFull) setIsDragOver(true);
        }}
        onDragLeave={() => setIsDragOver(false)}
        onDrop={e => {
          e.preventDefault();
          setIsDragOver(false);
          addFiles([...e.dataTransfer.files]);
        }}
      >
        <input
          ref={inputRef}
          type="file"
          className="hidden"
          data-testid={`file-input-${formElement.id}`}
          accept={acceptAttribute(settings.kinds)}
          multiple={settings.maxFiles > 1}
          disabled={disabled}
          onChange={e => {
            addFiles([...(e.target.files ?? [])]);
            // Allow choosing the same file again after removing it.
            e.target.value = '';
          }}
        />
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="gap-2"
          disabled={disabled || isFull}
          onClick={() => inputRef.current?.click()}
        >
          <UploadIcon className="h-4 w-4" />
          {t('upload.choose', { count: settings.maxFiles })}
        </Button>
        <p className="mt-2 text-xs text-muted-foreground">
          {t(settings.maxFiles > 1 ? 'upload.hintMany' : 'upload.hint', {
            types: describeKinds(settings.kinds),
            size: settings.maxSizeMb,
            count: settings.maxFiles,
          })}
        </p>
      </div>
      {items.length > 0 ? (
        <ul className="space-y-2">
          {items.map(item => (
            <li
              key={itemKey(item)}
              className="flex items-center gap-3 rounded-md border border-border bg-background px-3 py-2 text-sm"
            >
              {item.uploading ? (
                <Loader2Icon className="h-4 w-4 shrink-0 animate-spin text-muted-foreground" />
              ) : (
                <FileIcon className="h-4 w-4 shrink-0 text-muted-foreground" />
              )}
              <span className="min-w-0 flex-grow truncate text-foreground">
                {item.name}
              </span>
              <span className="shrink-0 text-xs text-muted-foreground">
                {item.uploading
                  ? t('upload.uploading')
                  : formatFileSize(item.size, locale)}
              </span>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="h-7 w-7 shrink-0 rounded-full"
                aria-label={t('upload.remove', { name: item.name })}
                onClick={() =>
                  commit(items =>
                    items.filter(other => itemKey(other) !== itemKey(item)),
                  )
                }
              >
                <XIcon className="h-4 w-4" />
              </Button>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
