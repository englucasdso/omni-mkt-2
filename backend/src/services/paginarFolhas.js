// PR 88: cópia em JavaScript puro de paginarDocumento (frontend/src/components/insights/paginar.ts).
// O servidor não importa mais arquivo do frontend: no Node 18 da VDI o import de .ts a partir do .js falhava
// (ERR_MODULE_NOT_FOUND) e o OMNI nem subia. O teste paginarFolhas.test.mjs garante que as duas continuam iguais.
export function paginarDocumento(doc, rodapeMm = 27) {
  const TITULO = (el) => /^H[1-4]$/.test(el.tagName) || el.classList.contains("pn") || el.classList.contains("grp");
  let criadas = 0;
  for (let volta = 0; volta < 300; volta += 1) {
    const folhas = [...doc.querySelectorAll("section.folha")];
    let mudou = false;
    for (const f of folhas) {
      const caixa = f.getBoundingClientRect();
      if (!caixa.height) continue;
      const mm = caixa.width / 210;
      const limite = caixa.top + caixa.height - rodapeMm * mm + 1;
      const filhos = [...f.children].filter((c) => !c.classList.contains("rod"));
      const primeiroConteudo = filhos.findIndex((c) => !c.classList.contains("cab"));
      const passou = filhos.findIndex((c) => c.getBoundingClientRect().bottom > limite);
      if (passou < 0) continue;
      const nova = doc.createElement("section");
      nova.className = "folha";
      const cab = f.querySelector(":scope > .cab");
      if (cab) nova.appendChild(cab.cloneNode(true));
      const continuacao = doc.createElement("div");
      let moverDesde = passou;
      const el = filhos[passou];
      const corpo = el.tagName === "TABLE" ? el.tBodies[0] : null;
      if (corpo) {
        const linhas = [...corpo.rows];
        const i = linhas.findIndex((r) => r.getBoundingClientRect().bottom > limite);
        if (i > 0) {
          const t = el.cloneNode(false);
          const thead = el.tHead;
          if (thead) t.appendChild(thead.cloneNode(true));
          const tb = doc.createElement("tbody");
          linhas.slice(i).forEach((r) => tb.appendChild(r));
          t.appendChild(tb);
          continuacao.appendChild(t);
          moverDesde = passou + 1;
        }
      } else if (el.children.length > 1) {
        const itens = [...el.children];
        let i = itens.findIndex((c) => c.getBoundingClientRect().bottom > limite);
        while (i > 0 && TITULO(itens[i - 1])) i -= 1;
        if (i > 0) {
          const c = el.cloneNode(false);
          itens.slice(i).forEach((x) => c.appendChild(x));
          continuacao.appendChild(c);
          moverDesde = passou + 1;
        }
      }
      const dividiu = continuacao.childNodes.length > 0;
      if (!dividiu) {
        while (moverDesde > primeiroConteudo && moverDesde > 0 && TITULO(filhos[moverDesde - 1])) moverDesde -= 1;
        if (moverDesde <= primeiroConteudo) continue;
      }
      const levar = dividiu ? filhos.slice(passou + 1) : filhos.slice(moverDesde);
      while (continuacao.firstChild) nova.appendChild(continuacao.firstChild);
      levar.forEach((x) => nova.appendChild(x));
      const rod = f.querySelector(":scope > .rod");
      if (rod) nova.appendChild(rod.cloneNode(true));
      f.after(nova);
      criadas += 1;
      mudou = true;
      break;
    }
    if (!mudou) break;
  }
  const todas = [...doc.querySelectorAll("section.folha")];
  todas.forEach((f, i) => {
    const n = f.querySelector(":scope > .rod span:last-child");
    if (n) n.textContent = `P\xE1gina ${i + 1} de ${todas.length}`;
  });
  return criadas;
}
