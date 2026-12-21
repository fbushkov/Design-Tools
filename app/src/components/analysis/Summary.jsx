import { memo } from 'react';
import { Chip, Progress } from '@heroui/react';
import { TrendingUp, TrendingDown, X } from 'lucide-react';
import { useApp } from '../../state.jsx';
import { KindIcon } from '../ui.jsx';
import { typeName } from './labels.js';

// Сводка читает из разбора только эти поля. Если сводке понадобится ещё одно поле, его нужно добавить сюда,
// иначе она не обновится при его изменении (план 0.6, этап 4: при вводе названия сводка не перерисовывается).
const SUMMARY_FIELDS = ['situation', 'trajectory', 'maturity', 'questions', 'scale', 'model', 'offer', 'market'];
const SUMMARY_PROPS = ['set', 'toggle', 'taxonomy', 'selected', 'approach', 'planTotal', 'planDone', 'unanswered', 'setTab'];
const sameSummary = (a, b) => SUMMARY_FIELDS.every((k) => a.f[k] === b.f[k]) && SUMMARY_PROPS.every((k) => a[k] === b[k]);

export const Summary = memo(function Summary({ f, set, toggle, taxonomy, selected, approach, planTotal, planDone, unanswered, setTab }) {
  const { openCard } = useApp();
  const ctx = ['scale', 'model', 'offer', 'market'].flatMap((k) => [].concat(f[k] || []));
  return (
    <aside className="border-l border-default-200/70 overflow-auto min-h-0 bg-content1/50">
      <div className="p-5 space-y-5 text-[13px]">
        <div>
          <div className="text-[11px] font-medium uppercase tracking-wider text-default-400 mb-2">Сводка разбора</div>
          <div className="text-default-600 line-clamp-4">{f.situation || <span className="text-default-400">Ситуация не описана</span>}</div>
        </div>
        <div>
          <div className="text-xs text-default-500 mb-1.5">Бизнес</div>
          <div className="flex flex-wrap gap-1">
            {ctx.length ? (
              ctx.map((id) => (
                <Chip key={id} size="sm" variant="flat" className="h-6">
                  {typeName(id).split(' — ')[0]}
                </Chip>
              ))
            ) : (
              <span className="text-default-400 text-xs">не задан</span>
            )}
          </div>
        </div>
        <div>
          <div className="text-xs text-default-500 mb-1.5 flex items-center gap-1.5">
            Зрелость
            {f.trajectory === 'aging' && (
              <span className="text-warning-600 flex items-center gap-0.5">
                <TrendingDown size={12} /> стареет
              </span>
            )}
            {f.trajectory === 'growing' && (
              <span className="text-success-600 flex items-center gap-0.5">
                <TrendingUp size={12} /> растёт
              </span>
            )}
          </div>
          <div className="space-y-1">
            {taxonomy.axes.map((ax) => (
              <div key={ax.id} className="grid grid-cols-[1fr_auto] items-center gap-2">
                <span className="text-xs text-default-600 truncate">{ax.title}</span>
                <span className="flex gap-0.5">
                  {[1, 2, 3, 4].map((l) => (
                    <span key={l} className={`h-1.5 w-4 rounded-full ${f.maturity[ax.id] >= l ? 'bg-primary' : 'bg-default-200'}`} />
                  ))}
                </span>
              </div>
            ))}
          </div>
        </div>
        <div>
          <div className="text-xs text-default-500 mb-1.5">Проблемы</div>
          {selected.length ? (
            <ul className="space-y-1">
              {selected.map((p) => (
                <li key={p.id} className="flex items-start gap-1.5 group">
                  <KindIcon kind="problem" size={13} className="mt-0.5" />
                  <button className="text-left flex-1 hover:text-primary leading-snug" onClick={() => openCard(p.id)}>
                    {p.data.title.split(' — ')[0]}
                  </button>
                  <button aria-label="Убрать" className="opacity-0 group-hover:opacity-100 text-default-400" onClick={() => toggle('problems', p.id)}>
                    <X size={13} />
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <button className="text-xs text-primary" onClick={() => f.situation.trim() && setTab('problems')}>
              Подобрать проблемы →
            </button>
          )}
          {f.questions.length > 0 && <div className="text-xs text-default-500 mt-1.5">Вопросов отмечено: {f.questions.length}</div>}
        </div>
        <div>
          <div className="text-xs text-default-500 mb-1.5">Выбранный путь</div>
          {approach ? (
            <div className="space-y-2">
              <button className="flex items-start gap-1.5 text-left hover:text-primary leading-snug" onClick={() => openCard(approach.id)}>
                <KindIcon kind="approach" size={13} className="mt-0.5" />
                {approach.data.title.split(' — ')[0]}
              </button>
              <div className="flex items-center gap-2">
                <Progress aria-label="Регламент" size="sm" value={planTotal ? (planDone / planTotal) * 100 : 0} className="flex-1" />
                <span className="text-[11px] text-default-400 tabular">
                  {planDone}/{planTotal}
                </span>
              </div>
            </div>
          ) : (
            <span className="text-default-400 text-xs">не выбран</span>
          )}
        </div>
        {unanswered.length > 0 && (
          <div className="rounded-medium bg-warning-50 text-warning-700 text-xs p-3">
            Без ответа {unanswered.length} {unanswered.length === 1 ? 'вопрос' : 'вопроса'} уточнения — они попадут в регламент как вопросы заказчику.
          </div>
        )}
      </div>
    </aside>
  );
}, sameSummary);

/* ---------- Экспорт ---------- */

// Состояние разбора прячется в комментарий в конце файла, чтобы разбор можно было продолжить.
