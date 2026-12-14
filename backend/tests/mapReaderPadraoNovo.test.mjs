// Regressão: leitura do padrão novo de mapa (status por Android/iOS, seções,
// layout "Print da Tela" e código nativo do Firebase), sem quebrar o padrão antigo.
// Rodar com: node --test backend/tests/
// O HTML abaixo é sintético: imita a estrutura que o Confluence entrega e que
// o extrator da ferramenta de automação procura. Não contém dados reais.
import test from 'node:test';
import assert from 'node:assert/strict';
import { MapReader } from '../src/integrations/confluence/mapReader.js';

const reader = new MapReader(null);

const androidIcon = '<img class="emoticon" data-emoji-id="15-24-7" src="/images/icons/emoticons/15-24-7.png" alt="(android)">';
const iosIcon = '<img class="emoticon" data-emoji-id="15-26-53" src="/images/icons/emoticons/15-26-53.png" alt="(ios)">';
const lozenge = (txt, kind) => `<span class="status-macro aui-lozenge aui-lozenge-${kind}">${txt}</span>`;
const pre = (code) => `<div class="code panel pdl conf-macro output-block" data-macro-name="code"><div class="codeHeader panelHeader pdl"><b>Código de disparo DL</b></div><div class="codeContent panelContent pdl"><pre class="syntaxhighlighter-pre">${code}</pre></div></div>`;

const codigoTela1 = `dataLayer.push({
  "event": "Screen_Data",
  "screen": { "name": "o-que-voce-quer-fazer", "path": "portabilidade-de-consignado/solicitacao" },
  "product": { "product": "portabilidade-de-consignado", "flow": "contratação" },
  "user": { "user_id": "{{user_id}}" },
  "event_type": "new",
  "index": "1"
});`;

const codigoTela2 = `dataLayer.push({
  "event": "Event_Data",
  "ga_event": { "location": "portabilidade", "action": "clique-botao", "element_name": "{{element_name}}" },
  "product": { "product": "portabilidade-de-consignado", "flow": "solicitacao" }
});`;

const tabelaTela = (status, instrucao, codigo) => `
<div class="table-wrap"><table class="wrapped confluenceTable"><tbody>
<tr><th class="confluenceTh">Status</th><td class="confluenceTd">${status}</td></tr>
<tr><th class="confluenceTh">Instrução</th><td class="confluenceTd"><p>${instrucao}</p></td></tr>
<tr><th class="confluenceTh">Tela</th><td class="confluenceTd"><img class="confluence-embedded-image" src="/download/attachments/1/tela.png"></td></tr>
<tr><th class="confluenceTh">Código de Disparo</th><td class="confluenceTd">${pre(codigo)}</td></tr>
<tr><th class="confluenceTh">Informações Adicionais</th><td class="confluenceTd"><p>Preencher conforme o fluxo.</p></td></tr>
</tbody></table></div>`;

const htmlPadraoNovo = `
<h2>Configurações Iniciais</h2>
<h2>JORNADA DE PORTABILIDADE - ATAQUE - ENTRADA</h2>
${tabelaTela(`${androidIcon} ${lozenge('VALIDADO', 'success')} | ${iosIcon} ${lozenge('CORREÇÃO', 'error')}`, 'Screen_Data: sempre que a tela for apresentada.', codigoTela1)}
${tabelaTela(`${androidIcon} ${lozenge('VALIDADO', 'success')} | ${iosIcon} ${lozenge('VALIDADO', 'success')}`, 'Interação com o elemento.', codigoTela2)}
<h2>ONBOARDING</h2>
${tabelaTela(`${iosIcon} ${lozenge('NOVO', 'current')}`, 'Só iOS documentado.', codigoTela2)}
`;

test('padrão novo: status separado por Android e iOS, sem conflito falso', () => {
  const telas = reader.extrairTelas(htmlPadraoNovo, '100', 'Consignado', 'Portabilidade');
  assert.equal(telas.length, 3);

  assert.deepEqual(telas[0].status_by_os, { android: 'VALIDADO', ios: 'CORREÇÃO' });
  assert.equal(telas[0].status, 'CORREÇÃO', 'tela com um sistema em correção fica em correção');
  assert.equal(telas[0].status_conflict, undefined);
  assert.equal(telas[0].status_raw, 'Android: VALIDADO | iOS: CORREÇÃO');

  assert.deepEqual(telas[1].status_by_os, { android: 'VALIDADO', ios: 'VALIDADO' });
  assert.equal(telas[1].status, 'VALIDADO');

  assert.deepEqual(telas[2].status_by_os, { ios: 'NOVO' });
  assert.equal(telas[2].status, 'NOVO');
});

