// Plano de estudos importado (arquivo privado da usuária). Lógica pura: sem banco, sem tela.
// Regras: nada é concluído sozinho; pendência continua pendente; ao fechar o dia, cada pendência
// muda uma vez para o dia viável de menor carga até o prazo, mantendo a ordem dos cursos e a data original.
import { addDays, daysBetween } from './dates';

export type StudyKind = 'aula' | 'avulso' | 'projeto' | 'revisao';
export type StudyStatus = 'pendente' | 'parcial' | 'feito';

export interface StudyMove {
  from: string;
  to: string;
  at: number;
}

export interface StudyItem {
  id: string; // código do plano (ex.: A01)
  title: string;
  minutes: number; // estimativa original
  kind: StudyKind;
  priority: 'essencial' | 'complementar';
  course?: string;
  seq?: number; // posição dentro do curso
  group?: string; // classificação dos avulsos
  cenario?: string;
  module?: string;
  objetivo?: string;
  pergunta?: string;
  topicos?: string[];
  pratica?: string;
  note?: string;
  step?: string; // etapa do projeto (planejar, aplicar, testar, comando...)
  area?: string;
  bloco?: string;
  roteiro?: string;
  parte?: string;
  tipo?: string;
  posicao?: string;
  estudo?: string[] | string;
  programacao?: string; // tempo de programação (não conta no dia dela)
  /** vencimento fixo (checklist com prazo): nunca é redistribuída nem passa desta data; o não feito aparece atrasado */
  due?: string;
  /** saiu do arquivo mas tinha registro: fica guardada, fora das listas e do progresso */
  outOfPlan?: boolean;
  /** sem data: fica só no checklist, em ordem (date = UNDATED) */
  undated?: boolean;
  /** data do cronograma que nunca é redistribuída sozinha: o não feito vem primeiro nos dias seguintes */
  noReflow?: boolean;
  /** entregas do projeto relacionadas (só referência; uma não marca a outra) */
  linkProj?: string;
  related?: { id: string; kind: string }[];
  order: number; // ordem original no plano
  originalDate: string;
  date: string; // data atual
  status: StudyStatus;
  doneAt?: number;
  stoppedAt?: string; // onde parei
  minutesLeft?: number;
  stage?: string; // etapa do projeto (enviado, retorno…)
  stageAt?: number;
  skippedOn?: string; // "não fiz" hoje: some do destaque, continua pendente
  time?: string; // horário escolhido no dia (HH:MM), opcional
  subsDone?: string[]; // passos/tópicos já marcados
  moves?: StudyMove[];
}

export interface StudyDay {
  date: string;
  holiday?: string | null;
  trilha?: string;
  caso?: string;
  reservaMin?: number;
}

export interface StudyMeta {
  id: 'main';
  deadline: string;
  protected: [string, string];
  goals: { key: string; name: string }[];
  courses: string[];
  groups: string[];
  days: StudyDay[];
  importedAt: number;
  overloadMin: number; // acima disso o dia aparece como sobrecarregado (só aviso)
  /** nome curto de cada curso (vem só do arquivo privado), para caber "Curso · Aula N" em telas estreitas */
  courseShort?: Record<string, string>;
  generatedAt?: string; // data do cronograma importado
  /** ids do arquivo importado: o que não está aqui não é do plano atual (protege contra a sincronização trazer o plano antigo de volta) */
  itemIds?: string[];
}

export interface StudyFile {
  format: 'minha-vida-estudos';
  version: number;
  deadline: string;
  protected: [string, string];
  goals: { key: string; name: string }[];
  courses: string[];
  groups: string[];
  days: StudyDay[];
  items: (Omit<StudyItem, 'originalDate' | 'status'> & { date: string })[];
  /** opcionais, só no arquivo privado dela: nome do destino da rua em Objetivos e frases pessoais */
  hospital?: string;
  courseShort?: Record<string, string>;
  frases?: { id: string; momento: string; texto: string; credito?: string }[];
}

export const STUDY_DEFAULT_OVERLOAD = 360;

