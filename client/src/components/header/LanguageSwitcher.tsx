import { Check, LanguagesIcon } from 'lucide-react';

import { Button } from '@/components/ui/Button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/DropdownMenu';
import { LOCALES, LOCALE_NAMES, useLanguage, useT } from '@/i18n';

/**
 * The language of the app's interface, for the person using it. It is kept in
 * this browser. The language of a public form's own texts is a setting of
 * that form ("Limits & protection"), not this.
 */
export function LanguageSwitcher() {
  const { locale, setLocale } = useLanguage();
  const { t } = useT();

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant="ghost"
          size="sm"
          className="h-9 w-9 px-0"
          aria-label={t('language.change')}
        >
          <LanguagesIcon className="h-5 w-5" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        {LOCALES.map(value => (
          <DropdownMenuItem
            key={value}
            // Each language is named in its own words and script.
            lang={value}
            onClick={() => setLocale(value)}
            className="flex items-center justify-between gap-4"
          >
            <span>{LOCALE_NAMES[value]}</span>
            {locale === value && <Check className="h-4 w-4" />}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
