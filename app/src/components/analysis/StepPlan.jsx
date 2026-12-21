import { memo, useEffect, useState } from 'react';
import { Button, Chip, Input, addToast, Tooltip, Progress, Switch } from '@heroui/react';
import { Plus, Check, PenLine, BookOpen, X, Trash2, Wand2, RotateCcw, ChevronDown, ChevronRight, RefreshCw } from 'lucide-react';
import { useApp } from '../../state.jsx';
import Markdown from '../Markdown.jsx';
import { Panel } from '../ui.jsx';
import { sections } from '../../lib/base.js';
import { uid, applyPlanDiff, planTouched, planFromAI } from '../../lib/analysis/plan.js';
import { PlanItem, IconButtonSm, AddLine } from './PlanParts.jsx';
import { PlanGoals } from './PlanGoals.jsx';

// Не получает весь разбор: при вводе в другие поля (название, ситуация) шаг не перерисовывается.
export const StepPlan = memo(function StepPlan({ problems, goals, set, updatePlan, approach, plan, total, done, rebuild, diff, aiContext }) {
  const { openCard, setView, byId, ask } = useApp();
  const [ai, setAi] = useState(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    window.dt.ai.config().then(setAi);
  }, []);
  const active = ai?.providers.find((p) => p.id === ai.active);
  const pct = total ? Math.round((done / total) * 100) : 0;
  const s = sections(approach.body);

  const setPlan = updatePlan;
  // Свёрнутые шаги и «скрывать выполненное» — только вид на экране, в разбор не пишутся.
  const [closed, setClosed] = useState(() => new Set());
  const [hideDone, setHideDone] = useState(() => {
    try {
      return localStorage.getItem('dt-hide-done') === '1';
    } catch (e) {
      return false;
    }
  });
  const isComplete = (st) => st.items.length > 0 && st.items.every((x) => x.done);
  useEffect(() => {
    // В длинном регламенте открыт только первый незаконченный шаг, в коротком — все незаконченные.
    const firstOpen = plan.steps.find((st) => !isComplete(st));
    setClosed(new Set(plan.steps.filter((st) => isComplete(st) || (total > 24 && st !== firstOpen)).map((st) => st.id)));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [plan.approach, plan.source, plan.steps.length > 0]);
  const toggleStep = (id) =>
    setClosed((c) => {
      const n = new Set(c);
      n.has(id) ? n.delete(id) : n.add(id);
      return n;
    });
  const anyClosed = plan.steps.some((st) => closed.has(st.id));
  const stale = diff.add.length + diff.drop.length > 0;
  const setStep = (id, fn) => setPlan((p) => ({ ...p, steps: p.steps.map((st) => (st.id === id ? fn(st) : st)) }));
  const touched = planTouched(plan);

  const runAI = async () => {
    if (touched && !(await ask({ title: 'Заменить регламент черновиком от ИИ?', text: 'Отметки, заметки и ваши правки в текущем регламенте пропадут.', action: 'Заменить', danger: true }))) return;
    setBusy(true);
    const r = await window.dt.ai.plan(aiContext());
    setBusy(false);
    if (r.cancelled) {
      addToast({ title: 'Запрос к ИИ отменён', description: 'Регламент остался прежним.', color: 'default' });
      return;
    }
    if (!r.ok) {
      addToast({ title: 'ИИ не смог собрать регламент', description: r.error, color: 'danger' });
      return;
    }
    set('plan', planFromAI(approach, r.plan, r.model));
    addToast({ title: 'Черновик от ИИ готов', description: 'Проверьте каждый пункт и ссылки на страницы.', color: 'success' });
  };

  return (
    <>
      <div className="rounded-large bg-content1 border border-default-200/70 p-5">
        <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
          <div className="min-w-0 flex-1 basis-72">
            <div className="text-xs text-default-500">
              Регламент по выбранной рекомендации ·{' '}
              {plan.source === 'ai' ? `черновик ИИ (${plan.model || 'модель'}), проверьте` : 'собран из карточек базы'}
            </div>
            <button className="text-lg font-semibold tracking-tight text-left hover:text-primary mt-0.5" onClick={() => openCard(approach.id)}>
              {approach.data.title}
            </button>
          </div>
          <div className="flex items-center gap-1.5 shrink-0 ml-auto">
            <Tooltip content="Собрать заново из карточек базы" delay={300}>
              <Button
                size="sm"
                variant="light"
                startContent={<RotateCcw size={14} />}
                onPress={async () => (!touched || (await ask({ title: 'Собрать регламент заново?', text: 'Регламент будет собран из карточек базы. Отметки, заметки и ваши правки пропадут.', action: 'Собрать заново', danger: true }))) && rebuild()}
              >
                Из базы
              </Button>
            </Tooltip>
            <Tooltip
              content={active ? `Собрать черновик с помощью ${active.name}` : 'Модель не подключена — Настройки → ИИ-помощник'}
              delay={300}
              className="max-w-xs"
            >
              <span>
                <Button
                  size="sm"
                  variant="flat"
                  color="primary"
                  startContent={!busy && <Wand2 size={14} />}
                  isLoading={busy}
                  isDisabled={!active}
                  onPress={runAI}
                >
                  Черновик с ИИ
                </Button>
              </span>
            </Tooltip>
            {busy && (
              <Button size="sm" variant="flat" color="danger" startContent={<X size={14} />} onPress={() => window.dt.ai.cancel()}>
                Отменить
              </Button>
            )}
          </div>
        </div>
        {plan.summary && <p className="text-sm text-default-600 mt-3">{plan.summary}</p>}
        <div className="flex items-center gap-3 mt-4">
          <Progress aria-label="Выполнено" value={pct} size="sm" color={pct === 100 ? 'success' : 'primary'} className="flex-1" />
          <span className="text-xs text-default-500 tabular">
            {done} из {total}
          </span>
        </div>
        {busy && <p className="text-xs text-default-500 mt-2">Модель собирает черновик. Если ответа не будет 3 минуты, запрос остановится сам.</p>}
        <p className="text-[11px] text-default-400 mt-2">Двойной щелчок по пункту — изменить. Пункты, шаги и заметки можно добавлять вручную.</p>
      </div>

      {stale && (
        <div className="rounded-large border border-warning-200 bg-warning-50 px-5 py-3 flex flex-wrap items-center gap-x-4 gap-y-2" data-testid="plan-stale">
          <RefreshCw size={16} className="text-warning-600 shrink-0" />
          <div className="flex-1 min-w-0 basis-64 text-sm">
            <div className="font-medium">Разбор изменился после сборки регламента</div>
            <div className="text-xs text-default-600 mt-0.5">
              {[
                diff.add.length ? `Новых вопросов, которых нет в регламенте: ${diff.add.length}.` : '',
                diff.drop.length ? `Пунктов по снятым вопросам и уже отвеченным уточнениям: ${diff.drop.length}.` : '',
              ]
                .filter(Boolean)
                .join(' ')}{' '}
              Отметки, заметки и ваши правки останутся.
            </div>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <Button size="sm" variant="light" onPress={() => setPlan((p) => ({ ...p, skipped: [...(p.skipped || []), ...diff.add.map((e) => e.src), ...diff.drop.map((i) => i.src)] }))}>
              Оставить как есть
            </Button>
            <Button
              size="sm"
              color="warning"
              variant="flat"
              onPress={() => {
                setPlan((p) => applyPlanDiff(p, diff, approach.id));
                addToast({ title: 'Регламент дополнен', description: `Добавлено: ${diff.add.length}, убрано: ${diff.drop.length}.`, color: 'success' });
              }}
            >
              {diff.add.length && diff.drop.length ? 'Обновить регламент' : diff.add.length ? `Добавить ${diff.add.length}` : `Убрать ${diff.drop.length}`}
            </Button>
          </div>
        </div>
      )}

      <PlanGoals problems={problems} goals={goals} set={set} />

      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-base font-semibold">Шаги</h2>
        <div className="flex items-center gap-3">
          <Switch
            size="sm"
            isSelected={hideDone}
            onValueChange={(v) => {
              setHideDone(v);
              try {
                localStorage.setItem('dt-hide-done', v ? '1' : '0');
              } catch (e) {}
            }}
          >
            <span className="text-xs text-default-600">Скрывать выполненное</span>
          </Switch>
          <Button size="sm" variant="light" onPress={() => setClosed(anyClosed ? new Set() : new Set(plan.steps.map((st) => st.id)))}>
            {anyClosed ? 'Развернуть все' : 'Свернуть все'}
          </Button>
        </div>
      </div>

      <ol className="relative space-y-4 before:absolute before:left-[15px] before:top-3 before:bottom-3 before:w-px before:bg-default-200">
        {plan.steps.map((st, i) => {
          const doneHere = st.items.filter((x) => x.done).length;
          const complete = doneHere === st.items.length && st.items.length > 0;
          const open = !closed.has(st.id);
          const shownItems = hideDone ? st.items.filter((x) => !x.done) : st.items;
          return (
            <li key={st.id} className="relative pl-11">
              <span
                className={`absolute left-0 top-3 size-8 rounded-full grid place-items-center text-xs font-semibold border-2 bg-background ${
                  complete ? 'border-success text-success' : 'border-primary-200 text-primary'
                }`}
              >
                {complete ? <Check size={14} strokeWidth={3} /> : i + 1}
              </span>
              <div className="group/step rounded-large bg-content1 border border-default-200/70">
                <div className={`flex items-start justify-between gap-2 pl-3 pr-5 pt-4 ${open ? 'pb-1' : 'pb-4'}`}>
                  <button
                    aria-label={open ? 'Свернуть шаг' : 'Развернуть шаг'}
                    aria-expanded={open}
                    onClick={() => toggleStep(st.id)}
                    className="size-6 grid place-items-center rounded-small text-default-400 hover:bg-default-100 hover:text-default-700 shrink-0"
                  >
                    {open ? <ChevronDown size={15} /> : <ChevronRight size={15} />}
                  </button>
                  <div className="min-w-0 flex-1">
                    <input
                      aria-label="Название шага"
                      className="w-full bg-transparent outline-none font-semibold text-[14px] rounded focus:bg-default-50 -mx-1 px-1"
                      value={st.title}
                      onChange={(e) => setStep(st.id, (x) => ({ ...x, title: e.target.value }))}
                    />
                    {st.hint && <div className="text-[11px] text-default-500">{st.hint}</div>}
                  </div>
                  <div className="flex items-center gap-1">
                    <span className="text-xs text-default-400 tabular mr-1">
                      {doneHere}/{st.items.length}
                    </span>
                    <span className="opacity-0 group-hover/step:opacity-100 transition-opacity">
                      <IconButtonSm
                        label="Удалить шаг"
                        icon={Trash2}
                        onPress={async () => (await ask({ title: 'Удалить шаг?', text: `Шаг «${st.title}» и его пункты будут удалены из регламента.`, action: 'Удалить', danger: true })) && setPlan((p) => ({ ...p, steps: p.steps.filter((x) => x.id !== st.id) }))}
                      />
                    </span>
                  </div>
                </div>
                {open && (
                <>
                <ul className="px-5 py-1">
                  {shownItems.map((it) => (
                    <PlanItem
                      key={it.id}
                      item={it}
                      card={byId.get(st.card)}
                      onChange={(n) => setStep(st.id, (x) => ({ ...x, items: x.items.map((y) => (y.id === it.id ? n : y)) }))}
                      onDelete={() => setPlan((p) => ({ ...p, skipped: it.src ? [...(p.skipped || []), it.src] : p.skipped, steps: p.steps.map((x) => (x.id === st.id ? { ...x, items: x.items.filter((y) => y.id !== it.id) } : x)) }))}
                    />
                  ))}
                </ul>
                {hideDone && doneHere > 0 && <div className="px-5 pb-1 text-[11px] text-default-400">Скрыто выполненных: {doneHere}</div>}
                <div className="px-5 pb-4 space-y-2">
                  <AddLine placeholder="Добавить пункт и нажать Enter" onAdd={(text) => setStep(st.id, (x) => ({ ...x, items: [...x.items, { id: uid(), text, done: false }] }))} />
                  <Input
                    size="sm"
                    variant="flat"
                    aria-label="Заметка к шагу"
                    placeholder="Заметка: кто, когда, что адаптировать"
                    value={st.note || ''}
                    onValueChange={(v) => setStep(st.id, (x) => ({ ...x, note: v }))}
                  />
                </div>
                </>
                )}
              </div>
            </li>
          );
        })}
        <li className="relative pl-11">
          <span className="absolute left-0 top-1 size-8 rounded-full grid place-items-center border-2 border-dashed border-default-300 bg-background text-default-400">
            <Plus size={14} />
          </span>
          <AddLine
            placeholder="Добавить шаг: название и Enter"
            onAdd={(title) => setPlan((p) => ({ ...p, steps: [...p.steps, { id: uid(), title, hint: 'Добавлено вручную', card: approach.id, note: '', items: [] }] }))}
          />
        </li>
      </ol>

      <Panel title="Опора" subtitle="Источники подхода. Ссылки на страницы в пунктах выше открывают сам текст книги." icon={BookOpen}>
        <div className="flex flex-wrap gap-1.5">
          {(approach.data.sources || []).map((id) => (
            <Chip key={id} color="secondary" variant="flat" className="cursor-pointer" onClick={() => openCard(id)}>
              {byId.get(id)?.data.cite || id}
            </Chip>
          ))}
        </div>
      </Panel>
      {s['Как я его адаптирую'] && (
        <Panel title="Как я его адаптирую" subtitle="Раздел автора в карточке подхода. Пока черновые вопросы." icon={PenLine}>
          <Markdown text={s['Как я его адаптирую']} card={approach} compact />
        </Panel>
      )}
      {!ai?.providers.length && (
        <p className="text-xs text-default-500">
          ИИ не подключён — регламент заполняется вручную.{' '}
          <button className="text-primary" onClick={() => setView('settings')}>
            Подключить модель
          </button>
        </p>
      )}
    </>
  );
});

// Критерии «как понять, что стало лучше» из карточек выбранных проблем: [{ p, items: [{ key, text }] }].
