// Monitor SARP - Background Service Worker (Manifest V3)
import {
  CHAMADOS_SIMULADOS,
  formatarData,
  formatarMensagemNtfy,
  isUrlHttpValida,
  montarItemResumoHud
} from '../shared/chamados-simulados.js';

const DEBUG = false;
function log(...args) {
  if (DEBUG) console.log(...args);
}

log('[Monitor SARP] Background Service Worker inicializado.');

const ENDPOINT = 'https://sarp.saude.rn.gov.br/ti/chamados/getChamados';
const SARP_ORIGIN = 'https://sarp.saude.rn.gov.br';
const SARP_URL_PATTERN = 'https://sarp.saude.rn.gov.br/*';
const CHAMADOS_LIST_PATH = '/ti/chamados';
const ALARM_NAME = 'monitorSarpPulse';
// O menor intervalo permitido para alarmes recorrentes no Chrome MV3 e 30 segundos.
const ALARM_PERIOD_MINUTES = 0.5;
const FETCH_TIMEOUT_MS = 15000;
const TAB_EVENT_COOLDOWN_MS = 5000;
const MAX_IDS_CONHECIDOS = 500;
const MAX_TENTATIVAS_NTFY = 3;

const AJAX_HEADERS = {
  'Accept': 'application/json, text/javascript, */*; q=0.01',
  'X-Requested-With': 'XMLHttpRequest'
};

const BADGE_CONFIG = {
  ON: { text: 'ON', color: '#0284c7' },
  OFF: { text: 'OFF', color: '#64748b' },
  AUTH: { text: 'Auth', color: '#dc2626' },
  ERRO: { text: 'ERRO', color: '#f59e0b' }
};

// Controle de concorrência em memória para evitar execuções simultâneas e notificações duplicadas
let monitoramentoEmAndamento = null;
let monitoramentoPendente = false;
let ultimaExecucaoSucessoEm = 0;
let ultimoStatusMonitor = 'idle'; // 'idle' | 'ok' | 'auth' | 'offline'
const abasRecarregadasPeloMonitor = new Set();

function atualizarBadge(estado) {
  const cfg = BADGE_CONFIG[estado] || BADGE_CONFIG.OFF;
  chrome.action.setBadgeText({ text: cfg.text });
  chrome.action.setBadgeBackgroundColor({ color: cfg.color });
}

// Mantem um unico alarme recorrente enquanto o monitor estiver ativo.
async function garantirAlarme(ativo) {
  if (ativo) {
    const existente = await chrome.alarms.get(ALARM_NAME);
    if (!existente) {
      await chrome.alarms.create(ALARM_NAME, { periodInMinutes: ALARM_PERIOD_MINUTES });
      log('[Monitor SARP] Alarme restaurado/criado.');
    }
  } else {
    await chrome.alarms.clear(ALARM_NAME);
  }
}

// Impede que uma requisicao de rede fique pendurada indefinidamente.
async function fetchComTimeout(url, options = {}, timeoutMs = FETCH_TIMEOUT_MS) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    return await fetch(url, {
      ...options,
      signal: controller.signal
    });
  } finally {
    clearTimeout(timer);
  }
}

function isUrlListaChamados(urlString) {
  if (!urlString) return false;

  try {
    const url = new URL(urlString);
    const pathname = url.pathname.replace(/\/+$/, '') || '/';
    return url.origin === SARP_ORIGIN && pathname === CHAMADOS_LIST_PATH;
  } catch (erro) {
    console.warn('[Monitor SARP] URL de aba inválida:', urlString, erro);
    return false;
  }
}

async function buscarAbasSarp() {
  return chrome.tabs.query({ url: SARP_URL_PATTERN });
}

function mostrarNotificacaoDoSistema(quantidade, batchId) {
  const notificationId = `monitor-sarp-novos-chamados-${batchId}`;
  const mensagem = quantidade === 1
    ? '1 chamado novo foi detectado. Clique para abrir a lista no SARP.'
    : `${quantidade} chamados novos foram detectados. Clique para abrir a lista no SARP.`;

  chrome.notifications.create(notificationId, {
    type: 'basic',
    iconUrl: chrome.runtime.getURL('icons/icon128.png'),
    title: 'Monitor SARP',
    message: mensagem,
    priority: 2
  }, () => {
    if (chrome.runtime.lastError) {
      console.warn(
        '[Monitor SARP] Não foi possível exibir a notificação do sistema:',
        chrome.runtime.lastError.message
      );
    }
  });
}

async function abrirListaSarpDaNotificacao() {
  const urlLista = `${SARP_ORIGIN}${CHAMADOS_LIST_PATH}`;

  try {
    const abasSarp = await buscarAbasSarp();
    const aba = abasSarp.find((item) => item.id !== undefined && isUrlListaChamados(item.url))
      || abasSarp.find((item) => item.id !== undefined);

    if (aba?.id !== undefined) {
      const atualizacao = { active: true };
      if (!isUrlListaChamados(aba.url)) {
        atualizacao.url = urlLista;
      }
      await chrome.tabs.update(aba.id, atualizacao);
      if (aba.windowId !== undefined) {
        await chrome.windows.update(aba.windowId, { focused: true });
      }
      return;
    }

    await chrome.tabs.create({ url: urlLista, active: true });
  } catch (erro) {
    console.warn('[Monitor SARP] Não foi possível abrir o SARP pela notificação:', erro);
  }
}

chrome.notifications.onClicked.addListener((notificationId) => {
  if (notificationId.startsWith('monitor-sarp-novos-chamados-')) {
    abrirListaSarpDaNotificacao();
  }
});

