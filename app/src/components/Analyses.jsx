import { useEffect, useMemo, useState } from 'react';
import { Button, Chip, ScrollShadow, Textarea, addToast, Modal, ModalContent, ModalHeader, ModalBody, ModalFooter, Tooltip } from '@heroui/react';
import { FileText, UploadCloud, FolderOpen, Play, Trash2, FlaskConical, BadgeCheck, Save } from 'lucide-react';
import Markdown from './Markdown.jsx';
import { useApp } from '../state.jsx';
import { EmptyState, Segmented, Panel } from './ui.jsx';
import { draftFor, putDraft, openDraft, dirtyDrafts, pruneDrafts, NEW } from '../lib/analysis/drafts.js';
import { makeDraft } from '../lib/analysis/model.js';
import { sigOf, isDirty } from '../lib/analysis/sig.js';
import { readState, stripState } from '../lib/analysis/serialize.js';
import { marksFromFile } from '../lib/analysis/marks.js';
import { isOtherVersion } from '../lib/analysis/version.js';
import { editSummary, isEditedOutside } from '../lib/analysis/textcheck.js';

const fmtDate = (d) => {
  const t = d instanceof Date ? d : new Date(String(d || ''));
  return isNaN(t) ? '' : t.toLocaleDateString('ru-RU', { day: 'numeric', month: 'short', year: 'numeric' }).replace(' г.', '');
};
const cap = (s) => String(s).charAt(0).toUpperCase() + String(s).slice(1);
const titleOf = (a) => (a.body.match(/^# (.+)$/m) || [])[1] || a.file.replace(/\.md$/, '');

// Сохранённые разборы из приватной библиотеки (analyses/): просмотр, продолжение, итог, удаление.
export default function Analyses() {
  const { base, byId, taxonomy, setView, reload, ask: askUser } = useApp();
  const [filter, setFilter] = useState('all');
  const list = useMemo(
    () => base.analyses.filter((a) => filter === 'all' || (filter === 'test' ? a.data.real === false : a.data.real !== false)),
    [base.analyses, filter]
  );
  const [sel, setSel] = useState(list[0]?.file || null);
  const cur = base.analyses.find((a) => a.file === sel) || list[0];
  const [outcome, setOutcome] = useState('');
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [ask, setAsk] = useState(null); // { kind: 'push', drafts }
  useEffect(() => setOutcome(cur?.data.outcome || ''), [cur?.file]);
  // Черновики разборов (план 0.6, этап 5; Ц7): несохранённая работа по каждому разбору лежит отдельно.
  // Уборка ненужных — при входе в список; список черновиков перечитывается при каждом обновлении базы.
  const [draftsTick, setDraftsTick] = useState(0);
  useEffect(() => pruneDrafts(), []);
  const drafts = useMemo(() => dirtyDrafts(), [base.analyses, draftsTick]); // eslint-disable-line react-hooks/exhaustive-deps
  const files = useMemo(() => new Set(base.analyses.map((a) => a.file)), [base.analyses]);
  const hasDraft = (file) => drafts.some((d) => d.f.file === file && d.key !== NEW);
  // Черновики без своего файла: новый разбор и разборы, файл которых удалили.
  const loose = drafts.filter((d) => d.key === NEW || !files.has(d.f.file));

  if (!base.library.ok)
    return (
      <EmptyState
        icon={FolderOpen}
        title="Библиотека не подключена"
        text="Разборы хранятся в приватной Design-tools-library. Подключите её в настройках."
        action={
          <Button color="primary" onPress={() => setView('settings')}>
            Настройки
          </Button>
        }
      />
    );

  const catTitle = (id) => taxonomy.categories.find((c) => c.id === id)?.title || id;
  const stateOf = (a) => readState(a.body);
  const meta = async (patch, msg) => {
    const r = await window.dt.analysisMeta(cur.file, patch);
    addToast({ title: r.ok ? msg : 'Не удалось сохранить', description: r.error, color: r.ok ? 'success' : 'danger' });
    if (r.ok) {
      // Этот же разбор может быть открыт в редакторе: его черновик получает ту же пометку и итог,
      // чтобы следующее сохранение из редактора не вернуло старые значения.
      const d = draftFor(cur.file);
      if (d) {
        const clean = !isDirty(d);
        const next = { ...d, ...patch };
        if (clean) next.savedSig = sigOf(next);
        putDraft(next);
      }
    }
    reload();
  };
  const draftTitle = (d) => d.title || 'без названия';
  const toEditor = (d) => {
    if (!openDraft(d)) {
      addToast({ title: 'Не удалось открыть разбор', description: 'На этом компьютере кончилось место для черновиков. Сохраните или удалите ненужные черновики и повторите.', color: 'danger', timeout: 12000 });
      return;
    }
    setView('analysis');
  };
  // Открыть разбор в редакторе. Несохранённая работа в редакторе не затирается без вопроса.
  const openInEditor = () => {
    const st = stateOf(cur);
    if (!st) return;
    const draft = makeDraft({ ...st, file: cur.file, outcome: cur.data.outcome || '', real: cur.data.real !== false, savedAt: '' });
    draft.savedSig = sigOf(draft);
    // Разбор до 0.6-beta.2: какие вопросы были отмечены, видно по тексту файла (ADR-6). Правленому руками тексту не верим.
    const marks = isEditedOutside(cur) ? {} : marksFromFile(cur.body, draft, byId);
    if (Object.keys(marks).length) draft.marks = marks;
    toEditor(draft);
  };
  const cont = async () => {
    // Файл правили вне программы: программа откроет свою сохранённую копию, правок в ней не будет (ADR-2).
    if (
      isEditedOutside(cur) &&
      !(await askUser({
        title: 'Файл правили вне программы',
        text: `В файле ${editSummary(cur.textCheck)}. Программа откроет разбор по своей сохранённой копии — этих правок в нём не будет. Когда вы сохраните разбор, программа спросит ещё раз и оставит файл с правками рядом копией.`,
        action: 'Открыть копию программы',
      }))
    )
      return;
    // У этого разбора есть черновик с несохранёнными правками — открывается он, а не файл.
    // Черновики других разборов не трогаются: открыть другой разбор больше ничего не стирает.
    const d = draftFor(cur.file);
    if (d && isDirty(d)) {
      addToast({ title: 'Открыт черновик этого разбора', description: isOtherVersion(cur.body, d)
          ? 'В нём есть изменения, которых нет в библиотеке. Файл разбора с тех пор обновился — при сохранении программа спросит, что делать.'
          : 'В нём есть изменения, которых ещё нет в библиотеке.', color: 'warning' });
      toEditor(d);
      return;
    }
    openInEditor();
  };
  const showFile = async () => {
    const r = await window.dt.showAnalysis(cur.file);
    if (!r.ok) addToast({ title: 'Не удалось показать файл', description: r.error, color: 'danger' });
  };
  const push = async () => {
    setAsk(null);
    setBusy(true);
    const r = await window.dt.pushAnalyses('Разборы из приложения');
    setBusy(false);
    addToast({
      title: r.status === 'pushed' ? 'Разборы отправлены в GitHub' : r.status === 'nothing' ? 'Отправлять нечего' : 'Не удалось отправить',
      description: r.message,
      color: r.ok ? 'success' : 'danger',
      timeout: r.ok ? 4000 : 12000,
    });
    if (r.ok) reload(); // при отправке могли подтянуться изменения из GitHub
  };
  // Итог хранится в шапке файла и показан в блоке выше; раздел «Итог» из текста старых файлов не дублируем.
  const body = cur ? stripState(cur.body).replace(/^# .+\n/m, '').replace(/\n## Итог\n[\s\S]*?(?=\n## |$)/, '\n') : '';
  const counts = { all: base.analyses.length, real: base.analyses.filter((a) => a.data.real !== false).length, test: base.analyses.filter((a) => a.data.real === false).length };

  return (
    <div className="h-full grid grid-cols-[270px_minmax(0,1fr)] xl:grid-cols-[340px_minmax(0,1fr)] min-h-0">
      <aside className="border-r border-default-200/70 flex flex-col min-h-0">
        <div className="px-5 pt-6 pb-3 space-y-3">
          <div>
            <h1 className="text-lg font-semibold tracking-tight">Мои разборы</h1>
            <p className="text-xs text-default-500 mt-0.5">Хранятся в приватной библиотеке, папка analyses.</p>
          </div>
          <Segmented
            ariaLabel="Фильтр"
            allowEmpty={false}
            value={filter}
            onChange={(v) => {
              setFilter(v);
              setSel(null);
            }}
            options={[
              { value: 'all', label: `Все ${counts.all}` },
              { value: 'real', label: `Реальные ${counts.real}` },
              { value: 'test', label: `Тестовые ${counts.test}` },
            ]}
          />
        </div>
        <ScrollShadow className="flex-1 px-2 pb-3">
          {loose.length > 0 && (
            <div className="mb-2">
              <div className="px-3 pt-1 pb-1 text-[11px] font-medium uppercase tracking-wider text-default-400">Черновики</div>
              <ul className="space-y-0.5">
                {loose.map((d) => (
                  <li key={d.key}>
                    <button onClick={() => toEditor(d.f)} className="w-full text-left flex gap-2.5 px-3 py-2.5 rounded-medium transition-colors hover:bg-default-100">
                      <FileText size={15} className="text-primary mt-0.5 shrink-0" />
                      <span className="min-w-0">
                        <span className="block text-[13px] leading-snug">{draftTitle(d.f)}</span>
                        <span className="block text-[11px] text-default-500 mt-0.5">{d.key === NEW ? 'новый, ещё не сохранён' : 'файл удалён, черновик не сохранён'}</span>
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}
          <ul className="space-y-0.5">
            {list.map((a) => {
              const on = a.file === cur?.file;
              return (
                <li key={a.file}>
                  <button
                    onClick={() => setSel(a.file)}
                    className={`w-full text-left flex gap-2.5 px-3 py-2.5 rounded-medium transition-colors ${on ? 'bg-primary-50' : 'hover:bg-default-100'}`}
                  >
                    {a.data.real === false ? (
                      <FlaskConical size={15} className="text-warning mt-0.5 shrink-0" />
                    ) : (
                      <FileText size={15} className="text-default-400 mt-0.5 shrink-0" />
                    )}
                    <span className="min-w-0">
                      <span className={`block text-[13px] leading-snug ${on ? 'font-medium' : ''}`}>{titleOf(a)}</span>
                      <span className="block text-[11px] text-default-500 mt-0.5">
                        {fmtDate(a.data.date)}
                        {a.data.mode ? ` · ${a.data.mode === 'full' ? 'полный' : 'быстрый'}` : ''}
                        {a.data.outcome ? ' · есть итог' : ''}
                        {isEditedOutside(a) ? ' · правили вне программы' : ''}
                        {hasDraft(a.file) ? ' · есть несохранённые правки' : ''}
                      </span>
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
          {!list.length && <EmptyState title="Разборов нет" text="Сохраните разбор на экране «Новый разбор»." />}
        </ScrollShadow>
        <div className="p-3 border-t border-default-200/70">
          <Button
            size="sm"
            variant="flat"
            fullWidth
            isLoading={busy}
            startContent={!busy && <UploadCloud size={15} />}
            onPress={() => {
              const dd = dirtyDrafts();
              if (dd.length) setAsk({ kind: 'push', drafts: dd.map((x) => x.f) });
              else push();
            }}
          >
            Отправить все в GitHub
          </Button>
        </div>
      </aside>

      <div className="overflow-auto min-h-0 bg-content1">
        {cur ? (
          <div className="px-6 xl:px-10 py-8 max-w-[860px] space-y-5">
            <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-3">
              <div className="min-w-0 flex-1 basis-72">
                <div className="flex items-center gap-2 text-xs text-default-500 mb-1">
                  {cur.data.real === false ? (
                    <Chip size="sm" variant="flat" color="warning" startContent={<FlaskConical size={11} />} className="h-5 text-[11px]">
                      тестовый
                    </Chip>
                  ) : (
                    <Chip size="sm" variant="flat" color="success" startContent={<BadgeCheck size={11} />} className="h-5 text-[11px]">
                      реальный
                    </Chip>
                  )}
                  <span>{fmtDate(cur.data.date)}</span>
                </div>
                <h2 className="text-xl font-semibold tracking-tight">{titleOf(cur)}</h2>
                <code className="block text-[11px] text-default-400 truncate mt-1" title={cur.file}>
                  {cur.file}
                </code>
                <div className="flex flex-wrap gap-1 mt-2">
                  {[].concat(cur.data.categories || []).map((c) => (
                    <Chip key={c} size="sm" variant="flat" className="h-6">
                      {cap(catTitle(c))}
                    </Chip>
                  ))}
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                <Tooltip content={stateOf(cur) ? 'Открыть в редакторе разбора' : 'Разбор сохранён старой версией — продолжить нельзя'} delay={300}>
                  <span>
                    <Button size="sm" color="primary" startContent={<Play size={14} />} isDisabled={!stateOf(cur)} onPress={cont}>
                      Продолжить
                    </Button>
                  </span>
                </Tooltip>
                <Tooltip content="Открыть папку analyses и выделить файл этого разбора" delay={300}>
                  <Button size="sm" variant="flat" startContent={<FolderOpen size={14} />} onPress={showFile}>
                    Показать файл
                  </Button>
                </Tooltip>
                <Button
                  size="sm"
                  variant="flat"
                  startContent={<FlaskConical size={14} />}
                  onPress={() => meta({ real: cur.data.real === false }, cur.data.real === false ? 'Отмечен как реальный' : 'Отмечен как тестовый')}
                >
                  {cur.data.real === false ? 'Сделать реальным' : 'Сделать тестовым'}
                </Button>
                <Tooltip content="Удалить разбор" delay={300}>
                  <Button size="sm" variant="light" color="danger" isIconOnly aria-label="Удалить разбор" onPress={() => setConfirm(true)}>
                    <Trash2 size={15} />
                  </Button>
                </Tooltip>
              </div>
            </div>

            {(isEditedOutside(cur) || cur.copies?.length > 0) && (
              <div className="rounded-medium bg-warning-50 text-warning-800 text-[13px] p-3 space-y-1">
                {isEditedOutside(cur) && (
                  <p>
                    Файл правили вне программы: {editSummary(cur.textCheck)}. «Продолжить» откроет разбор по сохранённой копии программы — этих правок в нём не будет. Ниже показан
                    текст файла с правками.
                  </p>
                )}
                {cur.copies?.length > 0 && (
                  <p>
                    Копии с ручными правками в папке analyses: {cur.copies.map((c) => <code key={c} className="text-[12px]">{c} </code>)}— их можно открыть в Obsidian или
                    редакторе.
                  </p>
                )}
              </div>
            )}

            <Panel title="Итог" subtitle="Какой путь выбрали и что получилось. Из разборов с итогом делаются обезличенные кейсы.">
              <Textarea aria-label="Итог" minRows={2} variant="bordered" placeholder="Например: выбрали…, через месяц…" value={outcome} onValueChange={setOutcome} />
              <div className="flex justify-end mt-2">
                <Button size="sm" variant="flat" startContent={<Save size={14} />} isDisabled={outcome === (cur.data.outcome || '')} onPress={() => meta({ outcome }, 'Итог сохранён')}>
                  Сохранить итог
                </Button>
              </div>
            </Panel>

            <Markdown text={body} card={{ kind: 'analysis', id: cur.file, data: { sources: [] } }} />
          </div>
        ) : (
          <EmptyState title="Выберите разбор слева" />
        )}
      </div>

      <Modal isOpen={!!ask} onClose={() => setAsk(null)} size="lg">
        <ModalContent>
          <ModalHeader>{ask?.drafts.length > 1 ? 'Есть несохранённые разборы' : 'Есть несохранённый разбор'}</ModalHeader>
          <ModalBody>
            <p className="text-sm">В GitHub уйдут только сохранённые версии — без этих изменений:</p>
            <ul className="text-sm list-disc pl-5">
              {ask?.drafts.map((d, i) => (
                <li key={i}>
                  «{draftTitle(d)}» — {d.file && files.has(d.file) ? 'изменён после последнего сохранения' : 'ещё не сохранён в библиотеку'}
                </li>
              ))}
            </ul>
          </ModalBody>
          <ModalFooter>
            <Button variant="light" onPress={() => setAsk(null)}>
              Отмена
            </Button>
            <Button variant="flat" onPress={push}>
              Отправить как есть
            </Button>
            {ask?.drafts.length === 1 && (
              <Button
                color="primary"
                onPress={() => {
                  setAsk(null);
                  toEditor(ask.drafts[0]);
                }}
              >
                К черновику
              </Button>
            )}
          </ModalFooter>
        </ModalContent>
      </Modal>

      <Modal isOpen={confirm} onClose={() => setConfirm(false)} size="sm">
        <ModalContent>
          <ModalHeader>Удалить разбор?</ModalHeader>
          <ModalBody>
            <p className="text-sm">
              «{cur && titleOf(cur)}» уйдёт из папки analyses в корзину Windows — оттуда его можно вернуть. Если разбор уже отправлен в GitHub, после
              «Отправить все в GitHub» он удалится и там; прежние версии останутся в истории git.
            </p>
          </ModalBody>
          <ModalFooter>
            <Button variant="light" onPress={() => setConfirm(false)}>
              Отмена
            </Button>
            <Button
              color="danger"
              onPress={async () => {
                const r = await window.dt.deleteAnalysis(cur.file);
                setConfirm(false);
                addToast({
                  title: r.ok ? (r.where === 'trash' ? 'Разбор перемещён в корзину' : 'Разбор убран из библиотеки') : 'Не удалось удалить',
                  description: !r.ok ? r.error : r.where === 'trash' ? 'Вернуть можно из корзины Windows: «Восстановить».' : `Корзина недоступна, файл перенесён в ${r.dest}`,
                  color: r.ok ? 'success' : 'danger',
                  timeout: r.ok && r.where !== 'trash' ? 15000 : 6000,
                });
                if (r.ok) {
                  // Черновик этого разбора остаётся, но уже как несохранённый: файла больше нет.
                  // При сохранении из редактора файл появится снова под тем же именем.
                  const d = draftFor(cur.file);
                  if (d) putDraft({ ...d, savedSig: '', savedAt: '' });
                  setDraftsTick((n) => n + 1);
                }
                setSel(null);
                reload();
              }}
            >
              В корзину
            </Button>
          </ModalFooter>
        </ModalContent>
      </Modal>
    </div>
  );
}