export function validateStudyFile(raw: unknown): StudyFile {
  const f = raw as StudyFile;
  if (!f || f.format !== 'minha-vida-estudos' || !Array.isArray(f.items) || !f.deadline) throw new Error('Este arquivo não é um plano de estudos do Farol.');
  const seen = new Set<string>();
  for (const it of f.items) {
    if (!it.id || !it.title || !it.date || !(it.minutes >= 0)) throw new Error(`Item inválido no arquivo: ${it.id ?? '?'}`);
    if (seen.has(it.id)) throw new Error(`Código repetido no arquivo: ${it.id}`);
    seen.add(it.id);
  }
  return f;
}

/** Junta o arquivo com o que já existe, sem perder progresso nem datas já remarcadas. */
export function mergeStudy(file: StudyFile, existing: StudyItem[], opts: { newDates?: boolean } = {}): StudyItem[] {
  const old = new Map(existing.map((i) => [i.id, i]));
  const fromFile = file.items.map((it) => {
    const prev = old.get(it.id);
    const base: StudyItem = { ...it, originalDate: it.date, status: 'pendente' } as StudyItem;
    if (!prev) return base;
    // Cronograma novo: o que não foi feito passa para a data nova; o que foi feito fica onde foi feito.
    const useNew = opts.newDates && prev.status !== 'feito';
    return {
      ...base,
      originalDate: useNew ? it.date : prev.originalDate,
      date: useNew ? it.date : prev.date,
      time: useNew ? undefined : prev.time,
      subsDone: prev.subsDone,
      status: prev.status,
      doneAt: prev.doneAt,
      stoppedAt: prev.stoppedAt,
      minutesLeft: prev.minutesLeft,
      stage: prev.stage,
      stageAt: prev.stageAt,
      skippedOn: prev.skippedOn,
      moves: prev.moves,
    };
  });
  // Saiu do arquivo mas já tem registro (feito ou parcial): continua guardado, nunca é apagado.
  const ids = new Set(file.items.map((i) => i.id));
  const keep = existing.filter((i) => !ids.has(i.id) && (i.status !== 'pendente' || i.doneAt != null || (i.subsDone?.length ?? 0) > 0)).map((i) => ({ ...i, outOfPlan: true }));
  return [...fromFile, ...keep];
}

/** "Nome — assunto" vira { nome, assunto }; o assunto aparece pequeno embaixo do nome. */
export function splitTitle(t: string): { name: string; subject?: string } {
  const k = t.indexOf(' — ');
  return k < 0 ? { name: t } : { name: t.slice(0, k), subject: t.slice(k + 3) };
}

/** O que não está no arquivo importado por último: com registro fica guardado fora do plano, sem registro sai. */
export function outsidePlan(meta: StudyMeta | undefined, items: StudyItem[]): { store: StudyItem[]; drop: string[] } {
  if (!meta?.itemIds?.length) return { store: [], drop: [] };
  const ids = new Set(meta.itemIds);
  const store: StudyItem[] = [];
  const drop: string[] = [];
  for (const i of items) {
    if (ids.has(i.id) || i.outOfPlan) continue;
    if (i.status !== 'pendente' || i.doneAt != null || (i.subsDone?.length ?? 0) > 0) store.push({ ...i, outOfPlan: true });
    else drop.push(i.id);
  }
  return { store, drop };
}

export const isOpen = (i: StudyItem) => i.status !== 'feito';
export const isStudy = (i: StudyItem) => i.kind === 'aula' || i.kind === 'avulso';
/** Sem tempo previsto (pedido dela, 27/12): casos do cronograma curto e entregas do checklist do projeto. Ela põe o tempo à mão no dia, se quiser. */
export const noTime = (i: StudyItem) => !!i.noReflow || (i.kind === 'projeto' && !!i.group && !i.note);
export const leftMin = (i: StudyItem) => (i.status === 'feito' || noTime(i) ? 0 : i.status === 'parcial' && i.minutesLeft != null ? i.minutesLeft : i.minutes);

/** Ordem de exibição de um dia: essenciais de estudo, projeto, complementares no fim. */
export function sectionOf(i: StudyItem): 0 | 1 | 2 {
  if (i.kind === 'projeto') return 1;
  return i.priority === 'complementar' ? 2 : 0;
}
/** Com horário escolhido vem primeiro, na ordem do horário; depois a ordem do plano. */
export function dayOrder(a: StudyItem, b: StudyItem) {
  return (a.time ?? '99').localeCompare(b.time ?? '99') || sectionOf(a) - sectionOf(b) || a.order - b.order;
}

