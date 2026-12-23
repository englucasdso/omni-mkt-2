/**
 * PR 83: paginação de verdade do relatório. Cada folha A4 tem altura fixa e o rodapé fica preso
 * no fim dela; com os dados reais o conteúdo passava do espaço e escrevia por cima do rodapé.
 * Aqui o relatório é montado num quadro escondido do próprio navegador, cada folha é medida
 * e o que não cabe vai para uma folha nova (linhas de tabela e cards de uma grade são divididos;
 * um título nunca fica sozinho no fim da folha). O HTML final já sai paginado: a prévia
 * e o PDF do servidor (que não roda script) recebem as folhas prontas.
 */

/** Espaço reservado no fim da folha para o rodapé (mm), igual ao padding de baixo da .folha */
// PR 85: folga a mais (o PDF do servidor pode usar uma fonte um pouco maior que a do navegador)
export const RODAPE_MM = 27;

/** Divide as folhas de um documento já desenhado (puro de DOM, para testar com qualquer documento). */
// PR 87: a função não usa nada de fora dela: o servidor roda a mesma divisão na página do PDF,
// medindo com as fontes que vão de fato para o PDF (era daí que vinha o texto por cima do rodapé).
export function paginarDocumento(doc: Document, rodapeMm = 27): number {
  const TITULO = (el: Element) => /^H[1-4]$/.test(el.tagName) || el.classList.contains('pn') || el.classList.contains('grp');
  let criadas = 0;
  for (let volta = 0; volta < 300; volta += 1) {
    const folhas = [...doc.querySelectorAll<HTMLElement>('section.folha')];
    let mudou = false;
    for (const f of folhas) {
      const caixa = f.getBoundingClientRect();
      if (!caixa.height) continue;
      const mm = caixa.width / 210;
      const limite = caixa.top + caixa.height - rodapeMm * mm + 1;
      const filhos = [...f.children].filter((c) => !c.classList.contains('rod'));
      const primeiroConteudo = filhos.findIndex((c) => !c.classList.contains('cab'));
      const passou = filhos.findIndex((c) => c.getBoundingClientRect().bottom > limite);
      if (passou < 0) continue;

      const nova = doc.createElement('section');
      nova.className = 'folha';
      const cab = f.querySelector(':scope > .cab');
      if (cab) nova.appendChild(cab.cloneNode(true));
      const continuacao = doc.createElement('div');
      let moverDesde = passou;
      const el = filhos[passou] as HTMLElement;

      // Tabela: as linhas que não cabem vão para uma tabela igual (com o mesmo cabeçalho) na folha nova
      const corpo = el.tagName === 'TABLE' ? (el as HTMLTableElement).tBodies[0] : null;
      if (corpo) {
        const linhas = [...corpo.rows];
        const i = linhas.findIndex((r) => r.getBoundingClientRect().bottom > limite);
        if (i > 0) {
          const t = el.cloneNode(false) as HTMLTableElement;
          const thead = (el as HTMLTableElement).tHead;
          if (thead) t.appendChild(thead.cloneNode(true));
          const tb = doc.createElement('tbody');
          linhas.slice(i).forEach((r) => tb.appendChild(r));
          t.appendChild(tb);
          continuacao.appendChild(t);
          moverDesde = passou + 1;
        }
      } else if (el.children.length > 1) {
        // Grade ou lista de blocos: os filhos que não cabem vão para um contêiner igual
        const itens = [...el.children];
        let i = itens.findIndex((c) => c.getBoundingClientRect().bottom > limite);
        while (i > 0 && TITULO(itens[i - 1])) i -= 1; // título vai junto com o que ele apresenta
        if (i > 0) {
          const c = el.cloneNode(false) as HTMLElement;
          itens.slice(i).forEach((x) => c.appendChild(x));
          continuacao.appendChild(c);
          moverDesde = passou + 1;
        }
      }
      const dividiu = continuacao.childNodes.length > 0;
      if (!dividiu) {
        while (moverDesde > primeiroConteudo && moverDesde > 0 && TITULO(filhos[moverDesde - 1])) moverDesde -= 1;
        // Um bloco só, maior que a folha inteira: não tem como dividir, fica como está
        if (moverDesde <= primeiroConteudo) continue;
      }
      // Dividiu: a folha nova recebe a continuação e o que vinha depois; senão, tudo a partir do que passou
      const levar = dividiu ? filhos.slice(passou + 1) : filhos.slice(moverDesde);
      while (continuacao.firstChild) nova.appendChild(continuacao.firstChild);
      levar.forEach((x) => nova.appendChild(x));
      const rod = f.querySelector(':scope > .rod');
      if (rod) nova.appendChild(rod.cloneNode(true));
      f.after(nova);
      criadas += 1;
      mudou = true;
      break;
    }
    if (!mudou) break;
  }
  // Numeração das folhas
  const todas = [...doc.querySelectorAll('section.folha')];
  todas.forEach((f, i) => {
    const n = f.querySelector(':scope > .rod span:last-child');
    if (n) n.textContent = `Página ${i + 1} de ${todas.length}`;
  });
  return criadas;
}

/** Monta o HTML num quadro escondido, divide as folhas e devolve o HTML final. */
export async function paginarRelatorio(html: string): Promise<string> {
  if (!html || typeof document === 'undefined') return html;
  const quadro = document.createElement('iframe');
  quadro.setAttribute('aria-hidden', 'true');
  // Largura de uma folha A4; fora da tela, mas desenhado (para medir)
  quadro.style.cssText = 'position:fixed;left:-10000px;top:0;width:240mm;height:400mm;border:0;visibility:hidden;';
  document.body.appendChild(quadro);
  try {
    const doc = quadro.contentDocument;
    if (!doc) return html;
    doc.open(); doc.write(html); doc.close();
    try { await (doc as Document & { fonts?: FontFaceSet }).fonts?.ready; } catch { /* sem fontes: mede assim mesmo */ }
    await new Promise((r) => setTimeout(r, 30));
    if (!paginarDocumento(doc)) return html;
    return `<!doctype html>${doc.documentElement.outerHTML}`;
  } catch {
    return html; // na dúvida, o relatório sai como antes
  } finally {
    quadro.remove();
  }
}
