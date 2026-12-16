import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ArrowUpRight, ChevronRight, CircleHelp, RefreshCw, Search, TriangleAlert, X } from 'lucide-react';
import type { Artifact } from '../../types';
import { ROTULO_VIA, type OndeNoMapa } from '../../domain/governanca/cruzamento';
import { AcoesDoTopo, Botao, Segmento } from '../ui/Botao';
import { fetchSincronizacaoGoogle, sincronizarGoogle, type SituacaoSincronizacaoGoogle } from '../../services/governanca';
import { podeComo } from '../../auth/AuthGate';
import { esquecerLeituras } from '../../services/cacheLeituras';
import { CabecalhoDestino, useNoDestino } from '../navegacao/CabecalhoDestino';

/** Pedaços visuais compartilhados pelas telas de Governança (GA4 e Tag Manager). */

export const Migalha: React.FC<{ grupo: string }> = ({ grupo }) => (
  <div className="flex items-center gap-1.5 text-[12.5px] text-omni-muted">
    Governança <ChevronRight className="w-3 h-3" aria-hidden="true" /> {grupo}
  </div>
);

export const CabecalhoGovernanca: React.FC<{ grupo: string; titulo: string; texto: string; ajuda?: React.ReactNode; children?: React.ReactNode }> = ({ grupo, titulo, texto, ajuda, children }) => {
  const [aberta, setAberta] = useState(false);
  const noDestino = useNoDestino();
  const botaoAjuda = ajuda && (
    <button type="button" onClick={() => setAberta((v) => !v)} aria-expanded={aberta} aria-label="Como ler esta tela" title="Como ler esta tela"
      className={`w-7 h-7 rounded-full flex items-center justify-center transition-colors cursor-pointer ${aberta ? 'bg-omni-bordo/10 text-omni-bordo' : 'text-omni-muted hover:text-omni-bordo hover:bg-omni-mist'}`}>
      <CircleHelp className="w-[18px] h-[18px]" />
    </button>
  );
  const caixaAjuda = ajuda && aberta && (
    <div className="mt-3 max-w-3xl rounded-xl border border-omni-line bg-white p-4 text-[13px] text-omni-ink-secondary leading-relaxed space-y-2">
      <p className="font-semibold text-omni-ink">Como ler esta tela</p>
      {ajuda}
    </div>
  );
  if (noDestino) {
    return <CabecalhoDestino subtitulo={texto} extra={botaoAjuda}>{caixaAjuda}{children}</CabecalhoDestino>;
  }
  return (
    <header className="pt-6">
      <Migalha grupo={grupo} />
      <div className="flex items-center gap-2 mt-1.5">
        <h1 className="text-[28px] font-heading font-bold tracking-[-0.02em] text-omni-ink">{titulo}</h1>
        {ajuda && (
          <button type="button" onClick={() => setAberta((v) => !v)} aria-expanded={aberta} aria-label="Como ler esta tela" title="Como ler esta tela"
            className={`w-7 h-7 rounded-full flex items-center justify-center transition-colors cursor-pointer ${aberta ? 'bg-omni-bordo/10 text-omni-bordo' : 'text-omni-muted hover:text-omni-bordo hover:bg-omni-mist'}`}>
            <CircleHelp className="w-[18px] h-[18px]" />
          </button>
        )}
      </div>
      <p className="text-sm text-omni-ink-secondary mt-1.5 max-w-3xl leading-relaxed">{texto}</p>
      {ajuda && aberta && (
        <div className="mt-3 max-w-3xl rounded-xl border border-omni-line bg-white p-4 text-[13px] text-omni-ink-secondary leading-relaxed space-y-2">
          <p className="font-semibold text-omni-ink">Como ler esta tela</p>
          {ajuda}
        </div>
      )}
      {children}
    </header>
  );
};