const sentences = (t: string) =>
  t
    .split(/\.\s+/)
    .map((x) => x.replace(/\.$/, '').trim())
    .filter(Boolean);
const cap = (t: string) => (t ? t[0].toUpperCase() + t.slice(1) : t);

/** Nome que diz o que é: tarefas do projeto com o mesmo nome ganham o assunto (ex.: "Documentos: Encaminhamento"). */
let COURSE_SHORT: Record<string, string> = {};
/** Guarda os nomes curtos dos cursos (do arquivo privado). */
export function setCourseShort(m: Record<string, string> | undefined, projectName?: string): void {
  COURSE_SHORT = m ?? {};
  if (projectName !== undefined) PROJECT_NAME = projectName;
}
/** Nome do projeto (vem do arquivo privado, objetivo do tipo projeto), para "Projeto · tarefa". */
let PROJECT_NAME = '';
export const projectNameOf = (meta?: { goals?: { key: string; name: string }[] }) => meta?.goals?.find((g) => g.key !== 'r1')?.name ?? '';
/** Nome curto do curso: o do arquivo; senão o nome, se for curto; senão a primeira palavra; senão cortado. */
export function shortCourse(c: string): string {
  const s = COURSE_SHORT[c]?.trim();
  if (s) return s;
  if (c.length <= 12) return c;
  const w = c.split(/\s+/)[0];
  return w.length <= 12 ? w : c.slice(0, 9) + '.';
}

export function taskTitle(i: StudyItem): string {
  // Aula de curso: sempre curso (curto) e número primeiro ("Curso · Aula 3 · nome"), para o número nunca ser cortado.
  if (i.kind === 'aula' && i.course && i.seq) return `${shortCourse(i.course)} · Aula ${i.seq} · ${i.title.split(' — ')[0]}`;
  // checklist do projeto: "Projeto · entrega" (o grupo vai embaixo)
  if (i.kind === 'projeto' && i.group && !i.note) return `${PROJECT_NAME ? PROJECT_NAME + ' · ' : ''}${i.title}`;
  if (i.kind !== 'projeto' || !i.note) return i.title.split(' — ')[0];
  // cronograma de 26/12: tarefas do projeto com título próprio (o assunto vai embaixo)
  if (i.parte || (i.step && !['planejar', 'aplicar', 'executar'].includes(i.step))) return `${PROJECT_NAME ? PROJECT_NAME + ' · ' : ''}${i.title.split(' — ')[0]}`;
  const first = sentences(i.note)[0] ?? '';
  if (i.step === 'planejar') {
    const area = i.title.replace(/^Planejar em /i, '');
    return `${area}: ${cap(first.replace(/^Planejar (o |a |os |as )?/i, ''))}`;
  }
  if (i.step === 'aplicar') {
    const [area, rest] = i.note.includes(' • ') ? i.note.split(' • ', 2) : ['', i.note];
    const r = cap(sentences(rest)[0] ?? '');
    return area ? `${area}: ${r}` : r;
  }
  const code = i.title.split(' · ')[0];
  return `Codex ${code}: ${cap(first)}`;
}

/** Passos para marcar um a um: frases seguintes da tarefa do projeto, ou os tópicos do tema. */
export function subtasks(i: StudyItem): string[] {
  if (i.kind === 'projeto' && i.note) {
    const body = i.step === 'aplicar' && i.note.includes(' • ') ? i.note.split(' • ', 2)[1] : i.note;
    const ss = sentences(body);
    return ss.length > 1 ? ss.slice(1) : [];
  }
  return i.topicos ?? [];
}

/** Marca/desmarca um passo. Não conclui a tarefa sozinho: no máximo fica "parcial". */
export function toggleSubtask(i: StudyItem, sub: string): Partial<StudyItem> {
  const subs = subtasks(i);
  const done = new Set(i.subsDone ?? []);
  if (done.has(sub)) done.delete(sub);
  else done.add(sub);
  const list = subs.filter((x) => done.has(x));
  if (i.status === 'feito') return { subsDone: list };
  if (!list.length) return { subsDone: [], status: 'pendente', stoppedAt: undefined, minutesLeft: undefined };
  const next = subs.find((x) => !done.has(x));
  return {
    subsDone: list,
    status: 'parcial',
    stoppedAt: next ? `próximo: ${next}` : 'todos os passos marcados',
    minutesLeft: Math.max(1, Math.round((i.minutes * (subs.length - list.length)) / subs.length)),
  };
}

