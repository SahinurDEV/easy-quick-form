import { GripVerticalIcon, Trash2Icon } from 'lucide-react';
import {
  type AnimateLayoutChanges,
  useSortable,
  defaultAnimateLayoutChanges,
} from '@dnd-kit/sortable';

import Input from '../ui/Input';
import { Button } from '../ui/Button';
import Tooltip from '../ui/Tooltip';
import { Switch } from '../ui/Switch';
import { Label } from '../ui/Label';
import { Separator } from '../ui/Separator';
import { Textarea } from '../ui/Textarea';
import RichTextEditor from '../shared/RichTextEditor';
import BubbleMenuEditor from '../shared/BubbleMenuEditor';
import { Checkbox } from '../ui/Checkbox';
import { DatePicker } from '../shared/DatePicker';
import { DateRangePicker } from '../shared/DateRangePicker';
import Options from './Options';
import FileUploadSettings from './FileUploadSettings';
import VisibilitySettings from './VisibilitySettings';
import FileUploadField from '../shared/FileUploadField';
import { useFormPlaygroundStore } from '../../stores/formPlaygroundStore';
import type { FormElementsType } from '@form-builder/validation/types';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '../ui/Select';
import { RadioGroup, RadioGroupItem } from '../ui/RadioGroup';
import { Combobox } from '../ui/Combobox';
import type { ControllerRenderProps, FieldValues } from 'react-hook-form';
import { PAGE_BREAK_ELEMENT_TYPE } from '../../utils/steps';
import { labelText } from '../../utils/conditionalLogic';
import { useFormT, useT } from '../../i18n';

const animateLayoutChanges: AnimateLayoutChanges = args => {
  const { isSorting, wasDragging } = args;
  if (isSorting || wasDragging) return defaultAnimateLayoutChanges(args);
  return true;
};

interface Props {
  formElement: FormElementsType;
  isView?: boolean;
  field?: ControllerRenderProps<FieldValues, string>;
}