// Recarrega somente a listagem de chamados; telas de detalhe ficam intactas.
async function recarregarAbasDaListaDeChamados(abasSarpPreConsultadas = null) {
  const abasSarp = abasSarpPreConsultadas || (await buscarAbasSarp());
  const abasLista = abasSarp.filter((aba) => aba.id && isUrlListaChamados(aba.url));

  for (const aba of abasLista) {
    abasRecarregadasPeloMonitor.add(aba.id);
    // Segurança caso a aba seja fechada antes de completar o carregamento
    setTimeout(() => abasRecarregadasPeloMonitor.delete(aba.id), 30000);

    try {
      await chrome.tabs.reload(aba.id);
    } catch (erro) {
      abasRecarregadasPeloMonitor.delete(aba.id);
      console.warn(
        '[Monitor SARP] Não foi possível recarregar a aba da lista de chamados:',
        aba.id,
        erro
      );
    }
  }
}

// O envio e best-effort: algumas abas podem nao ter o content script ativo.
function enviarMensagemParaAbas(abas, payload) {
  for (const tab of abas) {
    if (!tab?.id || tab.id < 0) continue;
    try {
      const promessa = chrome.tabs.sendMessage(tab.id, payload);
      if (promessa && typeof promessa.catch === 'function') {
        promessa.catch(() => {});
      }
    } catch {
      // Ignora abas sem receptor disponível
    }
  }
}

// Restaura o estado persistido porque o service worker pode ser reiniciado pelo navegador.
async function inicializarEstadoBackground() {
  try {
    const { isActive = false } = await chrome.storage.sync.get('isActive');
    const ativo = isActive === true;
    atualizarBadge(ativo ? 'ON' : 'OFF');
    await garantirAlarme(ativo);
  } catch (erro) {
    console.warn('[Monitor SARP] Erro ao restaurar estado inicial:', erro);
  }
}

inicializarEstadoBackground();

chrome.runtime.onStartup.addListener(async () => {
  await inicializarEstadoBackground();
  const { isActive = false } = await chrome.storage.sync.get('isActive');
  if (isActive === true) {
    agendarMonitoramento({ origem: 'startup', forcar: true });
  }
});

// EXTENSÃO INSTALADA ou ATUALIZADA
chrome.runtime.onInstalled.addListener(async (details) => {
  log('[Monitor SARP] Extensão instalada/atualizada:', details.reason);

  if (details.reason === 'install') {
    // Os valores iniciais sao definidos apenas na primeira instalacao; atualizacoes preservam preferencias.
    await chrome.storage.sync.set({
      isActive: false,
      targetSelector: 'TODOS',
      nAbertos: 0,
      nFechados: 0,
      nAtendimentos: 0,
      nPendentes: 0,
      nSuporte: 0,
      ntfyURL: '',
      extensionTheme: 'dark'
    });

    atualizarBadge('OFF');
    await garantirAlarme(false);
  } else if (details.reason === 'update') {
    const { isActive = false } = await chrome.storage.sync.get(['isActive']);
    const ativo = isActive === true;
    atualizarBadge(ativo ? 'ON' : 'OFF');
    await garantirAlarme(ativo);

    if (ativo) {
      agendarMonitoramento({ origem: 'update', forcar: true });
    }
  }

  // Limpa referência anterior do sessionStorage (Independente de ser install ou update)
  await chrome.storage.session.remove(['sarpMonitor', 'monitorWasOffline']);
});

// Mutex em memoria: executa um ciclo por vez e guarda no maximo um ciclo forcado para a fila.
function agendarMonitoramento({ origem = 'manual', forcar = false } = {}) {
  if (monitoramentoEmAndamento) {
    if (origem === 'alarm' || origem === 'toggle' || forcar) {
      monitoramentoPendente = true;
    }
    return monitoramentoEmAndamento;
  }

  if (!forcar && (origem === 'tab_activated' || origem === 'tab_updated')) {
    const dentroDoCooldown =
      ultimoStatusMonitor === 'ok' &&
      Date.now() - ultimaExecucaoSucessoEm < TAB_EVENT_COOLDOWN_MS;

    if (dentroDoCooldown) {
      log(`[Monitor SARP] Ignorando gatilho (${origem}) dentro do cooldown.`);
      return Promise.resolve();
    }
  }

  monitoramentoEmAndamento = (async () => {
    try {
      await executarMonitoramento();
    } finally {
      monitoramentoEmAndamento = null;
      if (monitoramentoPendente) {
        monitoramentoPendente = false;
        agendarMonitoramento({ origem: 'queued', forcar: true });
      }
    }
  })();

  return monitoramentoEmAndamento;
}

