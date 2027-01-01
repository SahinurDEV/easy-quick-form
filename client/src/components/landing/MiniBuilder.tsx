import { useId, useRef, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import {
  DndContext,
  DragOverlay,
  MouseSensor,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors,
} from '@dnd-kit/core';
import { useAutoAnimate } from '@formkit/auto-animate/react';
import {
  ArrowRightIcon,
  CalendarDaysIcon,
  ChevronDownCircleIcon,
  ListTodoIcon,
  PaperclipIcon,
  PlusIcon,
  TextIcon,
  ToggleRightIcon,
  TypeIcon,
  XIcon,
  type LucideIcon,
} from 'lucide-react';

import { useT, type AppKey } from '../../i18n';
import { cn } from '../../lib/utils';
import { Button } from '../ui/Button';

const PALETTE = [
  { type: 'single-line', Icon: TypeIcon },
  { type: 'multi-line', Icon: TextIcon },
  { type: 'checklist', Icon: ListTodoIcon },
  { type: 'dropdown', Icon: ChevronDownCircleIcon },
  { type: 'date', Icon: CalendarDaysIcon },
  { type: 'switch', Icon: ToggleRightIcon },
  { type: 'file-upload', Icon: PaperclipIcon },
] as const satisfies readonly { type: string; Icon: LucideIcon }[];

type ElementType = (typeof PALETTE)[number]['type'];

interface Item {
  id: number;
  type: ElementType;
}

const MAX_ITEMS = 6;

const nameKey = (type: ElementType): AppKey => `builder.element.${type}`;
const questionKey = (type: ElementType): AppKey => `landing.sample.${type}`;

const fieldClass =
  'w-full rounded-md border bg-background px-3 text-sm outline-none transition-shadow focus-visible:ring-2 focus-visible:ring-primary';

/** The widget of a question, working but connected to nothing. */
function Field({ type, labelId }: { type: ElementType; labelId: string }) {
  const { t } = useT();
  const [on, setOn] = useState(false);
  const options = [
    t('landing.sample.optionA'),
    t('landing.sample.optionB'),
    t('landing.sample.optionC'),
  ];

  switch (type) {
    case 'multi-line':
      return (
        <textarea
          aria-labelledby={labelId}
          rows={2}
          className={cn(fieldClass, 'resize-none py-2')}
        />
      );
    case 'checklist':
      return (
        <div
          role="group"
          aria-labelledby={labelId}
          className="flex flex-wrap gap-x-5 gap-y-2"
        >
          {options.map(option => (
            <label key={option} className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                className="h-4 w-4 accent-primary dark:[color-scheme:dark]"
              />
              {option}
            </label>
          ))}
        </div>
      );
    case 'dropdown':
      return (
        <select aria-labelledby={labelId} className={cn(fieldClass, 'h-9')}>
          {options.map(option => (
            <option key={option}>{option}</option>
          ))}
        </select>
      );
    case 'date':
      return (
        <input
          type="date"
          aria-labelledby={labelId}
          className={cn(fieldClass, 'h-9 dark:[color-scheme:dark]')}
        />
      );
    case 'switch':
      return (
        <button
          type="button"
          role="switch"
          aria-checked={on}
          aria-labelledby={labelId}
          onClick={() => setOn(!on)}
          className={cn(
            'flex h-6 w-11 items-center rounded-full p-0.5 outline-none transition-colors focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-card',
            on ? 'bg-primary' : 'bg-ring/60',
          )}
        >
          <span
            className={cn(
              'h-5 w-5 rounded-full bg-white shadow transition-transform motion-reduce:transition-none',
              on && 'translate-x-5',
            )}
          />
        </button>
      );
    case 'file-upload':
      // Not a real file input: nothing on this page is sent anywhere.
      return (
        <p className="flex items-center gap-2 rounded-md border border-dashed px-3 py-2.5 text-sm text-muted-foreground">
          <PaperclipIcon className="h-4 w-4 shrink-0" />
          {t('landing.sample.fileHint')}
        </p>
      );
    default:
      return (
        <input
          type="text"
          autoComplete="off"
          aria-labelledby={labelId}
          className={cn(fieldClass, 'h-9')}
        />
      );
  }
}

function Question({ item, onRemove }: { item: Item; onRemove: () => void }) {
  const { t } = useT();
  const labelId = useId();
  const question = t(questionKey(item.type));

  return (
    <li className="group rounded-lg border bg-card p-4">
      <div className="mb-2.5 flex items-start justify-between gap-3">
        <span id={labelId} className="text-sm font-semibold">
          {question}
        </span>
        <button
          type="button"
          onClick={onRemove}
          aria-label={t('landing.try.remove', { question })}
          className="-m-1 rounded p-1 text-muted-foreground outline-none transition-colors hover:text-destructive focus-visible:ring-2 focus-visible:ring-primary"
        >
          <XIcon className="h-4 w-4" />
        </button>
      </div>
      <Field type={item.type} labelId={labelId} />
    </li>
  );
}

const chipClass =
  'flex w-full items-center gap-2.5 whitespace-nowrap rounded-md border bg-card px-3 py-2 text-left text-sm font-medium';

function PaletteButton({
  type,
  Icon,
  disabled,
  onAdd,
}: {
  type: ElementType;
  Icon: LucideIcon;
  disabled: boolean;
  onAdd: () => void;
}) {
  const { t } = useT();
  const { listeners, setNodeRef, isDragging } = useDraggable({
    id: type,
    disabled,
  });

  return (
    <li className="shrink-0">
      <button
        ref={setNodeRef}
        type="button"
        disabled={disabled}
        onClick={onAdd}
        {...listeners}
        className={cn(
          chipClass,
          'outline-none transition-colors hover:border-primary hover:text-primary focus-visible:ring-2 focus-visible:ring-primary disabled:opacity-50 lg:cursor-grab',
          isDragging && 'opacity-50',
        )}
      >
        <Icon className="h-4 w-4 shrink-0" />
        {t(nameKey(type))}
      </button>
    </li>
  );
}

function Canvas({
  isEmpty,
  children,
}: {
  isEmpty: boolean;
  children: ReactNode;
}) {
  const { t } = useT();
  const { setNodeRef, isOver } = useDroppable({ id: 'landing-canvas' });
  const [list] = useAutoAnimate<HTMLUListElement>();

  return (
    <div
      ref={setNodeRef}
      className={cn(
        'flex-1 rounded-xl border-2 border-dashed p-3 transition-colors sm:p-4',
        isOver ? 'border-primary bg-primary-background/50' : 'border-border',
      )}
    >
      <ul ref={list} className="space-y-3">
        {children}
      </ul>
      {isEmpty && (
        <p className="flex min-h-40 items-center justify-center text-center text-sm font-medium text-muted-foreground">
          {t('landing.try.empty')}
        </p>
      )}
    </div>
  );
}

/**
 * A small version of the builder for the landing page: drag a question in
 * with the mouse, or press it (touch, keyboard). Nothing is saved or sent.
 */
export default function MiniBuilder() {
  const { t } = useT();
  const nextId = useRef(3);
  const [items, setItems] = useState<Item[]>([
    { id: 1, type: 'single-line' },
    { id: 2, type: 'checklist' },
  ]);
  const [dragged, setDragged] = useState<ElementType | null>(null);
  const isFull = items.length >= MAX_ITEMS;

  // The mouse only: on a touch screen a drag has to scroll the page. The
  // distance keeps a plain click a click.
  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 6 } }),
  );

  const add = (type: ElementType) => {
    if (isFull) return;
    const id = nextId.current++;
    setItems(current => [...current, { id, type }]);
  };
  const overlay = PALETTE.find(({ type }) => type === dragged);

  return (
    <DndContext
      sensors={sensors}
      onDragStart={({ active }) => setDragged(active.id as ElementType)}
      onDragCancel={() => setDragged(null)}
      onDragEnd={({ active, over }) => {
        setDragged(null);
        if (over) add(active.id as ElementType);
      }}
    >
      <section
        aria-label={t('landing.try.label')}
        className="rounded-2xl border bg-muted/40 p-3 shadow-xl shadow-primary/5 sm:p-5"
      >
        <div className="flex flex-col gap-4 lg:flex-row lg:gap-6">
          <div className="min-w-0 lg:w-52 lg:shrink-0">
            <p className="mb-3 text-sm text-muted-foreground">
              <span className="hidden lg:inline">{t('landing.try.drag')}</span>
              <span className="lg:hidden">{t('landing.try.press')}</span>
            </p>
            <ul className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-2 lg:flex-col lg:overflow-visible lg:pb-0">
              {PALETTE.map(({ type, Icon }) => (
                <PaletteButton
                  key={type}
                  type={type}
                  Icon={Icon}
                  disabled={isFull}
                  onAdd={() => add(type)}
                />
              ))}
            </ul>
          </div>
          <div className="flex min-w-0 flex-1 flex-col">
            <div className="mb-3 flex items-baseline justify-between gap-4">
              <h2 className="text-lg font-semibold">
                {t('landing.try.formName')}
              </h2>
              <p
                aria-live="polite"
                className="shrink-0 text-sm text-muted-foreground"
              >
                {t('landing.try.count', { count: items.length })}
              </p>
            </div>
            <Canvas isEmpty={items.length === 0}>
              {items.map(item => (
                <Question
                  key={item.id}
                  item={item}
                  onRemove={() =>
                    setItems(current => current.filter(i => i.id !== item.id))
                  }
                />
              ))}
            </Canvas>
            <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
              <p className="text-sm text-muted-foreground">
                {isFull ? t('landing.try.full') : t('landing.try.note')}
              </p>
              <Button variant="link" className="h-auto gap-1.5 p-0" asChild>
                <Link to="/demo">
                  {t('landing.try.open')}
                  <ArrowRightIcon className="h-4 w-4" />
                </Link>
              </Button>
            </div>
          </div>
        </div>
      </section>
      <DragOverlay>
        {overlay ? (
          <span
            className={cn(
              chipClass,
              'cursor-grabbing border-primary text-primary shadow-lg',
            )}
          >
            <overlay.Icon className="h-4 w-4 shrink-0" />
            {t(nameKey(overlay.type))}
            <PlusIcon className="ml-auto h-4 w-4" />
          </span>
        ) : null}
      </DragOverlay>
    </DndContext>
  );
}
