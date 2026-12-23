import { ConfluenceSession, setSyncSessionStatus, resetSyncSessionStatus } from './confluenceSession.js';
import { ConfluenceTransport } from './confluenceTransport.js';
import { TreeCrawler } from './treeCrawler.js';
import { MapReader } from './mapReader.js';
import { collectPrintPaths, downloadPrints, cleanupPrints, printPathsInSavedInventories } from './printStore.js';
import { SyncMetricsAggregator, isTransientError, classifySyncErrorCategory } from './syncMetrics.js';
import { MeasurementClassifier } from '../../services/classification/measurementClassifier.js';
import { classifyTree } from '../../services/classification/treeClassifier.js';
import { InventoryRepository } from '../../repositories/inventoryRepository.js';

const CONFLUENCE_BASE_URL = 'https://confluence.bradesco.com.br:8443';
const CURRENT_CONTENT_SCAN_VERSION = 3;

export class ConfluenceOrchestrator {
  constructor(options = {}) {
    this.isCollecting = false;
    this.isCancelled = false;
    this.session = options && options.session ? options.session : null;
    this.transport = options && options.transport ? options.transport : null;
    this.repository = (options && options.repository) || new InventoryRepository();
    this.classifier = (options && options.classifier) || new MeasurementClassifier();
    this.metrics = null;
  }

  async abort() {
    if (this.isCollecting) {
      this.isCancelled = true;
      if (this.transport) this.transport.cancel();
      if (this.session) {
        await this.session.close();
      }
      this.isCollecting = false;
    }
  }

  extrairProdutoSubprodutoDaTrilha(ancestorTitles = [], fallbackProduto = '', fallbackSubproduto = '') {
    const titles = Array.isArray(ancestorTitles)
      ? ancestorTitles.map(value => String(value || '').trim())
      : [];
    return {
      produto: titles[1] || (typeof fallbackProduto === 'string' ? fallbackProduto.trim() : '') || '',
      subproduto: titles[2] || (typeof fallbackSubproduto === 'string' ? fallbackSubproduto.trim() : '') || ''
    };
  }

  /**
   * Verifica se o registro em cache no inventario.json possui dados válidos anteriores
   * que devem ser preservados caso a leitura atual falhe.
   */
  hasValidCachedVersion(cached) {
    if (!cached || typeof cached !== 'object') return false;
    if (cached.content_scan_completed === true) return true;
    if (Array.isArray(cached.screens) && cached.screens.length > 0) return true;
    if (cached.artifact_type === 'MAPA' || cached.artifact_type === 'DOCUMENTACAO') return true;
    if (cached.structural_metadata && cached.structural_metadata.signals && cached.structural_metadata.signals.has_content) {
      return true;
    }
    return false;
  }

  /**
   * Executa a leitura detalhada do mapa com retry apenas para falhas transitórias
   * (timeout, conexão/rede, HTTP 429, HTTP 5xx). Erros determinísticos não são repetidos.
   */
  /** Baixa os prints que faltam. Nunca interrompe a sincronização. */
  async downloadScreenPrints(rows) {
    const page = this.transport && this.transport.page;
    const paths = collectPrintPaths(rows);
    if (!page || paths.length === 0) return;
    const last = this.metrics.getSnapshot ? this.metrics.getSnapshot() : null;
    console.log(`[PRINTS] ${paths.length} prints nos mapas. Baixando os que faltam...`);
    let lastLog = 0;
    try {
      const r = await downloadPrints(page, paths, {
        isCancelled: () => this.isCancelled || Boolean(this.transport && this.transport.isCancelled),
        onProgress: (p) => {
          setSyncSessionStatus({
            active: true,
            phase: 'downloading_prints',
            step: 4,
            message: `Baixando prints das telas (${p.done} de ${p.pending})...`,
            ...(last ? { processed: last.processed, total: last.total, percentage: last.percentage } : {}),
            currentItem: ''
          });
          if (p.done - lastLog >= 120 || p.done === p.pending) {
            lastLog = p.done;
            console.log(`[PRINTS] ${p.done}/${p.pending} | novos ${p.downloaded} | falhas ${p.failed}`);
          }
        }
      });
      console.log(`[PRINTS] Resumo: ${r.total} prints | já tinha ${r.existing} | baixados ${r.downloaded} | falhas ${r.failed}`);
      // Prints que nenhum mapa usa mais (imagem trocada, tela removida) saem da pasta
      const cancelled = this.isCancelled || Boolean(this.transport && this.transport.isCancelled);
      const keep = cancelled ? null : printPathsInSavedInventories();
      if (keep && keep.length > 0) {
        const removed = cleanupPrints(keep);
        if (removed > 0) console.log(`[PRINTS] ${removed} print(s) sem uso apagado(s).`);
      }
      if (r.failures.length) console.log(`[PRINTS] Amostra de falhas:\n  ${r.failures.join('\n  ')}`);
    } catch (e) {
      console.error('[PRINTS] Não foi possível baixar os prints:', e && e.message ? e.message : e);
    }
  }

