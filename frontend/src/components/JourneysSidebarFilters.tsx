import { Skeleton } from './Skeleton';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Code2, Search, Clock, X } from 'lucide-react';
import { Artifact } from '../types';
import { isMap } from '../domain/artifacts';
import { resolveArtifactTaxonomy } from '../utils/taxonomyResolver';
import { resolveMeasurementClass, getMeasurementLabel } from '../domain/measurement';
import { SidebarFilterPopover } from './SidebarFilterPopover';
import { BotaoFiltros } from './SidebarFilterPopover';

// --- Escolha do mapa: uma busca só (nome, ID, produto ou subproduto) ---

interface PickerProps {
  artifacts: Artifact[];
  selectedMapId: string;
  onSelectMapId: (val: string) => void;
  isLoading?: boolean;
}

const norm = (v: string) =>
  String(v || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();

const CHAVE_RECENTES = 'omni:jornadas-recentes';

function lerRecentes(): string[] {
  try {
    const v = JSON.parse(localStorage.getItem(CHAVE_RECENTES) || '[]');
    return Array.isArray(v) ? v.map(String).slice(0, 6) : [];
  } catch {
    return [];
  }
}

function guardarRecente(id: string) {
  try {
    const l = [id, ...lerRecentes().filter((x) => x !== id)].slice(0, 6);
    localStorage.setItem(CHAVE_RECENTES, JSON.stringify(l));
  } catch {
    /* navegador sem armazenamento: só não lembra */
  }
}

interface MapaDaBusca {
  id: string;
  titulo: string;
  caminho: string;
  telas: number;
  classe: string;
  tituloN: string;
  tudoN: string;
}

/**
 * Ordem da busca (a mesma regra da busca principal): ID exato, título exato,
 * começo do título, a frase inteira no título, todas as palavras em qualquer campo.
 */
export function pontuarMapa(m: { id: string; tituloN: string; tudoN: string }, consulta: string): number {
  const q = norm(consulta);
  if (!q) return 0;
  if (m.id === consulta.trim()) return 1000;
  if (m.tituloN === q) return 900;
  if (m.tituloN.startsWith(q)) return 700;
  if (m.tituloN.includes(q)) return 500;
  const palavras = q.split(' ').filter((p) => p.length > 1);
  if (palavras.length && palavras.every((p) => m.tudoN.includes(p))) {
    return 300 + palavras.filter((p) => m.tituloN.includes(p)).length * 10;
  }
  return 0;
}

const Destaque: React.FC<{ texto: string; consulta: string }> = ({ texto, consulta }) => {
  const q = norm(consulta);
  const i = q ? norm(texto).indexOf(q) : -1;
  // norm() pode juntar espaços; só destaca quando o tamanho bate com o texto original
  if (i < 0 || norm(texto).length !== texto.length) return <>{texto}</>;
  return (
    <>
      {texto.slice(0, i)}
      <b className="text-omni-bordo font-semibold">{texto.slice(i, i + q.length)}</b>
      {texto.slice(i + q.length)}
    </>
  );
};

export const JourneyMapPicker: React.FC<PickerProps> = ({ artifacts, selectedMapId, onSelectMapId, isLoading }) => {
  const [consulta, setConsulta] = useState('');
  const [aberto, setAberto] = useState(false);
  const [ativo, setAtivo] = useState(0);
  const [recentes, setRecentes] = useState<string[]>(lerRecentes);
  const caixa = useRef<HTMLDivElement>(null);
  const campo = useRef<HTMLInputElement>(null);

  const mapas = useMemo<MapaDaBusca[]>(() => {
    const vistos = new Set<string>();
    const l: MapaDaBusca[] = [];
    (artifacts || []).forEach((a) => {
      if (!isMap(a) || !Array.isArray(a.screens) || a.screens.length === 0) return;
      const id = String(a.id);
      if (vistos.has(id)) return;
      vistos.add(id);
      const t = resolveArtifactTaxonomy(a);
      const produto = t.produto_nome && t.produto_nome !== 'Sem Produto' ? t.produto_nome : '';
      const sub = t.subproduto_nome && t.subproduto_nome !== 'Sem Subproduto' ? t.subproduto_nome : 'Sem subproduto';
      const titulo = String(a.titulo || id).trim();
      l.push({
        id,
        titulo,
        caminho: produto ? `${produto} › ${sub}` : sub,
        telas: a.screens.length,
        classe: getMeasurementLabel(resolveMeasurementClass(a)),
        tituloN: norm(titulo),
        tudoN: norm(`${titulo} ${produto} ${sub} ${id}`),
      });
    });
    return l;
  }, [artifacts]);

  const porId = useMemo(() => new Map(mapas.map((m) => [m.id, m])), [mapas]);

  const resultados = useMemo(() => {
    if (!consulta.trim()) return recentes.map((id) => porId.get(id)).filter((m): m is MapaDaBusca => Boolean(m));
    return mapas
      .map((m) => ({ m, p: pontuarMapa(m, consulta) }))
      .filter((r) => r.p > 0)
      .sort((a, b) => b.p - a.p || a.m.titulo.localeCompare(b.m.titulo, 'pt-BR'))
      .slice(0, 8)
      .map((r) => r.m);
  }, [consulta, mapas, porId, recentes]);

  useEffect(() => setAtivo(0), [consulta]);

  useEffect(() => {
    if (!aberto) return;
    const fora = (e: MouseEvent) => {
      if (caixa.current && !caixa.current.contains(e.target as Node)) setAberto(false);
    };
    document.addEventListener('mousedown', fora);
    return () => document.removeEventListener('mousedown', fora);
  }, [aberto]);

  const escolher = (id: string) => {
    guardarRecente(id);
    setRecentes(lerRecentes());
    onSelectMapId(id);
    setConsulta('');
    setAberto(false);
    campo.current?.blur();
  };

  if (isLoading) {
    return <div role="status" className="max-w-2xl w-full mx-auto"><span className="sr-only">Carregando mapas…</span><Skeleton className="h-11 w-full rounded-xl" /></div>;
  }
  if (mapas.length === 0) {
    return <p className="text-xs text-omni-muted text-center">Nenhum mapa com telas disponível.</p>;
  }

  const listaVisivel = aberto && (consulta.trim() !== '' || resultados.length > 0);
  const recentesSemSelecao = !selectedMapId ? recentes.map((id) => porId.get(id)).filter(Boolean) as MapaDaBusca[] : [];

  return (
    <div ref={caixa} className="relative w-full max-w-2xl mx-auto">
      <div className="h-11 flex items-center gap-2.5 px-3.5 rounded-xl border border-omni-line bg-white dark:bg-slate-900 focus-within:border-omni-bordo focus-within:ring-2 focus-within:ring-omni-bordo/15">
        <Search className="w-4 h-4 text-omni-muted shrink-0" aria-hidden="true" />
        <input
          ref={campo}
          value={consulta}
          onChange={(e) => {
            setConsulta(e.target.value);
            setAberto(true);
          }}
          onFocus={() => setAberto(true)}
          onKeyDown={(e) => {
            if (e.key === 'ArrowDown') {
              e.preventDefault();
              setAtivo((i) => Math.min(i + 1, resultados.length - 1));
            } else if (e.key === 'ArrowUp') {
              e.preventDefault();
              setAtivo((i) => Math.max(i - 1, 0));
            } else if (e.key === 'Enter' && resultados[ativo]) {
              escolher(resultados[ativo].id);
            } else if (e.key === 'Escape') {
              setAberto(false);
            }
          }}
          placeholder={selectedMapId ? 'Buscar outro mapa' : 'Buscar mapa por nome, ID ou produto'}
          aria-label="Buscar mapa"
          role="combobox"
          aria-expanded={listaVisivel}
          aria-controls="jornada-resultados"
          className="flex-1 min-w-0 bg-transparent text-sm text-omni-ink placeholder:text-omni-muted outline-none"
        />
        {consulta && (
          <button type="button" onClick={() => setConsulta('')} className="p-1 rounded hover:bg-omni-mist text-omni-muted cursor-pointer" aria-label="Limpar busca">
            <X className="w-3.5 h-3.5" />
          </button>
        )}
      </div>

      {listaVisivel && (
        <div id="jornada-resultados" role="listbox" className="absolute z-30 left-0 right-0 mt-1.5 rounded-xl border border-omni-line bg-white dark:bg-slate-900 shadow-lg overflow-hidden">
          {!consulta.trim() && <p className="px-3.5 pt-2.5 pb-1 text-[11px] text-omni-muted">Abertos recentemente</p>}
          {resultados.length === 0 ? (
            <p className="px-3.5 py-4 text-xs text-omni-muted">Nenhum mapa com telas encontrado para “{consulta.trim()}”. Tente o ID ou outra palavra do nome.</p>
          ) : (
            resultados.map((m, i) => (
              <button
                key={m.id}
                type="button"
                role="option"
                aria-selected={i === ativo}
                onMouseEnter={() => setAtivo(i)}
                onClick={() => escolher(m.id)}
                className={`w-full text-left px-3.5 py-2.5 flex items-center gap-3 border-b border-omni-line/60 last:border-0 cursor-pointer ${i === ativo ? 'bg-red-50/60' : ''}`}
              >
                {!consulta.trim() && <Clock className="w-3.5 h-3.5 text-omni-muted shrink-0" aria-hidden="true" />}
                <span className="flex-1 min-w-0">
                  <span className="block text-[13px] font-medium text-omni-ink truncate"><Destaque texto={m.titulo} consulta={consulta} /></span>
                  <span className="block text-[11px] text-omni-muted truncate">{m.caminho}</span>
                </span>
                <span className="text-[11px] text-omni-muted whitespace-nowrap">{m.telas} {m.telas === 1 ? 'tela' : 'telas'} · {m.classe}</span>
              </button>
            ))
          )}
        </div>
      )}

      {recentesSemSelecao.length > 0 && !listaVisivel && (
        <div className="mt-3 flex flex-wrap items-center gap-1.5">
          <span className="text-[11px] text-omni-muted mr-1">Abertos recentemente</span>
          {recentesSemSelecao.map((m) => (
            <button key={m.id} type="button" onClick={() => escolher(m.id)} className="px-3 py-1 rounded-full border border-omni-line bg-white text-xs text-omni-ink-secondary hover:border-omni-bordo/50 hover:text-omni-bordo cursor-pointer">
              {m.titulo}
            </button>
          ))}
        </div>
      )}
    </div>
  );
};

// --- Barra de cima (canto direito): botão Filtros, no mesmo padrão das outras abas ---

interface FiltersProps {
  showCode: boolean;
  onShowCodeChange: (val: boolean) => void;
}

export const JourneysSidebarFilters: React.FC<FiltersProps> = ({ showCode, onShowCodeChange }) => {
  const [isPopoverOpen, setIsPopoverOpen] = useState(false);
  const filterButtonRef = useRef<HTMLButtonElement>(null);

  return (
    <div className="flex items-center gap-2 min-w-0" id="sidebar-contextual-journeys">
      <BotaoFiltros ref={filterButtonRef} aberto={isPopoverOpen} contagem={(showCode) ? 1 : 0} onClick={() => setIsPopoverOpen(!isPopoverOpen)} />

      <SidebarFilterPopover
        isOpen={isPopoverOpen}
        onClose={() => setIsPopoverOpen(false)}
        anchorRef={filterButtonRef}
        title="Filtros da jornada"
        activeCount={showCode ? 1 : 0}
        onResetAll={() => onShowCodeChange(false)}
      >
        {/* Exibição (mesmo estilo do bloco "Exceções e status" das outras abas) */}
        <div className="space-y-1.5">
          <label className="text-xs font-ui font-semibold text-omni-ink-secondary block">Exibição</label>
          <div className="flex flex-wrap gap-1.5">
            <button
              type="button"
              onClick={() => onShowCodeChange(!showCode)}
              aria-pressed={showCode}
              className={`px-2.5 py-1.5 rounded-xl text-xs font-ui font-medium border transition-colors cursor-pointer flex items-center gap-1 ${
                showCode
                  ? 'bg-red-50 text-[#7B0209] border-[#7B0209]/40 font-semibold'
                  : 'bg-gray-50 text-gray-700 border-gray-200 hover:bg-gray-100'
              }`}
            >
              <Code2 className="w-3 h-3" />
              Mostrar código nas telas
            </button>
          </div>
        </div>
      </SidebarFilterPopover>
    </div>
  );
};
