import React from 'react';
import { ChevronRight } from 'lucide-react';
import { AcoesDoTopo } from './ui/Botao';
import { CabecalhoDestino, useNoDestino } from './navegacao/CabecalhoDestino';

export interface PageHeaderProps {
  title: string;
  subtitle?: string;
  badge?: React.ReactNode;
  /** Botões da tela: vão para a barra de cima, junto com os filtros */
  actions?: React.ReactNode;
  /** Caminho no menu, ex.: ["Mapas", "Cards"] */
  caminho?: string[];
}

/**
 * Cabeçalho padrão das telas: caminho "Área › Tela", título igual ao nome no menu
 * e uma linha de explicação. As ações ficam na barra de cima.
 */
export const PageHeader: React.FC<PageHeaderProps> = (props) => {
  const noDestino = useNoDestino();
  if (noDestino) {
    // Tela do menu novo: título do destino, seletor das visões e a frase da tela
    return (
      <>
        <CabecalhoDestino subtitulo={props.subtitle} extra={props.badge} />
        {props.actions && <AcoesDoTopo>{props.actions}</AcoesDoTopo>}
      </>
    );
  }
  return <PageHeaderAntigo {...props} />;
};

const PageHeaderAntigo: React.FC<PageHeaderProps> = ({ title, subtitle, badge, actions, caminho }) => (
  <header className="pt-6 pb-6 w-full">
    {caminho && caminho.length > 0 && (
      <nav aria-label="Caminho" className="flex items-center gap-1.5 text-xs text-omni-muted font-ui mb-1.5">
        {caminho.map((c, i) => (
          <React.Fragment key={c + i}>
            {i > 0 && <ChevronRight className="w-3 h-3" aria-hidden="true" />}
            <span>{c}</span>
          </React.Fragment>
        ))}
      </nav>
    )}
    <div className="flex items-center gap-3 flex-wrap">
      <h1 className="text-[26px] font-heading font-bold tracking-[-0.02em] text-omni-ink leading-tight">{title}</h1>
      {badge}
    </div>
    {subtitle && <p className="text-sm text-omni-ink-secondary mt-1 font-sans leading-relaxed max-w-3xl">{subtitle}</p>}
    {actions && <AcoesDoTopo>{actions}</AcoesDoTopo>}
  </header>
);