/** Data usada pelos itens sem data (ficam só no checklist). */
export const UNDATED = '9999-12-31';

export function itemsOn(items: StudyItem[], date: string) {
  return items.filter((i) => i.date === date).sort(dayOrder);
}

/** Próxima tarefa a destacar hoje (pula as marcadas "não fiz" hoje, se houver outras). */
export function nextTask(items: StudyItem[], date: string): StudyItem | undefined {
  const open = itemsOn(items, date).filter(isOpen);
  return open.find((i) => i.skippedOn !== date) ?? open[0];
}

export function loadOf(items: StudyItem[], date: string) {
  return items.reduce((s, i) => (i.date === date && isOpen(i) ? s + leftMin(i) : s), 0);
}

/** Dias em que dá para colocar atividade: até o prazo, sem feriado e fora da semana protegida. */
export function viableDays(meta: Pick<StudyMeta, 'deadline' | 'protected' | 'days'>, from: string): string[] {
  const holidays = new Set(meta.days.filter((d) => d.holiday).map((d) => d.date));
  const out: string[] = [];
  for (let d = from; daysBetween(d, meta.deadline) >= 0; d = addDays(d, 1)) {
    if (holidays.has(d)) continue;
    if (d >= meta.protected[0] && d <= meta.protected[1]) continue;
    out.push(d);
  }
  return out;
}

/** Sequências que precisam manter a ordem: todas as aulas (curso após curso) e cada etapa do projeto. */
function seqKey(i: StudyItem, courses: string[]): string | null {
  if (i.kind === 'aula') return 'aulas';
  if (i.kind === 'projeto') return 'projeto-' + (i.step ?? '');
  return null;
  void courses;
}
function seqRank(i: StudyItem, courses: string[]): number {
  if (i.kind === 'aula') return courses.indexOf(i.course ?? '') * 10000 + (i.seq ?? 0);
  return i.order;
}

export interface CloseResult {
  items: StudyItem[];
  moved: { id: string; from: string; to: string }[];
  done: StudyItem[];
  partial: StudyItem[];
  pending: StudyItem[];
  overloaded: { date: string; min: number }[];
  leftover: StudyItem[]; // sem dia viável antes do prazo: ficam no último dia, visíveis
}

/**
 * Fecha o dia `date`: tudo que não foi marcado como feito até esse dia continua pendente
 * e muda uma vez para o dia viável de menor carga (a partir do dia seguinte), sem duplicar.
 */
export function closeDay(all: StudyItem[], meta: StudyMeta, date: string, now = Date.now()): CloseResult {
  const items = all.map((i) => ({ ...i }));
  const today = items.filter((i) => i.date === date);
  const done = today.filter((i) => i.status === 'feito');
  const partial = today.filter((i) => i.status === 'parcial');
  const toMove = items.filter((i) => i.date <= date && isOpen(i)).sort((a, b) => seqRank(a, meta.courses) - seqRank(b, meta.courses) || a.order - b.order);
  const days = viableDays(meta, addDays(date, 1));
  const moved: CloseResult['moved'] = [];
  const leftover: StudyItem[] = [];
  const load = new Map<string, number>();
  for (const d of days) load.set(d, loadOf(items, d));
  const moving = new Set(toMove.map((i) => i.id));
  for (const i of toMove) {
    if (!days.length) {
      leftover.push(i);
      continue;
    }
    // Em sequência (aulas, etapas do projeto): não pode passar da próxima tarefa da mesma sequência,
    // senão empurraria o curso inteiro. Pode ficar no mesmo dia que ela.
    const k = seqKey(i, meta.courses);
    let cand = days;
    if (k) {
      const r = seqRank(i, meta.courses);
      const nextInSeq = items
        .filter((x) => isOpen(x) && !moving.has(x.id) && seqKey(x, meta.courses) === k && seqRank(x, meta.courses) > r)
        .sort((a, b) => seqRank(a, meta.courses) - seqRank(b, meta.courses))[0];
      if (nextInSeq) {
        const within = days.filter((d) => d <= nextInSeq.date);
        cand = within.length ? within : [days[0]];
      }
    }
    // menor carga; empate → mais cedo
    let best = cand[0];
    for (const d of cand) if ((load.get(d) ?? 0) < (load.get(best) ?? 0)) best = d;
    load.set(best, (load.get(best) ?? 0) + leftMin(i));
    moved.push({ id: i.id, from: i.date, to: best });
    i.moves = [...(i.moves ?? []), { from: i.date, to: best, at: now }];
    i.date = best;
    i.skippedOn = undefined;
  }
  enforceSequence(items, meta, now, moved);
  const overloaded = days
    .map((d) => ({ date: d, min: loadOf(items, d) }))
    .filter((x) => x.min > (meta.overloadMin || STUDY_DEFAULT_OVERLOAD));
  return { items, moved, done, partial, pending: toMove, overloaded, leftover };
}

