/**
 * Conferência por tela fora da tela (PR 69): o cálculo pesado de "Telas no ar" e da aba
 * "Por tela" roda aqui, e a tela continua respondendo enquanto ele trabalha.
 * Recebe as assinaturas sem os objetos do mapa (só o necessário) e devolve o resultado
 * na mesma ordem, para a tela religar cada linha ao seu mapa.
 */
import { conferirTelas, type AssinaturaDaTela, type CombinacoesGa4 } from '../domain/governanca/assinatura';

self.addEventListener('message', (event: MessageEvent) => {
  const { id, assinaturas, combinacoes, resumo } = event.data || {};
  try {
    const r = conferirTelas(assinaturas as AssinaturaDaTela[], combinacoes as CombinacoesGa4[]);
    if (resumo) {
      self.postMessage({ id, resumo: { telasNoAr: r.telas.filter((t) => t.situacao === 'no_ar').length, telas: r.telas.length, foraDoMapa: r.foraDoMapa.length } });
    } else {
      // Sem mapa/tela (a tela religa pelos índices)
      const telas = r.telas.map(({ mapa: _m, tela: _t, ...resto }) => resto);
      self.postMessage({ id, resultado: { ...r, telas } });
    }
  } catch (e) {
    self.postMessage({ id, erro: e instanceof Error ? e.message : String(e) });
  }
});