// FUNÇÃO PRINCIPAL DO MONITOR
async function executarMonitoramento() {
  log('[Monitor SARP] Executando monitoramento...');

  const { isActive = false, targetSelector = 'TODOS' } = await chrome.storage.sync.get([
    'isActive',
    'targetSelector'
  ]);

  if (isActive !== true) {
    log('[Monitor SARP] Monitor está OFF.');
    await garantirAlarme(false);
    return;
  }

  const abasSarp = await buscarAbasSarp();
  const abaSarp = abasSarp.find((aba) => Boolean(aba.id));

  if (!abaSarp) {
    // Sem uma aba do SARP aberta, nao ha ciclo de consulta neste pulso.
    log('[Monitor SARP] Nenhuma aba do SARP encontrada.');
    return;
  }

  log('[Monitor SARP] Aba SARP encontrada:', abaSarp.id, abaSarp.url);

  try {
    const resultado = await consultarChamados(targetSelector);

    // Verifica se o usuário está logado no SARP
    if (!resultado.logado) {
      log('[Monitor SARP] Usuário não está logado no SARP.', resultado.motivo || '');
      ultimoStatusMonitor = 'auth';
      atualizarBadge('AUTH');
      return;
    }

    // Confirma se o monitor não foi desativado durante a requisição de rede
    const estadoAtual = await chrome.storage.sync.get(['isActive']);
    if (estadoAtual.isActive !== true) {
      log('[Monitor SARP] Monitor foi desativado durante a consulta.');
      return;
    }

    atualizarBadge('ON');
    ultimoStatusMonitor = 'ok';
    ultimaExecucaoSucessoEm = Date.now();

    // Processa os chamados recebidos no JSON
    const { novosDetectados } = await processarChamados(resultado.json);

    await salvarContadores(targetSelector, resultado.json);

    // Verifica se estava offline
    const { monitorWasOffline = false } = await chrome.storage.session.get('monitorWasOffline');

    if (monitorWasOffline) {
      await chrome.storage.session.set({ monitorWasOffline: false });
      const abasAtuais = await buscarAbasSarp();
      enviarMensagemParaAbas(abasAtuais, { action: 'MONITOR_ONLINE' });
      await recarregarAbasDaListaDeChamados(abasAtuais);
    } else if (novosDetectados) {
      try {
        await recarregarAbasDaListaDeChamados();
        log('[Monitor SARP] Abas da lista de chamados recarregadas após novos chamados.');
      } catch (erro) {
        console.warn(
          '[Monitor SARP] Não foi possível recarregar as abas da lista de chamados:',
          erro
        );
      }
    }
  } catch (erro) {
    console.warn('[Monitor SARP] Erro durante monitoramento:', erro);
    ultimoStatusMonitor = 'offline';
    atualizarBadge('ERRO');

    await chrome.storage.session.set({ monitorWasOffline: true });

    const tabsOffline = await buscarAbasSarp();
    enviarMensagemParaAbas(tabsOffline, { action: 'MONITOR_OFFLINE' });
  }
}

function construirUrlConsultaChamados({
  length = 20,
  status = 'ABERTO',
  tipo = null,
  completo = false
} = {}) {
  // Os parametros columns[...] reproduzem o formato esperado pelo DataTables do SARP.
  const params = new URLSearchParams();

  if (completo) {
    params.set('draw', '1');
  }

  params.set('start', '0');
  params.set('length', String(length));

  if (completo) {
    params.set('columns[0][data]', '');
    params.set('columns[0][name]', 'numero');
    params.set('columns[0][searchable]', 'true');
    params.set('columns[0][orderable]', 'false');
    params.set('columns[0][search][value]', '');
    params.set('columns[0][search][regex]', 'false');

    params.set('columns[1][data]', '');
    params.set('columns[1][name]', 'status');
    params.set('columns[1][searchable]', 'true');
    params.set('columns[1][orderable]', 'false');
    params.set('columns[1][search][value]', status);
    params.set('columns[1][search][regex]', 'false');

    if (tipo) {
      params.set('columns[4][data]', '');
      params.set('columns[4][name]', 'tipo');
      params.set('columns[4][searchable]', 'true');
      params.set('columns[4][orderable]', 'false');
      params.set('columns[4][search][value]', tipo);
      params.set('columns[4][search][regex]', 'false');
    }

    params.set('search[value]', '');
    params.set('search[regex]', 'false');
  } else {
    params.set('columns[1][search][value]', status);
    if (tipo) {
      params.set('columns[4][search][value]', tipo);
    }
  }

  params.set('_', String(Date.now()));
  return `${ENDPOINT}?${params.toString()}`;
}

// CONSULTA AO GETCHAMADOS DO SARP
async function consultarChamados(targetSelectorParam = null) {
  let targetSelector = targetSelectorParam;
  if (!targetSelector) {
    const syncData = await chrome.storage.sync.get('targetSelector');
    targetSelector = syncData.targetSelector || 'TODOS';
  }

  const tipoFiltro = targetSelector === 'SUPORTE' ? 'SUPORTE' : null;
  const url = construirUrlConsultaChamados({
    length: 20,
    status: 'ABERTO',
    tipo: tipoFiltro,
    completo: true
  });

  log(`[Monitor SARP] Consultando (${targetSelector}):`, url);

  const response = await fetchComTimeout(url, {
    method: 'GET',
    credentials: 'include',
    cache: 'no-store',
    headers: AJAX_HEADERS
  });

  if (response.status === 401) {
    log('[Monitor SARP] HTTP 401: sessão do SARP não autenticada.');
    return { logado: false, json: null, motivo: '401' };
  }

  if (response.status === 403) {
    log('[Monitor SARP] HTTP 403: acesso negado pelo SARP.');
    return { logado: false, json: null, motivo: '403' };
  }

  if (!response.ok) {
    throw new Error(`HTTP ${response.status}`);
  }

  const contentType = response.headers.get('content-type') || '';
  const texto = await response.text();
  const textoTrim = texto.trim();

  // Testa se retornou HTML (tela de login do SARP)
  if (
    contentType.includes('text/html') ||
    textoTrim.startsWith('<!DOCTYPE') ||
    textoTrim.startsWith('<html')
  ) {
    log('[Monitor SARP] Servidor retornou HTML. Provavelmente não autenticado.');
    return { logado: false, json: null, motivo: 'html' };
  }

  let json;
  try {
    json = JSON.parse(texto);
  } catch {
    console.error('[Monitor SARP] Resposta não é JSON:', texto.substring(0, 300));
    return { logado: false, json: null, motivo: 'json_invalido' };
  }

  if (!json || !Array.isArray(json.data)) {
    log('[Monitor SARP] JSON recebido não possui data[].');
    return { logado: false, json: null, motivo: 'estrutura_invalida' };
  }

  log('[Monitor SARP] Sessão autenticada. JSON recebido corretamente.');
  return { logado: true, json, motivo: null };
}

function deduplicarChamadosPorId(chamados) {
  const mapa = new Map();
  for (const chamado of chamados) {
    if (chamado.id === null || chamado.id === undefined) {
      continue;
    }
    if (!mapa.has(chamado.id)) {
      mapa.set(chamado.id, chamado);
    }
  }
  return Array.from(mapa.values());
}