test('padrão novo: cada tela sabe em que etapa da jornada está', () => {
  const telas = reader.extrairTelas(htmlPadraoNovo, '100', 'Consignado', 'Portabilidade');
  assert.equal(telas[0].section, 'JORNADA DE PORTABILIDADE - ATAQUE - ENTRADA');
  assert.equal(telas[1].section, 'JORNADA DE PORTABILIDADE - ATAQUE - ENTRADA');
  assert.equal(telas[2].section, 'ONBOARDING');
});

test('padrão novo: índice estrutural é a posição, não o parâmetro index', () => {
  const telas = reader.extrairTelas(htmlPadraoNovo, '100', 'Consignado', 'Portabilidade');
  assert.deepEqual(telas.map(t => t.screen_index), [0, 1, 2]);
  // A tela 2 não tem o parâmetro index e continua existindo
  assert.ok(!telas[1].snippets[0].parameters.some(p => p.path === 'index'));
});

test('padrão novo: acentuação preservada nos valores', () => {
  const telas = reader.extrairTelas(htmlPadraoNovo, '100', 'Consignado', 'Portabilidade');
  const flow = telas[0].snippets[0].parameters.find(p => p.path === 'product.flow');
  assert.equal(flow.normalized_value, 'contratação');
});

test('padrão antigo: status único sem ícones continua igual', () => {
  const html = `<h3>Home</h3>${tabelaTela(lozenge('VALIDADO', 'success'), 'Tela inicial.', codigoTela1)}`;
  const telas = reader.extrairTelas(html, '200', 'Conta', 'Home');
  assert.equal(telas.length, 1);
  assert.equal(telas[0].status, 'VALIDADO');
  assert.equal(telas[0].status_by_os, undefined);
});

test('padrão antigo: CORREÇÃO extraído da própria tela', () => {
  const html = `${tabelaTela(lozenge('VALIDADO', 'success'), 'Tela A.', codigoTela1)}${tabelaTela(lozenge('CORREÇÃO', 'error'), 'Tela B.', codigoTela2)}`;
  const telas = reader.extrairTelas(html, '201', 'Conta', 'Home');
  assert.deepEqual(telas.map(t => t.status), ['VALIDADO', 'CORREÇÃO']);
});

test('layout "Print da Tela": só entra quando o layout padrão não acha telas', () => {
  const info = (status, codigo, obs) => `
    <div class="confluence-information-macro confluence-information-macro-information" data-macro-name="info">
      <div class="confluence-information-macro-body">
        <p>${status}</p>
        <p>Sempre que o usuário clicar no botão.</p>
        ${pre(codigo)}
        <p>Observações: ${obs}</p>
      </div>
    </div>`;
  const html = `
    <h2>SIMULAÇÃO</h2>
    <div class="table-wrap"><table class="wrapped confluenceTable"><tbody>
      <tr><th class="confluenceTh">Print da Tela</th><th class="confluenceTh">Disparos</th></tr>
      <tr>
        <td class="confluenceTd"><img class="confluence-embedded-image" src="/download/thumbnails/9/simulacao.png"></td>
        <td class="confluenceTd">
          ${info(lozenge('VALIDADO', 'success'), codigoTela1, 'element_name em minúsculas.')}
          ${info(`${androidIcon} ${lozenge('NOVO', 'current')} | ${iosIcon} ${lozenge('CORREÇÃO', 'error')}`, codigoTela2, 'Rever no iOS.')}
        </td>
      </tr>
    </tbody></table></div>`;

  const telas = reader.extrairTelas(html, '300', 'Crédito', 'Simulação');
  assert.equal(telas.length, 2);
  assert.ok(telas.every(t => t.layout === 'print_da_tela'));
  assert.equal(telas[0].status, 'VALIDADO');
  assert.equal(telas[0].image_name, '/download/thumbnails/9/simulacao.png');
  assert.equal(telas[0].additional_information, 'element_name em minúsculas.');
  assert.equal(telas[0].instruction, 'Sempre que o usuário clicar no botão.');
  assert.deepEqual(telas[1].status_by_os, { android: 'NOVO', ios: 'CORREÇÃO' });
  assert.equal(telas[1].status, 'CORREÇÃO');
  assert.equal(telas[0].section, 'SIMULAÇÃO');
  assert.equal(telas[1].snippets[0].event_raw, 'Event_Data');
});

