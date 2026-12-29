import { useFormPlaygroundStore } from '../../stores/formPlaygroundStore';
import FormElementCard from './FormElementCard';
import { ScrollArea } from '../ui/ScrollArea';
import { useT } from '../../i18n';

export default function FormPreview() {
  const formElements = useFormPlaygroundStore(state => state.formElements);
  const { t } = useT();

  return (
    <section className="flex-grow rounded-lg border-2 border-dashed border-border bg-muted">
      {formElements.length === 0 ? (
        <p className="flex h-full items-center justify-center font-medium text-muted-foreground">
          {t('builder.previewEmpty')}
        </p>
      ) : (
        <ScrollArea className="h-[calc(100vh-212px)]">
          <ul className="space-y-5 p-5">
            {formElements.map(element => (
              <li key={element.id}>
                <FormElementCard formElement={element} isView />
              </li>
            ))}
          </ul>
        </ScrollArea>
      )}
    </section>
  );
}
