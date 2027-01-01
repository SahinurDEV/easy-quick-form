import {
  DndContext,
  type DragEndEvent,
  useDroppable,
  useSensor,
  useSensors,
  MeasuringStrategy,
  closestCenter,
} from '@dnd-kit/core';
import {
  SortableContext,
  sortableKeyboardCoordinates,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable';
import { restrictToParentElement } from '@dnd-kit/modifiers';

import FormElementCard from './FormElementCard';
import { KeyboardSensor, PointerSensor } from '../../lib/dndKitSensors';
import { ScrollArea } from '../ui/ScrollArea';
import { useEffect, useRef } from 'react';
import { useFormPlaygroundStore } from '../../stores/formPlaygroundStore';
import { useT } from '../../i18n';

interface Props {
  isDropped: boolean;
  resetIsDropped: () => void;
  isUpdate?: boolean;
}

export default function FormPlayground({
  isDropped,
  resetIsDropped,
  isUpdate = false,
}: Props) {
  const formElements = useFormPlaygroundStore(state => state.formElements);
  const moveFormElement = useFormPlaygroundStore(
    state => state.moveFormElement,
  );

  const { setNodeRef, isOver } = useDroppable({
    id: 'droppable',
  });

  const sensors = useSensors(
    useSensor(PointerSensor),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    }),
  );

  const cardsEndRef = useRef<HTMLDivElement>(null);
  const { t } = useT();

  // Scroll to the newly dropped element after it has rendered. This used to
  // run during render, which scheduled a new timeout on every re-render.
  useEffect(() => {
    if (!isDropped) return;
    cardsEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    const timeout = setTimeout(resetIsDropped, 500);
    return () => clearTimeout(timeout);
  }, [isDropped, resetIsDropped]);

  return (
    <DndContext
      sensors={sensors}
      modifiers={[restrictToParentElement]}
      onDragEnd={handleDragEnd}
      measuring={{ droppable: { strategy: MeasuringStrategy.Always } }}
      collisionDetection={closestCenter}
    >
      <SortableContext
        items={formElements}
        strategy={verticalListSortingStrategy}
      >
        <section
          ref={setNodeRef}
          className={`flex-grow rounded-lg border-2 border-dashed bg-muted/25 ${
            isOver ? 'border-primary bg-primary-background/40' : 'border-border'
          }`}
        >
          {formElements.length === 0 ? (
            <div className="flex h-full min-h-64 flex-col items-center justify-center gap-1.5 p-6 text-center">
              <p className="text-lg font-semibold">
                {t(isOver ? 'builder.dropHere' : 'builder.dragHere')}
              </p>
              {!isOver && (
                <p className="max-w-sm text-sm text-muted-foreground">
                  {t('builder.emptyHint')}
                </p>
              )}
            </div>
          ) : (
            <ScrollArea
              className={
                isUpdate ? 'h-[calc(100vh-247px)]' : 'h-[calc(100vh-212px)]'
              }
            >
              <div className="space-y-5 py-5 pl-5 pr-5">
                {formElements.map(element => (
                  <FormElementCard key={element.id} formElement={element} />
                ))}
              </div>
              <div ref={cardsEndRef} />
            </ScrollArea>
          )}
        </section>
      </SortableContext>
    </DndContext>
  );

  function handleDragEnd({ active, over }: DragEndEvent) {
    if (!over) return;

    if (active.id !== over.id) {
      const oldIndex = active.data.current?.sortable.index as number;
      const newIndex = over.data.current?.sortable.index as number;
      moveFormElement(oldIndex, newIndex);
    }
  }
}
