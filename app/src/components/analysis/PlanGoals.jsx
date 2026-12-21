import { memo, useMemo, useState } from 'react';
import { Checkbox, Chip, Accordion, AccordionItem } from '@heroui/react';
import { Gauge, Target, ChevronDown, ChevronRight } from 'lucide-react';
import { useApp } from '../../state.jsx';
import Markdown from '../Markdown.jsx';
import { Panel, KindIcon } from '../ui.jsx';
import { sections, sectionStarting } from '../../lib/base.js';
import { goalGroups } from '../../lib/analysis/derive.js';

export const PlanGoals = memo(function PlanGoals({ problems, goals: goalsField, set }) {
  const { byId } = useApp();
  const selected = useMemo(() => problems.map((id) => byId.get(id)).filter(Boolean), [problems, byId]);
  const groups = useMemo(() => goalGroups(selected), [selected]);
  const goals = goalsField || {};
  const total = groups.reduce((n, g) => n + g.items.length, 0);
  const met = groups.reduce((n, g) => n + g.items.filter((x) => goals[x.key]).length, 0);
  // Если критериев много, раскрыта только первая проблема.
  const [open, setOpen] = useState(() => new Set(total > 8 ? groups.slice(0, 1).map((g) => g.p.id) : groups.map((g) => g.p.id)));
  const flip = (id) =>
    setOpen((o) => {
      const n = new Set(o);
      n.has(id) ? n.delete(id) : n.add(id);
      return n;
    });
  const mark = (key, v) => {
    const next = { ...goals };
    if (v) next[key] = true;
    else delete next[key];
    set('goals', next);
  };
  const maturityText = selected.map((p) => ({ p, t: sectionStarting(sections(p.body), 'Что делать') })).filter((x) => x.t);
  return (
    <>
      <Panel
        title="Цель и как понять, что стало лучше"
        subtitle="Критерии из карточек выбранных проблем. Отмечайте то, что уже наблюдается."
        icon={Target}
        actions={
          total > 0 && (
            <Chip size="sm" variant="flat" color={met === total ? 'success' : 'default'}>
              {met} из {total}
            </Chip>
          )
        }
      >
        {groups.length ? (
          <div className="divide-y divide-default-100 -mx-2">
            {groups.map(({ p, items }) => {
              const on = open.has(p.id);
              const k = items.filter((x) => goals[x.key]).length;
              return (
                <div key={p.id} className="py-1">
                  <button onClick={() => flip(p.id)} aria-expanded={on} className="w-full flex items-center gap-2 px-2 py-1.5 rounded-medium hover:bg-default-50 text-left">
                    {on ? <ChevronDown size={15} className="text-default-400 shrink-0" /> : <ChevronRight size={15} className="text-default-400 shrink-0" />}
                    <KindIcon kind="problem" size={13} />
                    <span className="flex-1 min-w-0 text-[13px] font-medium truncate">{p.data.title.split(' — ')[0]}</span>
                    <span className="text-xs text-default-400 tabular">
                      {k}/{items.length}
                    </span>
                  </button>
                  {on && (
                    <ul className="px-2 pb-1">
                      {items.map((x) => (
                        <li key={x.key} className="flex gap-3 items-start py-1.5 pl-6">
                          <Checkbox size="sm" aria-label="Критерий выполнен" isSelected={!!goals[x.key]} onValueChange={(v) => mark(x.key, v)} className="mt-px" />
                          <div className={`flex-1 min-w-0 ${goals[x.key] ? 'opacity-55' : ''}`}>
                            <Markdown text={x.text} card={p} compact />
                          </div>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              );
            })}
          </div>
        ) : (
          <p className="text-default-500 text-sm">В выбранных проблемах критерий не описан.</p>
        )}
      </Panel>
      {maturityText.length > 0 && (
        <Accordion variant="splitted" className="px-0" itemClasses={{ base: 'shadow-none border border-default-200/70', title: 'text-[0.95rem] font-semibold' }}>
          <AccordionItem key="m" title="Что делать в зависимости от зрелости" startContent={<Gauge size={17} className="text-default-400" />}>
            {maturityText.map(({ p, t }) => (
              <Markdown key={p.id} text={t} card={p} compact />
            ))}
          </AccordionItem>
        </Accordion>
      )}
    </>
  );
});

/* ---------- Сводка справа ---------- */
