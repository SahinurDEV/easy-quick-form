import {
  CalendarDaysIcon,
  CalendarRangeIcon,
  CheckSquareIcon,
  ChevronDownCircleIcon,
  ClockIcon,
  HeadingIcon,
  // ImageIcon,
  ListTodoIcon,
  PaperclipIcon,
  PencilLineIcon,
  SeparatorHorizontalIcon,
  TextIcon,
  ToggleRightIcon,
  TypeIcon,
} from 'lucide-react';
import { useSearchParams } from 'react-router-dom';
import { useAutoAnimate } from '@formkit/auto-animate/react';

import {
  ListSearchSvg,
  ListSvg,
  NumberSvg,
  TextEditStyleSvg,
} from '../../assets/icons/Svgs';
import { ScrollArea } from '../ui/ScrollArea';
import SearchInput from '../shared/SearchInput';
import DraggableButton, {
  type FormElementButtonProps,
} from './DraggableButton';
import { elementTypeOf } from '../../utils/elementType';
import { useT, type AppKey } from '../../i18n';

// `text` is the English name: the type of the element is derived from it.
// What is shown, searched and used as the first label is its translation.
const elementGroups: {
  title: AppKey;
  elements: { text: string; Icon: FormElementButtonProps['Icon'] }[];
}[] = [
  {
    title: 'builder.group.layout',
    elements: [
      {
        text: 'Heading',
        Icon: HeadingIcon,
      },
      {
        text: 'Description',
        Icon: PencilLineIcon,
      },
      {
        // Starts a new step: the form then shows one step at a time.
        text: 'Page Break',
        Icon: SeparatorHorizontalIcon,
      },
    ],
  },
  {
    title: 'builder.group.text',
    elements: [
      {
        text: 'Single Line',
        Icon: TypeIcon,
      },
      {
        text: 'Number',
        Icon: NumberSvg,
      },
      {
        text: 'Multi-line',
        Icon: TextIcon,
      },
      {
        text: 'Rich Text',
        Icon: TextEditStyleSvg,
      },
    ],
  },
  {
    title: 'builder.group.multi',
    elements: [
      {
        text: 'Checklist',
        Icon: ListTodoIcon,
      },
      {
        text: 'Multi-choice',
        Icon: ListSvg,
      },
      {
        text: 'Dropdown',
        Icon: ChevronDownCircleIcon,
      },
      {
        text: 'Combobox',
        Icon: ListSearchSvg,
      },
      {
        text: 'Checkbox',
        Icon: CheckSquareIcon,
      },
      {
        text: 'Switch',
        Icon: ToggleRightIcon,
      },
    ],
  },
  {
    title: 'builder.group.date',
    elements: [
      {
        text: 'Date',
        Icon: CalendarDaysIcon,
      },
      {
        text: 'Date Range',
        Icon: CalendarRangeIcon,
      },
      {
        text: 'Time',
        Icon: ClockIcon,
      },
    ],
  },
  {
    title: 'builder.group.file',
    elements: [
      {
        text: 'File Upload',
        Icon: PaperclipIcon,
      },
    ],
  },
  /* {
    title: 'Media Elements',
    elements: [
      {
        text: 'Attachments',
        Icon: PaperclipIcon,
      },
      {
        text: 'Image',
        Icon: ImageIcon,
      },
    ],
  }, */
];

interface Props {
  isUpdate?: boolean;
  onAdd: (element: FormElementButtonProps) => void;
}

export default function FormElements({ isUpdate, onAdd }: Props) {
  const [searchParams] = useSearchParams();
  const query = searchParams.get('query') ?? '';

  const [parent] = useAutoAnimate();
  const { t } = useT();
  const nameOf = (text: string) =>
    t(`builder.element.${elementTypeOf(text)}` as AppKey);

  const filteredElementGroups = elementGroups.map(({ elements, title }, i) => {
    const filteredElements = elements.filter(({ text }) =>
      nameOf(text).toLowerCase().includes(query.toLowerCase()),
    );

    if (filteredElements.length > 0)
      return (
        <article key={i}>
          <h3 className="text-sm font-medium text-muted-foreground">
            {t(title)}
          </h3>
          <ul className="mt-3 grid grid-cols-2 gap-2.5" ref={parent}>
            {filteredElements.map(({ text, Icon }, i) => (
              <DraggableButton
                text={text}
                label={nameOf(text)}
                Icon={Icon}
                key={i}
                onAdd={() => onAdd({ text, label: nameOf(text), Icon })}
              />
            ))}
          </ul>
        </article>
      );
    else return null;
  });

  return (
    <ScrollArea
      className={`${
        isUpdate ? 'lg:h-[calc(100vh-139px)]' : 'lg:h-[calc(100vh-104px)]'
      } h-72 shrink-0 rounded-lg border px-3 pt-3 lg:rounded-none lg:border-0 lg:p-0 lg:pr-[26px]`}
    >
      <aside className="relative w-full p-px lg:w-80">
        <section className="sticky top-0 z-10 space-y-5 bg-background pb-5">
          <div className="space-y-1">
            <h1 className="text-lg font-semibold">
              {t('builder.elementsTitle')}
            </h1>
            <h2 className="text-sm text-muted-foreground">
              {t('builder.elementsHint')}
            </h2>
          </div>
          <SearchInput placeholder={t('builder.searchElements')} />
        </section>
        <section className="flex flex-col gap-6" ref={parent}>
          {filteredElementGroups.every(element => element === null) ? (
            <p className="text-center text-sm font-medium text-muted-foreground">
              {t('builder.noElements')}
            </p>
          ) : (
            filteredElementGroups
          )}
        </section>
      </aside>
    </ScrollArea>
  );
}
