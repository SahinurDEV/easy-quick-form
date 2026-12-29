import * as React from 'react';
import { ChevronsUpDownIcon, CheckIcon } from 'lucide-react';

import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/Button';
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
} from '@/components/ui/Command';
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/Popover';
import type { ControllerRenderProps, FieldValues } from 'react-hook-form';
import { useFormT } from '@/i18n';

// Lower-cased and decomposed, so "ো" matches however the keyboard typed it.
const fold = (text: string) => text.normalize('NFD').toLowerCase().trim();

interface Props {
  field?: ControllerRenderProps<FieldValues, string>;
  options: {
    label: string;
    value: string;
  }[];
}

export function Combobox({ options, field }: Props) {
  const [open, setOpen] = React.useState(false);
  const [localValue, setValue] = React.useState('');
  const value: string = field ? (field.value ?? '') : localValue;
  const { t } = useFormT();

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          variant="outline"
          role="combobox"
          aria-expanded={open}
          className="w-full justify-between font-normal"
        >
          {value
            ? options.find(option => option.value === value)?.label
            : t('field.select')}
          <ChevronsUpDownIcon className="ml-2 h-4 w-4 shrink-0 opacity-50" />
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-[var(--radix-popover-trigger-width)] p-0">
        {/* cmdk searches item values, which are ids here: match labels instead */}
        <Command
          filter={(itemValue, search) => {
            const label = options.find(
              option => option.value.toLowerCase() === itemValue,
            )?.label;
            return label && fold(label).includes(fold(search)) ? 1 : 0;
          }}
        >
          <CommandInput placeholder={t('field.search')} className="h-9" />
          <CommandEmpty>{t('field.noOption')}</CommandEmpty>
          <CommandGroup>
            {options.map(option => (
              <CommandItem
                key={option.value}
                onSelect={currentValue => {
                  setValue(currentValue === value ? '' : currentValue);
                  field?.onChange(currentValue === value ? '' : currentValue);
                  setOpen(false);
                }}
                value={option.value}
              >
                {option.label}
                <CheckIcon
                  className={cn(
                    'ml-auto h-4 w-4',
                    value === option.value ? 'opacity-100' : 'opacity-0',
                  )}
                />
              </CommandItem>
            ))}
          </CommandGroup>
        </Command>
      </PopoverContent>
    </Popover>
  );
}
