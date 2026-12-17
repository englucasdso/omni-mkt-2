/**
 * Medição com o tamanho da VDI (PR 69): ~600 mapas, 18 mil telas e 60 mil combinações do GA4.
 * Cada cálculo que roda na tela (no navegador) precisa ficar abaixo de 200 ms; a conferência
 * por tela, que roda em segundo plano, abaixo de 3 s. Se alguma mudança deixar um deles lento,
 * este teste falha antes de chegar na VDI.
 * Os cálculos são os do frontend (TypeScript), carregados aqui pelo tsx.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'tsx/esm/api';

register();
const raiz = new URL('../../frontend/src/', import.meta.url);
const { assinaturasDasTelas, conferirTelas } = await import(new URL('domain/governanca/assinatura.ts', raiz).href);
const { calcularPainelMapas } = await import(new URL('domain/insights/painel.ts', raiz).href);
const { levantamentoDeCtas } = await import(new URL('domain/parametros/valores.ts', raiz).href);
const { indiceDeEventos, telasComValores } = await import(new URL('domain/governanca/cruzamento.ts', raiz).href);

/**
 * Máquina mais lenta que a de referência (ex.: VDI carregada) ganha limites proporcionais,
 * para o teste acusar código lento e não máquina lenta. Referência: ~200 ms nesta conta.
 */
function referencia() {
  const a = [];
  let s = 1;
  for (let i = 0; i < 300000; i += 1) { s = (s * 1103515245 + 12345) % 2147483648; a.push({ k: `v${s % 5000}`, n: s }); }
  const t0 = performance.now();
  const m = new Map();
  for (const o of a) { const l = m.get(o.k); if (l) l.push(o); else m.set(o.k, [o]); }
  a.sort((x, y) => x.n - y.n);
  JSON.parse(JSON.stringify(a.slice(0, 50000)));
  return performance.now() - t0;
}
const ref = [referencia(), referencia(), referencia()].sort((x, y) => x - y)[1];
const FATOR = Math.max(1, ref / 200);
const LIMITE_NA_TELA = 200 * FATOR;
const LIMITE_EM_SEGUNDO_PLANO = 3000 * FATOR;

// Gerador simples e repetível
let semente = 7;
const R = (n) => { semente = (semente * 1103515245 + 12345) % 2147483648; return semente % n; };
const STATUS = ['VALIDADO', 'NOVO', 'CORRECAO', 'VALIDADO', 'VALIDADO'];

function parametro(nome, valor) {
  return { name: nome, path: nome, raw_value: `'${valor}'`, normalized_value: valor, value_type: 'HARDCODED' };
}
function mapaSintetico(i) {
  const produto = `Produto ${i % 12}`;
  const screens = Array.from({ length: 30 }, (_, t) => {
    const interacao = t % 2 === 1;
    const params = [
      parametro('event', interacao ? 'Event_Data' : 'Screen_Data'),
      parametro('location', `loc${R(400)}`),
      parametro('action', interacao ? `a${R(300)}` : 'visualizacao'),
      parametro('element_name', `e${R(2000)}`),
      parametro('flow', `f${R(50)}`),
      parametro('product', produto.toLowerCase()),
      parametro('index', String(t + 1)),
    ];
    return {
      screen_index: t,
      screen_id: `${i}-${t}`,
      status: STATUS[R(STATUS.length)],
      snippets: [{
        raw_code: `dataLayer.push({ event: '${interacao ? 'Event_Data' : 'Screen_Data'}' })`,
        event_raw: interacao ? 'Event_Data' : 'Screen_Data',
        event_normalized: interacao ? 'eventdata' : 'screendata',
        measurement_class: 'GA4',
        parameters: params,
      }],
    };
  });
  return {
    id: String(1000 + i), titulo: `Mapa ${i}`, artifact_type: 'MAPA', tipo_mapa: 'GA4', measurement_class: 'GA4',
    produto, subproduto: `Sub ${i % 30}`, screens, homologation_status: 'PARCIAL',
    parameter_summary: [], pattern_summary: [], header: {},
  };
}

const mapas = Array.from({ length: 600 }, (_, i) => mapaSintetico(i));
const combinacoes = [{
  propriedade: '1', dias: 30, parametros: ['location', 'action', 'element_name', 'flow'], semDimensao: ['product', 'index'],
  linhas: Array.from({ length: 60000 }, (_, i) => ({
    evento: i % 2 ? 'Event_Data' : 'Screen_Data',
    valores: { location: `loc${R(400)}`, action: `a${R(300)}`, element_name: `e${R(2000)}`, flow: `f${R(50)}` },
    total: R(1000),
  })),
}];

function tempo(fn) {
  const t0 = performance.now();
  const r = fn();
  return { r, ms: performance.now() - t0 };
}

test('Volume da VDI: cada cálculo da tela fica abaixo de 200 ms', () => {
  assert.equal(mapas.reduce((n, m) => n + m.screens.length, 0), 18000);
  const medidas = {
    'números dos mapas (Painel)': tempo(() => calcularPainelMapas(mapas)).ms,
    'levantamento de CTAs': tempo(() => levantamentoDeCtas(mapas)).ms,
    'índice de eventos dos mapas': tempo(() => indiceDeEventos(mapas)).ms,
    'telas com valores': tempo(() => telasComValores(mapas)).ms,
    'assinaturas das telas': tempo(() => assinaturasDasTelas(mapas)).ms,
  };
  for (const [etapa, ms] of Object.entries(medidas)) {
    assert.ok(ms < LIMITE_NA_TELA, `${etapa} levou ${Math.round(ms)} ms (limite ${Math.round(LIMITE_NA_TELA)} ms nesta máquina)`);
  }
});

test('Volume da VDI: a conferência por tela (em segundo plano) fica abaixo de 3 s', () => {
  const assinaturas = assinaturasDasTelas(mapas);
  const { r, ms } = tempo(() => conferirTelas(assinaturas, combinacoes));
  assert.equal(r.telas.length, assinaturas.length);
  assert.ok(ms < LIMITE_EM_SEGUNDO_PLANO, `conferência por tela levou ${Math.round(ms)} ms (limite ${Math.round(LIMITE_EM_SEGUNDO_PLANO)} ms nesta máquina)`);
});