export default function FormElementCard({
  formElement,
  isView = false,
  field,
}: Props) {
  const { id, label, type, required, options } = formElement;
  const removeFormElement = useFormPlaygroundStore(
    state => state.removeFormElement,
  );
  const toggleRequired = useFormPlaygroundStore(state => state.toggleRequired);
  const updateLabel = useFormPlaygroundStore(state => state.updateLabel);
  // The form page only has the texts of a form: everything it can show
  // (`isView`) comes from `f`, the builder's own controls from `t`.
  const { t: f } = useFormT();
  const { t } = useT();

  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id, animateLayoutChanges });

  const cardStyle = {
    transform: transform
      ? `translate3d(${transform.x}px, ${transform.y}px, 0)`
      : undefined,
    transition,
  };

  // In the builder's preview a page break is a line between two steps. The
  // form page never renders one: it shows the steps one at a time.
  if (type === PAGE_BREAK_ELEMENT_TYPE && isView)
    return (
      <div
        role="separator"
        className="flex items-center gap-3 text-sm text-muted-foreground"
      >
        <span className="h-px flex-grow bg-border" />
        <span className="break-words">
          {labelText(label)
            ? f('form.nextStepNamed', { title: labelText(label) })
            : f('form.nextStep')}
        </span>
        <span className="h-px flex-grow bg-border" />
      </div>
    );

  return (
    <article
      className={`relative flex gap-2 rounded-md bg-card py-3 shadow ${
        isDragging ? 'z-10' : ''
      } ${isView ? 'px-5' : 'pl-2 pr-4'} ${
        type === PAGE_BREAK_ELEMENT_TYPE
          ? 'border-t-2 border-dashed border-primary'
          : ''
      }`}
      ref={setNodeRef}
      style={cardStyle}
    >
      {isView ? null : (
        <div
          className={`flex cursor-move items-center rounded px-2 ${
            isDragging ? 'bg-muted' : 'hover:bg-muted'
          }`}
          {...listeners}
          {...attributes}
        >
          <GripVerticalIcon className="h-7 w-7 text-muted-foreground transition-colors duration-200" />
        </div>
      )}
      <div
        className={`flex-grow space-y-2 ${
          ['heading', 'description', 'checkbox', 'switch'].includes(type)
            ? ''
            : 'pb-2'
        }`}
      >
        <div className="flex items-center gap-8">
          <div className="flex w-full items-center gap-5">
            {type === 'switch' ? (
              <Switch
                checked={field?.value}
                onCheckedChange={field?.onChange}
              />
            ) : type === 'checkbox' ? (
              <Checkbox
                checked={field?.value}
                onCheckedChange={field?.onChange}
              />
            ) : null}
            <BubbleMenuEditor
              placeholder={
                isView
                  ? undefined
                  : type === PAGE_BREAK_ELEMENT_TYPE
                    ? t('builder.stepTitlePlaceholder')
                    : ['heading', 'description'].includes(type)
                      ? label
                      : t('builder.questionPlaceholder')
              }
              content={label}
              updateHandler={html => {
                updateLabel(id, html);
              }}
              readOnly={isView}
            />
          </div>
          {isView ? null : (
            <div className="flex items-center">
              {[
                'heading',
                'description',
                'switch',
                'checkbox',
                PAGE_BREAK_ELEMENT_TYPE,
              ].includes(type) ? null : (
                <div className="flex items-center gap-2">
                  <Switch
                    id={'required-' + id}
                    checked={required}
                    onCheckedChange={() => toggleRequired(id)}
                  />
                  <Label
                    className="cursor-pointer font-normal"
                    htmlFor={'required-' + id}
                  >
                    {t('builder.required')}
                  </Label>
                </div>
              )}
              <Separator orientation="vertical" className="mx-4 h-7" />
              <Tooltip asChild title={t('common.delete')}>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="rounded-full hover:bg-destructive/5"
                  onClick={() => {
                    removeFormElement(id);
                  }}
                >
                  <Trash2Icon className="h-5 w-5 text-destructive" />
                </Button>
              </Tooltip>
            </div>
          )}
        </div>
        {type === 'single-line' ? (
          <Input
            placeholder={f('field.singleLine')}
            required={field ? required : false}
            value={field?.value ?? ''}
            onChange={field?.onChange}
          />
        ) : type === 'number' ? (
          <Input
            type="number"
            placeholder={f('field.number')}
            required={field ? required : false}
            value={field?.value ?? ''}
            onChange={field?.onChange}
          />
        ) : type === 'multi-line' ? (
          <Textarea
            placeholder={f('field.multiLine')}
            required={field ? required : false}
            value={field?.value ?? ''}
            onChange={field?.onChange}
          />
        ) : type === 'rich-text' ? (
          <RichTextEditor field={field} />
        ) : ['checklist', 'multi-choice', 'dropdown', 'combobox'].includes(
            type,
          ) && !isView ? (
          <Options type={type} id={id} />
        ) : type === 'checklist' ? (
          <ul className="space-y-3">
            {options?.map(({ label, value }) => (
              <li key={value} className="flex items-center gap-3">
                <Checkbox
                  id={value}
                  checked={field?.value?.includes(label) ?? false}
                  onCheckedChange={checked => {
                    if (checked) field?.onChange([...field.value, label]);
                    else
                      field?.onChange(
                        field.value.filter((val: string) => val !== label),
                      );
                  }}
                />
                <Label
                  htmlFor={value}
                  className="flex h-5 items-center font-normal"
                >
                  {label}
                </Label>
              </li>
            ))}
          </ul>
        ) : type === 'multi-choice' ? (
          <RadioGroup
            className="gap-3"
            value={field?.value}
            onValueChange={field?.onChange}
          >
            {options?.map(({ label, value }) => (
              <div key={value} className="flex items-center space-x-3">
                <RadioGroupItem value={value} id={value} />
                <Label
                  htmlFor={value}
                  className="flex h-5 items-center font-normal"
                >
                  {label}
                </Label>
              </div>
            ))}
          </RadioGroup>
        ) : type === 'dropdown' ? (
          <Select
            value={field?.value}
            onValueChange={field?.onChange}
            required={field ? required : false}
          >
            <SelectTrigger>
              <SelectValue placeholder={f('field.select')} />
            </SelectTrigger>
            <SelectContent>
              {options?.map(({ label, value }) => (
                <SelectItem value={value} key={value}>
                  {label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        ) : type === 'combobox' && options ? (
          <Combobox options={options} field={field} />
        ) : type === 'date' ? (
          <DatePicker field={field} />
        ) : type === 'date-range' ? (
          <DateRangePicker field={field} />
        ) : type === 'time' ? (
          <Input
            type="time"
            className="w-32"
            required={field ? required : false}
            value={field?.value ?? ''}
            onChange={field?.onChange}
          />
        ) : type === PAGE_BREAK_ELEMENT_TYPE ? (
          <p className="text-sm text-muted-foreground">
            {t('builder.pageBreakHint')}
          </p>
        ) : type === 'file-upload' && !isView ? (
          <FileUploadSettings formElement={formElement} />
        ) : type === 'file-upload' ? (
          <FileUploadField formElement={formElement} field={field} />
        ) : type === 'attachments' ? (
          <Input
            type="file"
            className="pt-1.5 text-muted-foreground"
            required={field ? required : false}
            value={field?.value ?? ''}
            onChange={field?.onChange}
          />
        ) : type === 'image' ? (
          <Input
            type="file"
            accept="image/*"
            className="pt-1.5 text-muted-foreground"
            required={field ? required : false}
            value={field?.value ?? ''}
            onChange={field?.onChange}
          />
        ) : null}
        {isView && required ? (
          <div className="pt-1 text-sm text-destructive">
            {f('form.required')}
          </div>
        ) : null}
        {isView ? (
          // The builder's preview is not filled in, so it shows every element.
          !field && formElement.visibility ? (
            <p className="pt-1 text-xs text-muted-foreground">
              {f('form.conditional')}
            </p>
          ) : null
        ) : (
          <VisibilitySettings formElement={formElement} />
        )}
      </div>
    </article>
  );
}