/** Uma aula nunca fica antes de uma aula anterior ainda pendente (vale entre cursos também). */
export function enforceSequence(items: StudyItem[], meta: Pick<StudyMeta, 'courses'>, now: number, moved?: CloseResult['moved']) {
  const groups = new Map<string, StudyItem[]>();
  for (const i of items) {
    if (!isOpen(i)) continue;
    const k = seqKey(i, meta.courses);
    if (!k) continue;
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k)!.push(i);
  }
  for (const list of groups.values()) {
    list.sort((a, b) => seqRank(a, meta.courses) - seqRank(b, meta.courses));
    let floor = '';
    for (const i of list) {
      if (floor && i.date < floor) {
        const from = i.date;
        i.moves = [...(i.moves ?? []), { from, to: floor, at: now }];
        i.date = floor;
        const m = moved?.find((x) => x.id === i.id);
        if (m) m.to = floor;
        else moved?.push({ id: i.id, from, to: floor });
      }
      floor = i.date;
    }
  }
}

export interface Progress {
  total: number;
  done: number;
  min: number;
  doneMin: number;
  pct: number;
}
export function progressOf(list: StudyItem[]): Progress {
  const total = list.length;
  const done = list.filter((i) => i.status === 'feito').length;
  const min = list.reduce((s, i) => s + i.minutes, 0);
  const doneMin = list.reduce((s, i) => s + (i.status === 'feito' ? i.minutes : i.status === 'parcial' ? Math.max(0, i.minutes - leftMin(i)) : 0), 0);
  return { total, done, min, doneMin, pct: min ? Math.round((doneMin / min) * 100) : 0 };
}

/** Esperado até `date` pelo plano original (para comparar com o real, sem julgamento). */
export function expectedBy(list: StudyItem[], date: string): number {
  const min = list.reduce((s, i) => s + i.minutes, 0);
  const exp = list.reduce((s, i) => (i.originalDate <= date ? s + i.minutes : s), 0);
  return min ? Math.round((exp / min) * 100) : 0;
}

/** Curso em andamento: o primeiro (na ordem) com aula pendente. */
export function currentCourse(items: StudyItem[], courses: string[]): string | undefined {
  return courses.find((c) => items.some((i) => i.kind === 'aula' && i.course === c && isOpen(i)));
}

/** Avulso curto para fazer enquanto o Codex trabalha. */
export function shortWhileWaiting(items: StudyItem[], today: string, maxMin = 25): StudyItem | undefined {
  return items
    .filter((i) => i.kind === 'avulso' && isOpen(i) && leftMin(i) <= maxMin && i.date >= today)
    .sort((a, b) => (a.date === today ? 0 : 1) - (b.date === today ? 0 : 1) || a.date.localeCompare(b.date) || dayOrder(a, b))[0];
}

const STATUS_TXT: Record<StudyStatus, string> = { pendente: 'pendente', parcial: 'parcial', feito: 'feito' };

