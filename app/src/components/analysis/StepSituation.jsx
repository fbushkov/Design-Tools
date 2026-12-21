import { memo } from 'react';
import { Chip, Select, SelectItem, Textarea, Accordion, AccordionItem, Tooltip } from '@heroui/react';
import { Check, Sparkles, PenLine, Building2, Gauge, HelpCircle } from 'lucide-react';
import { Panel, Segmented, Help, FieldLabel } from '../ui.jsx';
import { isExtraQuestion } from '../../lib/analysis/derive.js';
import { TYPE_LABEL, TYPE_INFO, TYPE_HELP, typeName, AXIS_HELP } from './labels.js';

// Шаг «Ситуация» — пять независимых панелей. Каждая получает только свои поля разбора и перерисовывается,
// только когда меняются они: ввод в «Что происходит» не перерисовывает вопросы уточнения и наоборот
// (план 0.6, этап 4). set и toggle не меняются между перерисовками (AnalysisScreen).
export function StepSituation({ f, set, toggle, taxonomy, intakeQs, required, unanswered }) {
  return (
    <>
      <SituationPanel situation={f.situation} mode={f.mode} set={set} />
      <BusinessPanel scale={f.scale} model={f.model} offer={f.offer} market={f.market} taxonomy={taxonomy} set={set} />
      <MaturityPanel maturity={f.maturity} trajectory={f.trajectory} taxonomy={taxonomy} set={set} />
      <IntakePanel intake={f.intake} mode={f.mode} intakeQs={intakeQs} required={required} unanswered={unanswered} set={set} />
      <CategoriesPanel categories={f.categories} taxonomy={taxonomy} toggle={toggle} />
    </>
  );
}

const SituationPanel = memo(function SituationPanel({ situation, mode, set }) {
  return (
    <Panel title="Что происходит" subtitle="Словами заказчика: что болит, что уже пробовали, что считают причиной." icon={PenLine}>
      <Textarea
        aria-label="Ситуация"
        placeholder="Например: сеть сервисных центров, ввели KPI по скорости ответа и премии за план. Цифры зелёные, клиенты жалуются…"
        minRows={7}
        value={situation}
        onValueChange={(v) => set('situation', v)}
        variant="bordered"
      />
      <div className="flex items-center justify-between mt-3">
        <span className="flex items-center gap-1.5 text-[13px] font-medium">
          Режим разбора
          <Help label="Что такое режим разбора">
            <p><b>Быстрый</b> — подготовка к первой встрече: достаточно ответов на вопросы 1–4 в «Уточнении».</p>
            <p><b>Полный</b> — диагностика: нужны ответы или «не знаю» по всем восьми вопросам.</p>
          </Help>
        </span>
        <Segmented
          ariaLabel="Режим"
          allowEmpty={false}
          value={mode}
          onChange={(v) => set('mode', v)}
          options={[
            { value: 'quick', label: 'Быстрый', hint: 'Подготовка к первой встрече. Достаточно ответов на вопросы 1–4.' },
            { value: 'full', label: 'Полный', hint: 'Диагностика. Нужны ответы или «не знаю» по всем восьми вопросам.' },
          ]}
        />
      </div>
    </Panel>
  );
});

const BusinessPanel = memo(function BusinessPanel({ scale, model, offer, market, taxonomy, set }) {
  const biz = { scale, model, offer, market };
  return (
    <Panel title="Бизнес" subtitle="Тип бизнеса из словаря: от него зависит, какие подходы уместны." icon={Building2}>
      <div className="grid grid-cols-2 gap-x-4 gap-y-4">
        {['scale', 'model', 'offer', 'market'].map((k) => {
          const multi = k === 'model';
          return (
            <div key={k}>
              <FieldLabel help={TYPE_HELP[k]} note={multi ? 'можно несколько' : undefined}>
                {TYPE_LABEL[k]}
              </FieldLabel>
              <Select
                aria-label={TYPE_LABEL[k]}
                size="md"
                variant="bordered"
                placeholder="Не выбрано"
                selectionMode={multi ? 'multiple' : 'single'}
                selectedKeys={multi ? biz.model : biz[k] ? [biz[k]] : []}
                onSelectionChange={(s) => set(k, multi ? [...s] : [...s][0] || '')}
                renderValue={(items) => items.map((i) => typeName(i.key).split(' — ')[0]).join(', ')}
                listboxProps={{ itemClasses: { base: 'py-2' } }}
                scrollShadowProps={{ isEnabled: false }}
                classNames={{ listboxWrapper: 'max-h-[420px]' }}
              >
                {taxonomy[k].map((o) => (
                  <SelectItem key={o.id} textValue={typeName(o.id)} description={TYPE_INFO[o.id]?.[1]} classNames={{ description: 'whitespace-normal text-default-500 leading-snug', title: 'font-medium' }}>
                    {typeName(o.id)}
                  </SelectItem>
                ))}
              </Select>
            </div>
          );
        })}
      </div>
    </Panel>
  );
});

