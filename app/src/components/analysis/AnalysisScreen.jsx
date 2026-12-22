import { useCallback, useDeferredValue, useEffect, useMemo, useReducer, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { Button, addToast, Tooltip, Switch } from '@heroui/react';
import { ArrowRight, ArrowLeft, Save, Plus, Copy, Check, FlaskConical, PanelRightClose, PanelRightOpen } from 'lucide-react';
import { useApp } from '../../state.jsx';
import { scoreProblems, rankApproaches, slug } from '../../lib/base.js';
import { localDay } from '../../lib/date.js';
import { isOtherVersion } from '../../lib/analysis/version.js';
import { makeDraft } from '../../lib/analysis/model.js';
import { readDraft, saveCurrentDraft, removeDraft, keyOf, NEW } from '../../lib/analysis/drafts.js';
import { editSummary } from '../../lib/analysis/textcheck.js';
import { sigOf, isDirty } from '../../lib/analysis/sig.js';
import { planFromBase, planDiff } from '../../lib/analysis/plan.js';
import { isExtraQuestion, isAiSituation, intakeQuestions, queryOf, diagQuestions, withAiMatch, aiContext } from '../../lib/analysis/derive.js';
import { toMarkdown } from '../../lib/analysis/serialize.js';
import { reducer, planSwitchKind, needsPlanSwitch } from '../../lib/analysis/reducer.js';
import { syncMarks } from '../../lib/analysis/marks.js';
import { STEPS } from './labels.js';
import { Summary } from './Summary.jsx';
import { StepRecs } from './StepRecs.jsx';
import { StepProblems } from './StepProblems.jsx';
import { StepSituation } from './StepSituation.jsx';
import { StepPlan } from './StepPlan.jsx';

const loadDraft = () => readDraft();

// Экран разбора: состояние (редьюсер), производные данные, шапка, вкладки шагов и сводка.
// Шаги и сводка — в соседних файлах этой папки, логика без интерфейса — в src/lib/analysis.
export default function AnalysisScreen() {
  const { base, taxonomy, byId, citeIndex, reload, ask } = useApp();
  // Все изменения разбора идут через действия редьюсера (src/lib/analysis/reducer.js, ADR-5).
  const [f, dispatch] = useReducer(reducer, undefined, loadDraft);
  const [tab, setTab] = useState(() => (loadDraft().approach ? 'plan' : 'situation'));
  // Сводка справа сворачивается; в узком окне по умолчанию свёрнута.
  const [summary, setSummary] = useState(() => {
    try {
      const v = localStorage.getItem('dt-summary');
      return v ? v === '1' : window.innerWidth >= 1280;
    } catch (e) {
      return true;
    }
  });
  const toggleSummary = () =>
    setSummary((v) => {
      try {
        localStorage.setItem('dt-summary', v ? '0' : '1');
      } catch (e) {}
      return !v;
    });
  // Черновик пишется под ключом своего разбора (план 0.6, этап 5; Ц7). Запись синхронная: ключ берётся
  // из того же состояния, что и содержимое, поэтому черновик не может попасть под чужой ключ.
  // Если записать не удалось (нет места), это видно в шапке: иначе человек считал бы работу сохранённой.
  const [draftOk, setDraftOk] = useState(true);
  useEffect(() => setDraftOk(saveCurrentDraft(f)), [f]);
  // Копия открытого черновика для отката на 0.5 — при уходе с экрана и при закрытии окна.
  const fNow = useRef(f);
  useEffect(() => {
    fNow.current = f;
  });
  useEffect(() => {
    const flush = () => void saveCurrentDraft(fNow.current, undefined, { mirror: true });
    window.addEventListener('beforeunload', flush);
    return () => {
      window.removeEventListener('beforeunload', flush);
      flush();
    };
  }, []);
  // Обёртки над dispatch не меняются между перерисовками.
  const set = useCallback((k, v) => dispatch({ type: 'field', k, v }), []);
  const toggle = useCallback((k, v) => dispatch({ type: 'toggle', k, v }), []);
  const updatePlan = useCallback((fn) => dispatch({ type: 'plan', fn }), []);

  // Вопросы И1–И6 из раздела «Если в ситуации есть ИИ» показываются, когда ситуация про ИИ или на них уже есть ответы.
  // Считается по отложенной копии разбора: проверка разбирает весь текст и не должна задерживать ввод.
  const deferredF = useDeferredValue(f);
  const aiSituation = useMemo(
    () => isAiSituation({ title: deferredF.title, situation: deferredF.situation, intake: deferredF.intake, categories: deferredF.categories, problems: deferredF.problems }),
    [deferredF.title, deferredF.situation, deferredF.intake, deferredF.categories, deferredF.problems]
  );
  const intakeQs = useMemo(() => intakeQuestions(base.intake, aiSituation), [base, aiSituation]);
  const required = useMemo(() => intakeQs.filter((x) => f.mode === 'full' || !isExtraQuestion(x.n)), [intakeQs, f.mode]);
  const unanswered = useMemo(() => required.filter((x) => !(f.intake[x.n] || '').trim()), [required, f.intake]);
  // Подбор по всей базе зависит от текста ситуации. Он пересчитывается в отложенной перерисовке,
  // которую React прерывает следующей клавишей, поэтому не задерживает ввод (план 0.6, этап 4).
  const query = useDeferredValue(queryOf(f));
  const ranked = useMemo(() => scoreProblems(base.problems, query, f.categories), [base, query, f.categories]);
  const rankedView = useMemo(() => withAiMatch(ranked, f.aiMatch), [ranked, f.aiMatch]);
  // Один и тот же список, пока не изменились выбранные проблемы: от него зависят кэши вопросов и рекомендаций.
  const selected = useMemo(() => f.problems.map((id) => byId.get(id)).filter(Boolean), [f.problems, byId]);
  const recs = useMemo(() => rankApproaches(base, selected, query, f.maturity, { offer: f.offer }), [base, selected, query, f.maturity, f.offer]);
  const approach = byId.get(f.approach);
  const questions = useMemo(() => diagQuestions(selected), [selected]);
  // Отметки сверяются с карточками по тексту вопроса: после обновления базы номер строки мог сдвинуться (ADR-6).
  useEffect(() => {
    const r = syncMarks(f, byId);
    if (r.f === f) return;
    dispatch({ type: 'syncMarks', byId });
    if (r.lost.length)
      addToast({
        title: 'Часть отмеченного убрана из базы',
        description: `${r.lost.map((x) => `«${x.length > 90 ? x.slice(0, 90) + '…' : x}»`).join(', ')}. Отметки сняты, пункты регламента остались.`,
        color: 'warning',
        timeout: 15000,
      });
    else if (r.moved) addToast({ title: 'Карточки базы изменились', description: 'Отметки перенесены на те же вопросы под новыми номерами. Сохраните разбор.', color: 'default' });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [byId, f.questions, f.goals, f.plan, f.planStash]);
  // Регламент хранится в самом разборе и редактируется; из базы собирается при выборе подхода.
  // При смене подхода прежний регламент откладывается и возвращается, если подход выбрать снова.
  // Правило смены — чистая функция switchPlan (reducer.js); здесь только сборка свежего регламента и сообщение.
  useEffect(() => {
    if (!approach || !needsPlanSwitch(f, approach.id)) return;
    const prev = f.plan;
    const kind = planSwitchKind(f, approach.id);
    const fresh = f.planStash?.[approach.id] ? null : planFromBase(approach, selected, questions, f.questions, unanswered);
    dispatch({ type: 'switchPlan', approachId: approach.id, fresh });
    if (kind === 'stashed')
      addToast({
        title: 'Прежний регламент отложен',
        description: `Правки по подходу «${byId.get(prev.approach)?.data.title?.split(' — ')[0] || prev.approach}» сохранены и вернутся, если выбрать его снова.`,
        color: 'default',
      });
    else if (kind === 'restored') addToast({ title: 'Регламент возвращён', description: 'Открыт регламент с вашими прежними правками.', color: 'default' });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [approach?.id]);
  const plan = f.plan?.approach === approach?.id ? f.plan : null;
  const planTotal = plan ? plan.steps.reduce((n, st) => n + st.items.length, 0) : 0;
  const planDone = plan ? plan.steps.reduce((n, st) => n + st.items.filter((i) => i.done).length, 0) : 0;
  // Для шага «Регламент» — значения и функции, которые не меняются при вводе в название или ситуацию,
  // иначе шаг со всеми пунктами перерисовывался бы на каждую букву (план 0.6, этап 4).
  const diff = useMemo(() => (plan ? planDiff(plan, questions, f.questions, unanswered) : null), [plan, questions, f.questions, unanswered]);
  const rebuild = useCallback(() => set('plan', planFromBase(approach, selected, questions, f.questions, unanswered)), [set, approach, selected, questions, f.questions, unanswered]);
  // Контекст для ИИ нужен только по нажатию кнопки, поэтому берётся из последнего состояния разбора.
  const latest = useRef(null);
  useEffect(() => {
    latest.current = { f, approach, selected, questions, intakeQs, contextRu: base.contextRu };
  });
  const aiContextNow = useCallback(() => {
    const { f: cur, ...rest } = latest.current;
    return aiContext(cur, rest);
  }, []);

  // Пока идёт запись или открыт вопрос о ней, повторное «Сохранить» не начинается: у нового разбора ещё нет
  // имени файла, и вторая запись создала бы второй файл (аудит 0.6, № 4).
  const saving = useRef(false);
  const saveNow = useCallback(async () => {
    if (!f.situation.trim()) {
      addToast({ title: 'Нечего сохранять', description: 'Опишите ситуацию на первом шаге.', color: 'warning' });
      return;
    }
    const name = f.file || `${localDay()}-${slug(f.title)}.md`;
    const stamp = { savedSig: sigOf(f), savedAt: new Date().toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' }) };
    // В файл состояние пишется уже с отпечатком: при «Продолжить» разбор откроется как сохранённый.
    const md = toMarkdown({ ...f, ...stamp, file: f.file || name }, { selected, questions, approach, intakeQs });
    // В файле другая версия этого разбора: её записала программа, например на другом компьютере.
    let opts;
    if (f.file) {
      const now = await window.dt.readAnalysis(f.file);
      if (now.ok && isOtherVersion(now.text, f)) {
        const yes = await ask({
          title: 'В библиотеке другая версия разбора',
          text: 'Пока вы работали с этим черновиком, файл разбора обновился: его сохранили на другом компьютере или вернули из GitHub. Сохранить вашу версию? Версия из библиотеки останется рядом копией — ничего не пропадёт.',
          action: 'Сохранить мою, копию оставить',
        });
        if (!yes) {
          addToast({ title: 'Разбор не сохранён', description: 'В библиотеке осталась версия из файла, ваши правки — в черновике.', color: 'default' });
          return;
        }
        opts = { force: true, keepCopy: true };
      }
    }
    let r = await window.dt.saveAnalysis(name, md, !!f.file, opts);
    // Файл с прошлого сохранения правили вне программы: без вопроса он не перезаписывается (ADR-2).
    if (!r.ok && r.conflict) {
      const yes = await ask({
        title: 'Файл правили вне программы',
        text: `С последнего сохранения в файле ${editSummary(r)}. Сохранить разбор из программы? Файл с ручными правками останется рядом копией — ничего не пропадёт.`,
        action: 'Сохранить, копию оставить',
      });
      if (!yes) {
        addToast({ title: 'Разбор не сохранён', description: 'Файл с ручными правками остался как был.', color: 'default' });
        return;
      }
      r = await window.dt.saveAnalysis(name, md, true, { force: true });
    }
    if (r.ok) {
      // Новый разбор получил файл: его черновик теперь под ключом файла, место нового освобождается.
      if (!f.file) removeDraft(NEW);
      // Если за время записи разбор успели поправить, отпечаток не совпадёт и статус останется «не сохранено».
      // flushSync: следующее «Сохранить» должно уже видеть имя файла.
      flushSync(() => dispatch({ type: 'saved', file: r.name, ...stamp }));
      reload(); // чтобы разбор сразу появился в «Моих разборах»
    }
    addToast({
      title: r.ok ? 'Разбор сохранён' : 'Не удалось сохранить',
      description: r.ok ? `analyses/${r.name}${r.copy ? ` · прежний файл: analyses/${r.copy}` : ''}` : r.error,
      color: r.ok ? 'success' : 'danger',
      ...(r.copy ? { timeout: 12000 } : {}),
    });
  }, [f, selected, questions, approach, intakeQs, reload, ask]);
  const save = useCallback(async () => {
    if (saving.current) return;
    saving.current = true;
    try {
      await saveNow();
    } finally {
      saving.current = false;
    }
  }, [saveNow]);

  useEffect(() => {
    const onKey = (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        save();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [save]);

  // Признак несохранённых изменений сравнивает подпись всего разбора; на экране он может отстать на одну клавишу.
  // Решения о потере данных (новый разбор) проверяют isDirty(f) по текущему состоянию.
  const dirty = useMemo(() => isDirty(deferredF), [deferredF]);

  const stepDone = {
    situation: !!f.situation.trim(),
    problems: selected.length > 0,
    recs: !!approach,
    plan: planTotal > 0 && planDone === planTotal,
  };
  const stepEnabled = { situation: true, problems: !!f.situation.trim(), recs: selected.length > 0, plan: !!approach };
  const idx = STEPS.findIndex((s) => s.key === tab);
  const next = STEPS[idx + 1];

  return (
    <div className="h-full flex flex-col min-h-0">
      {/* Шапка разбора */}
      <div className="px-8 pt-6 pb-3 flex flex-wrap items-start justify-between gap-x-6 gap-y-2">
        <div className="min-w-0 flex-1 basis-80">
          <input
            aria-label="Название разбора"
            placeholder="Название разбора — коротко о ситуации, без названия компании"
            value={f.title}
            onChange={(e) => set('title', e.target.value)}
            className="w-full bg-transparent outline-none text-xl font-semibold tracking-tight placeholder:text-default-300 rounded-medium -mx-2 px-2 py-0.5 hover:bg-default-100 focus:bg-default-100 transition-colors"
          />
          <div className="text-xs text-default-500 mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 min-w-0">
            {!draftOk && (
              <Tooltip content="На этом компьютере кончилось место для черновиков. Нажмите «Сохранить», чтобы не потерять работу, и удалите ненужные черновики в «Моих разборах»." delay={300} className="max-w-xs">
                <span role="alert" className="text-danger font-medium whitespace-nowrap">
                  Черновик не записывается — сохраните разбор
                </span>
              </Tooltip>
            )}
            {dirty ? (
              <Tooltip content="Черновик хранится на этом компьютере и не пропадёт при закрытии. В библиотеку и в GitHub он попадёт после «Сохранить»." delay={300} className="max-w-xs">
                <span className="flex items-center gap-1.5 text-warning-600 font-medium whitespace-nowrap">
                  <span className="size-1.5 rounded-full bg-warning" />
                  {f.file ? 'Есть несохранённые изменения' : 'В библиотеку ещё не сохранён'}
                </span>
              </Tooltip>
            ) : (
              <span className="flex items-center gap-1.5 whitespace-nowrap">
                {f.file && <Check size={12} className="text-success" />}
                {f.file ? `Сохранён в библиотеке${f.savedAt ? ' в ' + f.savedAt : ''}` : 'Новый разбор'}
              </span>
            )}
            {f.file && (
              <>
                <span className="text-default-300">·</span>
                <code className="text-[11px] truncate min-w-0" title={f.file}>
                  {f.file}
                </code>
              </>
            )}
          </div>
        </div>
        <div className="flex items-center gap-2 shrink-0 ml-auto">
          <Tooltip content="Тестовые разборы отмечены в списке и не превращаются в кейсы" delay={300} className="max-w-xs">
            <div>
              <Switch size="sm" isSelected={f.real === false} onValueChange={(v) => set('real', !v)} thumbIcon={<FlaskConical size={10} />}>
                <span className="text-xs text-default-600">Тестовый</span>
              </Switch>
            </div>
          </Tooltip>
          <Button
            size="sm"
            variant="light"
            startContent={<Plus size={15} />}
            onPress={async () => {
              // Черновик сохранённого разбора остаётся под своим ключом. Пропасть может только
              // несохранённый новый разбор: место для нового одно.
              const pending = keyOf(f) === NEW ? f : readDraft(NEW);
              if (
                isDirty(pending) &&
                !(await ask({
                  title: 'Начать новый разбор?',
                  text:
                    keyOf(f) === NEW
                      ? 'В текущем разборе есть изменения, которых нет в библиотеке. Они пропадут.'
                      : `Несохранённый новый разбор «${pending.title || 'без названия'}» будет заменён пустым. Его в библиотеке нет.`,
                  action: 'Начать новый',
                  danger: true,
                }))
              )
                return;
              if (keyOf(f) !== NEW && isDirty(f))
                addToast({ title: 'Черновик разбора сохранён', description: 'Несохранённые правки остались в черновике — он в «Моих разборах».', color: 'default' });
              dispatch({ type: 'reset', state: makeDraft({}) });
              setTab('situation');
            }}
          >
            Новый
          </Button>
          <Tooltip content="Скопировать разбор в буфер как markdown" delay={300}>
            <Button
              size="sm"
              variant="flat"
              isIconOnly
              aria-label="Скопировать разбор"
              onPress={async () => {
                await navigator.clipboard.writeText(toMarkdown(f, { selected, questions, approach, intakeQs }, { forClient: true }));
                addToast({ title: 'Разбор скопирован', color: 'success' });
              }}
            >
              <Copy size={15} />
            </Button>
          </Tooltip>
          <Tooltip content={dirty ? 'Сохранить в библиотеку · Ctrl+S' : 'Всё сохранено · Ctrl+S'} delay={300}>
            <Button size="sm" color="primary" variant={dirty ? 'solid' : 'flat'} startContent={<Save size={15} />} onPress={save}>
              {dirty ? 'Сохранить' : 'Сохранено'}
            </Button>
          </Tooltip>
          <Tooltip content={summary ? 'Скрыть сводку' : 'Показать сводку разбора'} delay={300}>
            <Button size="sm" variant="light" isIconOnly aria-label={summary ? 'Скрыть сводку' : 'Показать сводку'} onPress={toggleSummary}>
              {summary ? <PanelRightClose size={16} /> : <PanelRightOpen size={16} />}
            </Button>
          </Tooltip>
        </div>
      </div>

      {/* Шаги */}
      <ol className="px-8 pb-4 flex items-center gap-1 xl:gap-2" aria-label="Шаги разбора">
        {STEPS.map((s, i) => {
          const active = s.key === tab;
          const done = stepDone[s.key];
          const enabled = stepEnabled[s.key];
          return (
            <li key={s.key} className="flex items-center gap-1 xl:gap-2 flex-1 min-w-0">
              <button
                onClick={() => enabled && setTab(s.key)}
                disabled={!enabled}
                aria-current={active ? 'step' : undefined}
                title={s.label}
                className={`flex items-center gap-2 xl:gap-2.5 h-10 px-2 xl:px-3 rounded-medium w-full text-left transition-colors ${
                  active ? 'bg-primary-50' : 'hover:bg-default-100'
                } ${!enabled ? 'opacity-40 cursor-not-allowed' : ''}`}
              >
                <span
                  className={`size-6 rounded-full grid place-items-center text-[11px] font-semibold shrink-0 ${
                    done ? 'bg-success text-white' : active ? 'bg-primary text-primary-foreground' : 'bg-default-200 text-default-600'
                  }`}
                >
                  {done ? <Check size={13} strokeWidth={3} /> : i + 1}
                </span>
                <span className={`text-[12px] xl:text-[13px] leading-tight line-clamp-2 ${active ? 'font-medium' : 'text-default-600'}`}>{s.label}</span>
              </button>
              {i < STEPS.length - 1 && <span className="h-px w-4 bg-default-200 shrink-0 hidden xl:block" />}
            </li>
          );
        })}
      </ol>

      <div className={`flex-1 min-h-0 grid ${summary ? 'grid-cols-[minmax(0,1fr)_260px] xl:grid-cols-[minmax(0,1fr)_300px]' : 'grid-cols-[minmax(0,1fr)]'} border-t border-default-200/70`}>
        <div className="overflow-auto min-h-0">
          <div className="max-w-[860px] mx-auto px-5 xl:px-8 py-6 space-y-4">
            {tab === 'situation' && <StepSituation f={f} set={set} toggle={toggle} taxonomy={taxonomy} intakeQs={intakeQs} required={required} unanswered={unanswered} />}
            {tab === 'problems' && <StepProblems f={f} toggle={toggle} set={set} ranked={rankedView} questions={questions} query={query} />}
            {tab === 'recs' && <StepRecs f={f} set={set} recs={recs} byId={byId} citeIndex={citeIndex} onChosen={() => setTab('plan')} />}
            {tab === 'plan' && approach && plan && (
              <StepPlan
                problems={f.problems}
                goals={f.goals}
                set={set}
                updatePlan={updatePlan}
                approach={approach}
                plan={plan}
                total={planTotal}
                done={planDone}
                rebuild={rebuild}
                diff={diff}
                aiContext={aiContextNow}
              />
            )}

            <div className="flex justify-between pt-2 pb-8">
              <Button variant="light" startContent={<ArrowLeft size={15} />} isDisabled={idx === 0} onPress={() => setTab(STEPS[idx - 1].key)}>
                Назад
              </Button>
              {next && (
                <Button color="primary" endContent={<ArrowRight size={15} />} isDisabled={!stepEnabled[next.key]} onPress={() => setTab(next.key)}>
                  {next.label}
                </Button>
              )}
            </div>
          </div>
        </div>
        {summary && <Summary f={f} set={set} toggle={toggle} taxonomy={taxonomy} selected={selected} approach={approach} planTotal={planTotal} planDone={planDone} unanswered={unanswered} setTab={setTab} />}
      </div>
    </div>
  );
}

/* ---------- Шаг 1 ---------- */