/** Tabela portátil pedida no plano: só linhas com mudança ou pendência até `today`. */
export function progressText(items: StudyItem[], meta: StudyMeta, today: string): string {
  const study = items.filter(isStudy);
  const p = progressOf(study);
  const rz = progressOf(items.filter((i) => i.kind === 'projeto'));
  const fmt = (d: string) => d.split('-').reverse().slice(0, 2).join('/');
  const rows = items
    .filter((i) => i.status !== 'pendente' || i.date !== i.originalDate || i.originalDate <= today)
    .filter((i) => !(i.status === 'feito' && i.date === i.originalDate && i.originalDate < today && !i.doneAt))
    .sort((a, b) => a.order - b.order)
    .map((i) => [i.id, fmt(i.originalDate), fmt(i.date), STATUS_TXT[i.status] + (i.stage ? ` (${i.stage})` : ''), i.stoppedAt ?? '', i.status === 'feito' ? '0' : String(leftMin(i)), i.status === 'feito' ? 'confirmado' : ''].join(' | '));
  return [
    `Progresso em ${fmt(today)} · temas ${p.done}/${p.total} (${p.pct}% do tempo) · Projeto ${rz.done}/${rz.total}`,
    `Prazo ${fmt(meta.deadline)}`,
    '',
    'ID | data original | data atual | situação | etapa de retomada | minutos restantes | confirmação',
    ...rows,
  ].join('\n');
}

