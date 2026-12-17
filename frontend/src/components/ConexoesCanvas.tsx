/**
 * Árvore: o Confluence como ele é, de cima para baixo.
 * Raiz no topo; embaixo, os produtos em fileiras (quebram conforme a largura);
 * embaixo de cada produto, os subprodutos e, embaixo deles, os mapas.
 * Abre com tudo aberto. A busca destaca o caminho até o item e esconde o resto.
 */
import React, { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { AlertCircle, ChevronDown, ChevronUp, FileText, Route, Search, X } from 'lucide-react';
import { Artifact } from '../types';
import { isMap, isDocumentation, isRoot, isCataloged } from '../domain/artifacts';

const norm = (t: string) =>
  String(t || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim();

type Tipo = 'produto' | 'subproduto' | 'grupo' | 'mapa' | 'documento';

interface ArvoreCtx {
  filhos: (id: string) => Artifact[];
  /** Ramos abertos. Abre só com os produtos; vindo de outra tela, abre o caminho até o item. */
  aberto: Set<string>;
  alternar: (id: string) => void;
  /** Durante a busca: só o que leva a um resultado aparece */
  visivel: ((id: string) => boolean) | null;
  achados: Set<string>;
  atual: string | null;
  selecionado: string | null;
  clicar: (item: Artifact) => void;
  verJornada?: (item: Artifact) => void;
}

function tipoDe(item: Artifact, nivel: number): Tipo {
  if (isMap(item)) return 'mapa';
  if (isDocumentation(item)) return 'documento';
  if (nivel === 0) return 'produto';
  if (nivel === 1) return 'subproduto';
  return 'grupo';
}

const ROTULO: Record<Tipo, string> = {
  produto: 'Produto',
  subproduto: 'Subproduto',
  grupo: 'Grupo',
  mapa: 'Mapa',
  documento: 'Documento',
};

const Linha = ({ h = 14 }: { h?: number }) => (
  <span aria-hidden="true" className="block w-px bg-omni-line mx-auto" style={{ height: h }} />
);

const Cartao: React.FC<{ item: Artifact; nivel: number; ctx: ArvoreCtx; filhos: number }> = ({ item, nivel, ctx, filhos }) => {
  const tipo = tipoDe(item, nivel);
  const telas = Array.isArray(item.screens) ? item.screens.length : 0;
  const aberto = ctx.aberto.has(item.id);
  const achado = ctx.achados.has(item.id);
  const atual = ctx.atual === item.id;
  const selecionado = ctx.selecionado === item.id;
  const abreDetalhe = tipo === 'mapa' || tipo === 'documento' || isCataloged(item);
  const meta =
    tipo === 'mapa'
      ? `${ROTULO[tipo]} · ${telas} ${telas === 1 ? 'tela' : 'telas'}`
      : filhos > 0
      ? `${ROTULO[tipo]} · ${filhos} ${filhos === 1 ? 'item' : 'itens'}`
      : ROTULO[tipo];

  return (
    <div
      data-no={item.id}
      className={`group relative inline-flex items-stretch rounded-[12px] border bg-white dark:bg-slate-900 text-left transition-colors max-w-[240px] ${
        atual || selecionado
          ? 'border-omni-bordo ring-2 ring-omni-bordo/25'
          : achado
          ? 'border-omni-bordo/60 bg-red-50/40'
          : tipo === 'produto'
          ? 'border-omni-bordo/50 hover:border-omni-bordo'
          : 'border-omni-line hover:border-omni-bordo/50'
      }`}
    >
      <button
        type="button"
        onClick={() => (abreDetalhe ? ctx.clicar(item) : filhos > 0 && ctx.alternar(item.id))}
        className="flex-1 min-w-0 px-3 py-1.5 cursor-pointer text-left"
        title={abreDetalhe ? 'Abrir o detalhe' : filhos > 0 ? (aberto ? 'Recolher' : 'Abrir') : item.titulo}
      >
        <span className="block text-[10px] text-omni-muted leading-tight">{meta}</span>
        <span className={`block text-xs leading-snug line-clamp-2 ${tipo === 'produto' || tipo === 'subproduto' ? 'font-semibold text-omni-ink' : 'font-medium text-omni-ink'}`}>
          {tipo === 'documento' && <FileText className="inline w-3 h-3 mr-1 -mt-0.5 text-omni-muted" aria-hidden="true" />}
          {item.titulo || item.id}
        </span>
      </button>
      {tipo === 'mapa' && telas > 0 && ctx.verJornada && (
        <button
          type="button"
          onClick={() => ctx.verJornada!(item)}
          className="px-2 border-l border-omni-line text-omni-muted hover:text-omni-bordo cursor-pointer"
          title="Ver jornada"
          aria-label={`Ver jornada de ${item.titulo}`}
        >
          <Route className="w-3.5 h-3.5" />
        </button>
      )}
      {!abreDetalhe && filhos > 0 && (
        <button
          type="button"
          onClick={() => ctx.alternar(item.id)}
          className="px-1.5 border-l border-omni-line text-omni-muted hover:text-omni-bordo cursor-pointer"
          title={aberto ? 'Recolher' : 'Abrir'}
          aria-expanded={aberto}
        >
          {aberto ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
        </button>
      )}
    </div>
  );
};

/** Do terceiro nível para baixo: lista vertical, recuada, para a árvore não ficar larga demais. */
const ListaDescendentes: React.FC<{ itens: Artifact[]; nivel: number; ctx: ArvoreCtx }> = ({ itens, nivel, ctx }) => {
  const mostrar = ctx.visivel ? itens.filter((i) => ctx.visivel!(i.id)) : itens;
  if (!mostrar.length) return null;
  return (
    <ul className="flex flex-col gap-1.5 items-start">
      {mostrar.map((i) => {
        const filhos = ctx.filhos(i.id);
        const aberto = ctx.aberto.has(i.id) || Boolean(ctx.visivel);
        return (
          <li key={i.id} className="flex flex-col items-start">
            <Cartao item={i} nivel={nivel} ctx={ctx} filhos={filhos.length} />
            {aberto && filhos.length > 0 && (
              <div className="ml-3 pl-3 mt-1.5 border-l border-omni-line">
                <ListaDescendentes itens={filhos} nivel={nivel + 1} ctx={ctx} />
              </div>
            )}
          </li>
        );
      })}
    </ul>
  );
};

/** Um ramo: o cartão e, embaixo, os filhos lado a lado (produto) ou empilhados (subproduto). */
const Ramo: React.FC<{ item: Artifact; nivel: number; ctx: ArvoreCtx }> = ({ item, nivel, ctx }) => {
  const filhos = ctx.filhos(item.id);
  const aberto = ctx.aberto.has(item.id) || Boolean(ctx.visivel);
  const mostrar = ctx.visivel ? filhos.filter((f) => ctx.visivel!(f.id)) : filhos;

  return (
    <div className="flex flex-col items-center">
      <Cartao item={item} nivel={nivel} ctx={ctx} filhos={filhos.length} />
      {aberto && mostrar.length > 0 && (
        nivel === 0 ? (
          <>
            <Linha />
            <div className="flex flex-wrap justify-center items-start gap-x-3 gap-y-4 pt-3.5 border-t border-omni-line max-w-[780px]">
              {mostrar.map((f) => (
                <Ramo key={f.id} item={f} nivel={1} ctx={ctx} />
              ))}
            </div>
          </>
        ) : (
          <>
            <Linha />
            <ListaDescendentes itens={mostrar} nivel={nivel + 1} ctx={ctx} />
          </>
        )
      )}
    </div>
  );
};

export interface ConexoesCanvasProps {
  onSelectItem?: (id: string) => void;
  data: Artifact[];
  selectedItemId?: string | null;
  targetArtifactId?: string | null;
  targetRequestKey?: number;
  onClearTargetArtifactId?: () => void;
  onOpenMap?: (map: Artifact) => void;
  onOpenItem?: (item: Artifact) => void;
  onOpenJourney?: (map: Artifact) => void;
}

export const ConexoesCanvas: React.FC<ConexoesCanvasProps> = ({
  data,
  selectedItemId = null,
  targetArtifactId,
  targetRequestKey,
  onClearTargetArtifactId,
  onSelectItem,
  onOpenMap,
  onOpenItem,
  onOpenJourney,
}) => {
  const area = useRef<HTMLDivElement>(null);
  const [aberto, setAberto] = useState<Set<string>>(() => new Set());
  const [busca, setBusca] = useState('');
  const termo = norm(useDeferredValue(busca));
  const [posicao, setPosicao] = useState(0);
  const [naoAchou, setNaoAchou] = useState(false);

  // Árvore a partir do pai de cada página
  const { raiz, produtos, porPai, porId } = useMemo(() => {
    const porId = new Map<string, Artifact>();
    const porPai = new Map<string, Artifact[]>();
    data.forEach((a) => porId.set(a.id, a));
    // Pai que fecha um ciclo (a página aponta para si ou para um descendente) é ignorado
    const fechaCiclo = (a: Artifact) => {
      const vistos = new Set<string>([a.id]);
      let p = a.parent_id;
      while (p && porId.has(p)) {
        if (vistos.has(p)) return true;
        vistos.add(p);
        p = porId.get(p)!.parent_id;
      }
      return false;
    };
    const topo: Artifact[] = [];
    data.forEach((a) => {
      if (a.parent_id && a.parent_id !== a.id && porId.has(a.parent_id) && !fechaCiclo(a)) {
        if (!porPai.has(a.parent_id)) porPai.set(a.parent_id, []);
        porPai.get(a.parent_id)!.push(a);
      } else topo.push(a);
    });
    const ordenar = (l: Artifact[]) =>
      l.sort((a, b) => (a.titulo || '').localeCompare(b.titulo || '', 'pt-BR') || a.id.localeCompare(b.id));
    porPai.forEach((l) => ordenar(l));
    ordenar(topo);
    const raiz = topo.length === 1 && isRoot(topo[0]) ? topo[0] : null;
    return { raiz, produtos: raiz ? porPai.get(raiz.id) || [] : topo, porPai, porId };
  }, [data]);

  const filhos = useCallback((id: string) => porPai.get(id) || [], [porPai]);

  const ancestrais = useCallback(
    (id: string) => {
      const l: string[] = [];
      let atual = porId.get(id);
      while (atual?.parent_id && porId.has(atual.parent_id) && !l.includes(atual.parent_id) && l.length < 50) {
        l.push(atual.parent_id);
        atual = porId.get(atual.parent_id);
      }
      return l;
    },
    [porId]
  );

  // Busca: nome ou ID; o caminho até cada resultado continua visível
  const { achados, ordem, caminho } = useMemo(() => {
    const achados = new Set<string>();
    const caminho = new Set<string>();
    const ordem: string[] = [];
    if (termo.length < 2) return { achados, ordem, caminho };
    const visitar = (l: Artifact[]) =>
      l.forEach((a) => {
        if (a.id === termo || norm(a.titulo || '').includes(termo)) {
          achados.add(a.id);
          ordem.push(a.id);
          caminho.add(a.id);
          ancestrais(a.id).forEach((x) => caminho.add(x));
        }
        visitar(porPai.get(a.id) || []);
      });
    visitar(produtos);
    return { achados, ordem, caminho };
  }, [termo, produtos, porPai, ancestrais]);

  const buscando = termo.length >= 2;
  const atual = buscando && ordem.length ? ordem[Math.min(posicao, ordem.length - 1)] : null;
  useEffect(() => setPosicao(0), [termo]);

  const rolarAte = useCallback((id: string) => {
    requestAnimationFrame(() =>
      requestAnimationFrame(() => {
        const el = area.current?.querySelector(`[data-no="${CSS.escape(id)}"]`);
        el?.scrollIntoView({ behavior: 'smooth', block: 'center', inline: 'center' });
      })
    );
  }, []);

  useEffect(() => {
    if (atual) rolarAte(atual);
  }, [atual, rolarAte]);

  // Vindo de outra tela ("Ver na árvore"): abre o caminho, destaca e rola até o item, sem abrir nada
  const ultimoPedido = useRef<string>('');
  useEffect(() => {
    if (!targetArtifactId || data.length === 0) {
      setNaoAchou(false);
      return;
    }
    const chave = `${targetArtifactId}|${targetRequestKey ?? ''}`;
    if (ultimoPedido.current === chave) return;
    ultimoPedido.current = chave;
    if (!porId.has(targetArtifactId)) {
      setNaoAchou(true);
      return;
    }
    setNaoAchou(false);
    setBusca('');
    // Abre só o caminho até o item pedido
    setAberto(new Set(ancestrais(targetArtifactId)));
    onSelectItem?.(targetArtifactId);
    rolarAte(targetArtifactId);
  }, [targetArtifactId, targetRequestKey, data.length, porId, ancestrais, onSelectItem, rolarAte]);

  const alternar = useCallback((id: string) => {
    setAberto((f) => {
      const n = new Set(f);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });
  }, []);

  const algoAberto = aberto.size > 0;

  // Arrastar com o mouse para navegar (o trackpad e a rolagem já funcionam na área)
  const arraste = useRef<{ x: number; y: number; l: number; t: number; id: number } | null>(null);
  const comecarArrastar = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType !== 'mouse' || e.button !== 0) return;
    if ((e.target as HTMLElement).closest('button, a, input')) return;
    const el = area.current;
    if (!el) return;
    arraste.current = { x: e.clientX, y: e.clientY, l: el.scrollLeft, t: el.scrollTop, id: e.pointerId };
    el.setPointerCapture(e.pointerId);
  };
  const arrastar = (e: React.PointerEvent<HTMLDivElement>) => {
    const a = arraste.current;
    const el = area.current;
    if (!a || !el) return;
    el.scrollLeft = a.l - (e.clientX - a.x);
    el.scrollTop = a.t - (e.clientY - a.y);
  };
  const pararArrastar = (e: React.PointerEvent<HTMLDivElement>) => {
    if (arraste.current) area.current?.releasePointerCapture(arraste.current.id);
    arraste.current = null;
    void e;
  };

  const ctx: ArvoreCtx = {
    filhos,
    aberto,
    alternar,
    visivel: buscando ? (id) => caminho.has(id) : null,
    achados,
    atual,
    selecionado: selectedItemId,
    clicar: (item) => {
      onSelectItem?.(item.id);
      if (onOpenItem) onOpenItem(item);
      else onOpenMap?.(item);
    },
    verJornada: onOpenJourney,
  };

  const produtosVisiveis = buscando ? produtos.filter((p) => caminho.has(p.id)) : produtos;
  const andar = (d: number) => ordem.length && setPosicao((p) => (p + d + ordem.length) % ordem.length);

  return (
    <div className="w-full flex flex-col gap-4">
      {naoAchou && (
        <div className="flex items-center justify-between gap-3 p-3 rounded-2xl bg-amber-50 border border-amber-300 text-xs text-amber-900">
          <span className="flex items-center gap-2 font-semibold">
            <AlertCircle className="w-4 h-4 text-amber-600 shrink-0" />
            Não foi possível localizar este artefato na árvore.
          </span>
          {onClearTargetArtifactId && (
            <button
              type="button"
              onClick={() => {
                setNaoAchou(false);
                onClearTargetArtifactId();
              }}
              className="px-3 py-1 rounded-xl bg-amber-200 font-semibold hover:bg-amber-300 cursor-pointer"
            >
              Limpar e ver árvore
            </button>
          )}
        </div>
      )}

      {/* Busca */}
      <div className="w-full max-w-xl mx-auto">
        <div className="h-11 flex items-center gap-2.5 px-3.5 rounded-xl border border-omni-line bg-white dark:bg-slate-900 focus-within:border-omni-bordo focus-within:ring-2 focus-within:ring-omni-bordo/15">
          <Search className="w-4 h-4 text-omni-muted shrink-0" aria-hidden="true" />
          <input
            value={busca}
            onChange={(e) => setBusca(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') andar(e.shiftKey ? -1 : 1);
              if (e.key === 'Escape') setBusca('');
            }}
            placeholder="Buscar produto, subproduto ou mapa"
            aria-label="Buscar na árvore"
            className="flex-1 min-w-0 bg-transparent text-sm text-omni-ink placeholder:text-omni-muted outline-none"
          />
          {buscando ? (
            <>
              <span className="text-[11px] text-omni-muted tabular-nums whitespace-nowrap">
                {ordem.length === 0 ? 'Nada encontrado' : `${Math.min(posicao, ordem.length - 1) + 1} de ${ordem.length}`}
              </span>
              {ordem.length > 1 && (
                <>
                  <button type="button" onClick={() => andar(-1)} className="p-1 rounded hover:bg-omni-mist text-omni-muted cursor-pointer" aria-label="Resultado anterior">
                    <ChevronUp className="w-3.5 h-3.5" />
                  </button>
                  <button type="button" onClick={() => andar(1)} className="p-1 rounded hover:bg-omni-mist text-omni-muted cursor-pointer" aria-label="Próximo resultado">
                    <ChevronDown className="w-3.5 h-3.5" />
                  </button>
                </>
              )}
              <button type="button" onClick={() => setBusca('')} className="p-1 rounded hover:bg-omni-mist text-omni-muted cursor-pointer" aria-label="Limpar busca">
                <X className="w-3.5 h-3.5" />
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={() => setAberto(algoAberto ? new Set() : new Set(Array.from(porPai.keys())))}
              className="text-[11px] font-medium text-omni-ink-secondary hover:text-omni-bordo whitespace-nowrap cursor-pointer"
            >
              {algoAberto ? 'Recolher tudo' : 'Abrir tudo'}
            </button>
          )}
        </div>
      </div>

      {/* Árvore */}
      <div
        ref={area}
        onPointerDown={comecarArrastar}
        onPointerMove={arrastar}
        onPointerUp={pararArrastar}
        onPointerCancel={pararArrastar}
        className="w-full h-[calc(100vh-300px)] min-h-[460px] overflow-auto custom-scrollbar rounded-2xl border border-omni-line bg-omni-mist/40 cursor-grab active:cursor-grabbing select-none"
        style={{ backgroundImage: 'radial-gradient(rgba(148,163,184,.25) 1px, transparent 1px)', backgroundSize: '22px 22px' }}
      >
        <div className="min-w-full w-max flex flex-col items-center p-8">
          {raiz && (
            <>
              <div className="rounded-[12px] border border-omni-line bg-white dark:bg-slate-900 px-4 py-2 text-center">
                <span className="block text-[10px] text-omni-muted">Raiz · {produtos.length} produtos</span>
                <span className="block text-sm font-semibold text-omni-ink">{raiz.titulo}</span>
              </div>
              <Linha />
            </>
          )}
          {produtosVisiveis.length === 0 ? (
            <p className="text-sm text-omni-muted py-10">
              {buscando ? 'Nenhum produto, subproduto ou mapa com esse nome.' : 'A árvore está vazia. Rode a atualização do Confluence.'}
            </p>
          ) : (
            <div className={`flex flex-wrap justify-center items-start gap-x-6 gap-y-8 pt-6 max-w-[1180px] ${raiz ? 'border-t border-omni-line' : ''}`}>
              {produtosVisiveis.map((p) => (
                <Ramo key={p.id} item={p} nivel={0} ctx={ctx} />
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
