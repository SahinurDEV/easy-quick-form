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
  onClick,
}: FormElementButtonProps & {
  className?: string;
  onClick?: () => void;
}) => (
  <Button
    type="button"
    variant="outline"
    className={`w-full justify-start gap-2.5 whitespace-nowrap bg-card px-3 shadow-none hover:border-primary hover:bg-card hover:text-primary ${className}`}
    onClick={onClick}
  >
    <Icon className="h-[18px] w-[18px] shrink-0" />
    <span>{label ?? text}</span>
  </Button>
);

/** Drag it into the form, or click it to add it at the end. */
export default function DraggableButton({
  onAdd,
  ...props
}: FormElementButtonProps & { onAdd: () => void }) {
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
      <FormElementButton
        className="lg:cursor-grab"
        {...props}
        onClick={onAdd}
      />
    </li>
  );
}
