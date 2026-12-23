import React, { useEffect, useRef, useState } from 'react';
import { Database, RefreshCw } from 'lucide-react';
import { avisarAtualizacaoIniciada } from './AvisoDeAtualizacao';
import { fetchSincronizacaoGoogle, sincronizarGoogle, type SituacaoSincronizacaoGoogle } from '../../services/governanca';
import { fetchSyncPermission, type ConfluenceAutomatica } from '../../services/api';
import { classeBotao, Segmento } from '../ui/Botao';
import type { Workspace } from '../../services/workspace';

/**
 * Botão único "Fontes" na barra do topo: de onde vêm os dados, de quando é cada base e quando é a próxima.
 * PR 79: as atualizações são automáticas (Confluence 2x ao dia; GA4 e GTM a cada 2 horas, das 8h às 16h).
 * Só o administrador vê o "Atualizar agora"; acabou a cota manual para o time todo.
 * Abre uma caixa pequena; fecha com Esc ou clicando fora.
 */
const quando = (iso?: string | null) => {
  if (!iso) return 'ainda não lida';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  const hoje = new Date().toDateString() === d.toDateString();
  const amanha = new Date(Date.now() + 864e5).toDateString() === d.toDateString();
  const hora = d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
  if (hoje) return `hoje às ${hora}`;
  if (amanha) return `amanhã às ${hora}`;
  return `${d.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' })} às ${hora}`;
};
/** "08:00" › "8h"; "16:30" › "16h30" */
const hora = (hhmm: string) => {
  const [h, m] = hhmm.split(':');
  return `${Number(h)}h${m && m !== '00' ? m : ''}`;
};
const lista = (hs: string[]) => (hs.length > 1 ? `${hs.slice(0, -1).map(hora).join(', ')} e ${hora(hs[hs.length - 1])}` : hs.map(hora).join(''));

