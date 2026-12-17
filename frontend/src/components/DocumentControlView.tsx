import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { SeletorComBusca } from './ui/SeletorComBusca';
import { createPortal } from 'react-dom';
import { useNavigate } from 'react-router-dom';
import {
  BookOpen, Check, CheckCheck, ChevronDown, ChevronUp, CircleCheck, ExternalLink, FileText, Link2, Plus, Trash2, Upload, X,
} from 'lucide-react';
import { PageHeader } from './PageHeader';
import { Botao } from './ui/Botao';
import { ExtractorHowTo } from './ExtractorHowTo';
import {
  fetchDocuments, createDocument, updateDocument, reviewDocument, deleteDocument, importDocuments,
  DocumentsResponse, ImportPlanItem,
} from '../services/api';
import {
  ControlledDoc, DocStatusKey, DOC_STATUS, DOC_TYPE_COLORS, AVISO_DIAS,
  docDeadline, formatShortDate, initials, avatarColor, montarTrilhas, posicaoNaTrilha, trilhaDoDoc, trilhaAutomatica,
} from '../domain/documentos/status';
import { ROUTES } from '../app/routes';
import { tituloDe, useOrdenacao } from './TabelaOrdenavel';

/**
 * Governança › Documentos: o controle de toda a documentação.
 * Cadastrar, importar do Confluence, marcar revisão. A leitura mora em Conhecimento › Trilhas.
 */

const REVIEWER_KEY = 'omni_revisor';
const todayIso = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
const STATUS_ORDER: Record<DocStatusKey, number> = { vencido: 0, em_breve: 1, em_dia: 2 };
type Filtro = 'todos' | 'vencido' | 'em_breve' | 'sem_conteudo';
type Row = ControlledDoc & ReturnType<typeof docDeadline>;

const inputCls = 'w-full h-9 px-3 rounded-lg border border-omni-line bg-white text-sm text-omni-ink focus:outline-none focus:ring-2 focus:ring-omni-rubi/20 focus:border-omni-rubi disabled:bg-omni-mist disabled:text-omni-ink-secondary';
const labelCls = 'block text-xs font-semibold text-omni-ink-secondary mb-1';
const btn = 'h-9 px-3 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-60 disabled:cursor-default';
const btnGhost = `${btn} border border-omni-line bg-white text-omni-ink hover:bg-omni-mist`;
const btnPrimary = `${btn} bg-omni-rubi text-white hover:bg-omni-bordo`;

/* ---------- Peças ---------- */
const Avatar: React.FC<{ name: string }> = ({ name }) =>
  name ? (
    <span title={name} style={{ background: avatarColor(name) }}
      className="w-7 h-7 rounded-full text-white text-[11px] font-bold flex items-center justify-center shrink-0">{initials(name)}</span>
  ) : (
    <span title="Sem dono" className="w-7 h-7 rounded-full border-2 border-dashed border-[#C3C8D1] text-[#8A909C] text-[11px] font-bold flex items-center justify-center shrink-0">+</span>
  );

const Pill: React.FC<{ bg: string; fg: string; children: React.ReactNode; dot?: string }> = ({ bg, fg, children, dot }) => (
  <span style={{ background: bg, color: fg }} className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[11px] font-semibold whitespace-nowrap">
    {dot && <span style={{ background: dot }} className="w-1.5 h-1.5 rounded-full" />}{children}
  </span>
);

const revisaoLabel = (r: Row) =>
  r.key === 'vencido' ? `vencido há ${-r.daysLeft} ${-r.daysLeft === 1 ? 'dia' : 'dias'}`
    : r.daysLeft === 0 ? 'vence hoje'
      : r.key === 'em_breve' ? `vence em ${r.daysLeft} ${r.daysLeft === 1 ? 'dia' : 'dias'}` : 'em dia';

const Toast: React.FC<{ text: string; onDone: () => void }> = ({ text, onDone }) => {
  const doneRef = useRef(onDone);
  doneRef.current = onDone;
  useEffect(() => { const t = setTimeout(() => doneRef.current(), 4000); return () => clearTimeout(t); }, [text]);
  return (
    <div role="status" className="fixed bottom-6 right-6 z-[70] bg-omni-ink text-white rounded-xl px-4 py-3 text-sm shadow-2xl flex items-center gap-2 max-w-md">
      <CircleCheck className="w-4 h-4 text-emerald-300 shrink-0" />{text}
    </div>
  );
};

/** Lê os arquivos .json escolhidos; guarda o nome do arquivo para as mensagens. */
async function readFiles(files: FileList | File[]) {
  const list = Array.from(files).filter((f) => /\.json$/i.test(f.name));
  const parsed: unknown[] = [];
  const bad: string[] = [];
  for (const f of list) {
    try {
      const obj = JSON.parse(await f.text());
      parsed.push({ ...obj, __arquivo: f.name });
    } catch {
      bad.push(f.name);
    }
  }
  return { parsed, bad, any: list.length > 0 };
}