/** Item da legenda "Como ler": a etiqueta e o que ela quer dizer. */
export const Legenda: React.FC<{ tipo: TipoSituacao; rotulo: string; children: React.ReactNode }> = ({ tipo, rotulo, children }) => (
  <div className="flex gap-3 items-start">
    <span className="shrink-0 w-[190px]"><Situacao tipo={tipo}>{rotulo}</Situacao></span>
    <span>{children}</span>
  </div>
);

/** Busca da lista, no cabeçalho do quadro (os filtros ficam no topo da página). */
export const BuscaLista: React.FC<{ valor: string; onChange: (v: string) => void; placeholder: string }> = ({ valor, onChange, placeholder }) => (
  <div className="relative w-[280px] max-w-full">
    <Search className="w-3.5 h-3.5 text-omni-muted absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" aria-hidden="true" />
    <input type="text" value={valor} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} aria-label={placeholder}
      className="w-full pl-8 pr-7 h-8 bg-white border border-omni-line rounded-lg text-xs font-ui text-omni-ink placeholder:text-omni-muted focus:outline-none focus:ring-2 focus:ring-omni-rubi/20 focus:border-omni-rubi" />
    {valor && (
      <button type="button" onClick={() => onChange('')} aria-label="Limpar busca" title="Limpar busca"
        className="absolute right-2 top-1/2 -translate-y-1/2 text-omni-muted hover:text-omni-ink p-0.5 cursor-pointer"><X className="w-3 h-3" /></button>
    )}
  </div>
);

/**
 * Mapa onde o evento aparece. Com mais de um mapa, mostra "+N" e a lista completa
 * ao clicar, para a pessoa escolher o certo quando o primeiro não for.
 */
