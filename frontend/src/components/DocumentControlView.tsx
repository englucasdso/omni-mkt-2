import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Check, ChevronRight, Columns3, ExternalLink, FileText, Flag, List, Pencil, Plus, Trash2, X } from 'lucide-react';
import { PageHeader } from './PageHeader';
import {
  fetchDocuments, createDocument, updateDocument, reviewDocument, deleteDocument, DocumentsResponse,
} from '../services/api';
import {
  ControlledDoc, DocStatusKey, DOC_STATUS, DOC_TYPE_COLORS, DOC_AREA_COLORS, PRIORITY_COLORS, AVISO_DIAS,
  docDeadline, formatShortDate, initials, avatarColor,
} from '../domain/documentos/status';

const GROUP_ORDER: DocStatusKey[] = ['vencido', 'em_breve', 'em_dia'];
const PRIORITY_RANK: Record<string, number> = { Urgente: 0, Alta: 1, Normal: 2, Baixa: 3 };
const REVIEWER_KEY = 'omni_revisor';
const todayIso = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

type Row = ControlledDoc & ReturnType<typeof docDeadline>;

/* ---------- Pequenas peças visuais ---------- */
const Avatar: React.FC<{ name: string; size?: number }> = ({ name, size = 28 }) => {
  const style: React.CSSProperties = { width: size, height: size, fontSize: size * 0.39 };
  if (!name) {
    return (
      <span title="Sem dono" style={style}
        className="rounded-full border-2 border-dashed border-[#C3C8D1] text-[#8A909C] font-bold flex items-center justify-center shrink-0">+</span>
    );
  }
  return (
    <span title={name} style={{ ...style, background: avatarColor(name) }}
      className="rounded-full text-white font-bold flex items-center justify-center shrink-0">{initials(name)}</span>
  );
};

const Chip: React.FC<{ bg: string; fg: string; children: React.ReactNode; className?: string }> = ({ bg, fg, children, className = '' }) => (
  <span style={{ background: bg, color: fg }} className={`inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold whitespace-nowrap ${className}`}>{children}</span>
);

const StatusPill: React.FC<{ k: DocStatusKey }> = ({ k }) => {
  const s = DOC_STATUS[k];
  return (
    <span style={{ background: s.bg, color: s.fg }} className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-semibold whitespace-nowrap">
      <span style={{ background: s.color }} className="w-[7px] h-[7px] rounded-full" />{s.label}
    </span>
  );
};

const PriorityFlag: React.FC<{ p: string }> = ({ p }) => (
  <span style={{ color: PRIORITY_COLORS[p] || '#6B7180' }} className="inline-flex items-center gap-1.5 text-xs font-semibold">
    <Flag className="w-3.5 h-3.5" fill="currentColor" aria-hidden="true" />{p}
  </span>
);

const CycleBar: React.FC<{ row: Row }> = ({ row }) => (
  <div>
    <div className="h-2 rounded-full bg-[#EEF0F3] overflow-hidden">
      <div style={{ width: `${row.pct}%`, background: DOC_STATUS[row.key].color }} className="h-full rounded-full" />
    </div>
    <div className="text-[11px] text-omni-muted mt-1">{Math.min(row.daysSince, 999)} de {row.ciclo_dias} dias</div>
  </div>
);

const dueHint = (row: Row) =>
  row.daysLeft < 0 ? `atrasado ${-row.daysLeft} dias` : row.daysLeft === 0 ? 'vence hoje' : `em ${row.daysLeft} dias`;
const dueColor = (k: DocStatusKey) => (k === 'vencido' ? '#C21D33' : k === 'em_breve' ? '#8A4B00' : undefined);

const DocTitle: React.FC<{ row: Row; className?: string }> = ({ row, className = '' }) =>
  row.link ? (
    <a href={row.link} target="_blank" rel="noopener noreferrer" title={`${row.titulo} (abrir no Confluence)`}
      className={`font-semibold text-omni-ink hover:text-omni-rubi flex items-center gap-1 min-w-0 ${className}`}>
      <span className="truncate">{row.titulo}</span><ExternalLink className="w-3 h-3 shrink-0 opacity-50" aria-hidden="true" />
    </a>
  ) : (
    <span title={row.titulo} className={`block font-semibold text-omni-ink truncate ${className}`}>{row.titulo}</span>
  );