test('código nativo do Firebase (Android): evento, parâmetros e propriedades de usuário', () => {
  const kotlin = `val bundle = Bundle()
bundle.putString("screen_name", "simulacao")
bundle.putString("product", "crédito-pessoal")
bundle.putLong("index", 2)
firebaseAnalytics.setUserProperty("segment", segmento)
firebaseAnalytics.logEvent("screen_view", bundle)`;
  const html = tabelaTela(`${androidIcon} ${lozenge('VALIDADO', 'success')}`, 'Visualização de tela.', kotlin);
  const [tela] = reader.extrairTelas(html, '400', 'Crédito', 'Simulação');
  const snip = tela.snippets[0];
  assert.equal(snip.code_kind, 'firebase');
  assert.equal(snip.event_raw, 'screen_view');
  assert.equal(snip.measurement_class, 'GA4');
  const byPath = Object.fromEntries(snip.parameters.map(p => [p.path, p]));
  assert.equal(byPath.screen_name.normalized_value, 'simulacao');
  assert.equal(byPath.product.normalized_value, 'crédito-pessoal');
  assert.equal(byPath.index.normalized_value, '2');
  assert.equal(byPath['user_properties.segment'].normalized_value, 'segmento');
});

test('código nativo do Firebase (iOS / Swift): parameters e setUserProperty forName', () => {
  const swift = `Analytics.logEvent("select_content", parameters: [
  "element_name": "contratar",
  "flow": "contratacao"
])
Analytics.setUserProperty("logado", forName: "logged_user")`;
  const html = tabelaTela(`${iosIcon} ${lozenge('CORREÇÃO', 'error')}`, 'Clique.', swift);
  const [tela] = reader.extrairTelas(html, '401', 'Crédito', 'Simulação');
  const snip = tela.snippets[0];
  assert.equal(snip.code_kind, 'firebase');
  assert.equal(snip.event_raw, 'select_content');
  const paths = snip.parameters.map(p => p.path).sort();
  assert.deepEqual(paths, ['element_name', 'event', 'flow', 'user_properties.logged_user']);
});

test('dataLayer continua sendo lido como antes', () => {
  const [tela] = reader.extrairTelas(tabelaTela(lozenge('NOVO', 'current'), 'Tela.', codigoTela1), '500', 'X', 'Y');
  const snip = tela.snippets[0];
  assert.equal(snip.code_kind, 'datalayer');
  assert.equal(snip.event_raw, 'Screen_Data');
  assert.ok(snip.parameters.some(p => p.path === 'screen.name'));
});

test('seção: cabeçalho da macro de código ("Código de disparo DL") não vira etapa', () => {
  const telas = reader.extrairTelas(htmlPadraoNovo, '100', 'Consignado', 'Portabilidade');
  assert.ok(telas.every(t => t.section !== 'Código de disparo DL'));
  assert.deepEqual(
    telas.map(t => t.section),
    ['JORNADA DE PORTABILIDADE - ATAQUE - ENTRADA', 'JORNADA DE PORTABILIDADE - ATAQUE - ENTRADA', 'ONBOARDING']
  );
});

test('seção: cabeçalho de painel fora de tabela continua valendo', () => {
  const html = `<div class="panel"><div class="panelHeader"><b>PROPOSTA - CONFIRMAÇÃO</b></div><div class="panelContent"><p>.</p></div></div>
${tabelaTela(lozenge('VALIDADO', 'success'), 'Tela.', codigoTela1)}`;
  const [tela] = reader.extrairTelas(html, '600', 'X', 'Y');
  assert.equal(tela.section, 'PROPOSTA - CONFIRMAÇÃO');
});

test('seção: painel solto com nome de campo ("Código de disparo DL") não vira etapa', () => {
  const html = `<h2>PROPOSTA - DADOS DE CONTATO</h2>
${tabelaTela(lozenge('NOVO', 'current'), 'Tela A.', codigoTela1)}
<div class="panel"><div class="panelHeader"><b>Código de disparo DL</b></div><div class="panelContent">${pre(codigoTela2)}</div></div>
${tabelaTela(lozenge('NOVO', 'current'), 'Tela B.', codigoTela2)}
<h3>Instrução</h3>
${tabelaTela(lozenge('VALIDADO', 'success'), 'Tela C.', codigoTela1)}`;
  const telas = reader.extrairTelas(html, '700', 'X', 'Y');
  assert.deepEqual(telas.map(t => t.section), [
    'PROPOSTA - DADOS DE CONTATO', 'PROPOSTA - DADOS DE CONTATO', 'PROPOSTA - DADOS DE CONTATO'
  ]);
});