export const MapasDoEvento: React.FC<{ lista: OndeNoMapa[] | undefined; onOpenMap: (m: Artifact, tela?: number) => void }> = ({ lista, onOpenMap }) => {
  const [aberto, setAberto] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!aberto) return;
    const fora = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) setAberto(false); };
    document.addEventListener('mousedown', fora);
    return () => document.removeEventListener('mousedown', fora);
  }, [aberto]);
  if (!lista?.length) return <span className="text-[#A0A6B0]">—</span>;
  const [primeiro, ...outros] = lista;
  return (
    <div ref={ref} className="relative inline-flex items-center gap-1.5 max-w-full">
      <button type="button" onClick={() => onOpenMap(primeiro.mapa, primeiro.telaIndice)}
        className="text-omni-bordo hover:underline inline-flex items-center gap-1 text-left cursor-pointer min-w-0">
        <span className="truncate min-w-0 max-w-[260px]" title={primeiro.mapa.titulo}>{primeiro.mapa.titulo}</span> <ArrowUpRight className="w-[13px] h-[13px] shrink-0" />
      </button>
      {primeiro.via && primeiro.via !== 'nome' && (
        <span className="shrink-0 text-[10.5px] text-omni-muted" title={primeiro.detalhe}>{ROTULO_VIA[primeiro.via]}</span>
      )}
      {outros.length > 0 && (
        <button type="button" onClick={() => setAberto((v) => !v)} aria-expanded={aberto}
          title={`Aparece em mais ${outros.length} ${outros.length === 1 ? 'mapa' : 'mapas'}`}
          className="shrink-0 text-[11px] font-semibold text-omni-ink-secondary bg-omni-mist border border-omni-line rounded-md px-1.5 py-0.5 hover:border-omni-bordo/40 cursor-pointer">
          +{outros.length}
        </button>
      )}
      {aberto && (
        <div className="absolute z-30 top-full left-0 mt-1.5 w-[360px] max-h-[280px] overflow-auto bg-white border border-omni-line rounded-xl shadow-lg p-1.5">
          <p className="px-2 py-1 text-[11px] font-semibold text-omni-muted">O evento aparece em {lista.length} mapas</p>
          {lista.map((o) => (
            <button key={o.mapa.id} type="button" onClick={() => { setAberto(false); onOpenMap(o.mapa, o.telaIndice); }}
              className="w-full flex items-center justify-between gap-2 px-2 py-1.5 rounded-lg text-left text-[12.5px] text-omni-ink hover:bg-omni-mist cursor-pointer">
              <span className="truncate" title={o.detalhe}>{o.mapa.titulo}</span>
              <span className="shrink-0 text-[11px] text-omni-muted">{o.via ? ROTULO_VIA[o.via] : o.mapa.measurement_class === 'HIBRIDO' ? 'Híbrido' : o.mapa.measurement_class === 'GA3' ? 'UA' : o.mapa.measurement_class || ''}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
};

/** Texto para busca: sem acento, minúsculo. */
export const paraBusca = (t: string) => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

const quandoFoi = (iso: string) => {
  const d = new Date(iso);
  const hoje = new Date();
  const ontem = new Date(hoje.getTime() - 86_400_000);
  const hora = d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
  if (d.toDateString() === hoje.toDateString()) return `hoje às ${hora}`;
  if (d.toDateString() === ontem.toDateString()) return `ontem às ${hora}`;
  return `${d.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' })} às ${hora}`;
};

/**
 * Etiqueta da fonte: de onde vêm os dados e de quando é a base local.
 * O botão "Sincronizar GA4 e GTM" (para todo o time, dentro da cota) relê tudo no Google
 * e, no fim, chama onAtualizar para a tela ler a base nova. podeAtualizar={false} esconde o botão.
 */
export const Fonte: React.FC<{ cor: string; nome: string; detalhe: string; guardadoEm?: string; podeAtualizar?: boolean; atualizando?: boolean; onAtualizar?: () => void; aviso?: string }> = ({
  cor, nome, detalhe, guardadoEm, podeAtualizar, onAtualizar, aviso,
}) => (
  <div className="mt-3.5 flex items-center gap-2 flex-wrap">
    <span className="inline-flex items-center gap-2 text-[12.5px] text-omni-ink-secondary bg-white border border-omni-line rounded-full px-3 py-1.5">
      <span className="w-2 h-2 rounded-full" style={{ background: cor }} aria-hidden="true" />
      Fonte: <b className="font-semibold text-omni-ink">{nome}</b> · {detalhe}
      {guardadoEm && <> · atualizado {quandoFoi(guardadoEm)}</>}
    </span>
    {podeAtualizar !== false && onAtualizar && <SincronizarGoogle onConcluir={onAtualizar} />}
    {aviso && <span className="basis-full text-[12px] text-[#B45309]">{aviso}</span>}
  </div>
);

const horaDe = (iso: string) => new Date(iso).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
const quemCurto = (q: string) => (q.includes('@') ? q.split('@')[0] : q);
const tempoRestante = (seg: number | null) => (seg === null ? 'calculando…' : seg < 60 ? 'menos de 1 min' : `~${Math.round(seg / 60)} min`);

/**
 * Botão do topo "Sincronizar GA4 e GTM": leitura completa de todas as propriedades e contêineres.
 * Qualquer pessoa do time pode usar, dentro da cota do dia (somando todos os e-mails).
 * Quem clica espera numa tela de carregamento com o andamento; no fim, a tela lê a base nova.
 * A automática do dia roda sozinha e não gasta a cota.
 */
export const SincronizarGoogle: React.FC<{ onConcluir?: () => void }> = ({ onConcluir }) => {
  const [sit, setSit] = useState<SituacaoSincronizacaoGoogle | null>(null);
  const [aviso, setAviso] = useState('');
  const [esperando, setEsperando] = useState(false);
  const acompanhando = useRef(false);
  const concluir = useRef(onConcluir);
  concluir.current = onConcluir;

  const acompanhar = React.useCallback((minha: boolean) => {
    if (acompanhando.current) return;
    acompanhando.current = true;
    const passo = async () => {
      try {
        const s = await fetchSincronizacaoGoogle();
        setSit(s);
        if (s.rodando) { setTimeout(passo, 1500); return; }
        acompanhando.current = false;
        setEsperando(false);
        // Base nova no servidor: as leituras guardadas nesta aba ficaram velhas
        esquecerLeituras('/api/governanca/');
        if (s.erro) setAviso(`A sincronização parou e não gastou a cota: ${s.erro}`);
        else if (minha && s.falhas.length) setAviso(`Sincronizado, com ${s.falhas.length} ${s.falhas.length === 1 ? 'leitura que falhou' : 'leituras que falharam'} (ficou a anterior).`);
        concluir.current?.();
      } catch {
        acompanhando.current = false;
        setEsperando(false);
      }
    };
    passo();
  }, []);

  // Se já tem uma rodando (automática ou de outra pessoa), acompanha sem travar a tela
  useEffect(() => {
    fetchSincronizacaoGoogle().then((s) => { setSit(s); if (s.rodando) acompanhar(false); }).catch(() => {});
  }, [acompanhar]);

  const iniciar = async () => {
    setAviso('');
    try {
      const r = await sincronizarGoogle();
      setSit(r.situacao);
      if (r.iniciada) { setEsperando(true); acompanhar(true); }
      else if (r.situacao?.rodando) acompanhar(false);
      else if (r.motivo) setAviso(r.motivo);
    } catch (e: any) {
      setAviso(String(e?.message || e));
    }
  };

  const rodando = Boolean(sit?.rodando);
  const cota = sit?.cota;
  const esgotada = Boolean(cota && cota.restam <= 0);
  const usosHoje = cota?.usos.length ? `Hoje: ${cota.usos.map((u) => `${quemCurto(u.quem)} às ${horaDe(u.em)}`).join(' · ')}.` : 'Ninguém sincronizou hoje.';
  const dica = sit ? `${usosHoje} Automática todo dia às ${sit.horarioAutomatica}, sem gastar a cota.${sit.ultimaOk ? ` Última leitura completa: ${quandoFoi(sit.ultimaOk)}.` : ''}` : undefined;
  const avisoFixo = !aviso && esgotada && !rodando
    ? `O time já usou as ${cota!.limite} sincronizações de hoje. Libera de novo à meia-noite; a automática das ${sit!.horarioAutomatica} continua.`
    : '';
  const texto = aviso || sit?.avisoAutomatica || avisoFixo;
  const ehProxy = /proxy|Google não está conectado|Integrações/i.test(texto);

  return (
    <>
      <AcoesDoTopo>
        <Botao onClick={iniciar} disabled={rodando || esgotada} title={dica}
          icone={({ className }) => <RefreshCw className={`${className} ${rodando ? 'animate-spin' : ''}`} />}>
          {rodando ? `Sincronizando ${sit!.percentual}%` : 'Sincronizar GA4 e GTM'}
          {cota && !rodando && (
            <span className={`ml-1.5 rounded-full px-2 py-0.5 text-[11px] font-semibold ${esgotada ? 'bg-omni-mist text-omni-muted' : 'bg-omni-rubi/10 text-omni-bordo'}`}>
              {cota.usados} de {cota.limite} hoje
            </span>
          )}
        </Botao>
      </AcoesDoTopo>
      {texto && (
        <span className="basis-full text-[12px] text-[#B45309] flex flex-wrap items-center gap-2">
          <TriangleAlert className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          {texto}
          {ehProxy && (podeComo('admin')
            ? <a href="/integracoes/ga4" className="font-semibold text-omni-bordo hover:underline">Abrir Integrações</a>
            : <span className="text-omni-muted">Peça para quem está na máquina do servidor informar a senha.</span>)}
        </span>
      )}
      {esperando && sit && <CarregandoSincronizacao sit={sit} />}
    </>
  );
};

/** Tela de carregamento de quem pediu a sincronização: trava a tela até a base nova ficar pronta. */
const CarregandoSincronizacao: React.FC<{ sit: SituacaoSincronizacaoGoogle }> = ({ sit }) => {
  const numero = (rotulo: string, valor: string) => (
    <div className="bg-omni-mist rounded-xl px-3.5 py-3">
      <div className="text-[12px] text-omni-muted">{rotulo}</div>
      <div className="text-[18px] font-bold text-omni-ink mt-0.5 tabular-nums">{valor}</div>
    </div>
  );
  const parte = (p: { feitos: number; total: number }) => (p.total ? `${p.feitos} de ${p.total}` : '…');
  return createPortal(
    <div className="fixed inset-0 z-[200] bg-[#1F2430]/35 flex items-center justify-center p-6" role="dialog" aria-modal="true" aria-label="Sincronizando GA4 e GTM">
      <div className="bg-white rounded-2xl shadow-overlay w-full max-w-[640px] p-6">
        <div className="flex items-start gap-4">
          <div className="w-10 h-10 rounded-full bg-[#E6F5EC] flex items-center justify-center shrink-0">
            <RefreshCw className="w-5 h-5 text-[#2F8F5B] animate-spin" aria-hidden="true" />
          </div>
          <div className="flex-1 min-w-0">
            <h2 className="text-[16px] font-bold text-omni-ink">Sincronizando tudo do GA4 e do Tag Manager</h2>
            <p className="text-[13px] text-omni-ink-secondary mt-1 leading-relaxed">
              Lendo todas as propriedades e todos os contêineres, em lotes com pausa, para não estourar o limite do Google.
              Ao terminar, fica tudo salvo e conta 1 das {sit.cota.limite} sincronizações de hoje. Se parar no meio, não conta.
            </p>
          </div>
          <div className="text-[24px] font-bold text-omni-ink tabular-nums">{sit.percentual}%</div>
        </div>
        <div className="h-2.5 rounded-full bg-[#E6F5EC] mt-5 overflow-hidden" role="progressbar" aria-valuenow={sit.percentual} aria-valuemin={0} aria-valuemax={100}>
          <div className="h-full rounded-full bg-[#6CC79A] transition-[width] duration-500" style={{ width: `${sit.percentual}%` }} />
        </div>
        <p className="text-[12px] text-omni-muted mt-2 truncate">{sit.fase}</p>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 mt-4">
          {numero('Propriedades GA4', parte(sit.partes.ga4))}
          {numero('Contêineres GTM', parte(sit.partes.gtm))}
          {numero('Leituras', `${sit.feitos} de ${sit.total}`)}
          {numero('Tempo restante', tempoRestante(sit.restanteSeg))}
        </div>
      </div>
    </div>,
    document.body,
  );
};

export const Indicador: React.FC<{ icone: React.ComponentType<{ className?: string }>; rotulo: string; valor: React.ReactNode; detalhe: string; alerta?: boolean; ativo?: boolean; onClick?: () => void }> = ({
  icone: Icone, rotulo, valor, detalhe, alerta, ativo, onClick,
}) => (
  <button type="button" onClick={onClick} disabled={!onClick}
    className={`text-left rounded-xl border px-[18px] py-4 transition-colors ${onClick ? 'cursor-pointer hover:border-omni-bordo/40' : 'cursor-default'} ${
      alerta ? 'border-[#F6D7A8] bg-[#FFFBF4]' : 'border-[#E6E9EE] bg-white'} ${ativo ? 'ring-2 ring-omni-bordo/20' : ''}`}>
    <div className={`flex items-center gap-1.5 text-[12.5px] ${alerta ? 'text-[#B45309]' : 'text-omni-muted'}`}>
      <Icone className={`w-[15px] h-[15px] ${alerta ? 'text-[#D97706]' : ''}`} /> {rotulo}
    </div>
    <div className="text-[30px] font-bold text-omni-ink mt-1.5 tracking-[-0.5px] tabular-nums leading-tight">{valor}</div>
    <div className="text-xs text-[#8A919C] mt-0.5">{detalhe}</div>
  </button>
);

export type TipoSituacao = 'ok' | 'alerta' | 'candidato' | 'neutro';
/** Etiqueta de situação do kit: bolinha + palavra (nunca só cor). Verde ok, amarelo atenção, azul informação, cinza neutro. */
const CORES: Record<TipoSituacao, string> = {
  ok: 'bg-[#E8F5EC] text-[#1E7A3C]',
  alerta: 'bg-[#FFF4E0] text-[#9A5B00]',
  candidato: 'bg-[#EEF2FB] text-[#2E5C9E]',
  neutro: 'bg-[#F2F2F4] text-[#6E6E73]',
};
export const Situacao: React.FC<{ tipo: TipoSituacao; children: React.ReactNode }> = ({ tipo, children }) => (
  <span className={`inline-flex items-center gap-1.5 text-[11.5px] font-medium rounded-full pl-2 pr-2.5 py-[3px] whitespace-nowrap ${CORES[tipo]}`}>
    <span aria-hidden="true" className="w-1.5 h-1.5 rounded-full bg-current shrink-0" />{children}
  </span>
);

export function Abas<T extends string>({ valor, opcoes, onChange }: { valor: T; opcoes: { id: T; rotulo: string }[]; onChange: (v: T) => void }) {
  // Padrão do OMNI: abas de lista sempre no segmento cinza
  return <Segmento valor={valor} onChange={onChange} opcoes={opcoes} />;
}

/** Minilinha de tendência dos 30 dias. */
export const Tendencia: React.FC<{ serie: number[]; alerta?: boolean }> = ({ serie, alerta }) => {
  const w = 70, h = 20;
  const max = Math.max(1, ...serie);
  const pts = serie.map((v, i) => `${(i / Math.max(1, serie.length - 1)) * w},${h - (v / max) * (h - 2) - 1}`).join(' ');
  return (
    <svg width={w} height={h} className="inline-block align-middle mr-2.5" aria-hidden="true">
      <polyline points={pts} fill="none" stroke={alerta ? '#D97706' : '#8A919C'} strokeWidth="1.6" strokeLinejoin="round" strokeLinecap="round" />
    </svg>
  );
};

/** Aviso quando a fonte não respondeu: diz o que aconteceu e o que fazer. */
export const AvisoFonte: React.FC<{ titulo: string; mensagem: string; dica?: string }> = ({ titulo, mensagem, dica }) => (
  <div className="mt-6 rounded-xl border border-[#F6D7A8] bg-[#FFFBF4] p-5 flex gap-3">
    <TriangleAlert className="w-5 h-5 text-[#D97706] shrink-0 mt-0.5" />
    <div>
      <p className="text-sm font-semibold text-omni-ink">{titulo}</p>
      <p className="text-sm text-omni-ink-secondary mt-1">{mensagem}</p>
      {dica && <p className="text-[13px] text-omni-muted mt-2">{dica}</p>}
    </div>
  </div>
);

export const fmt = (n: number) => n.toLocaleString('pt-BR');
export const dataCurta = (iso: string | null | undefined) =>
  iso ? new Date(iso).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' }) : '—';

/** O que fazer quando a fonte falha, conforme a etapa. */
export function dicaPorEtapa(etapa: string | null, ehServidor: boolean): string {
  if (etapa === 'proxy' || etapa === 'rede') return ehServidor
    ? 'Em Configurações › Integrações, informe seu usuário e senha de rede no passo do proxy. O endereço já fica guardado; usuário e senha valem até o OMNI fechar.'
    : 'O usuário e a senha do proxy precisam ser informados de novo na máquina do servidor. Avise quem cuida do OMNI.';
  if (etapa === 'login' || etapa === 'token' || etapa === 'credencial' || etapa === 'escopo') return ehServidor
    ? 'Abra Configurações › Integrações › GA4 e clique em Conectar com o Google.'
    : 'O login do Google precisa ser refeito na máquina do servidor. Avise quem cuida do OMNI.';
  if (etapa === 'api') return 'Ative a API no projeto sala-performance-bradesco do GCP (APIs e serviços › Biblioteca).';
  return 'Tente de novo em alguns minutos.';
}
