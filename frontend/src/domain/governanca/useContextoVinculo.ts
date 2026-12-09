import { useEffect, useMemo, useState } from 'react';
import type { Artifact } from '../../types';
import { fetchDepara, fetchGa4Regras, fetchGtmTags, type Ga4Propriedade, type Ga4Regra, type GtmTag, type VinculoManual } from '../../services/governanca';
import { indiceDeEventos, telasComValores, type ContextoVinculo } from './cruzamento';

/**
 * Tudo o que o de-para evento do GA4 → mapa precisa: regras de "Criar evento",
 * tags do contêiner escolhido e vínculos manuais. Cada fonte que falhar fica vazia,
 * e o cruzamento segue com as outras.
 */
export function useContextoVinculo(
  artifacts: Artifact[],
  propriedade: Ga4Propriedade | null,
  conteinerGtm: { contaId: string; id: string } | null | undefined,
) {
  const [regras, setRegras] = useState<Ga4Regra[]>([]);
  const [regrasErro, setRegrasErro] = useState('');
  const [tags, setTags] = useState<GtmTag[]>([]);
  const [manual, setManual] = useState<Record<string, VinculoManual[]>>({});

  useEffect(() => {
    setRegras([]); setRegrasErro(''); setManual({});
    if (!propriedade) return;
    fetchGa4Regras(propriedade.id).then((r) => setRegras(r.regras)).catch((e) => setRegrasErro(String(e?.message || e)));
    fetchDepara(propriedade.id).then((r) => setManual(r.vinculos || {})).catch(() => setManual({}));
  }, [propriedade]);

  useEffect(() => {
    setTags([]);
    if (!conteinerGtm) return;
    fetchGtmTags(conteinerGtm.contaId, conteinerGtm.id).then((r) => setTags(r.tags)).catch(() => setTags([]));
  }, [conteinerGtm?.contaId, conteinerGtm?.id]);

  const indice = useMemo(() => indiceDeEventos(artifacts), [artifacts]);
  const telas = useMemo(() => telasComValores(artifacts), [artifacts]);
  const ctx: ContextoVinculo = useMemo(() => ({ artifacts, indice, telas, regras, tags, manual }), [artifacts, indice, telas, regras, tags, manual]);
  return { ctx, regrasErro, setManual };
}