// Conserva apenas os IDs mais recentes para limitar o tamanho do estado de sessao.
function limitarListaIds(idsIterable, limite = MAX_IDS_CONHECIDOS) {
  const arr = Array.from(idsIterable);
  return arr.length > limite ? arr.slice(-limite) : arr;
}

// PROCESSAMENTO DOS CHAMADOS
async function processarChamados(json) {
  const registros = Array.isArray(json.data) ? json.data : [];

  const chamadosAbertos = registros.filter(
    (chamado) => String(chamado?.status?.name || '').trim().toUpperCase() === 'ABERTO'
  );

  const chamados = deduplicarChamadosPorId(chamadosAbertos.map(extrairDadosChamado));
  const idsAtuais = chamados.map((chamado) => chamado.id);

  log(`[Monitor SARP] ${chamados.length} chamados abertos encontrados.`);

  const { sarpMonitor: monitorAnterior } = await chrome.storage.session.get(['sarpMonitor']);

  // A primeira consulta cria uma linha de base; chamados ja existentes nao geram alerta retroativo.
  if (!monitorAnterior) {
    log('[Monitor SARP] Primeira consulta. Criando referência inicial.');
    await salvarMonitor({
      idsAbertos: idsAtuais,
      idsConhecidos: limitarListaIds(idsAtuais),
      idsAlertados: limitarListaIds(idsAtuais),
      falhasNtfy: {}
    });
    return { notificacoesEnviadas: false, novosDetectados: false };
  }

  const idsConhecidosBase = Array.isArray(monitorAnterior.idsConhecidos)
    ? monitorAnterior.idsConhecidos
    : Array.isArray(monitorAnterior.idsAbertos)
      ? monitorAnterior.idsAbertos
      : [];

  const idsConhecidosSet = new Set(idsConhecidosBase);
  const idsAlertadosSet = new Set(
    Array.isArray(monitorAnterior.idsAlertados) ? monitorAnterior.idsAlertados : idsConhecidosBase
  );
  const falhasNtfy = { ...(monitorAnterior.falhasNtfy || {}) };

  const novosChamados = chamados.filter((chamado) => !idsConhecidosSet.has(chamado.id));

  let notificacoesEnviadas = false;
  const novosDetectados = novosChamados.length > 0;

  if (novosDetectados) {
    log(`[Monitor SARP] ${novosChamados.length} NOVO(S) CHAMADO(S)!`);

    const resultadoEnvio = await notificarNovosChamados(novosChamados, true, idsAlertadosSet);
    notificacoesEnviadas = resultadoEnvio.enviadas;

    for (const idConfirmado of resultadoEnvio.idsConfirmados) {
      idsConhecidosSet.add(idConfirmado);
      delete falhasNtfy[idConfirmado];
    }

    for (const idFalha of resultadoEnvio.idsComFalhaNtfy) {
      const tentativas = (Number(falhasNtfy[idFalha]) || 0) + 1;
      if (tentativas >= MAX_TENTATIVAS_NTFY) {
        // Apos o limite, marca o ID como conhecido para nao repetir uma falha permanentemente.
        idsConhecidosSet.add(idFalha);
        delete falhasNtfy[idFalha];
      } else {
        falhasNtfy[idFalha] = tentativas;
      }
    }

    for (const idAlertado of resultadoEnvio.idsAlertadosNestaExecucao) {
      idsAlertadosSet.add(idAlertado);
    }
  } else {
    log('[Monitor SARP] Nenhum chamado novo.');
  }

  // Remove contadores de falha de chamados que já saíram da fila de abertos
  const idsAtuaisSet = new Set(idsAtuais);
  for (const idPendente of Object.keys(falhasNtfy)) {
    if (!idsAtuaisSet.has(Number(idPendente)) && !idsAtuaisSet.has(idPendente)) {
      delete falhasNtfy[idPendente];
    }
  }

  await salvarMonitor({
    idsAbertos: idsAtuais,
    idsConhecidos: limitarListaIds(idsConhecidosSet),
    idsAlertados: limitarListaIds(idsAlertadosSet),
    falhasNtfy
  });

  return { notificacoesEnviadas, novosDetectados };
}

// EXTRAÇÃO DOS DADOS IMPORTANTES
function extrairDadosChamado(c) {
  return {
    id: c?.id ?? null,
    numero: c?.numero ?? null,
    statusId: c?.status_id ?? null,
    status: c?.status?.name ?? null,
    criadoEm: c?.created_at ?? null,
    atualizadoEm: c?.updated_at ?? null,
    fechadoEm: c?.data_fechamento ?? null,
    tipoId: c?.tipo_id ?? null,
    tipo: c?.tipo?.name ?? null,
    servicoId: c?.servico_id ?? null,
    servico: c?.servico?.name ?? null,
    tipoSolicitacao: c?.servico?.tipo_solicitacao ?? null,
    tag_identificador:
      c?.servico?.categoria?.instancia?.name ??
      c?.tipo?.name ??
      c?.servico?.categoria?.name ??
      null,
    categoriaId: c?.servico?.categoria_id ?? null,
    categoria: c?.servico?.categoria?.name ?? null,
    instanciaId: c?.servico?.categoria?.instancia_id ?? null,
    instancia: c?.servico?.categoria?.instancia?.name ?? null,
    nomeSistema: c?.nome_sistema ?? null,
    localId: c?.local_id ?? null,
    setorId: c?.local?.setor_id ?? null,
    setorSigla: c?.local?.setor?.sigla ?? null,
    setor: c?.local?.setor?.name ?? null,
    prioridadeId: c?.sla?.prioridade_id ?? null,
    prioridade: c?.sla?.prioridade?.name ?? null,
    descricao: c?.descricao ?? null
  };
}