test('seção: título mal fechado com o histórico de versões não vira etapa nem esconde as seguintes', () => {
  const html = `<h2><style>.tableview td{white-space:nowrap}</style><span>Versão</span>
<table class="tableview"><tbody><tr><th>Versão</th><th>Publicado</th><th>Alterado Por</th></tr>
<tr><td>ATUAL (v. 25)</td><td>dez. 03, 2026</td><td>FULANO</td></tr></tbody></table>
<h1 id="x">1- Plataforma Abertura de Contas - PDPJ</h1>
${tabelaTela(lozenge('VALIDADO', 'success'), 'Carregamento da página.', codigoTela1)}
<h2>Jornada Restrição Bacen</h2>
${tabelaTela(lozenge('NOVO', 'current'), 'Interação.', codigoTela2)}
<h2>Índice</h2>
${tabelaTela(lozenge('NOVO', 'current'), 'Outra.', codigoTela2)}
</h2>`;
  const telas = reader.extrairTelas(html, '800', 'Abertura', 'PJ');
  assert.deepEqual(telas.map(t => t.section), [
    '1- Plataforma Abertura de Contas - PDPJ', 'Jornada Restrição Bacen', 'Jornada Restrição Bacen'
  ]);
});

test('status: variações antigas com complemento ("VALIDADO BE") são reconhecidas', () => {
  const casos = [
    ['VALIDADO BE', 'VALIDADO'],
    ['Validada', 'VALIDADO'],
    ['NOVO - GA4', 'NOVO'],
    ['CORREÇÃO iOS', 'CORREÇÃO'],
    ['DESCONTINUADO', 'DESCONTINUAR'],
  ];
  for (const [texto, esperado] of casos) {
    const [tela] = reader.extrairTelas(tabelaTela(lozenge(texto, 'success'), 'Tela.', codigoTela1), '900', 'X', 'Y');
    assert.equal(tela.status, esperado, texto);
    assert.equal(tela.status_raw, texto, 'o texto original fica guardado');
  }
});

test('status: complemento com outro status ou texto longo não é adivinhado', () => {
  const r = new MapReader(null);
  assert.equal(r.normalizarStatusTela('VALIDADO | CORREÇÃO').status, null);
  assert.equal(r.normalizarStatusTela('Novo tagueamento da jornada de cartão de crédito').status, null);
});

test('print da tela vem da linha Tela; a imagem da homologação fica separada', () => {
  const html = `<div class="table-wrap"><table class="wrapped confluenceTable"><tbody>
<tr><th class="confluenceTh">Status</th><td class="confluenceTd">${androidIcon} ${lozenge('VALIDADO', 'success')} | ${iosIcon} ${lozenge('VALIDADO', 'success')}</td></tr>
<tr><th class="confluenceTh">Instrução</th><td class="confluenceTd"><p>Tela exibida: boas-vindas</p></td></tr>
<tr><th class="confluenceTh">Tela</th><td class="confluenceTd"><img class="confluence-embedded-image" src="/download/thumbnails/9/tela.png?version=1&amp;api=v2" data-image-src="/download/attachments/9/tela.png?version=1&amp;api=v2"></td></tr>
<tr><th class="confluenceTh">Código de Disparo</th><td class="confluenceTd">${pre(codigoTela1)}</td></tr>
<tr><th class="confluenceTh">Evidência</th><td class="confluenceTd"><p>Ok no Android</p><img class="confluence-embedded-image" src="/download/attachments/9/homologacao.png"></td></tr>
</tbody></table></div>`;
  const [tela] = reader.extrairTelas(html, '9', 'P', 'S');
  assert.equal(tela.image_name, '/download/attachments/9/tela.png?version=1&api=v2', 'arquivo original, não a miniatura');
  assert.equal(tela.evidence_image, '/download/attachments/9/homologacao.png');
});

test('ícones de Android/iOS nunca viram print', () => {
  assert.equal(reader.extrairImagem(`${androidIcon} ${iosIcon}`), '');
});

test('"Informações Evidência" é lida (texto e imagem) e não vira "Informações adicionais"', () => {
  const html = `<div class="table-wrap"><table class="wrapped confluenceTable"><tbody>
<tr><th class="confluenceTh">Status</th><td class="confluenceTd">${lozenge('VALIDADO', 'success')}</td></tr>
<tr><th class="confluenceTh">Instrução</th><td class="confluenceTd"><p>Clique em contratar</p></td></tr>
<tr><th class="confluenceTh">Código de Disparo</th><td class="confluenceTd">${pre(codigoTela1)}</td></tr>
<tr><td class="confluenceTd"><p><strong>Informações Evidência</strong></p></td><td class="confluenceTd"><p>Homologado no Android 14, versão 6.2.1</p><img class="confluence-embedded-image" src="/download/attachments/9/evidencia.png"></td></tr>
<tr><td class="confluenceTd">Informações adicionais</td><td class="confluenceTd">Só no app</td></tr>
</tbody></table></div>`;
  const [tela] = reader.extrairTelas(html, '9', 'P', 'S');
  assert.equal(tela.evidence_info, 'Homologado no Android 14, versão 6.2.1');
  assert.equal(tela.evidence_image, '/download/attachments/9/evidencia.png');
  assert.equal(tela.additional_information, 'Só no app');
});

