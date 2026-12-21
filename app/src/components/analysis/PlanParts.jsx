import { memo, useEffect, useState } from 'react';
import { Button, Checkbox, Input, Textarea, Tooltip } from '@heroui/react';
import { Plus, Pencil, Trash2 } from 'lucide-react';
import Markdown from '../Markdown.jsx';

// Строка пункта: отметка, текст с правкой по щелчку, удаление.
// Перерисовывается, только если изменились сам пункт или карточка. onChange и onDelete
// не сравниваются: они меняют регламент через функцию от текущего состояния (updatePlan)
// и зависят только от id шага и пункта, а пункт с другим id — это другой ключ списка.
export const PlanItem = memo(function PlanItem({ item, card, onChange, onDelete }) {
  const [edit, setEdit] = useState(false);
  const [text, setText] = useState(item.text);
  useEffect(() => setText(item.text), [item.text]);
  const commit = () => {
    setEdit(false);
    if (text.trim() && text !== item.text) onChange({ ...item, text: text.trim() });
    else setText(item.text);
  };
  return (
    <li className="group flex gap-3 items-start py-1.5 -mx-2 px-2 rounded-medium hover:bg-default-50">
      <Checkbox size="sm" aria-label="Выполнено" isSelected={item.done} onValueChange={(v) => onChange({ ...item, done: v })} className="mt-px" />
      <div className="flex-1 min-w-0">
        {edit ? (
          <Textarea
            autoFocus
            minRows={1}
            size="sm"
            variant="bordered"
            aria-label="Текст пункта"
            value={text}
            onValueChange={setText}
            onBlur={commit}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                commit();
              }
              if (e.key === 'Escape') {
                setText(item.text);
                setEdit(false);
              }
            }}
          />
        ) : (
          <div className={item.done ? 'opacity-45 line-through decoration-default-300' : ''} onDoubleClick={() => setEdit(true)}>
            <Markdown text={item.text} card={card} compact />
          </div>
        )}
      </div>
      {!edit && (
        <div className="flex opacity-0 group-hover:opacity-100 focus-within:opacity-100 transition-opacity">
          <IconButtonSm label="Изменить" icon={Pencil} onPress={() => setEdit(true)} />
          <IconButtonSm label="Удалить пункт" icon={Trash2} onPress={onDelete} />
        </div>
      )}
    </li>
  );
}, (a, b) => a.item === b.item && a.card === b.card);

export function IconButtonSm({ label, icon: I, onPress }) {
  return (
    <Tooltip content={label} delay={400}>
      <Button isIconOnly size="sm" variant="light" aria-label={label} className="min-w-7 w-7 h-7" onPress={onPress}>
        <I size={14} className="text-default-500" />
      </Button>
    </Tooltip>
  );
}

export function AddLine({ placeholder, onAdd }) {
  const [v, setV] = useState('');
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (v.trim()) {
          onAdd(v.trim());
          setV('');
        }
      }}
    >
      <Input
        size="sm"
        variant="underlined"
        aria-label={placeholder}
        placeholder={placeholder}
        value={v}
        onValueChange={setV}
        startContent={<Plus size={14} className="text-default-400" />}
        classNames={{ inputWrapper: 'shadow-none' }}
      />
    </form>
  );
}
