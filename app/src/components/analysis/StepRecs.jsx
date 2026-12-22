import { Button, Chip, Accordion, AccordionItem } from '@heroui/react';
import { Check, AlertTriangle, Lightbulb, ShieldAlert } from 'lucide-react';
import { useApp } from '../../state.jsx';
import Markdown from '../Markdown.jsx';
import { KindIcon, EmptyState } from '../ui.jsx';
import { sections, firstParagraph, citesIn } from '../../lib/base.js';

export function RecCard({ r, f, set, byId, citeIndex, onChosen, lead }) {
  const { approach: a, refs, fit, stage, itOnly } = r;
  const s = sections(a.body);
  const pro = (a.data.sources || []).map((id) => byId.get(id)?.data.cite).filter(Boolean);
  // «Спорят и уточняют»: источники из «Где ломается» и из списка смежных и спорных (с 22.12.2026 сравнения авторов живут там).
  const contra = [...new Set([...citesIn(s['Где ломается'], citeIndex), ...citesIn(s['Смежные и спорные источники'], citeIndex)])]
    .map((id) => byId.get(id)?.data.cite)
    .filter(Boolean);
  const chosen = f.approach === a.id;
  const { openCard } = useApp();
  return (
    <div className={`rounded-large border bg-content1 transition-all ${chosen ? 'border-primary ring-2 ring-primary-100' : 'border-default-200/70'}`}>
      <div className="p-4 pb-2 flex items-start gap-3">
        <KindIcon kind="approach" size={17} className="mt-0.5" />
        <div className="min-w-0 flex-1">
          <button className="font-medium text-[14px] leading-snug text-left hover:text-primary" onClick={() => openCard(a.id)}>
            {a.data.title}
          </button>
          <div className="flex flex-wrap items-center gap-1.5 mt-1.5">
            {stage === 'fit' && (
              <Chip size="sm" color="success" variant="flat" className="h-5 text-[11px]">
                органично на вашей стадии
              </Chip>
            )}
            {stage === 'harm' && (
              <Chip size="sm" color="danger" variant="flat" startContent={<AlertTriangle size={11} />} className="h-5 text-[11px]">
                вредно на стадии {f.maturity.management}
              </Chip>
            )}
            {itOnly && f.offer !== 'it-product' && (
              <Chip size="sm" variant="flat" className="h-5 text-[11px]">
                для ИТ-разработки
              </Chip>
            )}
            {!fit.ok && (
              <Chip size="sm" color="warning" variant="flat" className="h-5 text-[11px]">
                рано: {fit.gaps.join(', ')}
              </Chip>
            )}
            <span className="text-[11px] text-default-400">
              {refs ? `рекомендуют ${refs} из выбранных проблем` : 'подходит по категории'}
            </span>
          </div>
        </div>
        <Button
          size="sm"
          color={chosen ? 'success' : 'primary'}
          variant={chosen || !lead ? 'flat' : 'solid'}
          startContent={chosen ? <Check size={14} /> : null}
          onPress={() => {
            set('approach', a.id);
            onChosen();
          }}
        >
          {chosen ? 'Выбрано' : 'Выбрать'}
        </Button>
      </div>
      <div className="px-4 pl-11 pb-3">
        <Markdown text={firstParagraph(s['Суть'], 420)} card={a} compact className="text-default-600" />
        <div className="grid grid-cols-2 gap-3 mt-3 text-xs">
          <div>
            <div className="text-default-400 mb-1">Опора</div>
            <div className="text-default-700" title={pro.length > 6 ? pro.join(', ') : undefined}>
              {pro.slice(0, 6).join(', ') || '—'}
              {pro.length > 6 && <span className="text-default-400"> и ещё {pro.length - 6}</span>}
            </div>
          </div>
          <div>
            <div className="text-default-400 mb-1">Спорят и уточняют</div>
            <div className="text-default-700">{contra.filter((c) => !pro.includes(c)).join(', ') || '—'}</div>
          </div>
        </div>
      </div>
      <Accordion isCompact variant="light" itemClasses={{ title: 'text-xs text-default-600', trigger: 'py-2 px-4' }} className="px-0 border-t border-default-100">
        <AccordionItem key="more" aria-label="Подробнее" title="Подробнее: когда работает, на каких стадиях, где ломается, кто ещё об этом">
          <div className="px-4 pb-3 space-y-3">
            {[
              ['Когда работает', s['Когда работает']],
              ['На каких стадиях', s['На каких стадиях']],
              ['Где ломается', s['Где ломается']],
              ['Смежные и спорные источники', s['Смежные и спорные источники']],
            ]
              .filter(([, t]) => t)
              .map(([h, t]) => (
                <div key={h}>
                  <div className="text-[11px] font-medium uppercase tracking-wider text-default-400 mb-1">{h}</div>
                  <Markdown text={t} card={a} compact />
                </div>
              ))}
          </div>
        </AccordionItem>
      </Accordion>
    </div>
  );
}

export function StepRecs({ f, set, recs, byId, citeIndex, onChosen }) {
  const good = recs.filter((r) => r.stage !== 'harm').slice(0, 8);
  const bad = recs.filter((r) => r.stage === 'harm');
  return (
    <>
      <div>
        <h2 className="text-base font-semibold">Рекомендации</h2>
        <p className="text-sm text-default-500 mt-0.5">
          Подходы из выбранных проблем. Выше те, на которые ссылается больше проблем и которые подходят вашей стадии. Решение за вами: у каждого видно, кто за и
          кто спорит.
        </p>
        {!f.maturity.management && (
          <p className="text-xs text-warning-600 mt-2 flex items-center gap-1.5">
            <AlertTriangle size={13} /> Уровень управления не задан — пометки «органично» и «вредно» не работают. Задайте его на шаге 1.
          </p>
        )}
      </div>
      {good.map((r, i) => (
        <RecCard key={r.approach.id} r={r} f={f} set={set} byId={byId} citeIndex={citeIndex} onChosen={onChosen} lead={!f.approach && i === 0} />
      ))}
      {bad.length > 0 && (
        <>
          <div className="pt-4 flex items-center gap-2 text-sm font-medium text-danger">
            <ShieldAlert size={16} /> Не рекомендуется на вашей стадии
          </div>
          <div className="space-y-3 opacity-80">
            {bad.map((r) => (
              <RecCard key={r.approach.id} r={r} f={f} set={set} byId={byId} citeIndex={citeIndex} onChosen={onChosen} />
            ))}
          </div>
        </>
      )}
      {!recs.length && <EmptyState icon={Lightbulb} title="Нет рекомендаций" text="Отметьте проблемы на шаге 2." />}
    </>
  );
}

/* ---------- Шаг 4 ---------- */

/* ---------- Шаг 4: регламент ---------- */