// ENVIA AS NOVAS NOTIFICAÇÕES PARA O ntfy E ATUALIZA HUD/ALERTAS
async function notificarNovosChamados(
  chamados,
  exibirAlerta = true,
  idsJaAlertadosSet = new Set()
) {
  if (!chamados || chamados.length === 0) {
    return {
      enviadas: false,
      idsConfirmados: [],
      idsComFalhaNtfy: [],
      idsAlertadosNestaExecucao: []
    };
  }

  const { ntfyURL = '' } = await chrome.storage.sync.get(['ntfyURL']);
  const ntfyUrlLimpa = String(ntfyURL || '').trim();
  const ntfyConfigurada = isUrlHttpValida(ntfyUrlLimpa);

  if (!ntfyConfigurada) {
    console.warn('[Monitor SARP] URL do ntfy não configurada ou inválida.');
  }

  // Busca dados completos do chamado/solicitante em paralelo para reduzir latência do lote.
  const detalhesSolicitantes = await Promise.all(
    chamados.map((chamado) => buscarDadosSolicitante(chamado.id))
  );

  const loteParaSalvar = [];
  const idsConfirmados = [];
  const idsComFalhaNtfy = [];
  const idsAlertadosNestaExecucao = [];
  let todasEnviadas = ntfyConfigurada;

  for (let i = 0; i < chamados.length; i++) {
    const chamado = chamados[i];
    const detalhe = detalhesSolicitantes[i];

    log('[Monitor SARP] Processando notificação:', chamado.numero);

    const mensagem = formatarMensagemNtfy(chamado, detalhe);

    if (ntfyConfigurada) {
      const enviada = await enviarParaNtfy(mensagem, ntfyUrlLimpa);
      if (enviada) {
        idsConfirmados.push(chamado.id);
      } else {
        todasEnviadas = false;
        idsComFalhaNtfy.push(chamado.id);
      }
    } else {
      // Sem ntfy configurado, registra o ID para nao repetir alertas visuais a cada pulso.
      idsConfirmados.push(chamado.id);
    }

    if (!idsJaAlertadosSet.has(chamado.id)) {
      idsAlertadosNestaExecucao.push(chamado.id);
    }

    loteParaSalvar.push(montarItemResumoHud(chamado, detalhe));
  }

  const atualizadoEm = formatarData(new Date());

  await chrome.storage.session.set({
    ultimosChamados: loteParaSalvar,
    atualizadoEm
  });

  log('[Monitor SARP] Lote salvo no session:', loteParaSalvar);

  // Os alertas abrangem as abas HTTP(S); o conteudo da mensagem contem apenas a quantidade.
  if (exibirAlerta && idsAlertadosNestaExecucao.length > 0) {
    const batchId = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    mostrarNotificacaoDoSistema(idsAlertadosNestaExecucao.length, batchId);
    const abasHttp = await chrome.tabs.query({ url: ['http://*/*', 'https://*/*'] });
    enviarMensagemParaAbas(abasHttp, {
      action: 'NOVOS_CHAMADOS_DETECTADOS',
      quantidade: idsAlertadosNestaExecucao.length,
      batchId
    });
  }

  // Os dados do HUD sao enviados somente para abas do dominio do SARP.
  const abasSarp = await buscarAbasSarp();
  enviarMensagemParaAbas(abasSarp, {
    action: 'ATUALIZAR_HUD_CHAMADOS',
    chamados: loteParaSalvar,
    atualizadoEm
  });

  return {
    enviadas: todasEnviadas,
    idsConfirmados,
    idsComFalhaNtfy,
    idsAlertadosNestaExecucao
  };
}

// ENVIA A MENSAGEM PARA O ntfy
async function enviarParaNtfy(mensagem, ntfyUrl) {
  try {
    const response = await fetchComTimeout(ntfyUrl, {
      method: 'POST',
      headers: {
        'Title': 'Monitor SARP',
        'Priority': 'high'
      },
      body: mensagem
    });

    if (!response.ok) {
      const data = await response.text().catch(() => '');
      console.error('[Monitor SARP] Erro ntfy:', response.status, data);
      return false;
    }

    log('[Monitor SARP] Mensagem enviada com sucesso para o ntfy');
    return true;
  } catch (error) {
    console.warn('[Monitor SARP] Falha ao enviar para o ntfy:', error);
    return false;
  }
}

function decodificarEntidadesHtml(texto) {
  return texto
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#0*39;/gi, "'");
}

function limparTextoHtml(htmlFragment) {
  return decodificarEntidadesHtml(
    String(htmlFragment || '')
      .replace(/<br\s*\/?>/gi, '\n')
      .replace(/<\/p>\s*<p[^>]*>/gi, '\n')
      .replace(/<[^>]+>/g, ' ')
      .replace(/[^\S\n]+/g, ' ')
      .replace(/\s*\n\s*/g, '\n')
      .replace(/\n{3,}/g, '\n\n')
      .trim()
  );
}