const MaturityPanel = memo(function MaturityPanel({ maturity, trajectory, taxonomy, set }) {
  return (
    <Panel title="Зрелость" subtitle="По каждой оси выберите уровень. Уровень выше не значит лучше: у каждого свой кризис." icon={Gauge}>
      <div className="divide-y divide-default-100">
        {taxonomy.axes.map((ax) => {
          const v = maturity[ax.id];
          const g = ax.id === 'management' && v ? taxonomy.greiner[v - 1] : null;
          return (
            <div key={ax.id} className="py-3 first:pt-0 grid grid-cols-[180px_1fr] gap-4 items-start">
              <div className="flex items-center gap-1.5 pt-1">
                <div className="text-[13px] font-medium first-letter:uppercase">{ax.title}</div>
                {AXIS_HELP[ax.id] && <Help label={`Что такое «${ax.title}»`}>{AXIS_HELP[ax.id]}</Help>}
              </div>
              <div className="space-y-1.5">
                <Segmented
                  ariaLabel={ax.title}
                  value={v || ''}
                  onChange={(x) => set('maturity', { ...maturity, [ax.id]: Number(x) || undefined })}
                  options={ax.levels.map((l, i) => ({ value: i + 1, label: String(i + 1), hint: l }))}
                />
                <div className="text-xs text-default-500 min-h-4">
                  {v ? ax.levels[v - 1] : 'не оценено'}
                  {g && <span className="text-default-400"> · назревает кризис {g.crisis.split(':')[0].toLowerCase()}</span>}
                </div>
              </div>
            </div>
          );
        })}
        <div className="py-3 grid grid-cols-[180px_1fr] gap-4 items-start">
          <div className="flex items-center gap-1.5 pt-1">
            <div className="text-[13px] font-medium">Траектория</div>
            <Help label="Что такое траектория">
              <p>Компания растёт или стареет — по Адизесу. От этого зависит, что менять: в растущей — стиль и роли руководителя, в стареющей — систему полномочий, информации и вознаграждения.</p>
              <p>Признаки старения: растёт доля административных расходов, падает доля выручки от новинок, вопросы «как и кто» вытесняют «зачем и что».</p>
            </Help>
          </div>
          <div className="space-y-1.5">
            <Segmented
              ariaLabel="Траектория"
              value={trajectory}
              onChange={(v) => set('trajectory', v)}
              options={[
                { value: 'growing', label: 'Растёт', hint: 'Предпринимательский дух жив: новинки дают выручку, решения быстрые.' },
                {
                  value: 'aging',
                  label: 'Стареет',
                  hint: 'Растёт доля административных расходов, падает доля выручки от новинок, «как и кто» вытесняют «зачем и что».',
                },
              ]}
            />
            <div className="text-xs text-default-500">
              {trajectory === 'aging'
                ? 'В стареющей компании меняют систему полномочий, информации и вознаграждения, а не лидера.'
                : trajectory === 'growing'
                  ? 'В растущей компании меняют стиль и роли руководителя.'
                  : 'не ясно'}
            </div>
          </div>
        </div>
      </div>
    </Panel>
  );
});

const IntakePanel = memo(function IntakePanel({ intake, mode, intakeQs, required, unanswered, set }) {
  return (
    <Panel
      title="Уточнение"
      subtitle="Ответ «не знаю» допустим — такой вопрос уйдёт в регламент как вопрос заказчику."
      icon={HelpCircle}
      actions={
        <Chip size="sm" variant="flat" color={unanswered.length ? 'warning' : 'success'}>
          {required.length - unanswered.length} из {required.length}
        </Chip>
      }
    >
      <Accordion selectionMode="multiple" isCompact variant="light" className="px-0" itemClasses={{ title: 'text-[13px]', trigger: 'py-2' }}>
        {intakeQs.map((x) => {
          const off = mode === 'quick' && isExtraQuestion(x.n);
          const ok = !!(intake[x.n] || '').trim();
          return (
            <AccordionItem
              key={x.n}
              aria-label={x.q}
              title={x.q}
              subtitle={<span className="text-[11px]">{off ? 'нужен в полном режиме' : x.why.replace(/`/g, '')}</span>}
              startContent={
                <span className={`size-5 rounded-full grid place-items-center text-[10px] font-semibold ${ok ? 'bg-success text-white' : 'bg-default-100 text-default-500'}`}>
                  {ok ? <Check size={11} strokeWidth={3} /> : x.n}
                </span>
              }
              className={off ? 'opacity-50' : ''}
            >
              <Textarea
                aria-label={x.q}
                minRows={2}
                variant="bordered"
                placeholder="Ответ или «не знаю»"
                value={intake[x.n] || ''}
                onValueChange={(v) => set('intake', { ...intake, [x.n]: v })}
              />
            </AccordionItem>
          );
        })}
      </Accordion>
    </Panel>
  );
});

const CategoriesPanel = memo(function CategoriesPanel({ categories, taxonomy, toggle }) {
  return (
    <Panel title="Категории, если уже понятны" subtitle="Необязательно: поднимет похожие проблемы в подборе." icon={Sparkles}>
      <div className="flex flex-wrap gap-1.5">
        {taxonomy.categories.map((c) => {
          const on = categories.includes(c.id);
          return (
            <Tooltip key={c.id} content={c.symptoms} delay={400} className="max-w-xs">
              <Chip
                size="sm"
                className="cursor-pointer h-7"
                variant={on ? 'solid' : 'bordered'}
                color={on ? 'primary' : 'default'}
                onClick={() => toggle('categories', c.id)}
              >
                {c.title}
              </Chip>
            </Tooltip>
          );
        })}
      </div>
    </Panel>
  );
});


/* ---------- Шаг 2 ---------- */
