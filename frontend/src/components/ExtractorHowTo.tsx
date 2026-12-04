import React, { useEffect, useRef, useState } from 'react';
import { Bookmark, Check, Copy } from 'lucide-react';
import { EXTRACTOR_BOOKMARKLET } from '../domain/padroes/extractorBookmarklet';

/** Como baixar um documento do Confluence com o favorito Extrator OMNI. */
/** Copia texto mesmo fora de https (OMNI aberto pelo IP da rede) */
async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand('copy');
    ta.remove();
    return ok;
  }
}

/** Passo a passo do extrator, com o favorito para arrastar */
export const ExtractorHowTo: React.FC = () => {
  const linkRef = useRef<HTMLAnchorElement>(null);
  const [copied, setCopied] = useState(false);

  // O React bloqueia "javascript:" em href; o endereço do favorito entra direto no elemento
  useEffect(() => {
    linkRef.current?.setAttribute('href', EXTRACTOR_BOOKMARKLET);
  }, []);

  return (
    <ol className="space-y-3 text-sm text-omni-ink-secondary leading-relaxed list-decimal pl-5">
      <li>
        Arraste o botão abaixo para a barra de favoritos do navegador.
        <div className="flex flex-wrap items-center gap-2 mt-2">
          <a
            ref={linkRef}
            onClick={(e) => e.preventDefault()}
            draggable
            title="Arraste para a barra de favoritos"
            className="inline-flex items-center gap-1.5 h-8 px-3 rounded-lg bg-omni-bordo text-white text-xs font-semibold cursor-grab active:cursor-grabbing select-none"
          >
            <Bookmark className="w-3.5 h-3.5" />
            Extrator OMNI
          </a>
          <button
            type="button"
            onClick={async () => {
              if (await copyText(EXTRACTOR_BOOKMARKLET)) {
                setCopied(true);
                setTimeout(() => setCopied(false), 2000);
              }
            }}
            className="inline-flex items-center gap-1.5 h-8 px-3 rounded-lg border border-omni-line bg-white text-xs font-semibold text-omni-ink-secondary hover:text-omni-bordo hover:border-omni-bordo/30 cursor-pointer"
          >
            {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
            {copied ? 'Código copiado' : 'Copiar código'}
          </button>
        </div>
        <p className="text-xs text-omni-muted mt-1.5">
          Se não der para arrastar: copie o código, crie um favorito qualquer, edite e cole o código no campo do endereço (URL).
        </p>
      </li>
      <li>
        Abra a página do documento no Confluence e clique no favorito <strong className="text-omni-ink">Extrator OMNI</strong>. Um
        arquivo <code className="text-xs">.json</code> é baixado. O extrator só lê a página aberta; não envia nada para lugar nenhum.
      </li>
      <li>
        Solte o arquivo aqui (pode ser mais de um). O OMNI reconhece o documento pelo link da página: atualiza o que já está
        no controle e cadastra o que é novo.
      </li>
    </ol>
  );
};

