import { useEffect, useMemo, useState } from 'react';
import type { Artifact } from '../../types';
import { chaveConteiner, fetchDepara, fetchGa4Regras, fetchTagsDosConteineres, type Ga4Propriedade, type Ga4Regra, type GtmConteiner, type GtmTag, type VinculoManual } from '../../services/governanca';
import { indiceDeEventos, telasComValores, type ContextoVinculo } from './cruzamento';

/**
 * Tudo o que o de-para evento do GA4 → mapa precisa: regras de "Criar evento",
 * tags dos contêineres escolhidos e vínculos manuais. Cada fonte que falhar fica vazia,
 * e o cruzamento segue com as outras.
 */
export function useContextoVinculo(
  artifacts: Artifact[],
  propriedade: Ga4Propriedade | null,
  conteineres: GtmConteiner[] | undefined,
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
    if (!conteineres?.length) return;
    let vivo = true;
    fetchTagsDosConteineres(conteineres).then((t) => { if (vivo) setTags(t); });
    return () => { vivo = false; };
  }, [(conteineres || []).map(chaveConteiner).join(',')]);

  const indice = useMemo(() => indiceDeEventos(artifacts), [artifacts]);
  const telas = useMemo(() => telasComValores(artifacts), [artifacts]);
  const ctx: ContextoVinculo = useMemo(() => ({ artifacts, indice, telas, regras, tags, manual }), [artifacts, indice, telas, regras, tags, manual]);
  return { ctx, regrasErro, setManual };
}