test('"Informações Evidencia" no formato real: <th> + painel Info "observacoes_qa" com lista', () => {
  const painel = (titulo, corpo) => `<div class="content-wrapper"><p></p><div role="region" aria-label="Info" class="confluence-information-macro confluence-information-macro-information conf-macro output-block" data-macro-name="info"><p class="title conf-macro-render">${titulo}</p><span role="presentation" class="aui-icon aui-icon-small aui-iconfont-info-filled confluence-information-macro-icon"></span><div class="confluence-information-macro-body">${corpo}</div></div><p></p></div>`;
  const html = `<div class="table-wrap"><table class="relative-table wrapped confluenceTable"><tbody>
<tr><th class="confluenceTh">Status</th><td class="confluenceTd">${lozenge('VALIDADO', 'success')}</td></tr>
<tr><th class="confluenceTh">Instrução</th><td class="confluenceTd"><p>Disparo da tela</p></td></tr>
<tr><th class="confluenceTh">Código de Disparo</th><td class="confluenceTd">${pre(codigoTela1)}</td></tr>
<tr><th class="highlight-#deebff confluenceTh" data-highlight-colour="#deebff">Informações Adicionais</th><td class="confluenceTd">Só no app</td></tr>
<tr><th class="highlight-#deebff confluenceTh" data-highlight-colour="#deebff">Informações Evidencia</th><td class="confluenceTd">${painel('observacoes_qa', '<p style="margin: 0px;"><strong>Ajustes necessários identificados pelo QA:</strong></p><ul><li><strong>hash_id</strong> (Android | iOS): parâmetro não populado no GA4.</li><li><strong>source</strong> (Android): parâmetro não populado.</li></ul>')}</td></tr>
</tbody></table></div>`;
  const [tela] = reader.extrairTelas(html, '9', 'P', 'S');
  assert.equal(tela.evidence_info, 'Ajustes necessários identificados pelo QA:\n• hash_id (Android | iOS): parâmetro não populado no GA4.\n• source (Android): parâmetro não populado.');
  assert.equal(tela.additional_information, 'Só no app');
});

test('"Evidencia" no formato real: imagem dentro do painel Info "evidencias", sem o título virar texto', () => {
  const td = `<div class="content-wrapper"><p></p><div role="region" aria-label="Info" class="confluence-information-macro confluence-information-macro-information conf-macro output-block" data-macro-name="info"><p class="title conf-macro-render">evidencias</p><span role="presentation" class="aui-icon"></span><div class="confluence-information-macro-body"><span class="qa-img-anchor" style="display: block;width: 100.0%;min-height: 10.0px;"><span class="confluence-embedded-file-wrapper confluence-embedded-manual-size"><img class="confluence-embedded-image" draggable="false" width="500" src="/download/attachments/9/image-2026-11-25_14-11-29.png?version=1&amp;modificationDate=1795626689000&amp;api=v2" data-image-src="/download/attachments/9/image-2026-11-25_14-11-29.png?version=1&amp;modificationDate=1795626689000&amp;api=v2" data-linked-resource-type="attachment" alt=""></span></span></div></div><p></p></div>`;
  const html = `<div class="table-wrap"><table class="relative-table wrapped confluenceTable"><tbody>
<tr><th class="confluenceTh">Status</th><td class="confluenceTd">${lozenge('VALIDADO', 'success')}</td></tr>
<tr><th class="confluenceTh">Código de Disparo</th><td class="confluenceTd">${pre(codigoTela1)}</td></tr>
<tr><th class="highlight-#deebff confluenceTh" data-highlight-colour="#deebff">Evidencia</th><td class="confluenceTd">${td}</td></tr>
</tbody></table></div>`;
  const [tela] = reader.extrairTelas(html, '9', 'P', 'S');
  assert.equal(tela.evidence_image, '/download/attachments/9/image-2026-11-25_14-11-29.png?version=1&modificationDate=1795626689000&api=v2');
  assert.equal(tela.evidence, '');
});