  async readMapDetailsWithRetry(mapReader, pageId, produto, subproduto, maxAttempts = 3, baseDelayMs = 250) {
    let lastError = null;
    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      if (this.isCancelled || (this.transport && this.transport.isCancelled)) {
        throw new Error('Operação cancelada pelo usuário.');
      }
      try {
        return await mapReader.readMapDetails(pageId, produto, subproduto);
      } catch (err) {
        lastError = err;
        if (attempt < maxAttempts && isTransientError(err) && !this.isCancelled && !(this.transport && this.transport.isCancelled)) {
          await new Promise(resolve => setTimeout(resolve, baseDelayMs * attempt));
          continue;
        }
        throw err;
      }
    }
    throw lastError;
  }

  async run(rootPageId, maxRows = null, options = {}) {
    if (this.isCollecting) {
      throw new Error('A sincronização já está em andamento. Aguarde...');
    }

    const isFullMode = Boolean(
      options && (options.mode === 'full' || options.forceRefresh === true)
    );

    this.isCollecting = true;
    this.isCancelled = false;
    this.metrics = new SyncMetricsAggregator({ batchLogSize: 25 });

    resetSyncSessionStatus({
      active: true,
      phase: 'validating_session',
      step: 0,
      message: 'Validando sessão do Confluence...',
      processed: 0,
      total: 0,
      percentage: 0,
      succeeded: 0,
      reused: 0,
      failed: 0,
      warnings: 0,
      currentItem: '',
      error: null
    });

    const allRows = [];
    let currentPhaseLabel = 'Autenticação';

    try {
      // 1. Carrega o cache atual do inventario.json
      const existingInventory = this.repository.getInventory();
      const invMap = new Map();
      for (const item of existingInventory) {
        invMap.set(String(item.id), item);
      }

      // 2. Inicia ou reutiliza sessão autenticada no navegador
      if (!this.transport) {
        this.session = this.session || new ConfluenceSession(CONFLUENCE_BASE_URL);
        const page = await this.session.authenticate(rootPageId, { semJanela: Boolean(options && options.semJanela) });
        this.transport = new ConfluenceTransport(page);
        await this.transport.checkRoot(rootPageId);
      }

      console.log('[SYNC] Autenticação concluída');

      // 3. Fase de descoberta da árvore (respeitando maxRows e populando childrenCache)
      currentPhaseLabel = 'Descoberta da árvore';
      setSyncSessionStatus({
        active: true,
        phase: 'discovering_tree',
        step: 2,
        message: 'Mapeando árvore do Confluence...',
        processed: 0,
        total: 0,
        percentage: 0
      });

      const crawler = new TreeCrawler(this.transport, 4, CONFLUENCE_BASE_URL);
      const mapReader = new MapReader(this.transport, { metrics: this.metrics });

      let ultimaContagem = 0;
      const discoveredPages = await crawler.discover(rootPageId, maxRows, {
        onEncontrada: (n) => {
          // A cada 10 páginas (ou na primeira): o aviso não fica parado em "Mapeando árvore"
          if (n === 1 || n - ultimaContagem >= 10) {
            ultimaContagem = n;
            setSyncSessionStatus({ encontradas: n });
          }
        }
      });
      setSyncSessionStatus({ encontradas: discoveredPages.length });

      if (this.isCancelled || (this.transport && this.transport.isCancelled)) {
        throw new Error('Operação cancelada pelo usuário.');
      }

      const totalPages = discoveredPages.length;
      this.metrics.setTotal(totalPages);

      console.log(`[SYNC] Árvore descoberta: ${totalPages} páginas`);
      console.log('[SYNC] Iniciando leitura detalhada');

      currentPhaseLabel = 'Leitura detalhada';
      setSyncSessionStatus({
        active: true,
        phase: 'reading_details',
        step: 3,
        message: 'Lendo mapas do Confluence...',
        processed: 0,
        total: totalPages,
        percentage: 0
      });

      // 4. Processar páginas descobertas atualizando processed e percentage monotonamente
      const orderedRows = await crawler.promisePool(
        discoveredPages,
        crawler.maxConcurrency,
        async ({ node, isLeaf, depth, parentTitle, trilhaAtual }) => {
          if (this.isCancelled || (this.transport && this.transport.isCancelled)) {
            return null;
          }

          const idStr = String(node.id);
          const nodeDepth = String(node.id) === String(rootPageId)
            ? 0
            : Number(node.depth !== undefined ? node.depth : depth);
          const ancestorTitles = node.ancestor_titles || trilhaAtual.map(t => t.titulo);

          let cabecalho = {};
          let headerObj = {};
          let tipo_mapa = '';
          let telasDoMapa = [];
          let artifact_type = 'NAO_CLASSIFICADO';
          let measurement_class = 'NAO_CLASSIFICADO';
          let statusSummary = {};
          let declaredStatus = null;
          let calculatedStatus = 'NAO_IDENTIFICADO';
          let statusDivergent = false;
          let homologado = false;
          let parameterSummary = [];
          let patternSummary = [];
          let gtm_ids = [];
          let structural_metadata = null;
          let signature_hash = '';
          let content_scan_completed = false;
          let content_scan_version = CURRENT_CONTENT_SCAN_VERSION;
          let content_scan_error = null;
          let reused_on_error = false;
          let pageOutcome = 'succeeded';

          const currentVersion = String(node.version || (node.raw_page && node.raw_page.version && node.raw_page.version.number) || '');
          const currentUpdated = String(node.ultima_atualizacao || (node.raw_page && node.raw_page.history && node.raw_page.history.lastUpdated && node.raw_page.history.lastUpdated.when) || '');

          const cached = invMap.get(idStr);
          let homologationStatus = 'NAO_HOMOLOGADO';
          let homologationPercentage = 0;
          let validatedScreens = 0;
          let totalScreens = 0;

          if (nodeDepth >= 3) {
            const canReuseCache = !isFullMode && Boolean(
              cached &&
              String(cached.id) === idStr &&
              String(cached.versao) === currentVersion &&
              String(cached.ultima_atualizacao) === currentUpdated &&
              cached.content_scan_completed === true &&
              Number(cached.content_scan_version) === CURRENT_CONTENT_SCAN_VERSION
            );

            if (canReuseCache) {
              cabecalho = {
                produto_servico: cached.produto_servico,
                numero_task: cached.numero_da_task,
                figma_xd: cached.figma_xd,
                ga4_stream_id: cached.propriedade_ga4_stream_id,
                firebase: cached.firebase,
                gtm_id: cached.gtm_id,
                dominio: cached.dominio_exclusivo_web,
                status_homologacao: cached.declared_status
              };
              headerObj = cached.header || {};
              telasDoMapa = cached.screens || [];
              artifact_type = cached.artifact_type || 'NO';
              measurement_class = cached.measurement_class || 'NAO_CLASSIFICADO';
              tipo_mapa = cached.tipo_mapa || (artifact_type === 'DOCUMENTACAO' ? 'Doc' : (artifact_type === 'MAPA' ? measurement_class : 'Nó'));
              statusSummary = cached.status_summary || {};
              declaredStatus = cached.declared_status || null;
              calculatedStatus = cached.calculated_status || 'NAO_IDENTIFICADO';
              homologationStatus = cached.homologation_status || 'NAO_HOMOLOGADO';
              homologationPercentage = cached.homologation_percentage || 0;
              validatedScreens = cached.validated_screens || 0;
              totalScreens = cached.total_screens || 0;
              statusDivergent = Boolean(cached.status_divergent);
              homologado = cached.homologado !== undefined ? Boolean(cached.homologado) : (telasDoMapa.length > 0 && telasDoMapa.every(s => s.status === 'VALIDADO'));
              parameterSummary = cached.parameter_summary || [];
              patternSummary = cached.pattern_summary || [];
              gtm_ids = Array.isArray(cached.gtm_ids) ? cached.gtm_ids : (cached.gtm_id ? [cached.gtm_id] : []);
              structural_metadata = cached.structural_metadata || null;
              signature_hash = cached.signature_hash || (structural_metadata && structural_metadata.signature_hash) || '';
              content_scan_completed = true;
              content_scan_version = CURRENT_CONTENT_SCAN_VERSION;
              pageOutcome = 'reused';
            } else {
              try {
                const tempEstrutura = this.extrairProdutoSubprodutoDaTrilha(ancestorTitles);
                const details = await this.readMapDetailsWithRetry(
                  mapReader,
                  idStr,
                  tempEstrutura.produto,
                  tempEstrutura.subproduto
                );
                cabecalho = details.cabecalho || {};
                headerObj = details.header || {};
                telasDoMapa = details.telas || [];
                parameterSummary = details.parameter_summary || [];
                patternSummary = details.pattern_summary || [];
                gtm_ids = details.gtm_ids || [];
                structural_metadata = details.structural_metadata || null;
                signature_hash = details.signature_hash || '';
                content_scan_completed = true;
                content_scan_version = CURRENT_CONTENT_SCAN_VERSION;

                const classification = this.classifier.classifyMap(telasDoMapa, cabecalho.status_homologacao, {
                  hasTrackingScreens: telasDoMapa.length > 0,
                  hasGtmIds: gtm_ids.length > 0,
                  hasDocContent: Boolean(structural_metadata?.signals?.has_documentation_signals),
                  hasContent: Boolean(structural_metadata?.signals?.has_content),
                  isRoot: idStr === String(rootPageId),
                  hasChildren: Boolean(node.has_children)
                });

                artifact_type = classification.artifact_type;
                measurement_class = classification.measurement_class;
                statusSummary = classification.status_summary;
                declaredStatus = classification.declared_status;
                calculatedStatus = classification.calculated_status;
                homologationStatus = classification.homologation_status;
                homologationPercentage = classification.homologation_percentage;
                validatedScreens = classification.validated_screens;
                totalScreens = classification.total_screens;
                statusDivergent = classification.status_divergent;
                homologado = Boolean(classification.homologado);
                tipo_mapa = artifact_type === 'DOCUMENTACAO' ? 'Doc' : (measurement_class === 'NAO_CLASSIFICADO' ? 'Não classificado' : measurement_class);
                pageOutcome = 'succeeded';
              } catch (readErr) {
                if (this.isCancelled || (this.transport && this.transport.isCancelled)) {
                  return null;
                }

                const causeCategory = this.metrics.recordReadFailure(readErr, {
                  pageId: idStr,
                  title: node.title
                });

                content_scan_error = {
                  message: String(readErr && readErr.message ? readErr.message : 'Erro ao ler detalhes do mapa'),
                  category: causeCategory || classifySyncErrorCategory(readErr),
                  occurred_at: new Date().toISOString()
                };

                // Em sincronização completa (isFullMode), falha persistente não deve usar reused_on_error
                // nem misturar dados antigos/novos nem salvar parcialmente; deve interromper a sincronização completa
                if (isFullMode) {
                  throw new Error(`Falha na leitura detalhada de "${node.title || idStr}" após tentativas: ${readErr.message || readErr}`);
                }

                // Se existir versão anterior válida no inventario.json, preservar os dados completos anteriores
                if (this.hasValidCachedVersion(cached)) {
                  cabecalho = {
                    produto_servico: cached.produto_servico,
                    numero_task: cached.numero_da_task,
                    figma_xd: cached.figma_xd,
                    ga4_stream_id: cached.propriedade_ga4_stream_id,
                    firebase: cached.firebase,
                    gtm_id: cached.gtm_id,
                    dominio: cached.dominio_exclusivo_web,
                    status_homologacao: cached.declared_status
                  };
                  headerObj = cached.header || {};
                  telasDoMapa = cached.screens || [];
                  artifact_type = cached.artifact_type || (telasDoMapa.length > 0 ? 'MAPA' : 'DOCUMENTACAO');
                  measurement_class = cached.measurement_class || 'NAO_CLASSIFICADO';
                  tipo_mapa = cached.tipo_mapa || (artifact_type === 'DOCUMENTACAO' ? 'Doc' : (artifact_type === 'MAPA' ? measurement_class : 'Não classificado'));
                  statusSummary = cached.status_summary || {};
                  declaredStatus = cached.declared_status || null;
                  calculatedStatus = cached.calculated_status || 'NAO_IDENTIFICADO';
                  homologationStatus = cached.homologation_status || 'NAO_HOMOLOGADO';
                  homologationPercentage = cached.homologation_percentage || 0;
                  validatedScreens = cached.validated_screens || 0;
                  totalScreens = cached.total_screens || 0;
                  statusDivergent = Boolean(cached.status_divergent);
                  homologado = Boolean(cached.homologado);
                  parameterSummary = cached.parameter_summary || [];
                  patternSummary = cached.pattern_summary || [];
                  gtm_ids = Array.isArray(cached.gtm_ids) ? cached.gtm_ids : (cached.gtm_id ? [cached.gtm_id] : []);
                  structural_metadata = cached.structural_metadata || null;
                  signature_hash = cached.signature_hash || (structural_metadata && structural_metadata.signature_hash) || '';
                  content_scan_completed = Boolean(cached.content_scan_completed ?? true);
                  content_scan_version = cached.content_scan_version || CURRENT_CONTENT_SCAN_VERSION;
                  reused_on_error = true;
                  pageOutcome = 'reused_on_failure';
                } else {
                  // Sem cache válido: manter explicitamente content_scan_completed: false e content_scan_error
                  // sem converter falha técnica em Nó ou Doc
                  content_scan_completed = false;
                  content_scan_version = null;
                  artifact_type = 'NAO_CLASSIFICADO';
                  measurement_class = 'NAO_CLASSIFICADO';
                  tipo_mapa = 'Não classificado';
                  telasDoMapa = [];
                  pageOutcome = 'failed';
                }
              }
            }
          } else {
            // depth 0, 1, 2: Raiz, Produto, Subproduto
            content_scan_completed = false;
            content_scan_version = null;
            artifact_type = nodeDepth === 0 ? 'RAIZ' : 'NO';
            tipo_mapa = 'Nó';
            measurement_class = 'NAO_CLASSIFICADO';
            if (!isFullMode && cached && String(cached.versao) === currentVersion && String(cached.ultima_atualizacao) === currentUpdated) {
              pageOutcome = 'reused';
            } else {
              pageOutcome = 'succeeded';
            }
          }

          const resolvedStructure = this.extrairProdutoSubprodutoDaTrilha(ancestorTitles);

          const row = {
            id: idStr,
            titulo: String(node.title || '').trim(),
            link: node.url || `${CONFLUENCE_BASE_URL}/pages/viewpage.action?pageId=${idStr}`,
            ultima_atualizacao: reused_on_error && cached?.ultima_atualizacao ? cached.ultima_atualizacao : currentUpdated,
            responsavel: String(node.responsavel || (reused_on_error && cached?.responsavel) || '').trim(),
            versao: reused_on_error && cached?.versao ? String(cached.versao) : currentVersion,
            depth: Number(node.depth !== undefined ? node.depth : depth),
            nivel: Number(node.depth !== undefined ? node.depth : depth),
            taxonomy_depth: Number(node.depth !== undefined ? node.depth : depth),
            parent_id: node.parent_id !== undefined ? node.parent_id : null,
            parent_title: node.parent_title !== undefined ? node.parent_title : (parentTitle || ''),
            pai: node.parent_title !== undefined ? node.parent_title : (parentTitle || ''),
            ancestor_ids: node.ancestor_ids || [],
            ancestor_titles: ancestorTitles,
            full_path: node.full_path || ancestorTitles.join(' > '),
            has_children: Boolean(node.has_children),
            children_count: Number(node.children_count || 0),
            is_leaf: Boolean(node.is_leaf !== undefined ? node.is_leaf : isLeaf),
            space: node.space || '',
            produto: resolvedStructure.produto,
            subproduto: resolvedStructure.subproduto,
            artifact_type,
            measurement_class,
            header: headerObj,
            screens: telasDoMapa,
            status_summary: statusSummary,
            declared_status: declaredStatus,
            calculated_status: calculatedStatus,
            homologation_status: typeof homologationStatus !== 'undefined' ? homologationStatus : (homologado ? 'HOMOLOGADO' : 'NAO_HOMOLOGADO'),
            homologation_percentage: typeof homologationPercentage !== 'undefined' ? homologationPercentage : (homologado ? 100 : 0),
            validated_screens: typeof validatedScreens !== 'undefined' ? validatedScreens : (homologado ? telasDoMapa.length : 0),
            total_screens: typeof totalScreens !== 'undefined' ? totalScreens : telasDoMapa.length,
            homologado,
            status_divergent: statusDivergent,
            parameter_summary: parameterSummary,
            pattern_summary: patternSummary,
            gtm_ids,
            gtm_id: gtm_ids.length > 0 ? gtm_ids.join(', ') : (cabecalho.gtm_id || ''),
            structural_metadata,
            signature_hash,
            produto_servico: cabecalho.produto_servico || '',
            numero_da_task: cabecalho.numero_task || cabecalho.n_da_task || cabecalho.numero_da_task || '',
            figma_xd: cabecalho.figma_xd || cabecalho.figma || '',
            propriedade_ga4_stream_id: cabecalho.ga4_stream_id || cabecalho.propriedade_ga4_stream_id || '',
            firebase: cabecalho.firebase || '',
            dominio_exclusivo_web: cabecalho.dominio || cabecalho.dominio_exclusivo_web || '',
            tipo_mapa: tipo_mapa || (artifact_type === 'NAO_CLASSIFICADO' ? 'Não classificado' : 'Doc'),
            content_scan_completed: nodeDepth >= 3 ? content_scan_completed : false,
            content_scan_version: nodeDepth >= 3 ? content_scan_version : null,
            content_scan_error: nodeDepth >= 3 ? content_scan_error : null,
            ...(reused_on_error ? { reused_on_error: true } : {})
          };

          const snapshot = this.metrics.recordPageProcessed(pageOutcome);
          setSyncSessionStatus({
            active: true,
            phase: 'reading_details',
            step: 3,
            message: 'Lendo mapas do Confluence...',
            processed: snapshot.processed,
            total: snapshot.total,
            percentage: snapshot.percentage,
            succeeded: snapshot.succeeded,
            reused: snapshot.reused,
            failed: snapshot.failed,
            warnings: snapshot.warnings,
            currentItem: row.titulo
          });

          return row;
        }
      );

      if (this.isCancelled || (this.transport && this.transport.isCancelled)) {
        throw new Error('Operação cancelada pelo usuário.');
      }

      for (const r of orderedRows) {
        if (r) allRows.push(r);
      }

      // 5. Proteção obrigatória contra gravação vazia e salvamento seguro
      currentPhaseLabel = 'Gravação do inventário';
      if (allRows.length === 0) {
        throw new Error('A coleta retornou 0 registros. Sincronização abortada para proteger a base.');
      }

      const finalRows = classifyTree(allRows, rootPageId);

      if (this.isCancelled || (this.transport && this.transport.isCancelled)) {
        throw new Error('Operação cancelada pelo usuário.');
      }

      this.repository.saveSafely(finalRows);

      // 5b. Prints das telas: baixados de dentro do Confluence (com o login da sessão)
      // e guardados no OMNI. O inventário já está salvo; falha aqui não desfaz nada.
      await this.downloadScreenPrints(finalRows);

      // 6. Somente após classificar e salvar com segurança definir 100%
      const finalSnapshot = this.metrics.markSaved();
      setSyncSessionStatus({
        active: false,
        phase: 'completed',
        step: 4,
        message: isFullMode
          ? `Sincronização completa concluída. ${finalSnapshot.total} páginas consultadas no Confluence.`
          : 'Sincronização concluída.',
        processed: finalSnapshot.processed,
        total: finalSnapshot.total,
        percentage: 100,
        succeeded: finalSnapshot.succeeded,
        reused: finalSnapshot.reused,
        failed: finalSnapshot.failed,
        warnings: finalSnapshot.warnings,
        currentItem: '',
        error: null
      });

      this.metrics.logFinalSummary();

      return finalRows;
    } catch (err) {
      this.metrics.logFatalFailure(currentPhaseLabel, err);
      const snap = this.metrics.getSnapshot();
      const msg = err && err.message ? err.message : 'Falha na sincronização.';
      setSyncSessionStatus({
        active: false,
        phase: 'error',
        message: msg,
        processed: snap.processed,
        total: snap.total,
        percentage: snap.percentage,
        succeeded: snap.succeeded,
        reused: snap.reused,
        failed: snap.failed,
        warnings: snap.warnings,
        error: msg
      });
      throw err;
    } finally {
      if (this.session) {
        await this.session.close();
      }
      this.isCollecting = false;
    }
  }
}