function normalizarChaveCampo(label) {
  return String(label || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
}

function valorSignificativo(valor) {
  const txt = String(valor || '').trim();
  if (!txt) return null;
  const upper = txt.toUpperCase();
  if (upper === 'N/A' || upper === '-' || upper === 'NA') return null;
  return txt;
}

// Extrai os campos estruturados da página show/{id} sem depender do tipo de chamado.
function extrairDetalhesShowHtml(html) {
  const vazio = {
    nome: null,
    telefone: null,
    descricaoReal: null,
    andar: null,
    sistema: null,
    equipamento: null,
    usuarioAlvo: null,
    setorFallback: null,
    servicoFallback: null
  };

  if (!html || typeof html !== 'string') {
    return vazio;
  }

  // Isola o cartão principal do chamado para evitar capturar rótulos de modais secundários.
  const corteParecer = html.search(/Parecer\s+t[eé]cnico/i);
  const trechoPrincipal = corteParecer > 0 ? html.slice(0, corteParecer) : html;

  let nome = null;
  const solicitanteBloco = trechoPrincipal.match(
    /<small[^>]*>\s*Solicitante:\s*<\/small>([\s\S]{0,2500}?)(?=<\/div>\s*<(?:div|hr)|<div[^>]*class="[^"]*\bcol-)/i
  );
  if (solicitanteBloco) {
    const linkMatch = solicitanteBloco[1].match(
      /<a\b(?:[^>"']|"[^"]*"|'[^']*')*>([\s\S]*?)<\/a>/i
    );
    const spanMatch = !linkMatch
      ? solicitanteBloco[1].match(/<(?:span|p)[^>]*>([\s\S]*?)<\/(?:span|p)>/i)
      : null;
    const bruto = limparTextoHtml((linkMatch || spanMatch || [])[1] || '');
    nome = valorSignificativo(bruto);
  }

  // Lê pares <small>Rótulo:</small> + conteúdo dentro de cada coluna sem vazar para a próxima coluna.
  const campos = new Map();
  const colRegex = /<div[^>]*class="[^"]*\bcol-[^"]*"[^>]*>([\s\S]*?)(?=<div[^>]*class="[^"]*\bcol-|<!--\s*Data cadastro|<hr\b|$)/gi;
  let matchCol;
  while ((matchCol = colRegex.exec(trechoPrincipal)) !== null) {
    const bloco = matchCol[1];
    const smallMatch = bloco.match(/<small[^>]*>([\s\S]*?)<\/small>([\s\S]*)/i);
    if (!smallMatch) continue;

    const chave = normalizarChaveCampo(limparTextoHtml(smallMatch[1]));
    if (!chave || campos.has(chave)) continue;

    // Remove botões/ícones auxiliares internos antes de extrair o texto do campo.
    const corpoLimpo = smallMatch[2].replace(/<button[\s\S]*?<\/button>/gi, '');
    const valor = valorSignificativo(limparTextoHtml(corpoLimpo));
    if (valor) {
      campos.set(chave, valor);
    }
  }

  const telefone = campos.get('telefone') || null;
  const setorFallback = campos.get('setor_de_origem') || null;
  const servicoFallback = campos.get('tipo_do_chamado') || null;

  const descricaoReal =
    campos.get('descricao') ||
    campos.get('solicitacao_do_usuario') ||
    campos.get('justificativa_escalonamento') ||
    campos.get('justificativa') ||
    campos.get('observacao') ||
    campos.get('detalhes') ||
    null;

  const andar = campos.get('andar') || null;
  const sistema = campos.get('sistema') || null;

  const partesEquipamento = [
    campos.get('periferico') || campos.get('tipo_id') || campos.get('equipamento'),
    campos.get('marca'),
    campos.get('modelo'),
    campos.get('tombo') ? `Tombo ${campos.get('tombo')}` : null
  ].filter(Boolean);
  const equipamento = partesEquipamento.length > 0 ? partesEquipamento.join(' • ') : null;

  const nomeUsuario = campos.get('nome_usuario');
  const matricula = campos.get('matricula');
  const usuarioAlvo = nomeUsuario
    ? matricula
      ? `${nomeUsuario} (Mat. ${matricula})`
      : nomeUsuario
    : matricula
      ? `Mat. ${matricula}`
      : null;

  return {
    nome,
    telefone,
    descricaoReal,
    andar,
    sistema,
    equipamento,
    usuarioAlvo,
    setorFallback,
    servicoFallback
  };
}

// Extrai os campos usados na notificacao do HTML de show/{id}; falhas nao cancelam o lote.
async function buscarDadosSolicitante(chamadoId) {
  try {
    const url = `${SARP_ORIGIN}/ti/chamados/show/${chamadoId}`;

    const response = await fetchComTimeout(url, {
      method: 'GET',
      credentials: 'include',
      cache: 'no-store',
      headers: {
        'Accept': 'text/html',
        'X-Requested-With': 'XMLHttpRequest'
      }
    });

    if (!response.ok) {
      log(`[Monitor SARP] Erro ao buscar show/${chamadoId}: HTTP ${response.status}`);
      return extrairDetalhesShowHtml('');
    }

    const html = await response.text();
    const dados = extrairDetalhesShowHtml(html);

    log(`[Monitor SARP] Dados solicitante (${chamadoId}):`, dados);
    return dados;
  } catch (erro) {
    console.warn(`[Monitor SARP] Erro ao buscar dados do solicitante ${chamadoId}:`, erro);
    return extrairDetalhesShowHtml('');
  }
}

// Persiste somente IDs e falhas de envio; os detalhes ficam em outra chave da sessao.
async function salvarMonitor({ idsAbertos, idsConhecidos, idsAlertados, falhasNtfy }) {
  const dadosParaSalvar = {
    idsAbertos,
    idsConhecidos,
    idsAlertados,
    falhasNtfy,
    ultimaConsulta: new Date().toISOString()
  };

  await chrome.storage.session.set({ sarpMonitor: dadosParaSalvar });
  log('[Monitor SARP] Dados salvos no storage.');
}

// ALARME
chrome.alarms.onAlarm.addListener(async (alarm) => {
  if (alarm.name !== ALARM_NAME) {
    return;
  }

  log('[Monitor SARP] Pulso de monitoramento.');
  await agendarMonitoramento({ origem: 'alarm', forcar: true });
});

// ATIVA / DESATIVA MONITORAMENTO E RECEBE MENSAGENS
chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
  log('[Monitor SARP] Mensagem recebida:', request.action, request);

  if (request.action === 'TOGGLE_MONITORING') {
    (async () => {
      try {
        const isActive = request.payload?.isActive === true;
        await chrome.storage.sync.set({ isActive });

        atualizarBadge(isActive ? 'ON' : 'OFF');

        const abasSarp = await buscarAbasSarp();
        enviarMensagemParaAbas(abasSarp, { action: 'TOGGLE_HUD', isActive });

        if (isActive) {
          await chrome.storage.session.remove(['sarpMonitor', 'monitorWasOffline']);
          await garantirAlarme(true);
          await agendarMonitoramento({ origem: 'toggle', forcar: true });
        } else {
          await garantirAlarme(false);
          await chrome.storage.session.remove('monitorWasOffline');
          ultimoStatusMonitor = 'idle';
        }

        // Atualiza todas as abas da lista, sem recarregar páginas de detalhes
        await recarregarAbasDaListaDeChamados(abasSarp);

        sendResponse({ success: true, isActive });
      } catch (erro) {
        console.warn('[Monitor SARP] Erro ao alternar monitoramento:', erro);
        sendResponse({ success: false, error: erro.message });
      }
    })();

    return true;
  }

  if (request.action === 'OBTER_ULTIMOS_CHAMADOS') {
    chrome.storage.session
      .get(['ultimosChamados', 'atualizadoEm'])
      .then((dados) => {
        sendResponse({
          success: true,
          ultimosChamados: Array.isArray(dados.ultimosChamados) ? dados.ultimosChamados : [],
          atualizadoEm: dados.atualizadoEm || null
        });
      })
      .catch(() => {
        sendResponse({ success: false, ultimosChamados: [], atualizadoEm: null });
      });

    return true;
  }

  if (request.action === 'SIMULAR_CHAMADOS') {
    executarSimulacaoChamados(request.payload || {})
      .then((resultado) => sendResponse(resultado))
      .catch((erro) => {
        console.warn('[Monitor SARP] Erro ao executar simulação:', erro);
        sendResponse({ success: false, error: erro.message });
      });

    return true;
  }

  if (request.action === 'LIMPAR_REGISTROS_HUD') {
    limparRegistrosHud()
      .then((resultado) => sendResponse(resultado))
      .catch((erro) => {
        console.warn('[Monitor SARP] Erro ao limpar registros HUD:', erro);
        sendResponse({ success: false, error: erro.message });
      });

    return true;
  }

  sendResponse({ status: 'unknown_action' });
  return false;
});

