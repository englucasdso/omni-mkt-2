import React, { useEffect, useRef, useState } from 'react';
import { Database, RefreshCw } from 'lucide-react';
import { fetchSincronizacaoGoogle, sincronizarGoogle, type SituacaoSincronizacaoGoogle } from '../../services/governanca';
import { classeBotao, Segmento } from '../ui/Botao';
import type { Workspace } from '../../services/workspace';

/**
 * Botão único "Fontes" na barra do topo (PR 65): de onde vêm os dados e de quando é cada base.
 * Substitui as etiquetas de fonte e o "Sincronizar GA4 e GTM" que ficavam espalhados no Painel.
 * Abre uma caixa pequena; fecha com Esc ou clicando fora.
 */
const quando = (iso?: string | null) => {
  if (!iso) return 'ainda não lida';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  const hoje = new Date().toDateString() === d.toDateString();
  const hora = d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
  return hoje ? `hoje às ${hora}` : `${d.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' })} às ${hora}`;
};

const Linha: React.FC<{ cor: string; nome: string; detalhe: string }> = ({ cor, nome, detalhe }) => (
  <li className="flex items-center gap-2.5 py-2">
    <span className="w-2 h-2 rounded-full shrink-0" style={{ background: cor }} aria-hidden="true" />
    <span className="text-[13px] font-semibold text-omni-ink">{nome}</span>
    <span className="ml-auto text-[12.5px] text-omni-ink-secondary">{detalhe}</span>
  </li>
);

