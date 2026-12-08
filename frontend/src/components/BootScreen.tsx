import React, { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { subscribeActivity } from '../services/activity';

/**
 * Tela de espera ao abrir o OMNI.
 * Só nas telas que dependem da base de mapas (lista abaixo). Cobre a tela inteira até os dados chegarem, para ninguém
 * tentar mexer antes da hora. Depois disso não volta mais nesta sessão:
 * trocas dentro de uma tela usam o esqueleto daquela tela.
 *
 * Regras:
 * - some quando não há consulta pendente por 400 ms seguidos (evita sumir
 *   entre uma consulta pequena e a próxima);
 * - fica pelo menos 700 ms, para a mensagem não piscar;
 * - nunca passa de 45 s: se algo travar, a tela libera e o aviso de erro
 *   normal do OMNI aparece.
 */
const MENSAGENS = [
  'Estamos preparando tudo para você',
  'Reunindo as informações mais recentes',
  'Só mais um momento',
  'Quase pronto',
];

/**
 * Telas que dependem da base inteira de mapas: só nelas a tela de espera aparece.
 * A visão do mapa (/mapa/...), as Trilhas, os Padrões, os Documentos, os Acessos e o
 * teste do GA4 abrem direto, cada uma com o próprio carregamento.
 */
const TELAS_COM_ESPERA = new Set([
  '/', '/cards', '/inventario', '/por-produto', '/por-parametro',
  '/insights', '/conexoes', '/jornadas', '/saude-da-documentacao',
]);

function precisaDeEspera(): boolean {
  if (typeof window === 'undefined') return false;
  const caminho = window.location.pathname.replace(/\/+$/, '') || '/';
  return TELAS_COM_ESPERA.has(caminho);
}

const MINIMO_MS = 700;
const CALMA_MS = 400;
const MAXIMO_MS = 45000;
const TROCA_MS = 2200;

export const BootScreen: React.FC = () => {
  // Decidido uma vez, na abertura: navegar depois não traz a tela de espera de volta
  const [visivel, setVisivel] = useState(precisaDeEspera);
  const [indice, setIndice] = useState(0);
  const [progresso, setProgresso] = useState(8);
  const inicio = useRef(Date.now());

  // Quando liberar
  useEffect(() => {
    if (!visivel) return;
    let calma: number | undefined;
    let fim: number | undefined;
    const liberar = () => {
      const falta = Math.max(0, MINIMO_MS - (Date.now() - inicio.current));
      fim = window.setTimeout(() => { setProgresso(100); window.setTimeout(() => setVisivel(false), 220); }, falta);
    };
    const unsub = subscribeActivity((pendentes) => {
      window.clearTimeout(calma);
      if (pendentes === 0) calma = window.setTimeout(liberar, CALMA_MS);
    });
    const teto = window.setTimeout(() => setVisivel(false), MAXIMO_MS);
    return () => { unsub(); window.clearTimeout(calma); window.clearTimeout(fim); window.clearTimeout(teto); };
  }, []);

  // Troca de mensagem: passa por todas e para em "Quase pronto"
  useEffect(() => {
    if (!visivel) return;
    const t = window.setInterval(() => {
      setIndice((i) => Math.min(i + 1, MENSAGENS.length - 1));
    }, TROCA_MS);
    return () => window.clearInterval(t);
  }, [visivel]);

  // Linha de progresso: anda devagar até 90% e completa quando libera
  useEffect(() => {
    if (!visivel) return;
    const t = window.setInterval(() => {
      setProgresso((p) => (p >= 90 ? p : p + (90 - p) * 0.08));
    }, 300);
    return () => window.clearInterval(t);
  }, [visivel]);

  return (
    <AnimatePresence>
      {visivel && (
        <motion.div
          key="boot"
          role="status"
          aria-live="polite"
          aria-label={MENSAGENS[indice]}
          initial={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.35, ease: 'easeOut' }}
          className="fixed inset-0 z-[10000] flex flex-col items-center justify-center bg-[#F7F7F5]"
        >
          <div
            className="w-[72px] h-[72px] rounded-[20px] flex items-center justify-center"
            style={{ background: 'linear-gradient(160deg,#7B0209,#CC092F)', boxShadow: '0 12px 30px rgba(204,9,47,.25)' }}
          >
            <img src="/omni-logo-branco.png" alt="" className="w-11 h-11 object-contain" />
          </div>

          <div className="relative mt-10 h-10 w-[min(700px,90vw)] overflow-hidden text-center">
            <AnimatePresence mode="popLayout" initial={false}>
              <motion.p
                key={indice}
                initial={{ y: 28, opacity: 0, filter: 'blur(2px)' }}
                animate={{ y: 0, opacity: 1, filter: 'blur(0px)' }}
                exit={{ y: -28, opacity: 0, filter: 'blur(2px)' }}
                transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
                className="absolute inset-x-0 text-[26px] font-semibold tracking-[-0.2px] text-[#1A1D24]"
              >
                {MENSAGENS[indice]}
              </motion.p>
            </AnimatePresence>
          </div>

          <div className="mt-7 w-60 h-[3px] rounded-full bg-[#E4E7EC] overflow-hidden">
            <div
              className="h-full bg-omni-rubi rounded-full"
              style={{ width: `${progresso}%`, transition: 'width 300ms ease-out' }}
            />
          </div>
          <p className="mt-4 text-[13px] text-[#8A919C]">OMNI · Governança de mensuração</p>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
