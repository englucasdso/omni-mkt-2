import { registrarUso } from '../../services/uso';
/**
 * Mapa como contrato: o mapa de métricas em um formato estruturado e estável,
 * para exportar em JSON ou YAML. Tudo vem do inventário; nada é inventado.
 */
import { Artifact, ScreenItem, SnippetItem, ParameterItem } from '../../types';
import { getMapStatusMetrics } from '../status';
import { resolveMeasurementClass, getMeasurementLabel } from '../measurement/measurementResolver';
import { normalizarStatus } from '../../utils/statusUtils';

export const CONFLUENCE_BASE_URL = 'https://confluence.bradesco.com.br:8443';

/** Endereço completo do print da tela (o leitor guarda o caminho como vem do Confluence). */
export function screenImageUrl(imageName?: string): string | null {
  const v = String(imageName || '').trim();
  if (!v) return null;
  if (/^https?:\/\//i.test(v)) return v;
  if (v.startsWith('/')) return `${CONFLUENCE_BASE_URL}${v}`;
  return null;
}

/** Print guardado no OMNI (baixado na sincronização); null se não houver caminho de anexo. */
export function localPrintUrl(imageName?: string): string | null {
  let v = String(imageName || '').trim();
  const abs = v.match(/^https?:\/\/[^/]+(\/.*)$/i);
  if (abs) v = abs[1];
  if (!/^\/download\/(attachments|thumbnails)\//i.test(v)) return null;
  return `/api/prints?caminho=${encodeURIComponent(v)}`;
}

const headerValue = (a: Artifact, key: string, legacy?: string): string => {
  const v = a.header?.[key]?.value ?? (legacy ? (a as any)[legacy] : '') ?? '';
  const s = String(v).trim();
  return s && s !== '-' ? s : '';
};

export function mapHeader(a: Artifact) {
  return {
    produto: headerValue(a, 'produto_servico', 'produto_servico') || a.produto || '',
    task: headerValue(a, 'numero_task', 'numero_da_task'),
    figma: headerValue(a, 'figma_xd', 'figma_xd'),
    ga4: headerValue(a, 'ga4_stream_id', 'propriedade_ga4_stream_id'),
    firebase: headerValue(a, 'firebase', 'firebase'),
    gtm: headerValue(a, 'gtm_id', 'gtm_id') || (a.gtm_ids || []).join(', '),
    dominio: headerValue(a, 'dominio', 'dominio_exclusivo_web'),
  };
}

/** Objeto do disparo montado a partir dos parâmetros extraídos (caminho → valor). */
export function snippetObject(snippet: SnippetItem): Record<string, unknown> {
  const root: Record<string, any> = {};
  for (const p of snippet.parameters || []) {
    const path = String(p.path || p.name || '').split('.').filter(Boolean);
    if (path.length === 0) continue;
    let node = root;
    path.forEach((key, i) => {
      if (i === path.length - 1) {
        node[key] = paramValue(p);
      } else {
        if (typeof node[key] !== 'object' || node[key] === null) node[key] = {};
        node = node[key];
      }
    });
  }
  return root;
}

function paramValue(p: ParameterItem): unknown {
  const raw = p.normalized_value ?? p.value ?? p.raw_value ?? '';
  if (p.value_type === 'BOOLEAN') return String(raw).toLowerCase() === 'true';
  if (p.value_type === 'NULL') return null;
  if (p.value_type === 'NUMBER' && raw !== '' && !Number.isNaN(Number(raw))) return Number(raw);
  return raw;
}

const statusLabel = (s?: string | null) => normalizarStatus(s) || (s ? String(s) : null);

function screenContract(s: ScreenItem) {
  return {
    tela: s.screen_index + 1,
    etapa: s.section || null,
    status: statusLabel(s.status),
    ...(s.status_by_os
      ? { status_por_sistema: { android: statusLabel(s.status_by_os.android), ios: statusLabel(s.status_by_os.ios) } }
      : {}),
    instrucao: s.instruction || null,
    print: screenImageUrl(s.image_name),
    informacoes_adicionais: s.additional_information || null,
    evidencia: s.evidence || null,
    evidencia_print: screenImageUrl(s.evidence_image),
    disparos: (s.snippets || []).map((sn) => ({
      evento: sn.event_raw || null,
      tipo_codigo: sn.code_kind || null,
      classe: getMeasurementLabel(sn.measurement_class),
      parametros: (sn.parameters || []).map((p) => ({
        chave: p.name,
        caminho: p.path,
        valor: paramValue(p),
        tipo_valor: p.value_type,
      })),
      codigo: sn.raw_code,
    })),
  };
}

export function buildMapContract(a: Artifact) {
  const m = getMapStatusMetrics(a);
  return {
    formato: 'omni.mapa/v1',
    gerado_em: new Date().toISOString(),
    mapa: {
      id: a.id,
      titulo: a.titulo,
      link: a.link,
      caminho: a.full_path || (a.ancestor_titles || []).join(' > ') || null,
      versao: a.versao,
      atualizado_em: a.ultima_atualizacao,
      responsavel: a.responsavel && a.responsavel !== '-' ? a.responsavel : null,
      mensuracao: getMeasurementLabel(resolveMeasurementClass(a)),
    },
    cabecalho: mapHeader(a),
    resumo: {
      telas: m.totalScreens,
      validado: m.validated,
      correcao: m.correction,
      novo: m.new,
      excluir: m.exclude,
      descontinuar: m.discontinue,
      nao_reconhecido: m.unrecognized,
      homologacao_percentual: m.homologationPercentage,
    },
    telas: (a.screens || []).map(screenContract),
  };
}

/* ---------- YAML (sem dependência externa) ---------- */
const YAML_PLAIN = /^[A-Za-zÀ-ÿ0-9_./@:+\- ]+$/;
const YAML_RESERVED = /^(true|false|null|yes|no|on|off|~|-?\d+(\.\d+)?)$/i;

function yamlScalar(v: unknown): string {
  if (v === null || v === undefined) return 'null';
  if (typeof v === 'boolean' || typeof v === 'number') return String(v);
  const s = String(v);
  if (s && YAML_PLAIN.test(s) && !YAML_RESERVED.test(s) && !/^[\s-]|:\s|\s$/.test(s)) return s;
  return JSON.stringify(s);
}

export function toYaml(value: unknown, indent = 0): string {
  const pad = '  '.repeat(indent);
  if (Array.isArray(value)) {
    if (value.length === 0) return `${pad}[]\n`;
    return value
      .map((item) => {
        if (item && typeof item === 'object') {
          const inner = toYaml(item, indent + 1).replace(/^\s+/, '');
          return `${pad}- ${inner}`;
        }
        return `${pad}- ${yamlInline(item, indent + 1)}\n`;
      })
      .join('');
  }
  if (value && typeof value === 'object') {
    const entries = Object.entries(value as Record<string, unknown>);
    if (entries.length === 0) return `${pad}{}\n`;
    return entries
      .map(([k, v]) => {
        const key = YAML_PLAIN.test(k) && !k.includes(':') ? k : JSON.stringify(k);
        if (v && typeof v === 'object' && (Array.isArray(v) ? v.length : Object.keys(v).length)) {
          return `${pad}${key}:\n${toYaml(v, indent + 1)}`;
        }
        return `${pad}${key}: ${yamlInline(v, indent + 1)}\n`;
      })
      .join('');
  }
  return `${pad}${yamlInline(value, indent)}\n`;
}

function yamlInline(v: unknown, indent: number): string {
  if (Array.isArray(v) && v.length === 0) return '[]';
  if (v && typeof v === 'object' && Object.keys(v).length === 0) return '{}';
  if (typeof v === 'string' && v.includes('\n')) {
    const pad = '  '.repeat(indent);
    return `|-\n${v.split('\n').map((l) => `${pad}${l}`).join('\n')}`;
  }
  return yamlScalar(v);
}

export function downloadText(content: string, filename: string, mime: string) {
  registrarUso('exportar', filename);
  const blob = new Blob([content], { type: `${mime};charset=utf-8` });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** Nome de arquivo seguro a partir do título do mapa. */
export function fileSlug(title: string) {
  return String(title || 'mapa')
    .normalize('NFD').replace(/[̀-ͯ]/g, '')
    .replace(/[^A-Za-z0-9]+/g, '-').replace(/^-+|-+$/g, '')
    .toLowerCase().slice(0, 80) || 'mapa';
}