/* ---------- Janela: importar (vários) ou subir (um documento) ---------- */
const ImportDialog: React.FC<{ alvo: ControlledDoc | null; onClose: () => void; onDone: (msg: string, ids: string[]) => void }> = ({ alvo, onClose, onDone }) => {
  const fileRef = useRef<HTMLInputElement>(null);
  const [files, setFiles] = useState<unknown[]>([]);
  const [plano, setPlano] = useState<ImportPlanItem[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [showHowTo, setShowHowTo] = useState(false);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const pick = async (fl: FileList | File[]) => {
    setError(null); setPlano(null);
    const { parsed, bad, any } = await readFiles(fl);
    if (!any) { setError('Escolha arquivos .json gerados pelo Extrator OMNI.'); return; }
    const list = alvo ? parsed.slice(0, 1) : parsed;
    if (!list.length) { setError(`Não foi possível ler: ${bad.join(', ')}.`); return; }
    setBusy(true);
    try {
      const r = await importDocuments(list, { alvo: alvo?.id, simular: true });
      setFiles(list);
      setPlano([...r.plano, ...bad.map((b) => ({ arquivo: b, acao: 'erro' as const, motivo: 'Arquivo inválido.' }))]);
    } catch (e: any) { setError(e.message); } finally { setBusy(false); }
  };

  const validos = (plano || []).filter((p) => p.acao !== 'erro');
  const confirm = async () => {
    setBusy(true); setError(null);
    try {
      const r = await importDocuments(files, { alvo: alvo?.id });
      const ok = r.plano.filter((p) => p.acao !== 'erro');
      const ids = ok.map((p) => p.documento_id || '').filter(Boolean);
      // Documentos criados agora: acha pelo título
      for (const p of ok.filter((x) => x.acao === 'criar')) {
        const d = r.documentos.find((x) => x.titulo === p.titulo);
        if (d) ids.push(d.id);
      }
      onDone(alvo ? `Conteúdo de "${alvo.titulo}" importado` : `${ok.length} ${ok.length === 1 ? 'documento importado' : 'documentos importados'}`, ids);
    } catch (e: any) { setError(e.message); setBusy(false); }
  };

  const title = alvo ? `Subir conteúdo: ${alvo.titulo}` : 'Importar do Confluence';
  return (
    <div className="fixed inset-0 z-[60] bg-black/40 flex items-center justify-center p-4" role="dialog" aria-modal="true" aria-label={title}
      onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-xl max-h-[90vh] overflow-y-auto">
        <div className="flex items-start justify-between gap-3 px-5 pt-5 pb-2">
          <h2 className="text-base font-bold text-omni-ink">{title}</h2>
          <button type="button" onClick={onClose} aria-label="Fechar" className="w-8 h-8 rounded-lg flex items-center justify-center text-omni-muted hover:bg-omni-mist shrink-0"><X className="w-4 h-4" /></button>
        </div>
        <div className="px-5 pb-5 space-y-3">
          <button type="button" onClick={() => fileRef.current?.click()}
            onDragOver={(e) => { e.preventDefault(); setDragging(true); }} onDragLeave={() => setDragging(false)}
            onDrop={(e) => { e.preventDefault(); setDragging(false); if (e.dataTransfer.files.length) pick(e.dataTransfer.files); }}
            className={`w-full rounded-xl border-2 border-dashed px-4 py-6 text-center transition-colors cursor-pointer ${dragging ? 'border-omni-rubi bg-[#FFF0F2]' : 'border-[#E3A9B4] bg-[#FFF6F7] hover:bg-[#FFF0F2]'}`}>
            <Upload className="w-5 h-5 mx-auto text-omni-bordo" />
            <div className="mt-1.5 text-sm font-semibold text-omni-bordo">{busy && !plano ? 'Lendo…' : alvo ? 'Solte aqui o arquivo do extrator' : 'Solte aqui os arquivos do extrator'}</div>
            <div className="text-xs text-omni-muted mt-0.5">ou clique para escolher{alvo ? '' : ' (pode ser mais de um)'}</div>
          </button>
          <input ref={fileRef} type="file" accept=".json,application/json" multiple={!alvo} className="hidden"
            onChange={(e) => { if (e.target.files?.length) pick(e.target.files); e.target.value = ''; }} />

          <button type="button" onClick={() => setShowHowTo((v) => !v)} className="text-xs font-semibold text-omni-ink-secondary hover:text-omni-bordo inline-flex items-center gap-1">
            Como baixar o arquivo do Confluence {showHowTo ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
          </button>
          {showHowTo && <div className="rounded-xl bg-omni-mist px-4 py-3"><ExtractorHowTo /></div>}

          {plano && plano.map((p, i) => (
            <div key={i} className="rounded-xl border border-omni-line px-4 py-3 text-sm">
              <div className="font-semibold text-omni-ink">{p.titulo || p.arquivo}</div>
              <div className="mt-1">
                {p.acao === 'atualizar' && <Pill bg="#E3F3EA" fg="#14623D"><Link2 className="w-3 h-3" />{alvo ? 'É este documento' : `Já está no controle: vou atualizar "${p.documento_titulo}"`}</Pill>}
                {p.acao === 'criar' && <Pill bg="#FFF0D6" fg="#8A4B00"><Plus className="w-3 h-3" />Novo: vou cadastrar</Pill>}
                {p.acao === 'erro' && <Pill bg="#FDE7EA" fg="#A3122E"><X className="w-3 h-3" />{p.motivo}</Pill>}
              </div>
              {p.acao !== 'erro' && (
                <dl className="grid grid-cols-[150px_1fr] gap-x-3 gap-y-0.5 mt-2 text-xs">
                  {p.acao === 'criar' && <><dt className="text-omni-muted">Tipo</dt><dd>{p.tipo} (pelo título; dá para mudar)</dd></>}
                  <dt className="text-omni-muted">Revisão no Confluence</dt><dd>{p.revisao ? `${formatShortDate(p.revisao)}${p.revisado_por ? ` por ${p.revisado_por}` : ''}` : 'não informada'}</dd>
                  {p.status && <><dt className="text-omni-muted">Status no Confluence</dt><dd>{p.status}</dd></>}
                  {p.substitui && <><dt className="text-omni-muted">Conteúdo</dt><dd>substitui a versão de {new Date(p.substitui).toLocaleDateString('pt-BR')}</dd></>}
                </dl>
              )}
            </div>
          ))}
          {plano && validos.length > 0 && (
            <p className="text-xs text-omni-muted">A data de revisão nunca volta para trás: fica a mais recente entre o OMNI e o Confluence.</p>
          )}
          {error && <p role="alert" className="text-sm text-[#A3122E] bg-[#FDE7EA] rounded-lg px-3 py-2">{error}</p>}

          <div className="flex justify-end gap-2 pt-1">
            <button type="button" onClick={onClose} className={btnGhost}>Cancelar</button>
            <button type="button" onClick={confirm} disabled={busy || validos.length === 0} className={btnPrimary}>
              <Check className="w-4 h-4" />
              {busy && plano ? 'Importando…' : alvo ? 'Subir conteúdo' : `Importar ${validos.length || ''} ${validos.length === 1 ? 'documento' : 'documentos'}`.replace('  ', ' ')}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

/* ---------- Balão: marcar como revisado ---------- */
/** Balão de revisão: abre por cima da página (não é cortado pela tabela) e vira para cima perto do fim da tela. */
const ReviewPopover: React.FC<{ doc: ControlledDoc; anchor: HTMLElement | null; onClose: () => void; onDone: (doc: ControlledDoc) => void }> = ({ doc, anchor, onClose, onDone }) => {
  const [por, setPor] = useState(() => { try { return localStorage.getItem(REVIEWER_KEY) || ''; } catch { return ''; } });
  const [data, setData] = useState(todayIso());
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const ref = useRef<HTMLFormElement>(null);
  const [pos, setPos] = useState<{ top: number; left: number } | null>(null);
  useLayoutEffect(() => {
    const place = () => {
      if (!anchor || !ref.current) return;
      const a = anchor.getBoundingClientRect();
      const w = ref.current.offsetWidth;
      const h = ref.current.offsetHeight;
      const left = Math.max(8, Math.min(a.right - w, window.innerWidth - w - 8));
      const below = a.bottom + 8;
      const top = below + h > window.innerHeight - 8 ? Math.max(8, a.top - h - 8) : below;
      setPos({ top, left });
    };
    place();
    window.addEventListener('resize', place);
    window.addEventListener('scroll', place, true);
    return () => { window.removeEventListener('resize', place); window.removeEventListener('scroll', place, true); };
  }, [anchor]);
  useEffect(() => {
    const onDown = (e: PointerEvent) => {
      const t = e.target as Node;
      if (ref.current && !ref.current.contains(t) && !(anchor && anchor.contains(t))) onClose();
    };
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('pointerdown', onDown);
    window.addEventListener('keydown', onKey);
    return () => { document.removeEventListener('pointerdown', onDown); window.removeEventListener('keydown', onKey); };
  }, [onClose]);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true); setError(null);
    try {
      const r = await reviewDocument(doc.id, { por, data });
      try { localStorage.setItem(REVIEWER_KEY, por); } catch { /* segue */ }
      onDone(r.documento);
    } catch (err: any) { setError(err.message); setBusy(false); }
  };
  return createPortal(
    <form ref={ref} onSubmit={submit} role="dialog" aria-label={`Marcar "${doc.titulo}" como revisado`}
      style={{ top: pos?.top ?? -9999, left: pos?.left ?? -9999 }}
      className="fixed z-[65] w-72 bg-white rounded-xl border border-omni-line shadow-2xl p-4 text-left">
      <div className="text-sm font-bold text-omni-ink mb-3">Marcar como revisado</div>
      <label className={labelCls} htmlFor={`rev-por-${doc.id}`}>Quem revisou</label>
      <input id={`rev-por-${doc.id}`} className={`${inputCls} mb-3`} value={por} onChange={(e) => setPor(e.target.value)} required maxLength={80} autoFocus />
      <label className={labelCls} htmlFor={`rev-data-${doc.id}`}>Data</label>
      <input id={`rev-data-${doc.id}`} type="date" max={todayIso()} className={`${inputCls} mb-3`} value={data} onChange={(e) => setData(e.target.value)} />
      {error && <p role="alert" className="text-xs text-[#A3122E] bg-[#FDE7EA] rounded-lg px-2.5 py-1.5 mb-3">{error}</p>}
      <div className="flex justify-end gap-2">
        <button type="button" onClick={onClose} className={btnGhost}>Cancelar</button>
        <button type="submit" disabled={busy} className={btnPrimary}><Check className="w-4 h-4" />{busy ? 'Salvando…' : 'Confirmar'}</button>
      </div>
    </form>,
    document.body,
  );
};

/* ---------- Painel lateral: cadastro do documento ---------- */
interface FormState {
  titulo: string; link: string; area: string; tipo: string; prioridade: string; dono: string;
  ciclo_dias: string; ultima_revisao: string; revisado_por: string; trilha: string; posicao: string;
}

const DocDrawer: React.FC<{
  doc: ControlledDoc | null; opcoes: DocumentsResponse['opcoes']; trilhas: string[]; canEdit: boolean;
  onClose: () => void; onSaved: (msg: string, id?: string) => void; onUpload: (doc: ControlledDoc) => void;
}> = ({ doc, opcoes, trilhas, canEdit, onClose, onSaved, onUpload }) => {
  const [f, setF] = useState<FormState>(() => ({
    titulo: doc?.titulo || '', link: doc?.link || '', area: doc?.area || 'MarTech', tipo: doc?.tipo || 'Guia',
    prioridade: doc?.prioridade || 'Normal', dono: doc?.dono || '', ciclo_dias: String(doc?.ciclo_dias || 90),
    ultima_revisao: doc?.ultima_revisao || todayIso(), revisado_por: doc?.revisado_por || '',
    trilha: doc?.trilha || '', posicao: doc?.posicao ? String(doc.posicao) : '',
  }));
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const set = (k: keyof FormState) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setF({ ...f, [k]: e.target.value });
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true); setError(null);
    try {
      const payload = { ...f, ciclo_dias: Number(f.ciclo_dias), posicao: f.posicao === '' ? null : Number(f.posicao) };
      if (doc) { await updateDocument(doc.id, payload); onSaved('Cadastro salvo', doc.id); }
      else { const r = await createDocument(payload); onSaved('Documento cadastrado', r.documento?.id); }
    } catch (err: any) { setError(err.message); setSaving(false); }
  };
  const remove = async () => {
    if (!doc) return;
    setSaving(true); setError(null);
    try { await deleteDocument(doc.id); onSaved('Documento excluído'); } catch (err: any) { setError(err.message); setSaving(false); }
  };

  const autoTrilha = trilhaDoDoc({ trilha: '', tipo: f.tipo });
  const ro = !canEdit;
  const dl = doc ? docDeadline(doc) : null;

  return (
    <div className="fixed inset-0 z-[60] bg-black/25" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <aside role="dialog" aria-modal="true" aria-label={doc ? doc.titulo : 'Cadastrar documento'}
        className="absolute right-0 top-0 h-full w-full max-w-[440px] bg-white shadow-2xl flex flex-col">
        <div className="flex items-start gap-3 px-6 pt-6 pb-3">
          <div className="flex-1 min-w-0">
            <h2 className="text-lg font-bold text-omni-ink leading-snug break-words">{doc ? doc.titulo : 'Cadastrar documento'}</h2>
            {doc && dl && (
              <div className="flex flex-wrap gap-1.5 mt-2">
                <Pill bg={DOC_STATUS[dl.key].bg} fg={DOC_STATUS[dl.key].fg} dot={DOC_STATUS[dl.key].color}>{revisaoLabel({ ...doc, ...dl })}</Pill>
                {doc.conteudo_id
                  ? <Pill bg="#E3F3EA" fg="#14623D">importado {doc.conteudo_em ? new Date(doc.conteudo_em).toLocaleDateString('pt-BR') : ''}</Pill>
                  : <Pill bg="#EEF0F3" fg="#5B616E">sem conteúdo</Pill>}
                {doc.status_confluence && <Pill bg="#EEF0F3" fg="#5B616E">Confluence: {doc.status_confluence}</Pill>}
              </div>
            )}
          </div>
          <button type="button" onClick={onClose} aria-label="Fechar" className="w-8 h-8 rounded-lg flex items-center justify-center text-omni-muted hover:bg-omni-mist shrink-0"><X className="w-4 h-4" /></button>
        </div>

        <form onSubmit={submit} className="flex-1 overflow-y-auto px-6 pb-6 space-y-3">
          {!doc && (
            <p className="text-xs text-omni-muted">Se o documento já tem página no Confluence, prefira <b>Importar do Confluence</b>: o cadastro sai preenchido.</p>
          )}
          <div><label className={labelCls} htmlFor="doc-titulo">Nome do documento</label>
            <input id="doc-titulo" className={inputCls} value={f.titulo} onChange={set('titulo')} required maxLength={200} disabled={ro} /></div>
          <div><label className={labelCls} htmlFor="doc-link">Link no Confluence</label>
            {ro && f.link
              ? <a href={f.link} target="_blank" rel="noreferrer" className="text-sm text-omni-bordo hover:underline break-all inline-flex items-center gap-1">{f.link}<ExternalLink className="w-3 h-3 shrink-0" /></a>
              : <input id="doc-link" className={inputCls} value={f.link} onChange={set('link')} placeholder="https://confluence.bradesco.com.br:8443/..." disabled={ro} />}
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div><label className={labelCls} htmlFor="doc-tipo">Tipo</label>
              <SeletorComBusca rotulo="Tipo" className="w-full" ativo={false} valor={f.tipo} onChange={(v) => setF({ ...f, tipo: v })} desabilitado={ro} opcoes={opcoes.tipos.map((o) => ({ valor: o, rotulo: o }))} /></div>
            <div><label className={labelCls} htmlFor="doc-area">Área</label>
              <SeletorComBusca rotulo="Área" className="w-full" ativo={false} valor={f.area} onChange={(v) => setF({ ...f, area: v })} desabilitado={ro} opcoes={opcoes.areas.map((o) => ({ valor: o, rotulo: o }))} /></div>
            <div><label className={labelCls} htmlFor="doc-dono">Dono</label>
              <input id="doc-dono" className={inputCls} value={f.dono} onChange={set('dono')} placeholder="Sem dono" maxLength={80} disabled={ro} /></div>
            <div><label className={labelCls} htmlFor="doc-ciclo">Ciclo de revisão (dias)</label>
              <input id="doc-ciclo" type="number" min={7} max={730} className={inputCls} value={f.ciclo_dias} onChange={set('ciclo_dias')} disabled={ro} /></div>
            <div><label className={labelCls} htmlFor="doc-prio">Prioridade</label>
              <SeletorComBusca rotulo="Prioridade" className="w-full" ativo={false} valor={f.prioridade} onChange={(v) => setF({ ...f, prioridade: v })} desabilitado={ro} opcoes={opcoes.prioridades.map((o) => ({ valor: o, rotulo: o }))} /></div>
            <div />
            <div><label className={labelCls} htmlFor="doc-trilha">Trilha</label>
              <input id="doc-trilha" list="doc-trilhas" className={inputCls} value={f.trilha} onChange={set('trilha')} placeholder={`${autoTrilha} (automática)`} maxLength={60} disabled={ro} />
              <datalist id="doc-trilhas">{trilhas.map((t) => <option key={t} value={t} />)}</datalist></div>
            <div><label className={labelCls} htmlFor="doc-pos">Posição na trilha</label>
              <input id="doc-pos" type="number" min={1} max={999} className={inputCls} value={f.posicao} onChange={set('posicao')} placeholder="pelo nome" disabled={ro} /></div>
          </div>
          {!doc && (
            <div className="grid grid-cols-2 gap-3">
              <div><label className={labelCls} htmlFor="doc-rev">Última revisão</label>
                <input id="doc-rev" type="date" max={todayIso()} className={inputCls} value={f.ultima_revisao} onChange={set('ultima_revisao')} /></div>
              <div><label className={labelCls} htmlFor="doc-por">Revisado por</label>
                <input id="doc-por" className={inputCls} value={f.revisado_por} onChange={set('revisado_por')} maxLength={80} /></div>
            </div>
          )}

          {doc && (
            <div className="pt-2">
              <div className="text-sm font-bold text-omni-ink mb-1.5">Histórico de revisões</div>
              {(doc.historico || []).length === 0
                ? <p className="text-xs text-omni-muted">Nenhuma revisão registrada ainda.</p>
                : <ul className="text-sm text-omni-ink-secondary space-y-1">{(doc.historico || []).slice(0, 8).map((h, i) => <li key={i}>{formatShortDate(h.data)} · {h.por}</li>)}</ul>}
            </div>
          )}

          {error && <p role="alert" className="text-sm text-[#A3122E] bg-[#FDE7EA] rounded-lg px-3 py-2">{error}</p>}

          {canEdit && (
            <div className="flex flex-wrap items-center gap-2 pt-3">
              {doc && <button type="button" onClick={() => onUpload(doc)} className={btnGhost}><Upload className="w-4 h-4" />{doc.conteudo_id ? 'Trocar conteúdo' : 'Subir conteúdo'}</button>}
              {doc && !confirmDelete && (
                <button type="button" onClick={() => setConfirmDelete(true)} className={`${btn} text-[#A3122E] hover:bg-[#FDE7EA]`}><Trash2 className="w-4 h-4" />Excluir</button>
              )}
              <div className="flex-1" />
              <button type="submit" disabled={saving} className={btnPrimary}><Check className="w-4 h-4" />{saving ? 'Salvando…' : doc ? 'Salvar' : 'Cadastrar'}</button>
            </div>
          )}
          {doc && confirmDelete && (
            <div className="rounded-xl border border-[#F6D3D9] bg-[#FFF6F7] px-4 py-3 text-sm">
              <p className="text-omni-ink">Excluir <b>{doc.titulo}</b>{doc.conteudo_id ? ' e o conteúdo importado dele (sai também de Padrões e Trilhas)' : ''}?</p>
              <div className="flex justify-end gap-2 mt-2">
                <button type="button" onClick={() => setConfirmDelete(false)} className={btnGhost}>Cancelar</button>
                <button type="button" onClick={remove} disabled={saving} className={`${btn} bg-[#C21D33] text-white`}>Excluir</button>
              </div>
            </div>
          )}
        </form>
      </aside>
    </div>
  );
};