// QUANDO UMA ABA É ATIVADA
chrome.tabs.onActivated.addListener(async (activeInfo) => {
  const { isActive = false } = await chrome.storage.sync.get(['isActive']);
  if (isActive !== true) {
    return;
  }

  try {
    const tab = await chrome.tabs.get(activeInfo.tabId);
    if (tab.url && tab.url.startsWith(`${SARP_ORIGIN}/`)) {
      log('[Monitor SARP] Aba SARP ativada. Verificando...');
      await agendarMonitoramento({ origem: 'tab_activated' });
    }
  } catch (erro) {
    console.warn('[Monitor SARP] Erro ao verificar aba ativada:', erro);
  }
});

// QUANDO UMA ABA TERMINA DE CARREGAR
chrome.tabs.onUpdated.addListener(async (tabId, changeInfo, tab) => {
  if (changeInfo.status !== 'complete') {
    return;
  }

  if (!tab.url || !tab.url.startsWith(`${SARP_ORIGIN}/`)) {
    return;
  }

  // Evita disparo duplicado quando o próprio monitor recarrega a lista de chamados
  if (abasRecarregadasPeloMonitor.has(tabId)) {
    abasRecarregadasPeloMonitor.delete(tabId);
    log('[Monitor SARP] Reload interno concluído na aba:', tabId);
    return;
  }

  const { isActive = false } = await chrome.storage.sync.get(['isActive']);
  if (isActive !== true) {
    return;
  }

  log('[Monitor SARP] Página SARP carregada. Verificando...');
  await agendarMonitoramento({ origem: 'tab_updated' });
});

chrome.tabs.onRemoved.addListener((tabId) => {
  abasRecarregadasPeloMonitor.delete(tabId);
});

// CONSULTA DE COLETA DE NÚMEROS DE CHAMADOS
async function salvarContadores(targetSelector = 'TODOS', jsonPrincipal = null) {
  log('[Monitor SARP] Atualizando contadores de chamados...');

  try {
    async function consultarContador(status, tipo = null) {
      const url = construirUrlConsultaChamados({
        length: 0,
        status,
        tipo,
        completo: false
      });

      const response = await fetchComTimeout(url, {
        method: 'GET',
        credentials: 'include',
        cache: 'no-store',
        headers: AJAX_HEADERS
      });

      if (!response.ok) {
        throw new Error(`HTTP ${response.status} - Status: ${status}`);
      }

      const json = await response.json();
      return Number(json?.recordsFiltered ?? 0);
    }

    // Reutiliza o total de ABERTOS quando o filtro principal já consultou TODOS
    const promiseAbertos =
      targetSelector === 'TODOS' && jsonPrincipal && jsonPrincipal.recordsFiltered !== undefined
        ? Promise.resolve(Number(jsonPrincipal.recordsFiltered))
        : consultarContador('ABERTO');

    const [nAbertos, nFechados, nAtendimentos, nPendentes] = await Promise.all([
      promiseAbertos,
      consultarContador('FECHADO'),
      consultarContador('EM ATENDIMENTO'),
      consultarContador('PENDENTE')
    ]);

    const novosValores = {
      nAbertos,
      nFechados,
      nAtendimentos,
      nPendentes,
      ...(targetSelector === 'SUPORTE' && jsonPrincipal?.recordsFiltered !== undefined
        ? { nSuporte: Number(jsonPrincipal.recordsFiltered) }
        : {})
    };

    // Evita escritas desnecessárias no chrome.storage.sync e re-renderizações no content script
    const atuais = await chrome.storage.sync.get(Object.keys(novosValores));
    const houveAlteracao = Object.entries(novosValores).some(
      ([chave, valor]) => Number(atuais[chave]) !== valor
    );

    if (houveAlteracao) {
      await chrome.storage.sync.set(novosValores);
      log('[Monitor SARP] Contadores atualizados:', novosValores);
    }
  } catch (erro) {
    console.warn('[Monitor SARP] Erro ao atualizar contadores:', erro);
  }
}

