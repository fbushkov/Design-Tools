import { useEffect, useMemo, useState } from 'react';
import { Button, Checkbox, Chip, addToast } from '@heroui/react';
import { Check, Sparkles, ListChecks } from 'lucide-react';
import { useApp } from '../../state.jsx';
import Markdown from '../Markdown.jsx';
import { Panel, Meter, KindIcon, EmptyState } from '../ui.jsx';
import { sections, firstParagraph } from '../../lib/base.js';

export function StepProblems({ f, toggle, set, ranked, questions, query }) {
  // Основы слов из подбора -> целые слова из описания, чтобы подсказка читалась.
  const wordOf = useMemo(() => {
    const m = new Map();
    for (const w of query.toLowerCase().replace(/ё/g, 'е').split(/[^a-zа-я]+/)) if (w.length >= 4 && !m.has(w.slice(0, 5))) m.set(w.slice(0, 5), w);
    return m;
  }, [query]);
  const { openCard, base } = useApp();
  const max = Math.max(1, ...ranked.map((x) => x.score || 0));
  // Подбор по смыслу: доступен, когда в настройках включена модель.
  const [ai, setAi] = useState(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    window.dt.ai.config().then(setAi);
  }, []);
  const active = ai?.providers.find((p) => p.id === ai.active);
  const stale = f.aiMatch && f.aiMatch.query !== query;
  const runMatch = async () => {
    setBusy(true);
    const r = await window.dt.ai.match({
      situation: query,
      problems: base.problems.map((p) => ({ id: p.id, title: p.data.title, looks: firstParagraph(sections(p.body)['Как выглядит'], 400) })),
    });
    setBusy(false);
    if (r.ok) {
      set('aiMatch', { matches: r.matches, model: r.model, query });
      addToast({ title: 'Проблемы подобраны по смыслу', description: `Модель ${r.model} выбрала ${r.matches.length}. Они стоят первыми в списке.`, color: 'success' });
    } else if (!r.cancelled) addToast({ title: 'Подбор по смыслу не удался', description: r.error, color: 'danger' });
  };
  const [who, setWho] = useState('');
  const [showAll, setShowAll] = useState(false);
  // Выбранные показываем всегда, даже если они ниже порога подбора.
  const visible = showAll ? ranked : ranked.filter((x, i) => i < 6 || f.problems.includes(x.problem.id));
  const whos = [...new Set(questions.map((q) => q.who).filter(Boolean))];
  const shown = questions.filter((q) => !who || q.who === who);
  const byProblem = shown.reduce((acc, q) => ((acc[q.problem.id] ||= { p: q.problem, list: [] }).list.push(q), acc), {});
  return (
    <>
      <div>
        <h2 className="text-base font-semibold">Похожие проблемы</h2>
        <p className="text-sm text-default-500 mt-0.5">
          {f.aiMatch ? 'Первыми — подобранные ИИ по смыслу, ниже — по словам описания.' : 'Отобраны по словам описания и выбранным категориям.'} Отметьте те, что похожи на ситуацию, обычно две-три.
        </p>
      </div>
      <div className="flex flex-wrap items-center gap-2 -mt-1">
        {active ? (
          <>
            <Button size="sm" variant="flat" color="secondary" startContent={!busy && <Sparkles size={14} />} isLoading={busy} isDisabled={!query.trim()} onPress={runMatch}>
              {busy ? 'Модель читает описание…' : f.aiMatch ? 'Подобрать по смыслу заново' : 'Подобрать по смыслу (ИИ)'}
            </Button>
            {busy && (
              <Button size="sm" variant="light" color="danger" onPress={() => window.dt.ai.cancel()}>
                Отменить
              </Button>
            )}
            {f.aiMatch && !busy && (
              <Button size="sm" variant="light" onPress={() => set('aiMatch', null)}>
                Убрать подбор ИИ
              </Button>
            )}
            <span className="text-[11px] text-default-400">
              {stale ? 'Описание изменилось после подбора — подберите заново.' : f.aiMatch ? `Подобрано: ${f.aiMatch.model}` : `Модель: ${active.name}. В неё уйдёт описание ситуации.`}
            </span>
          </>
        ) : (
          <span className="text-[11px] text-default-400">Подбор по смыслу появится, если включить ИИ-помощника в настройках.</span>
        )}
      </div>
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
        {visible.map(({ problem: p, score, hits, ai: why }) => {
          const on = f.problems.includes(p.id);
          return (
            <div
              key={p.id}
              onClick={() => toggle('problems', p.id)}
              role="checkbox"
              aria-checked={on}
              tabIndex={0}
              onKeyDown={(e) => (e.key === ' ' || e.key === 'Enter') && (e.preventDefault(), toggle('problems', p.id))}
              className={`cursor-pointer rounded-large border p-4 transition-all bg-content1 ${
                on ? 'border-primary ring-2 ring-primary-100' : 'border-default-200/70 hover:border-default-300'
              }`}
            >
              <div className="flex items-start gap-3">
                <span className={`mt-0.5 size-5 rounded-md border-2 grid place-items-center shrink-0 ${on ? 'bg-primary border-primary' : 'border-default-300'}`}>
                  {on && <Check size={12} strokeWidth={3} className="text-primary-foreground" />}
                </span>
                <div className="min-w-0 flex-1">
                  <div className="font-medium text-[13.5px] leading-snug">{p.data.title}</div>
                  {why ? (
                    <div className="flex items-start gap-1.5 mt-2 text-[12px] text-secondary-700">
                      <Sparkles size={13} className="mt-0.5 shrink-0" />
                      <span>
                        <span className="font-medium">По смыслу (ИИ):</span> {why}
                      </span>
                    </div>
                  ) : (
                    <div className="flex items-center gap-2 mt-2">
                      <Meter value={score} max={max} className="w-24" />
                      <span className="text-[11px] text-default-400">совпадение</span>
                    </div>
                  )}
                  <p className="text-xs text-default-500 mt-2 line-clamp-3">{firstParagraph(sections(p.body)['Как выглядит'], 260)}</p>
                  {hits.length > 0 && (
                    <div className="text-[11px] text-default-400 mt-2">
                      общие слова: {hits.slice(0, 6).map((h) => wordOf.get(h) || h).join(', ')}
                      {hits.length > 6 ? '…' : ''}
                    </div>
                  )}
                  <button
                    className="text-xs text-primary mt-2 hover:underline"
                    onClick={(e) => {
                      e.stopPropagation();
                      openCard(p.id);
                    }}
                  >
                    Открыть карточку
                  </button>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {ranked.length > visible.length || showAll ? (
        <div className="flex justify-center">
          <Button size="sm" variant="light" onPress={() => setShowAll(!showAll)}>
            {showAll ? 'Показать только похожие' : `Показать все проблемы (${ranked.length})`}
          </Button>
        </div>
      ) : null}

      {questions.length > 0 ? (
        <Panel
          title="Вопросы для диагностики"
          subtitle="Отметьте, что спросить. Отмеченные войдут в регламент, сгруппированные по адресату."
          icon={ListChecks}
          actions={
            <div className="flex items-center gap-1.5">
              <Button size="sm" variant="light" onPress={() => set('questions', [...new Set([...f.questions, ...shown.map((q) => q.key)])])}>
                Отметить все
              </Button>
              <Button size="sm" variant="light" onPress={() => set('questions', f.questions.filter((k) => !shown.some((q) => q.key === k)))}>
                Снять
              </Button>
            </div>
          }
        >
          {whos.length > 1 && (
            <div className="flex flex-wrap gap-1 mb-3">
              <Chip size="sm" className="cursor-pointer" variant={!who ? 'solid' : 'flat'} color={!who ? 'primary' : 'default'} onClick={() => setWho('')}>
                Все адресаты
              </Chip>
              {whos.map((w) => (
                <Chip key={w} size="sm" className="cursor-pointer" variant={who === w ? 'solid' : 'flat'} color={who === w ? 'primary' : 'default'} onClick={() => setWho(w)}>
                  {w}
                </Chip>
              ))}
            </div>
          )}
          <div className="space-y-5">
            {Object.values(byProblem).map(({ p, list }) => (
              <div key={p.id}>
                <div className="text-xs font-medium text-default-500 mb-1.5 flex items-center gap-1.5">
                  <KindIcon kind="problem" size={13} />
                  {p.data.title.split(' — ')[0]}
                </div>
                <ul className="divide-y divide-default-100 border border-default-100 rounded-medium">
                  {list.map((x) => (
                    <li key={x.key} className="flex gap-3 p-3 items-start">
                      <Checkbox size="sm" aria-label={x.q} isSelected={f.questions.includes(x.key)} onValueChange={() => toggle('questions', x.key)} className="mt-0" />
                      <div className="flex-1 min-w-0">
                        <Markdown text={x.q} card={x.problem} compact />
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 mt-1">
                          {x.who && (
                            <Chip size="sm" variant="flat" className="h-5 text-[11px]">
                              {x.who}
                            </Chip>
                          )}
                          {x.src && <Markdown text={x.src} card={x.problem} compact className="text-[11px] text-default-500" />}
                        </div>
                        {x.hyp && <div className="text-xs text-default-500 mt-1">Проверяет: {x.hyp}</div>}
                      </div>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </Panel>
      ) : (
        <EmptyState icon={ListChecks} title="Отметьте хотя бы одну проблему" text="Тогда здесь появятся вопросы для диагностики из её карточки." />
      )}
    </>
  );
}

/* ---------- Шаг 3 ---------- */
