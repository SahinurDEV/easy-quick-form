import { InfoIcon } from 'lucide-react';
import {
  HoverCard,
  HoverCardArrow,
  HoverCardContent,
  HoverCardTrigger,
} from '../ui/HoverCard';
import { useT } from '../../i18n';

export default function DemoInfoCard() {
  const { t } = useT();

  return (
    <HoverCard openDelay={200}>
      <HoverCardTrigger className="cursor-pointer text-muted-foreground hover:text-primary data-[state=open]:text-primary">
        <InfoIcon className="h-5 w-5" />
      </HoverCardTrigger>
      <HoverCardContent className="border-primary bg-primary-background px-4 py-2 text-foreground dark:bg-card">
        <h3 className="text-sm font-medium">{t('demo.title')}</h3>
        <ul className="mt-1 list-disc px-4 text-[13px]">
          <li>{t('demo.save')}</li>
          <li>{t('demo.edit')}</li>
          <li>{t('demo.share')}</li>
          <li>{t('demo.track')}</li>
        </ul>
        <HoverCardArrow className="fill-primary" />
      </HoverCardContent>
    </HoverCard>
  );
}