export const BotaoFontes: React.FC<{
  lastSync?: string | null;
  onSyncConfluence?: () => void;
  espaco?: string;
  /** Espaços do Confluence (Salla, BE): a troca fica aqui, junto da sincronização */
  espacos?: Workspace[];
  espacoAtivo?: string;
  onTrocarEspaco?: (id: string) => void;
  trocaTravada?: boolean;
}> = ({ lastSync, onSyncConfluence, espaco, espacos = [], espacoAtivo, onTrocarEspaco, trocaTravada }) => {
  const [aberto, setAberto] = useState(false);
  const [sit, setSit] = useState<SituacaoSincronizacaoGoogle | null>(null);
  const caixa = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!aberto) return;
    fetchSincronizacaoGoogle().then(setSit).catch(() => setSit(null));
    const fora = (e: MouseEvent) => { if (!caixa.current?.contains(e.target as Node)) setAberto(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setAberto(false); };
    document.addEventListener('mousedown', fora);
    document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('mousedown', fora); document.removeEventListener('keydown', esc); };
  }, [aberto]);

  const [aviso, setAviso] = useState('');
  // Acompanha a leitura do Google enquanto a caixa está aberta (ela roda em segundo plano no servidor)
  useEffect(() => {
    if (!aberto || !sit?.rodando) return;
    const t = setTimeout(() => fetchSincronizacaoGoogle().then(setSit).catch(() => {}), 2000);
    return () => clearTimeout(t);
  }, [aberto, sit]);
  const sincronizar = async () => {
    setAviso('');
    try {
      const r = await sincronizarGoogle();
      setSit(r.situacao);
      if (!r.iniciada && !r.situacao?.rodando && r.motivo) setAviso(r.motivo);
    } catch (e) { setAviso(e instanceof Error ? e.message : 'Não foi possível sincronizar agora.'); }
  };

  const cota = sit?.cota;
  const semCota = Boolean(cota && cota.restam <= 0);
  const google = sit?.rodando ? 'sincronizando…' : sit?.pausada ? 'pausada' : quando(sit?.ultimaOk);

  return (
    <div className="relative" ref={caixa}>
      <button type="button" className={classeBotao('secundario')} aria-expanded={aberto} aria-haspopup="dialog" onClick={() => setAberto((v) => !v)}>
        <Database className="w-4 h-4" aria-hidden="true" />Fontes
      </button>
      {aberto && (
        <div role="dialog" aria-label="Fontes dos dados" className="absolute right-0 top-[calc(100%+8px)] z-40 w-[340px] rounded-2xl border border-omni-line bg-white p-4 shadow-[0_12px_40px_rgba(0,0,0,.12)]">
          {espacos.length > 1 && onTrocarEspaco && espacoAtivo && (
            <div className="mb-3">
              <p className="text-[12px] text-omni-ink-secondary mb-1.5">Espaço do Confluence</p>
              <Segmento<string>
                valor={espacoAtivo}
                rotulo="Espaço do Confluence"
                onChange={(id) => {
                  if (trocaTravada || id === espacoAtivo) return;
                  setAberto(false);
                  onTrocarEspaco(id);
                }}
                opcoes={espacos.map((w) => ({ id: w.id, rotulo: w.name }))}
              />
              {trocaTravada && <p className="mt-1 text-[11.5px] text-omni-muted">Espere a atualização terminar para trocar de espaço.</p>}
            </div>
          )}
          <p className="text-[13px] font-semibold text-omni-ink">De onde vêm os dados</p>
          <ul className="mt-1 divide-y divide-omni-line">
            <Linha cor="#A30B2B" nome={espaco ? `Confluence · ${espaco}` : 'Confluence'} detalhe={quando(lastSync)} />
            <Linha cor="#E8710A" nome="GA4" detalhe={google} />
            <Linha cor="#2E7DD7" nome="Tag Manager" detalhe={google} />
          </ul>
          {sit?.pausada && <p className="mt-1 text-[12px] text-[#B45309]">{sit.pausada}</p>}
          {(sit?.cotaGa4 || []).map((c) => <p key={c.propriedade} className="mt-1 text-[12px] text-[#B45309]">{c.motivo}</p>)}
          <div className="mt-3 flex flex-wrap gap-2">
            {onSyncConfluence && (
              <button type="button" className={classeBotao('secundario')} onClick={() => { setAberto(false); onSyncConfluence(); }}>
                <RefreshCw className="w-4 h-4" aria-hidden="true" />Sincronizar Confluence
              </button>
            )}
            <button type="button" className={classeBotao('secundario')} onClick={sincronizar} disabled={Boolean(sit?.rodando) || semCota}
              title={semCota ? 'As sincronizações manuais de hoje já foram usadas. A automática roda no fim do dia.' : undefined}>
              <RefreshCw className={`w-4 h-4 ${sit?.rodando ? 'animate-spin' : ''}`} aria-hidden="true" />
              {sit?.rodando ? `Sincronizando GA4 e GTM${sit.total ? ` · ${sit.feitos} de ${sit.total}` : '…'}` : 'Sincronizar GA4 e GTM'}
              {!sit?.rodando && cota && (
                <span className={`ml-0.5 min-w-[20px] h-5 px-1.5 rounded-full text-[11px] font-bold tabular-nums flex items-center justify-center ${semCota ? 'bg-[rgba(118,118,128,0.15)] text-omni-muted' : 'bg-[#A30B2B] text-white'}`}>
                  {cota.restam}
                </span>
              )}
            </button>
          </div>
          {cota && (
            <p className="mt-2 text-[12px] text-omni-ink-secondary">
              {semCota
                ? 'As sincronizações manuais do GA4 e GTM de hoje já foram usadas. A automática roda no fim do dia.'
                : `Restam ${cota.restam} de ${cota.limite} sincronizações manuais do GA4 e GTM hoje (para o time todo).`}
              {cota.usos.length > 0 && <span className="block text-omni-muted">Usadas hoje por: {cota.usos.map((u) => u.quem.split('@')[0]).join(', ')}</span>}
            </p>
          )}
          {aviso && <p className="mt-2 text-[12px] text-[#B45309]">{aviso}</p>}
          <p className="mt-3 text-[11.5px] text-omni-muted">A propriedade GA4 e o contêiner de cada tela continuam no seletor “Fonte” da própria tela.</p>
        </div>
      )}
    </div>
  );
};
