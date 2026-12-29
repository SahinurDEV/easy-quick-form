import type { LucideIcon } from 'lucide-react';
import { useDraggable } from '@dnd-kit/core';

import { Button } from '../ui/Button';
import { elementTypeOf } from '../../utils/elementType';

export interface FormElementButtonProps {
  /** The English name; the type of the element is derived from it. */
  text: string;
  /** The name in the language of the interface. */
  label?: string;
  Icon: LucideIcon | ((props: { className: string }) => JSX.Element);
}

export const FormElementButton = ({
  text,
  label,
  Icon,
  className = '',
}: FormElementButtonProps & { className?: string }) => (
  <Button
    variant="secondary"
    className={`w-full gap-3 whitespace-nowrap px-2 transition-all duration-200 hover:shadow ${className}`}
  >
    <Icon className="h-[18px] w-[18px] shrink-0" />
    <span>{label ?? text}</span>
  </Button>
);

export default function DraggableButton(props: FormElementButtonProps) {
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({
    id: elementTypeOf(props.text),
    data: { element: props },
  });

  return (
    <li
      className={isDragging ? 'opacity-50' : 'opacity-100'}
      ref={setNodeRef}
      {...listeners}
      {...attributes}
    >
      <FormElementButton className="cursor-grab" {...props} />
    </li>
  );
}