const Linha: React.FC<{ cor: string; nome: string; ultima: string; proxima?: React.ReactNode; alerta?: boolean }> = ({ cor, nome, ultima, proxima, alerta }) => (
  <li className="py-2.5">
    <div className="flex items-center gap-2.5">
      <span className="w-2 h-2 rounded-full shrink-0" style={{ background: cor }} aria-hidden="true" />
      <span className="text-[13px] font-semibold text-omni-ink">{nome}</span>
    </div>
    <dl className="mt-1 ml-[18px] grid grid-cols-[64px_1fr] gap-y-0.5 text-[12.5px]">
      <dt className="text-omni-muted">Última</dt><dd className="text-omni-ink-secondary">{ultima}</dd>
      <dt className="text-omni-muted">Próxima</dt><dd className={alerta ? 'text-[#B45309]' : 'text-omni-ink-secondary'}>{proxima || '—'}</dd>
    </dl>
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
  /** Administrador: vê o "Atualizar agora" */
  admin?: boolean;
  /** O Confluence está pedindo login (as automáticas estão paradas) */
  confluencePedeLogin?: boolean;
}> = ({ lastSync, onSyncConfluence, espaco, espacos = [], espacoAtivo, onTrocarEspaco, trocaTravada, admin, confluencePedeLogin }) => {
  const [aberto, setAberto] = useState(false);
  const [sit, setSit] = useState<SituacaoSincronizacaoGoogle | null>(null);
  const [conf, setConf] = useState<ConfluenceAutomatica | null>(null);
  const caixa = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!aberto) return;
    fetchSincronizacaoGoogle().then(setSit).catch(() => setSit(null));
    fetchSyncPermission().then((r) => setConf(r.automatica)).catch(() => setConf(null));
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
      if (r.iniciada || r.situacao?.rodando) avisarAtualizacaoIniciada();
      if (!r.iniciada && !r.situacao?.rodando && r.motivo) setAviso(r.motivo);
    } catch (e) { setAviso(e instanceof Error ? e.message : 'Não foi possível atualizar agora.'); }
  };

  const ultimaGoogle = sit?.rodando ? 'atualizando agora…' : quando(sit?.ultimaOk);
  const proximaGoogle = sit?.pausada ? 'parada · falta a senha do proxy' : `${quando(sit?.proxima)}${sit?.proximaPula ? ' · pula (lido há pouco)' : ''}`;
  const proximaConf = confluencePedeLogin ? 'parada · o Confluence pediu login' : conf?.ligada ? quando(conf.proxima) : 'só manual';
  const horariosGoogle = sit?.horariosAutomaticos?.length ? sit.horariosAutomaticos : sit?.horarioAutomatica ? [sit.horarioAutomatica] : [];

  return (
    <div className="relative" ref={caixa}>
      <button type="button" className={`${classeBotao('secundario')} relative`} aria-expanded={aberto} aria-haspopup="dialog" onClick={() => setAberto((v) => !v)}>
        <Database className="w-4 h-4" aria-hidden="true" />Fontes
        {admin && (confluencePedeLogin || sit?.pausada) && <span className="absolute -top-0.5 -right-0.5 w-2.5 h-2.5 rounded-full bg-[#D97706] ring-2 ring-white" aria-label="Uma fonte está parada" />}
      </button>
      {aberto && (
        <div role="dialog" aria-label="Fontes dos dados" className="absolute right-0 top-[calc(100%+8px)] z-40 w-[360px] rounded-2xl border border-omni-line bg-white p-4 shadow-[0_12px_40px_rgba(0,0,0,.12)]">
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
          <ul className="mt-0.5 divide-y divide-omni-line">
            <Linha cor="#A30B2B" nome={espaco ? `Confluence · ${espaco}` : 'Confluence'} ultima={quando(lastSync)} proxima={proximaConf} alerta={confluencePedeLogin} />
            <Linha cor="#E8710A" nome="GA4 e Tag Manager" ultima={ultimaGoogle} proxima={proximaGoogle} alerta={Boolean(sit?.pausada)} />
          </ul>
          <p className="mt-2 text-[12px] text-omni-ink-secondary leading-relaxed">
            Tudo atualiza sozinho
            {conf?.horarios?.length ? <>: o Confluence às {lista(conf.horarios)}</> : null}
            {horariosGoogle.length ? <>{conf?.horarios?.length ? '; ' : ': '}o GA4 e o GTM às {lista(horariosGoogle)}</> : null}
            , nos dias úteis.
          </p>
          {(sit?.cotaGa4 || []).map((c) => <p key={c.propriedade} className="mt-1 text-[12px] text-[#B45309]">{c.motivo}</p>)}
          {admin && (
            <div className="mt-3 pt-3 border-t border-omni-line">
              <p className="text-[12px] text-omni-muted mb-2">Só você vê isto (administrador)</p>
              <div className="flex flex-wrap gap-2">
                {onSyncConfluence && (
                  <button type="button" className={classeBotao('secundario')} onClick={() => { setAberto(false); onSyncConfluence(); }}>
                    <RefreshCw className="w-4 h-4" aria-hidden="true" />Atualizar Confluence agora
                  </button>
                )}
                <button type="button" className={classeBotao('secundario')} onClick={sincronizar} disabled={Boolean(sit?.rodando)}>
                  <RefreshCw className={`w-4 h-4 ${sit?.rodando ? 'animate-spin' : ''}`} aria-hidden="true" />
                  {sit?.rodando ? `Atualizando GA4 e GTM${sit.total ? ` · ${sit.feitos} de ${sit.total}` : '…'}` : 'Atualizar GA4 e GTM agora'}
                </button>
              </div>
            </div>
          )}
          {aviso && <p className="mt-2 text-[12px] text-[#B45309]">{aviso}</p>}
          <p className="mt-3 text-[11.5px] text-omni-muted">A propriedade GA4 e o contêiner de cada tela continuam no seletor “Fonte” da própria tela.</p>
        </div>
      )}
    </div>
  );
};