// Ao mudar o filtro, redefine a linha de base para evitar comparar filtros diferentes.
chrome.storage.onChanged.addListener(async (changes, areaName) => {
  if (areaName !== 'sync') {
    return;
  }

  if (changes.targetSelector) {
    log('[Monitor SARP] Tipo de chamado alterado. Limpando referência.');

    // Se houver monitoramento em curso, aguarda terminar antes de redefinir a referência
    if (monitoramentoEmAndamento) {
      try {
        await monitoramentoEmAndamento;
      } catch {
        // Ignora erro da execução anterior
      }
    }

    await chrome.storage.session.remove('sarpMonitor');

    const { isActive = false } = await chrome.storage.sync.get(['isActive']);
    if (isActive === true) {
      await agendarMonitoramento({ origem: 'toggle', forcar: true });
    }

    await recarregarAbasDaListaDeChamados();
  }
});

// FUNÇÃO DE TESTE: ENVIA TODOS OS CHAMADOS ABERTOS PARA O ntfy
async function testeNtfy() {
  console.info('[Monitor SARP] ===== INÍCIO DO TESTE DE NOTIFICAÇÃO =====');
  try {
    const resultado = await consultarChamados();
    if (!resultado.logado) {
      console.warn('[Monitor SARP] Teste cancelado: usuário não está logado.', resultado.motivo || '');
      return;
    }

    const registros = Array.isArray(resultado.json?.data) ? resultado.json.data : [];
    const chamadosAbertos = registros.filter(
      (chamado) => String(chamado?.status?.name || '').trim().toUpperCase() === 'ABERTO'
    );

    const chamados = deduplicarChamadosPorId(chamadosAbertos.map(extrairDadosChamado));
    if (chamados.length === 0) {
      console.info('[Monitor SARP] Nenhum chamado aberto encontrado.');
      return;
    }

    await notificarNovosChamados(chamados, false);
    console.info('[Monitor SARP] ===== FIM DO TESTE DE NOTIFICAÇÃO =====');
  } catch (erro) {
    console.warn('[Monitor SARP] Erro durante teste de notificação:', erro);
  }
}
globalThis.testeNtfy = testeNtfy;


// =====================================================
// TESTE DE ADMINISTRADOR — 10 CHAMADOS SIMULADOS
// =====================================================
async function executarSimulacaoChamados({
  quantidade = 1,
  enviarNtfy = false,
  registrarNosUltimos = true,
  exibirAlertaNavegador = true
} = {}) {
  // A simulacao usa dados locais e limita a quantidade aos exemplos disponiveis.
  const qtd = Math.min(Math.max(Number.parseInt(quantidade, 10) || 1, 1), CHAMADOS_SIMULADOS.length);
  const agora = Date.now();

  const selecionados = CHAMADOS_SIMULADOS.slice(0, qtd).map((item, idx) => ({
    ...item,
    criadoEm: new Date(agora - idx * 1000).toISOString()
  }));

  let enviadasNtfy = 0;
  let falhasNtfy = 0;

  if (enviarNtfy) {
    const { ntfyURL = '' } = await chrome.storage.sync.get(['ntfyURL']);
    const ntfyUrlLimpa = String(ntfyURL || '').trim();

    if (!isUrlHttpValida(ntfyUrlLimpa)) {
      return {
        success: false,
        error: 'Configure uma URL ntfy válida antes de simular o envio para o ntfy.'
      };
    }

    for (const chamado of selecionados) {
      const mensagem = formatarMensagemNtfy(chamado, {
        nome: chamado.solicitanteNome,
        telefone: chamado.solicitanteTelefone,
        descricaoReal: chamado.descricaoReal
      });

      const ok = await enviarParaNtfy(mensagem, ntfyUrlLimpa);
      if (ok) {
        enviadasNtfy++;
      } else {
        falhasNtfy++;
      }
    }
  }

  const atualizadoEm = formatarData(new Date());
  const loteHud = selecionados.map((chamado) =>
    montarItemResumoHud(chamado, {
      nome: chamado.solicitanteNome,
      telefone: chamado.solicitanteTelefone
    })
  );

  if (registrarNosUltimos) {
    await chrome.storage.session.set({
      ultimosChamados: loteHud,
      atualizadoEm
    });

    const abasSarp = await buscarAbasSarp();
    enviarMensagemParaAbas(abasSarp, {
      action: 'ATUALIZAR_HUD_CHAMADOS',
      chamados: loteHud,
      atualizadoEm
    });
  }

  if (exibirAlertaNavegador) {
    const batchId = `sim-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    mostrarNotificacaoDoSistema(selecionados.length, batchId);
    const abasHttp = await chrome.tabs.query({ url: ['http://*/*', 'https://*/*'] });
    enviarMensagemParaAbas(abasHttp, {
      action: 'NOVOS_CHAMADOS_DETECTADOS',
      quantidade: selecionados.length,
      batchId
    });
  }

  return {
    success: true,
    totalSimulados: selecionados.length,
    enviadasNtfy,
    falhasNtfy,
    registrado: Boolean(registrarNosUltimos),
    alertaExibido: Boolean(exibirAlertaNavegador)
  };
}

async function limparRegistrosHud() {
  await chrome.storage.session.remove(['ultimosChamados', 'atualizadoEm']);
  const abasSarp = await buscarAbasSarp();
  enviarMensagemParaAbas(abasSarp, {
    action: 'ATUALIZAR_HUD_CHAMADOS',
    chamados: [],
    atualizadoEm: null
  });
  return { success: true };
}
