import React from 'react';
import { Activity, CircleAlert, ExternalLink, Star, TriangleAlert } from 'lucide-react';
import { Link } from 'react-router-dom';
import { abrirGovernancaCom, type FontesDoMapa, type GtmTag, type GtmTags } from '../../services/governanca';
import type { NoArDaTela, OrigemGa4, TelaConferidaComAmbiente } from '../../domain/governanca/mapaNoAr';
import { ROTULO_AMBIENTE } from '../../domain/governanca/apontamentos';
import { ROTULO_VIA } from '../../domain/governanca/cruzamento';
import { classeBotao } from '../ui/Botao';
import { ROTULO_FORMATO, type TelaConferida } from '../../domain/governanca/assinatura';
import { Chip, SITUACAO, TIPO } from '../governanca/ConferenciaPorTela';
import { Situacao } from '../governanca/GovernancaUi';
import { mediaDiaria } from '../../domain/insights/relatorio';

/**
 * O mapa "no ar": o que o GA4 e o Tag Manager apontados no cabeçalho do mapa mostram.
 * Tudo aqui fica fora do PDF: o PDF é a documentação; isto muda todo dia.
 */

const fmt = (n: number) => n.toLocaleString('pt-BR');
const dataCurta = (iso?: string | null) => (iso ? new Date(iso).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' }) : '');
export const linkGa4 = (pid: string) => `https://analytics.google.com/analytics/web/#/p${pid}/admin/events/overview`;
export const linkGtm = (contaId: string, id: string) => `https://tagmanager.google.com/#/container/accounts/${contaId}/containers/${id}/workspaces`;

const Tendencia: React.FC<{ serie: number[] }> = ({ serie }) => {
  if (!serie.length) return null;
  const w = 56, h = 16, max = Math.max(1, ...serie);
  const pts = serie.map((v, i) => `${(i / Math.max(1, serie.length - 1)) * w},${h - (v / max) * (h - 2) - 1}`).join(' ');
  return <svg width={w} height={h} className="shrink-0" aria-hidden="true"><polyline fill="none" stroke="#8A919C" strokeWidth="1.5" points={pts} /></svg>;
};

const VIA_ID: Record<string, string> = { medicao: 'ID de medição', fluxo: 'ID do fluxo', propriedade: 'ID da propriedade' };

/** Valor da célula "Propriedade GA4 / Stream" do cabeçalho. */
export const CelulaGa4: React.FC<{ bruto: string; fontes: FontesDoMapa | null; carregando: boolean }> = ({ bruto, fontes, carregando }) => {
  const f = fontes?.ga4;
  if (!bruto) return null;
  if (!f?.encontrado || !f.propriedade) {
    return (
      <span>{bruto}
        {!carregando && f && <span className="block text-[11px] font-normal text-omni-muted print:hidden">{f.erro ? 'Não foi possível consultar o GA4 agora.' : 'Não está entre as propriedades que o OMNI acessa.'}</span>}
      </span>
    );
  }
  return (
    <span>
      <a href={linkGa4(f.propriedade.id)} target="_blank" rel="noreferrer" className="text-omni-bordo hover:underline inline-flex items-center gap-1 print:text-omni-ink">
        {f.propriedade.nome}<ExternalLink className="w-3 h-3 print:hidden" />
      </a>
      {f.via
        ? <span className="block text-[11px] font-normal text-omni-muted font-mono">{f.valor}{f.via !== 'propriedade' ? ` → propriedade ${f.propriedade.id}` : ''} · {VIA_ID[f.via] || ''}</span>
        : <span className="block text-[11px] font-normal text-omni-muted">propriedade {f.propriedade.id} · apontada em Configurações › Propriedades</span>}
    </span>
  );
};

/** Valor da célula "GTM" do cabeçalho. */
export const CelulaGtm: React.FC<{ bruto: string; fontes: FontesDoMapa | null; versao: GtmTags['versao'] | null; carregando: boolean }> = ({ bruto, fontes, versao, carregando }) => {
  const f = fontes?.gtm;
  if (!bruto) return null;
  if (!f?.encontrado || !f.conteiner) {
    return (
      <span>{bruto}
        {!carregando && f && <span className="block text-[11px] font-normal text-omni-muted print:hidden">{f.erro ? 'Não foi possível consultar o Tag Manager agora.' : 'Não está entre os contêineres que o OMNI acessa.'}</span>}
      </span>
    );
  }
  return (
    <span>
      <a href={versao?.link || linkGtm(f.conteiner.contaId, f.conteiner.id)} target="_blank" rel="noreferrer" className="text-omni-bordo hover:underline inline-flex items-center gap-1 print:text-omni-ink">
        {f.conteiner.nome} · {f.conteiner.publicId}<ExternalLink className="w-3 h-3 print:hidden" />
      </a>
      {versao?.id && <span className="block text-[11px] font-normal text-omni-muted">versão {versao.id} publicada{versao.publicadaEm ? ` em ${dataCurta(versao.publicadaEm)}` : ''}</span>}
    </span>
  );
};

/** Faixa de resumo embaixo da barra de telas. */
export const FaixaNoAr: React.FC<{
  temGa4: boolean; temGtm: boolean; ga4Bruto: string; gtmBruto: string;
  /** PR 84: de onde veio a propriedade (apontamento do produto/subproduto ou cabeçalho) e aviso se o cabeçalho diverge */
  origemGa4?: OrigemGa4 | null; avisoCabecalho?: string;
  resumo: { total: number; chegando: number; semDimensao: number; mudouDepois: GtmTag[]; conferencia: { conferidas: number; noAr: number; parcial: number; semDisparo: number } | null };
}> = ({ temGa4, temGtm, ga4Bruto, gtmBruto, resumo, origemGa4, avisoCabecalho }) => {
  const c = resumo.conferencia;
  const apontado = origemGa4 && origemGa4.candidata.origem !== 'cabecalho';
  const falta = [!ga4Bruto && !apontado && 'o GA4', !gtmBruto && 'o GTM'].filter(Boolean).join(' nem ');
  const deOnde = origemGa4 ? ({
    subproduto: `pelo apontamento de ${origemGa4.subproduto || 'subproduto'}`,
    produto: `pelo apontamento de ${origemGa4.produto || 'produto'}`,
    padrao: `pelo padrão de ${origemGa4.produto || 'produto'}`,
    cabecalho: 'pelo cabeçalho do mapa',
  } as const)[origemGa4.candidata.origem] : '';
  return (
    <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5 text-[12.5px] text-omni-ink-secondary border border-omni-line rounded-xl bg-[#FBFBFC] px-3.5 py-2.5 print:hidden">
      {temGa4 && origemGa4 && (
        <span className="text-omni-ink"><b className="font-semibold">GA4: {origemGa4.nome}</b> <span className="text-omni-muted">· {deOnde}{apontado ? ` (${ROTULO_AMBIENTE[origemGa4.candidata.ambiente]})` : ''}</span></span>
      )}
      <b className="inline-flex items-center gap-1.5 font-semibold text-omni-ink"><Activity className="w-3.5 h-3.5" />No ar · 30 dias</b>
      {temGa4 && c && <span className="inline-flex items-center gap-1.5"><span className="w-[7px] h-[7px] rounded-full bg-emerald-500" />{c.noAr} de {c.conferidas} telas conferidas no ar</span>}
      {temGa4 && c && c.parcial > 0 && <span className="inline-flex items-center gap-1.5"><span className="w-[7px] h-[7px] rounded-full bg-amber-500" />{c.parcial} {c.parcial === 1 ? 'parcial' : 'parciais'}</span>}
      {temGa4 && c && c.semDisparo > 0 && <span className="inline-flex items-center gap-1.5"><span className="w-[7px] h-[7px] rounded-full bg-slate-400" />{c.semDisparo} sem disparo</span>}
      {temGa4 && !c && <span className="inline-flex items-center gap-1.5"><span className="w-[7px] h-[7px] rounded-full bg-emerald-500" />{resumo.chegando} de {resumo.total} telas chegando no GA4</span>}
      {temGa4 && resumo.semDimensao > 0 && <span className="inline-flex items-center gap-1.5"><span className="w-[7px] h-[7px] rounded-full bg-slate-400" />{resumo.semDimensao} {resumo.semDimensao === 1 ? 'parâmetro' : 'parâmetros'} sem dimensão</span>}
      {temGtm && resumo.mudouDepois.length > 0 && (
        <span className="inline-flex items-center gap-1.5 text-[#B45309]"><TriangleAlert className="w-3.5 h-3.5" />
          {resumo.mudouDepois.length === 1 ? `Tag alterada em ${dataCurta(resumo.mudouDepois[0].alteradaEm)}` : `${resumo.mudouDepois.length} tags alteradas`}, depois da última atualização do mapa
        </span>
      )}
      {avisoCabecalho && <span className="text-[#B45309]">{avisoCabecalho}</span>}
      {falta && <span className="text-omni-muted">O mapa não informa {falta}: {!ga4Bruto ? 'sem disparos e dimensões' : 'sem tags e mudanças'}. Inclua o ID no cabeçalho do Confluence.</span>}
    </div>
  );
};

/** Quadro "No ar" de cada tela, ao lado de Instrução e Informações adicionais. */
export const QuadroNoAr: React.FC<{ noAr: NoArDaTela; temGa4: boolean; temGtm: boolean; conferidas?: TelaConferida[] | null; dias?: number; avisoGa4?: string }> = ({ noAr, temGa4, temGtm, conferidas, dias = 0, avisoGa4 = '' }) => {
  const principal = noAr.eventos[0];
  const porDia = (total: number) => fmt(dias > 0 ? Math.round(total / dias) : total);
  return (
    <div className="bg-white border border-omni-line rounded-xl px-4 py-3 print:hidden">
      <div className="text-xs font-semibold text-omni-ink mb-1.5 inline-flex items-center gap-1.5"><Activity className="w-3.5 h-3.5" />{temGa4 ? 'No ar' : 'Tag Manager'}</div>
      <div className="space-y-1.5 text-xs text-omni-ink-secondary">
        {/* Sem o GA4, "No ar" não se afirma: no ar é a combinação dos parâmetros chegando no GA4 */}
        {!temGa4 && avisoGa4 && <p className="inline-flex items-start gap-1 text-[11.5px] text-[#B45309]"><TriangleAlert className="w-3 h-3 mt-0.5 shrink-0" />{avisoGa4}</p>}
        {/* PR 81: a mesma conferência de Eventos recebidos: o tipo do evento e os parâmetros que identificam a tela */}
        {temGa4 && conferidas && conferidas.length > 0 ? (
          conferidas.map((t) => (
            <div key={t.chave} className="space-y-1.5">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <span className="inline-flex items-center gap-2">
                  <Situacao tipo={SITUACAO[t.situacao].tipo}>{SITUACAO[t.situacao].texto}</Situacao>
                  <span className={`text-[11.5px] rounded-full px-2 py-0.5 ${t.tipo === 'interacao' ? 'bg-[#EEF4FF] text-[#1D4ED8]' : 'bg-[#F3EEFF] text-[#6D28D9]'}`}>{TIPO[t.tipo]}</span>
                </span>
                {(t.situacao === 'no_ar' || t.situacao === 'parcial') && <span><b className="text-omni-ink tabular-nums">{porDia(t.total)}</b> por dia</span>}
              </div>
              <p className="text-[11px] text-omni-muted truncate"><span className="font-mono">{t.eventoRecebido && t.eventoRecebido !== t.eventoNoMapa ? `${t.eventoNoMapa} → chega "${t.eventoRecebido}"` : t.eventoNoMapa}</span> · {ROTULO_FORMATO[t.formato]}</p>
              <div className="flex flex-wrap gap-1.5">
                {t.parametros.length ? t.parametros.map((p) => <Chip key={p.parametro} p={p} />) : <span className="text-[11.5px] text-omni-muted">sem parâmetros de identificação no snippet</span>}
              </div>
              {t.avisoIndex && <p className="inline-flex items-center gap-1 text-[11.5px] text-[#B45309]"><TriangleAlert className="w-3 h-3 shrink-0" />{t.avisoIndex}</p>}
              {t.situacao === 'nao_confere' && <p className="text-[11.5px] text-omni-muted">Precisa de 3 parâmetros com dimensão no GA4 batendo juntos para afirmar.</p>}
            </div>
          ))
        ) : temGa4 && conferidas ? (
          <p className="text-omni-muted">O código desta tela não é Event_Data nem Screen_Data: não dá para conferir pela combinação.</p>
        ) : temGa4 && (principal ? (
          noAr.eventos.slice(0, 2).map((e) => (
            <div key={e.nome} title={`Ligado por: ${ROTULO_VIA[e.via]}`}>
              <div className="flex items-center justify-between gap-2">
                <span><b className="text-omni-ink tabular-nums">{fmt(mediaDiaria(e.serie))}</b> por dia</span>
                <Tendencia serie={e.serie} />
              </div>
              <p className="flex items-center gap-1 min-w-0 text-[11.5px] text-omni-muted">
                <span className="font-mono truncate">{e.nome}</span>
                {e.conversao && <Star className="w-3 h-3 shrink-0 text-[#E0A100]" aria-label="Evento de conversão" />}
              </p>
              {e.compartilhado && <p className="text-[11.5px] text-omni-muted">O evento também serve outros mapas.</p>}
            </div>
          ))
        ) : <p className="text-omni-muted">Nada ligado a esta tela chegou no GA4 em 30 dias.</p>)}
        {temGtm && (noAr.tags.length ? noAr.tags.slice(0, 2).map((t) => (
          <p key={t.id}>Tag{' '}
            {t.link ? <a href={t.link} target="_blank" rel="noreferrer" className="font-semibold text-omni-bordo hover:underline break-words">{t.nome}<ExternalLink className="w-3 h-3 inline ml-0.5 -mt-0.5" /></a>
              : <b className="text-omni-ink break-words">{t.nome}</b>}
          </p>
        )) : <p className="text-omni-muted">Nenhuma tag GA4 acionada pelo evento desta tela.</p>)}
        {noAr.semDimensao.length > 0 && (
          <p className="flex items-start gap-1 text-[#B45309]"><CircleAlert className="w-3.5 h-3.5 shrink-0 mt-px" />
            <span><span className="font-mono">{noAr.semDimensao.slice(0, 3).join(', ')}</span>{noAr.semDimensao.length > 3 ? ` e mais ${noAr.semDimensao.length - 3}` : ''} sem dimensão no GA4</span>
          </p>
        )}
        {noAr.mudouDepois.length > 0 && (
          <p className="flex items-start gap-1 text-[#B45309]"><TriangleAlert className="w-3.5 h-3.5 shrink-0 mt-px" />Tag alterada em {dataCurta(noAr.mudouDepois[0].alteradaEm)}, depois do mapa</p>
        )}
      </div>
    </div>
  );
};

/** Links da jornada: abrir este mapa no GA4, no Tag Manager e na governança do OMNI. */
export const LinksNoAr: React.FC<{ fontes: FontesDoMapa | null }> = ({ fontes }) => {
  const ga4 = fontes?.ga4?.encontrado ? fontes.ga4.propriedade : null;
  const gtm = fontes?.gtm?.encontrado ? fontes.gtm.conteiner : null;
  if (!ga4 && !gtm) return null;
  const cls = classeBotao('secundario', 'w-full !justify-start mb-1.5');
  return (
    <div className="mt-3 pt-3 border-t border-omni-line-subtle print:hidden">
      <p className="text-[11.5px] text-omni-muted px-2 mb-1">Abrir este mapa em</p>
      {ga4 && <a href={linkGa4(ga4.id)} target="_blank" rel="noreferrer" className={cls}><ExternalLink className="w-3.5 h-3.5" />GA4 · eventos</a>}
      {gtm && <a href={linkGtm(gtm.contaId, gtm.id)} target="_blank" rel="noreferrer" className={cls}><ExternalLink className="w-3.5 h-3.5" />Tag Manager · tags</a>}
      {ga4 && <Link to="/governanca/eventos-recebidos" className={cls}
        onClick={() => abrirGovernancaCom(ga4.id, gtm ? `${gtm.contaId}:${gtm.id}` : undefined)}><Star className="w-3.5 h-3.5" />Governança no OMNI</Link>}
    </div>
  );
};

/* ---------- PR 82: blocos GA4 e Conversão no topo de cada tela ---------- */

const ORDEM_SITUACAO = ['no_ar', 'parcial', 'sem_disparo', 'nao_confere'] as const;
/** A melhor situação entre os códigos de disparo da tela (interação e visualização) */
export function melhorConferida(conferidas: TelaConferida[]): TelaConferida | null {
  return [...conferidas].sort((a, b) => ORDEM_SITUACAO.indexOf(a.situacao) - ORDEM_SITUACAO.indexOf(b.situacao))[0] || null;
}

const Caixa: React.FC<{ rotulo: string; destaque?: boolean; titulo?: string; children: React.ReactNode }> = ({ rotulo, destaque, titulo, children }) => (
  <div title={titulo} className={`rounded-xl border px-3 py-1.5 min-w-[118px] ${destaque ? 'border-[#F3D98A]' : 'border-omni-line'}`}>
    <div className="text-[10.5px] font-semibold tracking-wide text-omni-muted uppercase">{rotulo}</div>
    <div className="flex items-center gap-1.5 text-[13px] font-semibold text-omni-ink mt-px whitespace-nowrap">{children}</div>
  </div>
);

export const BlocosDaTela: React.FC<{ noAr: NoArDaTela; conferidas: TelaConferida[] | null; dias: number }> = ({ noAr, conferidas, dias }) => {
  const t = conferidas ? melhorConferida(conferidas) : null;
  const porDia = (total: number) => (dias > 0 ? Math.round(total / dias) : total).toLocaleString('pt-BR');
  let ga4: React.ReactNode = null;
  if (t) {
    if (t.situacao === 'no_ar') {
      const total = conferidas!.filter((c) => c.situacao === 'no_ar').reduce((n, c) => n + c.total, 0);
      ga4 = <><Activity className="w-3.5 h-3.5 text-[#15803D]" /><span className="text-[#15803D]">No ar</span><span className="font-normal text-omni-muted">· {porDia(total)}/dia{(t as TelaConferidaComAmbiente).ambiente ? ` · ${(t as TelaConferidaComAmbiente).ambiente}` : ''}</span></>;
    } else if (t.situacao === 'parcial') {
      const n = t.parametros.filter((p) => p.estado === 'diferente' || p.estado === 'nao_chegou').length;
      ga4 = <><Activity className="w-3.5 h-3.5 text-[#B45309]" /><span className="text-[#B45309]">Parcial</span><span className="font-normal text-omni-muted">· {n} {n === 1 ? 'parâmetro' : 'parâmetros'}{(t as TelaConferidaComAmbiente).ambiente ? ` · ${(t as TelaConferidaComAmbiente).ambiente}` : ''}</span></>;
    } else if (t.situacao === 'sem_disparo') {
      ga4 = <><Activity className="w-3.5 h-3.5 text-[#9AA1AD]" /><span className="text-omni-muted">Sem disparo</span></>;
    } else {
      ga4 = <span className="font-medium text-omni-muted">Não dá para conferir</span>;
    }
  } else if (!conferidas) {
    // Sem a leitura de combinações: pelo evento ligado à tela
    ga4 = noAr.chega
      ? <><Activity className="w-3.5 h-3.5 text-[#15803D]" /><span className="text-[#15803D]">Evento chega</span></>
      : <><Activity className="w-3.5 h-3.5 text-[#9AA1AD]" /><span className="text-omni-muted">Sem disparo</span></>;
  }
  const conversao = noAr.eventos.some((e) => e.conversao);
  return (
    <div className="flex flex-wrap gap-2 print:hidden">
      {ga4 && <Caixa rotulo="GA4" titulo="Conferência de todos os parâmetros juntos no GA4 (últimos dias)">{ga4}</Caixa>}
      <Caixa rotulo="Conversão" destaque={conversao} titulo={conversao ? 'O evento desta tela é key event no GA4' : 'O evento desta tela não é key event no GA4'}>
        {conversao
          ? <><Star className="w-3.5 h-3.5 text-[#E0A100] fill-[#E0A100]" />Key event</>
          : <><Star className="w-3.5 h-3.5 text-[#9AA1AD]" /><span className="font-medium text-omni-muted">Não é key event</span></>}
      </Caixa>
    </div>
  );
};