/* ---------- Tela ---------- */
export const DocumentControlView: React.FC = () => {
  const navigate = useNavigate();
  const [data, setData] = useState<DocumentsResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [filtro, setFiltro] = useState<Filtro>('todos');
  const [drawer, setDrawer] = useState<ControlledDoc | 'novo' | null>(null);
  const [importing, setImporting] = useState<ControlledDoc | 'varios' | null>(null);
  const [reviewing, setReviewing] = useState<string | null>(null);
  const [reviewAnchor, setReviewAnchor] = useState<HTMLElement | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [fresh, setFresh] = useState<Record<string, 'revisado' | 'importado'>>({});

  const load = useCallback(() => {
    fetchDocuments().then((d) => { setData(d); setError(null); }).catch((e) => setError(e.message));
  }, []);
  useEffect(load, [load]);

  const docs = data?.documentos || [];
  const trilhas = useMemo(() => montarTrilhas(docs), [docs]);
  const rows: Row[] = useMemo(() => docs.map((d) => ({ ...d, ...docDeadline(d) }))
    .sort((a, b) => STATUS_ORDER[a.key] - STATUS_ORDER[b.key] || a.daysLeft - b.daysLeft || a.titulo.localeCompare(b.titulo, 'pt-BR')), [docs]);
  const count = {
    todos: rows.length,
    vencido: rows.filter((r) => r.key === 'vencido').length,
    em_breve: rows.filter((r) => r.key === 'em_breve').length,
    sem_conteudo: rows.filter((r) => !r.conteudo_id).length,
  };
  const filtrados = rows.filter((r) => filtro === 'todos' || (filtro === 'sem_conteudo' ? !r.conteudo_id : r.key === filtro));
  // Ordenar clicando no título da coluna
  const ordem = useOrdenacao(filtrados, {
    documento: (r) => r.titulo, tipo: (r) => r.tipo, dono: (r) => r.dono, revisao: (r) => r.nextReview,
    conteudo: (r) => (r.conteudo_id ? r.conteudo_em || 'sim' : ''), trilha: (r) => r.trilha,
  });
  const visible = ordem.ordenada;
  const titulo = tituloDe(ordem);
  const canEdit = Boolean(data?.podeEditar);

  const done = (msg: string, ids: string[] = [], kind: 'revisado' | 'importado' = 'importado') => {
    setDrawer(null); setImporting(null); setReviewing(null);
    setToast(msg);
    if (ids.length) setFresh((cur) => ({ ...cur, ...Object.fromEntries(ids.map((id) => [id, kind])) }));
    load();
  };
  const ler = (d: ControlledDoc) => navigate(`${ROUTES.guia}?doc=${encodeURIComponent(d.id)}&de=documentos`);

  const chips: { id: Filtro; label: string; n: number; bg: string; fg: string }[] = [
    { id: 'todos', label: 'Todos', n: count.todos, bg: '#1A1D24', fg: '#fff' },
    { id: 'vencido', label: 'Vencidos', n: count.vencido, bg: DOC_STATUS.vencido.bg, fg: DOC_STATUS.vencido.fg },
    { id: 'em_breve', label: `Vencem em ${AVISO_DIAS} dias`, n: count.em_breve, bg: DOC_STATUS.em_breve.bg, fg: DOC_STATUS.em_breve.fg },
    { id: 'sem_conteudo', label: 'Sem conteúdo', n: count.sem_conteudo, bg: '#EEF0F3', fg: '#3A404C' },
  ];

  // Com a lista vazia, as ações ficam só no centro da tela (um lugar para cada coisa).
  const actions = canEdit && rows.length > 0 ? (
    <>
      <Botao icone={Plus} onClick={() => setDrawer('novo')}>Cadastrar</Botao>
      <Botao tipo="primario" icone={Upload} onClick={() => setImporting('varios')}>Importar do Confluence</Botao>
    </>
  ) : null;

  // Sem documento, "0 documentos · 0 vencidos" não diz nada: mostra para que serve a tela.
  const subtitle = data && count.todos > 0
    ? `${count.todos} ${count.todos === 1 ? 'documento' : 'documentos'} · ${count.vencido} ${count.vencido === 1 ? 'vencido' : 'vencidos'} · ${count.sem_conteudo} sem conteúdo`
    : 'Documentação da MarTech com dono, ciclo de revisão e conteúdo do Confluence.';

  return (
    <div className="w-full max-w-[1400px] mx-auto px-4 sm:px-8 pb-16">
      <PageHeader title="Documentos" caminho={["Governança", "Documentação"]} subtitle={subtitle} actions={actions} />

      {error && <p role="alert" className="mb-4 text-sm text-[#A3122E] bg-[#FDE7EA] rounded-lg px-4 py-3">{error}</p>}

      {data && rows.length === 0 && (
        <div className="bg-white border border-omni-line rounded-2xl p-12 text-center">
          <FileText className="w-10 h-10 mx-auto text-omni-muted opacity-40" aria-hidden="true" />
          <p className="mt-3 text-sm font-semibold text-omni-ink">Nenhum documento ainda.</p>
          <p className="mt-1 text-sm text-omni-muted max-w-md mx-auto">
            {canEdit
              ? 'Importe as páginas do Confluence com o Extrator OMNI. O cadastro sai preenchido e o conteúdo vai para Padrões e Trilhas.'
              : 'O cadastro é feito pelos editores do OMNI.'}
          </p>
          {canEdit && (
            <div className="mt-5 flex flex-wrap items-center justify-center gap-2">
              <Botao tipo="primario" icone={Upload} onClick={() => setImporting('varios')}>Importar do Confluence</Botao>
              <Botao icone={Plus} onClick={() => setDrawer('novo')}>Cadastrar à mão</Botao>
            </div>
          )}
        </div>
      )}

      {rows.length > 0 && (
        <>
          <div className="flex flex-wrap gap-2 mb-3" role="group" aria-label="Filtrar documentos">
            {chips.filter((c) => c.id === 'todos' || c.n > 0 || filtro === c.id).map((c) => {
              const on = filtro === c.id;
              return (
                <button key={c.id} type="button" onClick={() => setFiltro(c.id)} aria-pressed={on}
                  style={on ? { background: '#1A1D24', color: '#fff' } : { background: c.id === 'todos' ? '#fff' : c.bg, color: c.id === 'todos' ? '#1A1D24' : c.fg }}
                  className={`h-8 px-3 rounded-full text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer border ${on ? 'border-transparent' : 'border-omni-line'}`}>
                  {c.label}<span className="opacity-70 tabular-nums">{c.n}</span>
                </button>
              );
            })}
          </div>

          {!canEdit && (
            <p className="mb-3 text-xs text-omni-muted">Somente consulta. Cadastro, importação e revisões são feitos pelo responsável pelo OMNI.</p>
          )}

          <div className="bg-white border border-omni-line rounded-2xl">
            <div className="overflow-x-auto">
              <table className="w-full min-w-[980px] text-sm">
                <thead>
                  <tr className="text-left text-[11px] font-semibold text-omni-muted bg-[#FAFBFC] border-b border-omni-line">
                    {titulo('documento', 'Documento', { className: 'px-4 py-2.5 rounded-tl-2xl w-[32%]' })}
                    {titulo('tipo', 'Tipo', { className: 'px-3 py-2.5' })}
                    {titulo('dono', 'Dono', { className: 'px-3 py-2.5' })}
                    {titulo('revisao', 'Revisão', { className: 'px-3 py-2.5' })}
                    {titulo('conteudo', 'Conteúdo', { className: 'px-3 py-2.5' })}
                    {titulo('trilha', 'Trilha', { className: 'px-3 py-2.5' })}
                    <th className="px-4 py-2.5 rounded-tr-2xl"><span className="sr-only">Ações</span></th>
                  </tr>
                </thead>
                <tbody>
                  {visible.map((r) => {
                    const ty = DOC_TYPE_COLORS[r.tipo] || DOC_TYPE_COLORS['Guia'];
                    const st = DOC_STATUS[r.key];
                    const pos = posicaoNaTrilha(trilhas, r.id);
                    const isFresh = fresh[r.id];
                    return (
                      <tr key={r.id} className={`border-b border-omni-line-subtle last:border-0 align-middle ${isFresh ? 'bg-[#F3FBF7]' : ''}`}>
                        <td className="px-4 py-3">
                          <button type="button" onClick={() => setDrawer(r)} className="text-left font-semibold text-omni-ink hover:text-omni-rubi cursor-pointer" title="Abrir cadastro">
                            {r.titulo}
                          </button>
                          <div className="text-[11px] text-omni-muted mt-0.5">
                            {fresh[r.id] === 'revisado' ? `Revisado hoje${r.revisado_por ? ` por ${r.revisado_por}` : ''}` : `Revisado ${formatShortDate(r.ultima_revisao)}${r.revisado_por ? ` por ${r.revisado_por}` : ''}`}
                          </div>
                        </td>
                        <td className="px-3 py-3"><Pill bg={ty.bg} fg={ty.fg}>{r.tipo}</Pill></td>
                        <td className="px-3 py-3">
                          <div className="flex items-center gap-2 min-w-0">
                            <Avatar name={r.dono} />
                            <span className={`text-xs truncate max-w-[110px] ${r.dono ? 'text-omni-ink' : 'text-[#8A909C]'}`}>{r.dono || 'Sem dono'}</span>
                          </div>
                        </td>
                        <td className="px-3 py-3" title={`Próxima revisão: ${formatShortDate(r.nextReview)}`}>
                          <Pill bg={st.bg} fg={st.fg} dot={st.color}>{fresh[r.id] === 'revisado' ? 'em dia · revisado hoje' : revisaoLabel(r)}</Pill>
                        </td>
                        <td className="px-3 py-3">
                          {r.conteudo_id
                            ? <Pill bg="#E3F3EA" fg="#14623D">{fresh[r.id] === 'importado' ? 'importado agora' : `importado ${r.conteudo_em ? new Date(r.conteudo_em).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' }) : ''}`}</Pill>
                            : <Pill bg="#EEF0F3" fg="#5B616E">sem conteúdo</Pill>}
                        </td>
                        <td className="px-3 py-3 text-xs whitespace-nowrap">
                          <span className={trilhaAutomatica(r) ? 'text-omni-muted' : 'text-omni-ink'} title={trilhaAutomatica(r) ? 'Trilha automática pelo tipo' : undefined}>
                            {trilhaDoDoc(r)}{pos ? ` · ${pos.index + 1}` : ''}
                          </span>
                        </td>
                        <td className="px-4 py-3">
                          <div className="flex items-center justify-end gap-2 relative">
                            {r.conteudo_id ? (
                              <button type="button" onClick={() => ler(r)} className={btnGhost} title="Ler na trilha"><BookOpen className="w-3.5 h-3.5" />Ler</button>
                            ) : canEdit ? (
                              <button type="button" onClick={() => setImporting(r)} className={btnGhost} title="Subir o arquivo do extrator deste documento"><Upload className="w-3.5 h-3.5" />Subir</button>
                            ) : null}
                            {canEdit && (
                              <button type="button" aria-expanded={reviewing === r.id}
                                onClick={(e) => { setReviewAnchor(e.currentTarget); setReviewing(reviewing === r.id ? null : r.id); }}
                                title={r.key === 'em_dia' ? `Revisado em ${formatShortDate(r.ultima_revisao)}. Clique para registrar uma nova revisão.` : 'Registrar a revisão deste documento'}
                                className={r.key === 'em_dia' ? `${btn} border border-[#A7E3C7] bg-[#E3F3EA] text-[#14623D] hover:bg-[#D3EEDF]` : btnGhost}>
                                {r.key === 'em_dia' ? <><CheckCheck className="w-3.5 h-3.5" />Revisado</> : <><Check className="w-3.5 h-3.5" />Revisar</>}
                              </button>
                            )}
                            {reviewing === r.id && (
                              <ReviewPopover doc={r} anchor={reviewAnchor} onClose={() => setReviewing(null)}
                                onDone={(d) => done(`Revisão registrada. Próxima em ${formatShortDate(docDeadline(d).nextReview)}`, [d.id], 'revisado')} />
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                  {visible.length === 0 && (
                    <tr><td colSpan={7} className="px-4 py-10 text-center text-sm text-omni-muted">Nenhum documento neste filtro.</td></tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>

          <p className="mt-4 text-xs text-omni-muted">
            Editar a página no Confluence não conta como revisão: a revisão é registrada aqui ou vem do quadro de controle da página, quando o arquivo é importado.
          </p>
        </>
      )}

      {drawer && data && (
        <DocDrawer key={drawer === 'novo' ? 'novo' : drawer.id} doc={drawer === 'novo' ? null : drawer} opcoes={data.opcoes}
          trilhas={trilhas.map((t) => t.nome).filter((n) => n !== 'Outros documentos')} canEdit={canEdit}
          onClose={() => setDrawer(null)} onSaved={(msg) => done(msg)}
          onUpload={(d) => { setDrawer(null); setImporting(d); }} />
      )}
      {importing && (
        <ImportDialog alvo={importing === 'varios' ? null : importing} onClose={() => setImporting(null)}
          onDone={(msg, ids) => done(msg, ids, 'importado')} />
      )}
      {toast && <Toast text={toast} onDone={() => setToast(null)} />}
    </div>
  );
};