/* ---------- Janela de cadastro / edição ---------- */
interface FormState {
  titulo: string; link: string; area: string; tipo: string; prioridade: string;
  dono: string; ciclo_dias: string; ultima_revisao: string; revisado_por: string;
}

const inputCls = 'w-full h-9 px-3 rounded-lg border border-omni-line bg-white text-sm text-omni-ink focus:outline-none focus:ring-2 focus:ring-omni-rubi/20 focus:border-omni-rubi';
const labelCls = 'block text-xs font-semibold text-omni-ink-secondary mb-1';

const Modal: React.FC<{ title: string; onClose: () => void; children: React.ReactNode }> = ({ title, onClose, children }) => {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  return (
  <div className="fixed inset-0 z-[60] bg-black/40 flex items-center justify-center p-4" role="dialog" aria-modal="true" aria-label={title}
    onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
    <div className="bg-white rounded-2xl shadow-2xl w-full max-w-lg max-h-[90vh] overflow-y-auto">
      <div className="flex items-center justify-between px-5 pt-5 pb-3">
        <h2 className="text-base font-bold text-omni-ink">{title}</h2>
        <button type="button" onClick={onClose} aria-label="Fechar"
          className="w-8 h-8 rounded-lg flex items-center justify-center text-omni-muted hover:bg-omni-mist"><X className="w-4 h-4" /></button>
      </div>
      <div className="px-5 pb-5">{children}</div>
    </div>
  </div>
  );
};

const DocumentForm: React.FC<{
  doc: ControlledDoc | null; opcoes: DocumentsResponse['opcoes'];
  onSaved: () => void; onClose: () => void;
}> = ({ doc, opcoes, onSaved, onClose }) => {
  const [f, setF] = useState<FormState>(() => ({
    titulo: doc?.titulo || '', link: doc?.link || '', area: doc?.area || 'MarTech', tipo: doc?.tipo || 'Guia',
    prioridade: doc?.prioridade || 'Normal', dono: doc?.dono || '', ciclo_dias: String(doc?.ciclo_dias || 90),
    ultima_revisao: doc?.ultima_revisao || todayIso(), revisado_por: doc?.revisado_por || '',
  }));
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const set = (k: keyof FormState) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setF({ ...f, [k]: e.target.value });

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true); setError(null);
    try {
      const payload = { ...f, ciclo_dias: Number(f.ciclo_dias) };
      if (doc) await updateDocument(doc.id, payload); else await createDocument(payload);
      onSaved();
    } catch (err: any) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  };

  const remove = async () => {
    if (!doc) return;
    setSaving(true); setError(null);
    try { await deleteDocument(doc.id); onSaved(); } catch (err: any) { setError(err.message); setSaving(false); }
  };

  return (
    <Modal title={doc ? 'Editar documento' : 'Adicionar documento'} onClose={onClose}>
      <form onSubmit={submit} className="space-y-3">
        <div><label className={labelCls} htmlFor="doc-titulo">Nome do documento</label>
          <input id="doc-titulo" className={inputCls} value={f.titulo} onChange={set('titulo')} required maxLength={200} autoFocus /></div>
        <div><label className={labelCls} htmlFor="doc-link">Link no Confluence</label>
          <input id="doc-link" className={inputCls} value={f.link} onChange={set('link')} placeholder="https://confluence.bradesco.com.br:8443/..." /></div>
        <div className="grid grid-cols-3 gap-3">
          <div><label className={labelCls} htmlFor="doc-tipo">Tipo</label>
            <select id="doc-tipo" className={inputCls} value={f.tipo} onChange={set('tipo')}>{opcoes.tipos.map((o) => <option key={o}>{o}</option>)}</select></div>
          <div><label className={labelCls} htmlFor="doc-area">Área</label>
            <select id="doc-area" className={inputCls} value={f.area} onChange={set('area')}>{opcoes.areas.map((o) => <option key={o}>{o}</option>)}</select></div>
          <div><label className={labelCls} htmlFor="doc-prio">Prioridade</label>
            <select id="doc-prio" className={inputCls} value={f.prioridade} onChange={set('prioridade')}>{opcoes.prioridades.map((o) => <option key={o}>{o}</option>)}</select></div>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div><label className={labelCls} htmlFor="doc-dono">Responsável</label>
            <input id="doc-dono" className={inputCls} value={f.dono} onChange={set('dono')} placeholder="Sem dono" maxLength={80} /></div>
          <div><label className={labelCls} htmlFor="doc-ciclo">Ciclo de revisão (dias)</label>
            <input id="doc-ciclo" type="number" min={7} max={730} className={inputCls} value={f.ciclo_dias} onChange={set('ciclo_dias')} /></div>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div><label className={labelCls} htmlFor="doc-rev">Última revisão</label>
            <input id="doc-rev" type="date" max={todayIso()} className={inputCls} value={f.ultima_revisao} onChange={set('ultima_revisao')} /></div>
          <div><label className={labelCls} htmlFor="doc-por">Revisado por</label>
            <input id="doc-por" className={inputCls} value={f.revisado_por} onChange={set('revisado_por')} maxLength={80} /></div>
        </div>
        {error && <p role="alert" className="text-sm text-[#A3122E] bg-[#FDE7EA] rounded-lg px-3 py-2">{error}</p>}
        <div className="flex items-center gap-2 pt-2">
          {doc && !confirmDelete && (
            <button type="button" onClick={() => setConfirmDelete(true)} disabled={saving}
              className="h-9 px-3 rounded-lg text-sm font-semibold text-[#A3122E] hover:bg-[#FDE7EA] inline-flex items-center gap-1.5"><Trash2 className="w-4 h-4" />Excluir</button>
          )}
          {doc && confirmDelete && (
            <button type="button" onClick={remove} disabled={saving}
              className="h-9 px-3 rounded-lg text-sm font-semibold bg-[#C21D33] text-white">Confirmar exclusão</button>
          )}
          <div className="flex-1" />
          <button type="button" onClick={onClose} className="h-9 px-4 rounded-lg text-sm font-semibold border border-omni-line text-omni-ink hover:bg-omni-mist">Cancelar</button>
          <button type="submit" disabled={saving} className="h-9 px-4 rounded-lg text-sm font-semibold bg-omni-rubi text-white hover:bg-omni-bordo disabled:opacity-60">
            {saving ? 'Salvando…' : doc ? 'Salvar alterações' : 'Adicionar documento'}
          </button>
        </div>
      </form>
    </Modal>
  );
};