/** Data de chegada no ritmo real dos últimos 14 dias. Sem histórico suficiente, devolve undefined. */
export function paceFinish(list: StudyItem[], today: string, now = Date.now()): string | undefined {
  const since = now - 14 * 86400_000;
  const recent = list.filter((i) => i.doneAt && i.doneAt >= since);
  const days = new Set(recent.map((i) => new Date(i.doneAt!).toDateString()));
  if (recent.length < 3 || days.size < 2) return undefined;
  const perDay = recent.length / 14;
  const left = list.filter(isOpen).length;
  if (!left) return today;
  const d = new Date(`${today}T12:00:00`);
  d.setDate(d.getDate() + Math.ceil(left / perDay));
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/**
 * Recomeça o plano numa data: tudo o que não foi feito é redistribuído até o prazo,
 * na ordem original (cursos em sequência; avulsos e projeto onde já estavam encaixados),
 * com carga parecida por dia. Nada é cortado. A nova data vira a data original.
 */
export function restartPlan(items: StudyItem[], meta: Pick<StudyMeta, 'deadline' | 'protected' | 'days'>, from: string): StudyItem[] {
  const days = viableDays(meta, from);
  if (!days.length) return items;
  const open = items.filter(isOpen).sort((a, b) => a.originalDate.localeCompare(b.originalDate) || a.order - b.order);
  const total = open.reduce((n, i) => n + leftMin(i), 0);
  const target = total / days.length;
  const out = new Map(items.map((i) => [i.id, i]));
  let acc = 0;
  let last = 0;
  for (const it of open) {
    const m = leftMin(it);
    // cada item vai para o dia em que cai o meio dele na soma acumulada: carga parecida e ordem mantida
    const d = Math.max(last, Math.min(days.length - 1, Math.floor((acc + m / 2) / Math.max(1, target))));
    last = d;
    out.set(it.id, { ...it, date: days[d], originalDate: days[d], skippedOn: undefined });
    acc += m;
  }
  return items.map((i) => out.get(i.id)!);
}

/** O primeiro dia do plano já passou sem nada marcado: hora de oferecer recomeçar. */
export function planStartPassed(all: StudyItem[], today: string): string | undefined {
  const items = all.filter((i) => !i.due && !i.outOfPlan && !i.undated && !i.noReflow);
  if (!items.length || items.some((i) => i.status !== 'pendente')) return undefined;
  const first = items.reduce((m, i) => (i.originalDate < m ? i.originalDate : m), items[0].originalDate);
  return first <= today ? first : undefined;
}


/**
 * Ordem dos cursos: a aula N nunca fica marcada para antes de uma aula anterior ainda não feita.
 * Troca só as datas entre as aulas pendentes do mesmo curso (as datas do curso continuam as mesmas,
 * a carga de cada dia também). Devolve só os itens que mudaram.
 */
export function enforceCourseOrder(items: StudyItem[], today?: string): StudyItem[] {
  const byCourse = new Map<string, StudyItem[]>();
  for (const i of items) if (i.kind === 'aula' && i.course && i.seq && isOpen(i) && !i.outOfPlan) byCourse.set(i.course, [...(byCourse.get(i.course) ?? []), i]);
  const changed: StudyItem[] = [];
  for (const list of byCourse.values()) {
    const bySeq = [...list].sort((a, b) => a.seq! - b.seq!);
    // Datas que já passaram vão para o fim: a aula mais antiga pendente fica com o lugar de hoje
    // (ou o próximo), e as que ela empurrou ficam "de ontem", para a reorganização levar adiante na ordem.
    const late = (d: string) => (today && d < today ? 1 : 0);
    const slots = list.map((i) => ({ date: i.date, originalDate: i.originalDate }))
      .sort((a, b) => late(a.date) - late(b.date) || a.date.localeCompare(b.date) || a.originalDate.localeCompare(b.originalDate));
    if (today && !slots.some((x) => !late(x.date))) continue; // só atrasadas: a reorganização cuida
    bySeq.forEach((it, k) => {
      const sl = slots[k];
      if (it.date !== sl.date || it.originalDate !== sl.originalDate) changed.push({ ...it, date: sl.date, originalDate: sl.originalDate });
    });
  }
  return changed;
}

/**
 * Aulas que não podem aparecer neste dia porque uma aula anterior do mesmo curso ainda não foi feita
 * e não está disponível hoje (ficou para outro dia ou ela tocou em "Depois").
 */
export function blockedByCourseOrder(items: StudyItem[], date: string): Set<string> {
  const blocked = new Set<string>();
  const byCourse = new Map<string, StudyItem[]>();
  for (const i of items) if (i.kind === 'aula' && i.course && i.seq && isOpen(i)) byCourse.set(i.course, [...(byCourse.get(i.course) ?? []), i]);
  for (const list of byCourse.values()) {
    let gap = false;
    for (const i of list.sort((a, b) => a.seq! - b.seq!)) {
      if (gap) { blocked.add(i.id); continue; }
      if (i.date > date || i.skippedOn === date) gap = true;
    }
  }
  return blocked;
}

/**
 * Passar para outros dias (v18): estudo é sequência. O que não foi feito até `date` vai para o começo do dia seguinte
 * e tudo o que vem depois anda, na mesma ordem, respeitando quanto cabia em cada dia no cronograma.
 * Nada feito: amanhã repete hoje e tudo anda. Metade feita: amanhã começa pelo que faltou.
 * Só calcula (as datas originais ficam guardadas); quem grava é quem chama.
 */
export function cascadeDay(all: StudyItem[], meta: StudyMeta, date: string): { items: StudyItem[]; moved: { id: string; from: string; to: string }[]; leftover: StudyItem[] } {
  const items = all.map((i) => ({ ...i }));
  const days = viableDays(meta, addDays(date, 1));
  if (!days.length) return { items, moved: [], leftover: [] };
  // quanto cabia em cada dia no cronograma (pela data original), menos o que já está feito nesse dia
  const cap = new Map<string, number>();
  for (const i of items) if (i.originalDate > date) cap.set(i.originalDate, (cap.get(i.originalDate) ?? 0) + i.minutes);
  for (const i of items) if (i.status === 'feito' && i.date > date) cap.set(i.date, (cap.get(i.date) ?? 0) - i.minutes);
  const queue = items.filter(isOpen).sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0) || a.order - b.order);
  const moved: { id: string; from: string; to: string }[] = [];
  const leftover: StudyItem[] = [];
  let k = 0;
  let used = 0;
  for (const it of queue) {
    const need = leftMin(it);
    while (k < days.length - 1 && used > 0 && used + need > Math.max(0, cap.get(days[k]) ?? 0)) { k += 1; used = 0; }
    const to = days[k];
    if (k === days.length - 1 && used + need > Math.max(0, cap.get(to) ?? 0) && used > 0) leftover.push(it);
    used += need;
    if (it.date !== to) { moved.push({ id: it.id, from: it.date, to }); it.moves = [...(it.moves ?? []), { from: it.date, to, at: Date.now() }]; it.date = to; it.time = undefined; }
    it.skippedOn = undefined;
  }
  return { items, moved, leftover };
}