/* ---------- Janela de revisão ---------- */
const ReviewForm: React.FC<{ doc: ControlledDoc; onSaved: () => void; onClose: () => void }> = ({ doc, onSaved, onClose }) => {
  const [por, setPor] = useState(() => { try { return localStorage.getItem(REVIEWER_KEY) || ''; } catch { return ''; } });
  const [data, setData] = useState(todayIso());
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true); setError(null);
    try {
      await reviewDocument(doc.id, { por, data });
      try { localStorage.setItem(REVIEWER_KEY, por); } catch { /* sem armazenamento: segue */ }
      onSaved();
    } catch (err: any) { setError(err.message); setSaving(false); }
  };
  return (
    <Modal title="Marcar como revisado" onClose={onClose}>
      <p className="text-sm text-omni-ink-secondary mb-3"><strong className="text-omni-ink">{doc.titulo}</strong> volta para o início do ciclo de {doc.ciclo_dias} dias.</p>
      <form onSubmit={submit} className="space-y-3">
        <div className="grid grid-cols-2 gap-3">
          <div><label className={labelCls} htmlFor="rev-por">Quem revisou</label>
            <input id="rev-por" className={inputCls} value={por} onChange={(e) => setPor(e.target.value)} required maxLength={80} autoFocus /></div>
          <div><label className={labelCls} htmlFor="rev-data">Data da revisão</label>
            <input id="rev-data" type="date" max={todayIso()} className={inputCls} value={data} onChange={(e) => setData(e.target.value)} /></div>
        </div>
        {doc.historico && doc.historico.length > 0 && (
          <div className="text-xs text-omni-muted">
            Revisões anteriores: {doc.historico.slice(0, 3).map((h) => `${formatShortDate(h.data)} (${h.por})`).join(' · ')}
          </div>
        )}
        {error && <p role="alert" className="text-sm text-[#A3122E] bg-[#FDE7EA] rounded-lg px-3 py-2">{error}</p>}
        <div className="flex justify-end gap-2 pt-2">
          <button type="button" onClick={onClose} className="h-9 px-4 rounded-lg text-sm font-semibold border border-omni-line text-omni-ink hover:bg-omni-mist">Cancelar</button>
          <button type="submit" disabled={saving} className="h-9 px-4 rounded-lg text-sm font-semibold bg-[#1F8A55] text-white disabled:opacity-60">{saving ? 'Salvando…' : 'Marcar como revisado'}</button>
        </div>
      </form>
    </Modal>
  );
};

/* ---------- Tela ---------- */
const GRID = 'grid grid-cols-[minmax(220px,2fr)_140px_130px_100px_120px_130px_100px_64px_40px] items-center';

export const DocumentControlView: React.FC = () => {
  const [data, setData] = useState<DocumentsResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [view, setView] = useState<'lista' | 'quadro'>('lista');
  const [closed, setClosed] = useState<Record<string, boolean>>({});
  const [editing, setEditing] = useState<ControlledDoc | 'novo' | null>(null);
  const [reviewing, setReviewing] = useState<ControlledDoc | null>(null);

  const load = useCallback(() => {
    fetchDocuments().then((d) => { setData(d); setError(null); }).catch((e) => setError(e.message));
  }, []);
  useEffect(load, [load]);

  const rows: Row[] = useMemo(() => (data?.documentos || []).map((d) => ({ ...d, ...docDeadline(d) })), [data]);
  const groups = useMemo(() => GROUP_ORDER.map((k) => ({
    key: k,
    rows: rows.filter((r) => r.key === k).sort((a, b) =>
      a.daysLeft - b.daysLeft || (PRIORITY_RANK[a.prioridade] ?? 9) - (PRIORITY_RANK[b.prioridade] ?? 9)),
  })), [rows]);

  const count = (k: DocStatusKey) => rows.filter((r) => r.key === k).length;
  const health = rows.length ? Math.round((count('em_dia') / rows.length) * 100) : 0;
  const semDono = rows.filter((r) => !r.dono).length;
  const canEdit = Boolean(data?.podeEditar);
  const afterSave = () => { setEditing(null); setReviewing(null); load(); };

  const actions = (
    <>
      <div className="flex gap-1 bg-white border border-omni-line rounded-lg p-1" role="group" aria-label="Visualização">
        {([['lista', 'Lista', List], ['quadro', 'Quadro', Columns3]] as const).map(([id, label, Icon]) => (
          <button key={id} type="button" onClick={() => setView(id)} aria-pressed={view === id}
            className={`h-8 px-3 rounded-md text-xs font-semibold inline-flex items-center gap-1.5 ${view === id ? 'bg-omni-ink text-white' : 'text-omni-ink-secondary hover:bg-omni-mist'}`}>
            <Icon className="w-3.5 h-3.5" />{label}
          </button>
        ))}
      </div>
      {canEdit && (
        <button type="button" onClick={() => setEditing('novo')}
          className="h-10 px-4 rounded-lg text-sm font-semibold bg-omni-rubi text-white hover:bg-omni-bordo inline-flex items-center gap-1.5">
          <Plus className="w-4 h-4" />Adicionar documento
        </button>
      )}
    </>
  );

  return (
    <div className="w-full max-w-[1400px] mx-auto px-4 sm:px-8 pb-16">
      <PageHeader title="Controle de documentos"
        subtitle="Documentação da MarTech com dono, ciclo de revisão e alerta quando passa do prazo."
        actions={actions} />

      {error && <p role="alert" className="mb-4 text-sm text-[#A3122E] bg-[#FDE7EA] rounded-lg px-4 py-3">{error}</p>}

      {data && !canEdit && rows.length > 0 && (
        <p className="mb-4 text-xs text-omni-muted">Somente consulta. O cadastro e as revisões são registrados pelo responsável pelo OMNI.</p>
      )}

      {data && rows.length === 0 && (
        <div className="bg-white border border-omni-line rounded-2xl p-12 text-center">
          <FileText className="w-10 h-10 mx-auto text-omni-muted opacity-40" aria-hidden="true" />
          <p className="mt-3 text-sm font-semibold text-omni-ink">Nenhum documento cadastrado ainda.</p>
          <p className="mt-1 text-sm text-omni-muted max-w-md mx-auto">
            {canEdit
              ? 'Cadastre as documentações da MarTech com dono e ciclo de revisão. O OMNI avisa quando cada uma passar do prazo.'
              : 'O cadastro é feito pelo responsável pelo OMNI, na máquina do servidor.'}
          </p>
          {canEdit && (
            <button type="button" onClick={() => setEditing('novo')}
              className="mt-5 h-10 px-4 rounded-lg text-sm font-semibold bg-omni-rubi text-white hover:bg-omni-bordo inline-flex items-center gap-1.5">
              <Plus className="w-4 h-4" />Adicionar documento
            </button>
          )}
        </div>
      )}

      {rows.length > 0 && (
        <>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-5">
            <div className="bg-white border border-omni-line rounded-2xl px-5 py-4">
              <div className="text-xs text-omni-muted">Saúde da documentação</div>
              <div className="flex items-center gap-3 mt-2">
                <div className="w-[54px] h-[54px] rounded-full flex items-center justify-center"
                  style={{ background: `conic-gradient(#1F8A55 0 ${health * 3.6}deg, #EEF0F3 ${health * 3.6}deg 360deg)` }}>
                  <div className="w-10 h-10 rounded-full bg-white flex items-center justify-center text-xs font-bold">{health}%</div>
                </div>
                <div className="text-xs text-omni-ink-secondary">{count('em_dia')} de {rows.length} em dia</div>
              </div>
            </div>
            {[
              { label: 'Vencidos', value: count('vencido'), color: '#E5484D', fg: '#C21D33' },
              { label: `Vencem em até ${AVISO_DIAS} dias`, value: count('em_breve'), color: '#F5A524', fg: '#8A4B00' },
              { label: 'Sem dono definido', value: semDono, color: '#8B8FA3', fg: undefined },
            ].map((c) => (
              <div key={c.label} className="bg-white border border-omni-line rounded-2xl px-5 py-4" style={{ borderTop: `4px solid ${c.color}` }}>
                <div className="text-xs text-omni-muted">{c.label}</div>
                <div className="text-3xl font-bold mt-1" style={{ color: c.fg }}>{c.value}</div>
              </div>
            ))}
          </div>

          {view === 'lista' ? (
            <div className="space-y-3">
              {groups.map((g) => {
                const s = DOC_STATUS[g.key];
                const open = !closed[g.key];
                return (
                  <section key={g.key} className="bg-white border border-omni-line rounded-2xl overflow-hidden">
                    <div className="px-4 py-3" style={{ borderLeft: `5px solid ${s.color}` }}>
                      <button type="button" onClick={() => setClosed({ ...closed, [g.key]: open })} aria-expanded={open}
                        className="inline-flex items-center gap-2.5 text-sm font-semibold text-omni-ink">
                        <ChevronRight className={`w-4 h-4 text-omni-muted transition-transform ${open ? 'rotate-90' : ''}`} aria-hidden="true" />
                        <span className="px-2.5 py-0.5 rounded-md text-white text-xs" style={{ background: s.color }}>{s.label}</span>
                        <span className="text-omni-muted font-medium">{g.rows.length} {g.rows.length === 1 ? 'documento' : 'documentos'}</span>
                      </button>
                    </div>
                    {open && g.rows.length > 0 && (
                      <div className="overflow-x-auto">
                        <div className="min-w-[1060px]">
                          <div className={`${GRID} h-9 bg-[#FAFBFC] border-t border-omni-line-subtle text-[11px] font-semibold text-omni-muted [&>div]:px-3`}>
                            <div>Documento</div><div>Responsável</div><div>Status</div><div>Prioridade</div><div>Próxima revisão</div><div>Ciclo</div><div>Tipo</div><div>Revisado</div><div />
                          </div>
                          {g.rows.map((r) => {
                            const ty = DOC_TYPE_COLORS[r.tipo] || DOC_TYPE_COLORS['Guia'];
                            const ar = DOC_AREA_COLORS[r.area] || DOC_AREA_COLORS['MarTech'];
                            return (
                              <div key={r.id} className={`${GRID} min-h-[54px] border-t border-omni-line-subtle text-sm [&>div]:px-3`}>
                                <div className="flex items-center gap-2.5 min-w-0">
                                  <span className="w-2.5 h-2.5 rounded-[3px] shrink-0" style={{ background: ty.dot }} />
                                  <div className="min-w-0">
                                    <DocTitle row={r} className="max-w-full" />
                                    <div className="mt-0.5"><Chip bg={ar.bg} fg={ar.fg}>{r.area}</Chip></div>
                                  </div>
                                </div>
                                <div className="flex items-center gap-2 min-w-0">
                                  <Avatar name={r.dono} />
                                  <span className={`text-xs truncate ${r.dono ? 'text-omni-ink' : 'text-[#8A909C]'}`}>{r.dono || 'Sem dono'}</span>
                                </div>
                                <div><StatusPill k={r.key} /></div>
                                <div><PriorityFlag p={r.prioridade} /></div>
                                <div>
                                  <div className="font-semibold" style={{ color: dueColor(r.key) }}>{formatShortDate(r.nextReview)}</div>
                                  <div className="text-[11px] text-omni-muted">{dueHint(r)}</div>
                                </div>
                                <div><CycleBar row={r} /></div>
                                <div><Chip bg={ty.bg} fg={ty.fg}>{r.tipo}</Chip></div>
                                <div>
                                  <button type="button" disabled={!canEdit} onClick={() => setReviewing(r)}
                                    aria-label={`Marcar "${r.titulo}" como revisado`}
                                    title={canEdit ? `Última revisão: ${formatShortDate(r.ultima_revisao)}${r.revisado_por ? ` por ${r.revisado_por}` : ''}` : 'Somente consulta'}
                                    className="w-6 h-6 rounded-md border-2 border-[#C3C8D1] bg-white flex items-center justify-center enabled:hover:border-[#1F8A55] enabled:cursor-pointer disabled:opacity-50">
                                    <Check className="w-3.5 h-3.5 text-[#1F8A55] opacity-0 hover:opacity-100" aria-hidden="true" />
                                  </button>
                                </div>
                                <div>
                                  {canEdit && (
                                    <button type="button" onClick={() => setEditing(r)} aria-label={`Editar "${r.titulo}"`}
                                      className="w-8 h-8 rounded-lg flex items-center justify-center text-omni-muted hover:bg-omni-mist hover:text-omni-ink">
                                      <Pencil className="w-4 h-4" />
                                    </button>
                                  )}
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    )}
                  </section>
                );
              })}
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4 items-start">
              {groups.map((g) => {
                const s = DOC_STATUS[g.key];
                return (
                  <div key={g.key} className="bg-[#ECEEF2] rounded-2xl p-3 space-y-2.5" style={{ borderTop: `4px solid ${s.color}` }}>
                    <div className="flex items-center gap-2 px-1">
                      <span className="px-2.5 py-0.5 rounded-md text-white text-xs font-semibold" style={{ background: s.color }}>{s.label}</span>
                      <span className="text-sm text-omni-muted">{g.rows.length}</span>
                    </div>
                    {g.rows.map((r) => {
                      const ty = DOC_TYPE_COLORS[r.tipo] || DOC_TYPE_COLORS['Guia'];
                      const ar = DOC_AREA_COLORS[r.area] || DOC_AREA_COLORS['MarTech'];
                      return (
                        <div key={r.id} className="bg-white rounded-xl border border-omni-line p-3 space-y-2.5">
                          <div className="flex gap-1.5 flex-wrap"><Chip bg={ty.bg} fg={ty.fg}>{r.tipo}</Chip><Chip bg={ar.bg} fg={ar.fg}>{r.area}</Chip></div>
                          <DocTitle row={r} className="text-sm" />
                          <div className="h-1.5 rounded-full bg-[#EEF0F3] overflow-hidden">
                            <div className="h-full" style={{ width: `${r.pct}%`, background: s.color }} />
                          </div>
                          <div className="flex items-center gap-2 text-xs">
                            <Avatar name={r.dono} size={24} />
                            <span className="font-semibold" style={{ color: dueColor(r.key) }}>{formatShortDate(r.nextReview)}</span>
                            <div className="flex-1" />
                            <PriorityFlag p={r.prioridade} />
                            {canEdit && (
                              <button type="button" onClick={() => setReviewing(r)} aria-label={`Marcar "${r.titulo}" como revisado`}
                                className="w-7 h-7 rounded-md border border-omni-line flex items-center justify-center text-[#1F8A55] hover:bg-[#E3F3EA]">
                                <Check className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                    {g.rows.length === 0 && <p className="text-xs text-omni-muted px-1 py-2">Nenhum documento.</p>}
                  </div>
                );
              })}
            </div>
          )}

          <p className="mt-4 text-xs text-omni-muted">
            Editar uma página no Confluence não conta como revisão: a revisão é registrada aqui, com quem revisou e quando.
          </p>
        </>
      )}

      {editing && data && (
        <DocumentForm doc={editing === 'novo' ? null : editing} opcoes={data.opcoes} onSaved={afterSave} onClose={() => setEditing(null)} />
      )}
      {reviewing && <ReviewForm doc={reviewing} onSaved={afterSave} onClose={() => setReviewing(null)} />}
    </div>
  );
};
