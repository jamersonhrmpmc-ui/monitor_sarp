// Monitor SARP - Content Script
// Injetado na página web conforme regra do manifest.json
const DEBUG = false;

function log(...args) {
  if (DEBUG) {
    console.log(...args);
  }
}

log('[Monitor SARP] Content script ativo na página:', window.location.href);

const OFFLINE_ID = 'monitor-sarp-offline-overlay';
const NTFY_MODAL_ID = 'monitor-sarp-ntfy-modal';
let temaExtensaoAtual = 'dark';
let estiloFiltroTabela = 'original';
let skinPagina = 'original';
let observadorHUD = null;
let observadorColunaPrioridade = null;
let monitorHUDAtivo = false;

function aplicarTemaNosModais(tema) {
  temaExtensaoAtual = tema === 'light' ? 'light' : 'dark';
  const offline = document.getElementById(OFFLINE_ID);
  if (offline) {
    offline.setAttribute('data-monitor-theme', temaExtensaoAtual);
  }
  const ntfyModal = document.getElementById(NTFY_MODAL_ID);
  if (ntfyModal) {
    ntfyModal.setAttribute('data-monitor-theme', temaExtensaoAtual);
  }
}

chrome.storage.sync.get(['extensionTheme'], (data) => {
  aplicarTemaNosModais(data?.extensionTheme);
});

chrome.storage.sync.get(['tableFilterStyle', 'pageSkin'], (data) => {
  estiloFiltroTabela = ['original', 'soft', 'glass', 'underline'].includes(data?.tableFilterStyle)
    ? data.tableFilterStyle
    : 'original';
  aplicarEstiloFiltroTabela();
  aplicarSkinPagina(data?.pageSkin);
});

const SKINS_DISPONIVEIS = ['original', 'graphite', 'aurora', 'lavender', 'obsidian', 'emerald', 'amber', 'medieval', 'futuristic', 'winxp', 'christmas', 'nature'];
const isPainelKiosk = window.location.pathname.startsWith('/ti/chamados/painel');

function isPaginaChamados() {
  const path = window.location.pathname.replace(/\/+$/, '') || '/';
  return path === '/ti/chamados';
}

document.documentElement.dataset.monitorSkinEnabled = isPainelKiosk ? 'false' : 'true';
document.documentElement.dataset.monitorSkin = 'original';

if (isPaginaChamados()) {
  document.documentElement.dataset.monitorPage = 'chamados';
}

function aplicarVariaveisNatal() {
  if (isPainelKiosk || !chrome?.runtime?.getURL) {
    return;
  }

  const base = chrome.runtime.getURL('assets/christmas');
  const rootStyle = document.documentElement.style;
  rootStyle.setProperty('--monitor-xmas-tree-url', `url("${base}/christmas-tree.png")`);
  rootStyle.setProperty('--monitor-xmas-hat-url', `url("${base}/santa-hat.png")`);
  rootStyle.setProperty('--monitor-xmas-snowman-url', `url("${base}/snowman.png")`);
  rootStyle.setProperty('--monitor-xmas-gifts-url', `url("${base}/gifts.png")`);
  rootStyle.setProperty('--monitor-xmas-bells-url', `url("${base}/jingle-bells.png")`);
  rootStyle.setProperty('--monitor-xmas-garland-url', `url("${base}/pine-garland.png")`);
}

aplicarVariaveisNatal();
document.addEventListener('DOMContentLoaded', sincronizarEnfeitesNatalDOM, { once: true });
window.addEventListener('load', sincronizarEnfeitesNatalDOM, { once: true });

function removerEnfeitesNatalDOM() {
  document.getElementById('monitor-sarp-xmas-lights')?.remove();
  document.getElementById('monitor-sarp-boas-festas')?.remove();
  document.getElementById('monitor-sarp-xmas-footer-left')?.remove();
  document.getElementById('monitor-sarp-xmas-footer-right')?.remove();
  document.querySelector('footer.card')?.classList.remove('monitor-sarp-xmas-footer');
}

function sincronizarEnfeitesNatalDOM() {
  if (isPainelKiosk || !document.body) {
    return;
  }

  if (skinPagina !== 'christmas') {
    removerEnfeitesNatalDOM();
    return;
  }

  const base = chrome.runtime.getURL('assets/christmas');

  if (!document.getElementById('monitor-sarp-xmas-lights')) {
    const lights = document.createElement('div');
    lights.id = 'monitor-sarp-xmas-lights';
    lights.setAttribute('aria-hidden', 'true');
    document.body.appendChild(lights);
  }

  const burgerBtn = document.querySelector('.header-top .burger-btn');
  if (burgerBtn && !document.getElementById('monitor-sarp-boas-festas')) {
    const boasFestas = document.createElement('span');
    boasFestas.id = 'monitor-sarp-boas-festas';
    boasFestas.className = 'monitor-sarp-boas-festas';
    boasFestas.innerHTML = '<i class="bi bi-star-fill" aria-hidden="true"></i><span>Boas Festas!</span>';
    burgerBtn.insertAdjacentElement('afterend', boasFestas);
  }

  const footer = document.querySelector('#main-content footer.card, #main footer.card');
  const footerWrap = footer?.querySelector('.d-flex');
  if (footer && footerWrap) {
    footer.classList.add('monitor-sarp-xmas-footer');
    if (!document.getElementById('monitor-sarp-xmas-footer-left')) {
      const leftDecor = document.createElement('div');
      leftDecor.id = 'monitor-sarp-xmas-footer-left';
      leftDecor.className = 'monitor-sarp-xmas-footer-left';
      leftDecor.innerHTML = `
        <img src="${base}/snowman.png" alt="" aria-hidden="true" class="monitor-sarp-xmas-snowman">
        <span class="monitor-sarp-xmas-greeting">Feliz Natal e Próspero Ano Novo!</span>
      `;
      footerWrap.insertAdjacentElement('afterbegin', leftDecor);
    }

    if (!document.getElementById('monitor-sarp-xmas-footer-right')) {
      const rightDecor = document.createElement('div');
      rightDecor.id = 'monitor-sarp-xmas-footer-right';
      rightDecor.className = 'monitor-sarp-xmas-footer-right';
      rightDecor.setAttribute('aria-hidden', 'true');
      rightDecor.innerHTML = `
        <img src="${base}/christmas-tree.png" alt="" class="monitor-sarp-xmas-footer-tree">
        <img src="${base}/gifts.png" alt="" class="monitor-sarp-xmas-gifts">
      `;
      footerWrap.appendChild(rightDecor);
    }
  }
}

function aplicarEstiloFiltroTabela(estilo = estiloFiltroTabela) {
  if (!isPaginaChamados()) {
    return;
  }

  estiloFiltroTabela = ['original', 'soft', 'glass', 'underline'].includes(estilo)
    ? estilo
    : 'original';
  const wrapper = document.querySelector('#DataTables_Table_0_wrapper');
  if (wrapper) {
    wrapper.dataset.monitorFilterStyle = estiloFiltroTabela;
  }
}

function aplicarSkinPagina(skin = skinPagina) {
  skinPagina = SKINS_DISPONIVEIS.includes(skin) ? skin : 'original';
  document.documentElement.dataset.monitorSkin = skinPagina;
  aplicarIconesContadores(skinPagina);
  sincronizarEnfeitesNatalDOM();
}

function aplicarIconesContadores(skin = skinPagina) {
  document.querySelectorAll('.monitor-sarp-contador-icone > i[data-icon-original]').forEach((icone) => {
    const classes = SKINS_DISPONIVEIS
      .map((nomeSkin) => icone.getAttribute(`data-icon-${nomeSkin}`))
      .filter(Boolean);
    const classeAtiva = icone.getAttribute(`data-icon-${skin}`)
      || icone.getAttribute('data-icon-original');

    icone.classList.remove(...classes);
    icone.classList.add(classeAtiva);
  });
}

function aplicarClasseColunaPrioridade(tabela) {
  tabela.querySelectorAll('tbody td.monitor-sarp-priority-cell')
    .forEach((celula) => celula.classList.remove('monitor-sarp-priority-cell'));

  const cabecalho = Array.from(tabela.tHead?.rows || [])
    .find((linha) => !linha.classList.contains('filters'));
  if (!cabecalho) {
    return;
  }

  const indicePrioridade = Array.from(cabecalho.cells)
    .findIndex((celula) => celula.textContent?.trim().toLowerCase().includes('prioridade'));
  if (indicePrioridade < 0) {
    return;
  }

  Array.from(tabela.tBodies).forEach((corpo) => {
    Array.from(corpo.rows).forEach((linha) => {
      linha.cells[indicePrioridade]?.classList.add('monitor-sarp-priority-cell');
    });
  });
}

function observarColunaPrioridade() {
  if (!isPaginaChamados()) {
    return;
  }

  const tabela = document.querySelector('#DataTables_Table_0');
  if (tabela) {
    aplicarClasseColunaPrioridade(tabela);
    observadorColunaPrioridade = new MutationObserver(() => aplicarClasseColunaPrioridade(tabela));
    observadorColunaPrioridade.observe(tabela, { childList: true, subtree: true });
    return;
  }

  observadorColunaPrioridade = new MutationObserver(() => {
    const tabelaCarregada = document.querySelector('#DataTables_Table_0');
    if (!tabelaCarregada) {
      return;
    }

    observadorColunaPrioridade.disconnect();
    aplicarClasseColunaPrioridade(tabelaCarregada);
    observadorColunaPrioridade = new MutationObserver(() => aplicarClasseColunaPrioridade(tabelaCarregada));
    observadorColunaPrioridade.observe(tabelaCarregada, { childList: true, subtree: true });
  });
  observadorColunaPrioridade.observe(document.documentElement, { childList: true, subtree: true });
}

observarColunaPrioridade();

const preferenciasInterface = {
  uiShowTopMenu: true,
  uiShowSidebar: true,
  uiIntegrateUser: false
};
let sidebarVisibilidadeAnterior = null;
let sidebarOcultaInicialmente = false;
let fallbackSanfonadoSidebarAtivo = false;
let perfilIntegrado = null;
let observadorPerfil = null;

function aplicarPreferenciasInterface() {
  const html = document.documentElement;
  const sidebarVisivel = preferenciasInterface.uiShowSidebar;

  html.dataset.monitorTopMenu = preferenciasInterface.uiShowTopMenu ? 'visible' : 'hidden';
  html.dataset.monitorSidebar = sidebarVisivel ? 'visible' : 'hidden';

  if (sidebarVisibilidadeAnterior === null) {
    sidebarOcultaInicialmente = !sidebarVisivel;
  } else if (sidebarVisibilidadeAnterior === false && sidebarVisivel) {
    if (sidebarOcultaInicialmente) {
      habilitarFallbackSanfonadoSidebar();
    }
    window.dispatchEvent(new Event('resize'));
  }
  sidebarVisibilidadeAnterior = sidebarVisivel;

  if (preferenciasInterface.uiIntegrateUser && moverPerfilParaTitulo()) {
    html.dataset.monitorIntegrateUser = 'true';
    atualizarVisibilidadeNotificacoes(true);
    return;
  }

  html.dataset.monitorIntegrateUser = 'false';
  atualizarVisibilidadeNotificacoes(false);

  if (preferenciasInterface.uiIntegrateUser) {
    observarTituloParaPerfil();
  } else {
    restaurarPerfilNaBarraOriginal();
    observadorPerfil?.disconnect();
    observadorPerfil = null;
  }
}

function habilitarFallbackSanfonadoSidebar() {
  if (fallbackSanfonadoSidebarAtivo) {
    return;
  }

  fallbackSanfonadoSidebarAtivo = true;
  document.addEventListener('click', (event) => {
    const origem = event.target instanceof Element ? event.target : event.target?.parentElement;
    const link = origem?.closest('#sidebar .sidebar-item.has-sub > .sidebar-link');
    const item = link?.parentElement;
    const submenu = item?.querySelector(':scope > .submenu');
    if (!link || !item || !submenu) {
      return;
    }

    event.preventDefault();
    event.stopImmediatePropagation();

    const abrir = !submenu.classList.contains('submenu-open');
    if (abrir) {
      item.parentElement?.querySelectorAll(':scope > .sidebar-item.has-sub').forEach((irmao) => {
        if (irmao !== item) {
          atualizarSubmenuSidebar(irmao, false);
        }
      });
    }
    atualizarSubmenuSidebar(item, abrir);
  }, true);
}

function atualizarSubmenuSidebar(item, aberto) {
  const link = item.querySelector(':scope > .sidebar-link');
  const submenu = item.querySelector(':scope > .submenu');
  if (!submenu) {
    return;
  }

  item.classList.toggle('active', aberto);
  submenu.classList.toggle('active', aberto);
  submenu.classList.toggle('submenu-open', aberto);
  submenu.classList.toggle('submenu-closed', !aberto);
  link?.setAttribute('aria-expanded', String(aberto));

  if (aberto && submenu.scrollHeight > 0) {
    submenu.style.setProperty('--submenu-height', `${submenu.scrollHeight}px`);
  }
}

function atualizarVisibilidadeNotificacoes(ocultar) {
  const badge = document.getElementById('notificationsCountBadge');
  const itemNotificacoes = badge?.closest('li');
  itemNotificacoes?.classList.toggle('monitor-sarp-notifications-hidden', ocultar);
}

function moverPerfilParaTitulo() {
  if (!preferenciasInterface.uiIntegrateUser) {
    return false;
  }

  if (perfilIntegrado) {
    return true;
  }

  const menuUsuario = document.querySelector('.header-top .user-menu');
  const itemPerfil = menuUsuario?.closest('li.nav-item.dropdown');
  const listaOriginal = itemPerfil?.parentElement;

  if (!itemPerfil || !listaOriginal) {
    return false;
  }

  const titulo = encontrarTituloParaPerfil();
  if (!titulo) {
    return false;
  }

  const card = titulo.closest('.card');
  const hospedeiroCriado = titulo.id === 'monitor-sarp-perfil-fallback';

  const marcador = document.createComment('posição original do menu de perfil');
  listaOriginal.insertBefore(marcador, itemPerfil);

  const container = document.createElement('div');
  container.className = 'monitor-sarp-profile-in-title';
  container.setAttribute('aria-label', 'Menu do usuário');
  titulo.appendChild(container);
  titulo.classList.add('monitor-sarp-title-with-profile');
  card?.classList.add('monitor-sarp-card-with-profile');
  itemPerfil.classList.add('monitor-sarp-profile-item');
  container.appendChild(itemPerfil);

  perfilIntegrado = {
    itemPerfil,
    listaOriginal,
    marcador,
    container,
    titulo,
    card,
    hospedeiroCriado
  };
  observadorPerfil?.disconnect();
  observadorPerfil = null;
  return true;
}

function encontrarTituloParaPerfil() {
  const fallbackExistente = document.getElementById('monitor-sarp-perfil-fallback');
  if (fallbackExistente) {
    return fallbackExistente;
  }

  const tituloExistente = document.querySelector(
    '#main-content .card > .bg-primary, ' +
    '#main-content .page-heading > h1, ' +
    '#main-content .page-heading > h2, ' +
    '#main-content .page-heading > h3, ' +
    '#main-content .page-heading > h4, ' +
    '#main-content .page-heading > h5, ' +
    '#main-content .page-heading > h6, ' +
    '#main-content .page-title'
  );
  if (tituloExistente) {
    return tituloExistente;
  }

  const conteudo = document.querySelector('#main-content') || document.querySelector('#main');
  if (!conteudo) {
    return null;
  }

  const fallback = document.createElement('div');
  fallback.id = 'monitor-sarp-perfil-fallback';
  conteudo.insertBefore(fallback, conteudo.firstChild);
  return fallback;
}

function restaurarPerfilNaBarraOriginal() {
  if (!perfilIntegrado) {
    return;
  }

  const {
    itemPerfil,
    listaOriginal,
    marcador,
    container,
    titulo,
    card,
    hospedeiroCriado
  } = perfilIntegrado;
  if (marcador.parentNode) {
    marcador.parentNode.insertBefore(itemPerfil, marcador);
    marcador.remove();
  } else {
    listaOriginal.appendChild(itemPerfil);
  }

  itemPerfil.classList.remove('monitor-sarp-profile-item');
  container.remove();
  titulo.classList.remove('monitor-sarp-title-with-profile');
  card?.classList.remove('monitor-sarp-card-with-profile');
  if (hospedeiroCriado) {
    titulo.remove();
  }
  perfilIntegrado = null;
}

function observarTituloParaPerfil() {
  if (observadorPerfil || !document.body) {
    return;
  }

  observadorPerfil = new MutationObserver(() => {
    if (moverPerfilParaTitulo()) {
      document.documentElement.dataset.monitorIntegrateUser = 'true';
      atualizarVisibilidadeNotificacoes(true);
      observadorPerfil?.disconnect();
      observadorPerfil = null;
    }
  });
  observadorPerfil.observe(document.body, { childList: true, subtree: true });
}

chrome.storage.sync.get(
  ['uiShowTopMenu', 'uiShowSidebar', 'uiIntegrateUser'],
  (data) => {
    if (chrome.runtime.lastError) {
      console.warn(
        '[Monitor SARP] Não foi possível carregar as preferências de interface:',
        chrome.runtime.lastError.message
      );
      return;
    }

    Object.keys(preferenciasInterface).forEach((key) => {
      if (typeof data[key] === 'boolean') {
        preferenciasInterface[key] = data[key];
      }
    });
    aplicarPreferenciasInterface();
  }
);

function escapeHtml(valor) {
  return String(valor ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

// O HUD só é criado quando a preferência persistida indica que o monitor está ativo.
chrome.storage.sync.get(['isActive'], (data) => {
  const isActive = data.isActive === true;
  if (isActive) {
    injectMonitorHUD();
  }
});

async function inicializarPaginaChamados() {
  if (!isPaginaChamados()) {
    return;
  }

  log('[Monitor SARP] Página /ti/chamados carregada.');

  const data = await chrome.storage.sync.get(['isActive']);
  if (data.isActive !== true) {
    return;
  }

  personalizarPaginaChamadosComRetry();
  await atualizarContadoresPagina();
  carregarUltimosChamados();
}

// A página do SARP pode construir a tabela depois do evento load; a inicialização aguarda esse ponto.
if (isPaginaChamados()) {
  if (document.readyState === 'complete') {
    inicializarPaginaChamados();
  } else {
    window.addEventListener('load', inicializarPaginaChamados, { once: true });
  }
}

// Solicita ao service worker o último lote salvo para preencher o painel da página.
function carregarUltimosChamados() {
  log('[Monitor SARP] Solicitando últimas notificações ao Background...');

  chrome.runtime.sendMessage({ action: 'OBTER_ULTIMOS_CHAMADOS' }, (resposta) => {
    if (chrome.runtime.lastError || !resposta) {
      if (chrome.runtime.lastError) {
        console.warn(
          '[Monitor SARP] Erro ao consultar últimas notificações:',
          chrome.runtime.lastError.message
        );
      }
      atualizarUltimosChamados([], null);
      return;
    }

    log('[Monitor SARP] Últimas notificações recebidas:', resposta);

    const chamados = Array.isArray(resposta.ultimosChamados) ? resposta.ultimosChamados : [];
    const atualizadoEm = resposta.atualizadoEm || null;
    atualizarUltimosChamados(chamados, atualizadoEm);
  });
}

// Recebe comandos do background e atualizações de estado destinadas à aba do SARP.
chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
  log('[Monitor SARP] Mensagem recebida:', request.action);

  if (request.action === 'TOGGLE_HUD') {
    if (request.isActive) {
      injectMonitorHUD();
    } else {
      removeMonitorHUD();
      fecharAvisoOffline(false);
    }
    sendResponse({ success: true });
    return false;
  }

  if (request.action === 'ATT_PAG' && isPaginaChamados()) {
    log('[Monitor SARP] Atualizando página...');
    sendResponse({ success: true });
    location.reload();
    return false;
  }

  if (request.action === 'ATUALIZAR_HUD_CHAMADOS') {
    log('[Monitor SARP] Background avisou que existem novos chamados.');
    if (Array.isArray(request.chamados)) {
      atualizarUltimosChamados(request.chamados, request.atualizadoEm || null);
    } else {
      carregarUltimosChamados();
    }
    sendResponse({ success: true });
    return false;
  }

  if (request.action === 'MONITOR_OFFLINE') {
    mostrarAvisoOffline();
    sendResponse({ success: true });
    return false;
  }

  if (request.action === 'MONITOR_ONLINE') {
    fecharAvisoOffline(false);
    sendResponse({ success: true });
    return false;
  }

  if (request.action === 'EXIBIR_MODAL_TESTE_NTFY') {
    mostrarModalTesteNtfy(request.payload || {});
    sendResponse({ success: true });
    return false;
  }

  return false;
});

// INJETA HUD PEQUENO "MONITOR SARP ATIVO"
function injectMonitorHUD() {
  monitorHUDAtivo = true;
  document.documentElement.dataset.monitorActive = 'true';
  atualizarEtiquetaMonitorAtivo();

  if (!isPaginaChamados()) {
    return;
  }

  if (document.getElementById('monitor-sarp-hud') || observadorHUD || !document.body) {
    return;
  }

  const hud = document.createElement('span');
  hud.id = 'monitor-sarp-hud';
  hud.setAttribute('role', 'status');
  hud.setAttribute('aria-label', 'Monitor SARP ativo');
  hud.title = 'Monitor SARP ativo';
  hud.innerHTML = `
    <svg viewBox="0 0 42 20" aria-hidden="true" focusable="false">
      <path d="M1 10h9l3-1 3-6 4 14 4-10 3 3h14"></path>
    </svg>
  `;

  const alvoInicial = encontrarLocalHUD();
  if (alvoInicial) {
    posicionarMonitorHUD(hud, alvoInicial);
    return;
  }

  observadorHUD = new MutationObserver(() => {
    const alvo = encontrarLocalHUD();
    if (alvo) {
      posicionarMonitorHUD(hud, alvo);
      observadorHUD?.disconnect();
      observadorHUD = null;
    }
  });
  observadorHUD.observe(document.body, { childList: true, subtree: true });
}

function encontrarLocalHUD() {
  const titulo = document.querySelector('#main-content .card > .bg-primary');
  return titulo ? { elemento: titulo, titulo: true } : null;
}

function posicionarMonitorHUD(hud, alvo) {
  if (alvo.titulo) {
    const heading = alvo.elemento.matches('h1, h2, h3, h4, h5, h6')
      ? alvo.elemento
      : alvo.elemento.querySelector('h1, h2, h3, h4, h5, h6');
    if (heading) {
      const tituloTexto = heading.querySelector('strong');
      if (tituloTexto) {
        tituloTexto.insertAdjacentElement('afterend', hud);
      } else {
        heading.appendChild(hud);
      }
      return;
    }
  }
  alvo.elemento.appendChild(hud);
}

// REMOVE HUD
function removeMonitorHUD() {
  monitorHUDAtivo = false;
  document.documentElement.dataset.monitorActive = 'false';
  atualizarEtiquetaMonitorAtivo();
  observadorHUD?.disconnect();
  observadorHUD = null;
  document.getElementById('monitor-sarp-hud')?.remove();
}

function atualizarEtiquetaMonitorAtivo() {
  const etiqueta = document.getElementById('monitor-sarp-status-label');
  if (etiqueta) {
    etiqueta.hidden = !monitorHUDAtivo;
  }
}

// PERSONALIZAÇÃO DA PÁGINA DE CHAMADOS (com retry caso DataTables monte após o load)
function personalizarPaginaChamadosComRetry(tentativasRestantes = 15) {
  if (personalizarPaginaChamados()) {
    return;
  }

  if (tentativasRestantes <= 0) {
    log('[Monitor SARP] DataTables não encontrado após tentativas.');
    return;
  }

  setTimeout(() => {
    personalizarPaginaChamadosComRetry(tentativasRestantes - 1);
  }, 300);
}

// Reorganiza os controles existentes do DataTables sem recriar a tabela do site.
function personalizarPaginaChamados() {
  if (!isPaginaChamados()) {
    return false;
  }

  log('[Monitor SARP] Personalizando página de chamados...');

  const cardsOriginais = document.querySelector('.card-body > .row.g-4.mb-4');
  if (cardsOriginais) {
    cardsOriginais.style.display = 'none';
  }

  const seletorQuantidade = document.querySelector('#DataTables_Table_0_length');
  const informacoesTabela = document.querySelector('#DataTables_Table_0_info');
  const wrapper = document.querySelector('#DataTables_Table_0_wrapper');

  if (!seletorQuantidade || !informacoesTabela || !wrapper) {
    log('[Monitor SARP] Elementos do DataTables ainda não encontrados.');
    return false;
  }

  aplicarEstiloFiltroTabela();

  let barraInferior = document.getElementById('monitor-sarp-barra-tabela');
  if (!barraInferior) {
    barraInferior = document.createElement('div');
    barraInferior.id = 'monitor-sarp-barra-tabela';
    wrapper.appendChild(barraInferior);
  }

  if (!barraInferior.contains(seletorQuantidade)) {
    barraInferior.appendChild(seletorQuantidade);
  }

  if (!barraInferior.contains(informacoesTabela)) {
    barraInferior.appendChild(informacoesTabela);
  }

  const paginacao = document.querySelector('#DataTables_Table_0_paginate');
  if (paginacao && !barraInferior.contains(paginacao)) {
    barraInferior.appendChild(paginacao);
  }

  log('[Monitor SARP] Interface da página personalizada.');
  return true;
}

// Lê os totais sincronizados pelo background e atualiza os elementos do painel.
async function atualizarContadoresPagina() {
  if (!isPaginaChamados()) {
    return;
  }

  try {
    const {
      nAbertos = 0,
      nAtendimentos = 0,
      nPendentes = 0,
      nFechados = 0
    } = await chrome.storage.sync.get([
      'nAbertos',
      'nAtendimentos',
      'nPendentes',
      'nFechados'
    ]);

    let painel = document.getElementById('monitor-sarp-painel-superior');

    if (!painel) {
      painel = document.createElement('div');
      painel.id = 'monitor-sarp-painel-superior';

      painel.innerHTML = `
        <div class="monitor-sarp-area-info">
          <div class="monitor-sarp-info-titulo">
            <i class="bi bi-activity"></i>
            <span>Últimas notificações</span>
            <span id="monitor-sarp-status-label" class="monitor-sarp-status-label" role="status" aria-label="Monitor Ativo" hidden>
              <i class="bi bi-activity" aria-hidden="true"></i>
              <strong>Monitor Ativo</strong>
            </span>
          </div>
          <div class="monitor-sarp-info-conteudo"></div>
        </div>

        <div class="monitor-sarp-contadores">
          <div class="monitor-sarp-contador">
            <div class="monitor-sarp-contador-icone aberto">
              <i class="bi bi-ticket-perforated" data-icon-original="bi-ticket-perforated" data-icon-graphite="bi-folder2-open" data-icon-aurora="bi-folder2-open" data-icon-lavender="bi-folder2-open" data-icon-obsidian="bi-inbox-fill" data-icon-emerald="bi-inbox-fill" data-icon-amber="bi-inbox-fill" data-icon-medieval="bi-shield-shaded" data-icon-futuristic="bi-radar" data-icon-winxp="bi-folder2-open" data-icon-christmas="bi-gift-fill" data-icon-nature="bi-tree-fill"></i>
            </div>
            <div class="monitor-sarp-contador-info">
              <span>Abertos</span>
              <strong id="monitor-sarp-abertos">0</strong>
            </div>
          </div>

          <div class="monitor-sarp-contador">
            <div class="monitor-sarp-contador-icone atendimento">
              <i class="bi bi-headset" data-icon-original="bi-headset" data-icon-graphite="bi-tools" data-icon-aurora="bi-tools" data-icon-lavender="bi-tools" data-icon-obsidian="bi-cpu-fill" data-icon-emerald="bi-wrench-adjustable" data-icon-amber="bi-lightning-charge-fill" data-icon-medieval="bi-fire" data-icon-futuristic="bi-cpu-fill" data-icon-winxp="bi-pc-display" data-icon-christmas="bi-snow2" data-icon-nature="bi-water"></i>
            </div>
            <div class="monitor-sarp-contador-info">
              <span>Em Atendimento</span>
              <strong id="monitor-sarp-atendimentos">0</strong>
            </div>
          </div>

          <div class="monitor-sarp-contador">
            <div class="monitor-sarp-contador-icone pendente">
              <i class="bi bi-ticket" data-icon-original="bi-ticket" data-icon-graphite="bi-hourglass-bottom" data-icon-aurora="bi-hourglass-bottom" data-icon-lavender="bi-hourglass-bottom" data-icon-obsidian="bi-clock-history" data-icon-emerald="bi-pause-circle-fill" data-icon-amber="bi-hourglass-split" data-icon-medieval="bi-hourglass-split" data-icon-futuristic="bi-lightning-charge-fill" data-icon-winxp="bi-hourglass-split" data-icon-christmas="bi-bell-fill" data-icon-nature="bi-cloud-sun-fill"></i>
            </div>
            <div class="monitor-sarp-contador-info">
              <span>Pendentes</span>
              <strong id="monitor-sarp-pendentes">0</strong>
            </div>
          </div>

          <div class="monitor-sarp-contador">
            <div class="monitor-sarp-contador-icone fechado">
              <i class="bi bi-ticket-detailed" data-icon-original="bi-ticket-detailed" data-icon-graphite="bi-check2-circle" data-icon-aurora="bi-check2-circle" data-icon-lavender="bi-check2-circle" data-icon-obsidian="bi-patch-check-fill" data-icon-emerald="bi-shield-check" data-icon-amber="bi-check-circle-fill" data-icon-medieval="bi-award-fill" data-icon-futuristic="bi-check2-all" data-icon-winxp="bi-check-square-fill" data-icon-christmas="bi-star-fill" data-icon-nature="bi-flower1"></i>
            </div>
            <div class="monitor-sarp-contador-info">
              <span>Fechados</span>
              <strong id="monitor-sarp-fechados">0</strong>
            </div>
          </div>
        </div>
      `;

      const titulo = document.querySelector('#main-content .card > .bg-primary');
      if (!titulo) {
        console.warn('[Monitor SARP] Título do painel não encontrado.');
        return;
      }
      titulo.insertAdjacentElement('afterend', painel);
    }

    aplicarIconesContadores(skinPagina);
    atualizarEtiquetaMonitorAtivo();

    const mapaValores = {
      'monitor-sarp-abertos': nAbertos,
      'monitor-sarp-atendimentos': nAtendimentos,
      'monitor-sarp-pendentes': nPendentes,
      'monitor-sarp-fechados': nFechados
    };

    for (const [id, valor] of Object.entries(mapaValores)) {
      const elemento = document.getElementById(id);
      if (elemento) {
        elemento.textContent = valor;
      }
    }

    log('[Monitor SARP] Contadores atualizados:', {
      nAbertos,
      nAtendimentos,
      nPendentes,
      nFechados
    });
  } catch (erro) {
    console.warn('[Monitor SARP] Erro ao atualizar os contadores:', erro);
  }
}

// Renderiza o resumo recebido do background; os campos externos são escapados antes de usar innerHTML.
function atualizarUltimosChamados(chamados = [], atualizadoEm = null) {
  const area = document.querySelector('.monitor-sarp-info-conteudo');
  if (!area) {
    log('[Monitor SARP] Área de últimas notificações ainda não existe.');
    return;
  }

  if (!Array.isArray(chamados) || chamados.length === 0) {
    area.innerHTML = `
      <div class="monitor-sarp-sem-chamados">
        Nenhuma notificação enviada recentemente. Configure o ntfy, faça um teste e receba notificações
      </div>
    `;
    return;
  }

  const dataExibicao = escapeHtml(atualizadoEm || '-');

  area.innerHTML = `
    <div class="monitor-sarp-ultima-atualizacao">
      Última atualização:
      <strong>${dataExibicao}</strong>
    </div>

    <div class="monitor-sarp-lista-chamados">
      ${chamados
        .map(
          (chamado) => `
          <div class="monitor-sarp-chamado">
            <div class="monitor-sarp-chamado-principal">
              <strong>${escapeHtml(chamado.numero || '-')}</strong>
              <span>${escapeHtml(chamado.nome || 'Não informado')}</span>
            </div>

            <div class="monitor-sarp-chamado-detalhes">
              <span>${escapeHtml(chamado.servico || '-')}</span>
              <span>${escapeHtml(chamado.prioridade || '-')}</span>
              <span>${escapeHtml(chamado.tipo || '-')}</span>
            </div>
          </div>
        `
        )
        .join('')}
    </div>
  `;
}

// Mantém tema e contadores em sincronia com mudanças feitas em outras telas da extensão.
chrome.storage.onChanged.addListener((changes, areaName) => {
  if (areaName !== 'sync') {
    return;
  }

  if (changes.extensionTheme) {
    aplicarTemaNosModais(changes.extensionTheme.newValue);
  }

  if (changes.tableFilterStyle) {
    aplicarEstiloFiltroTabela(changes.tableFilterStyle.newValue);
  }

  if (changes.pageSkin) {
    aplicarSkinPagina(changes.pageSkin.newValue);
  }

  let preferenciasAlteradas = false;
  for (const chave of Object.keys(preferenciasInterface)) {
    if (changes[chave] && typeof changes[chave].newValue === 'boolean') {
      preferenciasInterface[chave] = changes[chave].newValue;
      preferenciasAlteradas = true;
    }
  }
  if (preferenciasAlteradas) {
    aplicarPreferenciasInterface();
  }

  if (!isPaginaChamados()) {
    return;
  }

  const contadorAlterado =
    changes.nAbertos || changes.nAtendimentos || changes.nPendentes || changes.nFechados;

  if (contadorAlterado) {
    atualizarContadoresPagina();
  }
});

// =====================================================
// AVISO DE OFFLINE (consulta falhou) — SEM RELOAD
// =====================================================
function mostrarAvisoOffline() {
  if (document.getElementById(OFFLINE_ID) || !document.body) {
    return;
  }

  const overlay = document.createElement('div');
  overlay.id = OFFLINE_ID;
  overlay.setAttribute('data-monitor-theme', temaExtensaoAtual);
  overlay.innerHTML = `
    <div class="monitor-sarp-offline-box" role="alertdialog" aria-modal="true">
      <div class="monitor-sarp-offline-icon" aria-hidden="true">
        <svg width="30" height="30" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
          <line x1="1" y1="1" x2="23" y2="23"></line>
          <path d="M16.72 11.06A10.94 10.94 0 0 1 19 12.55"></path>
          <path d="M5 12.55a10.94 10.94 0 0 1 5.17-2.39"></path>
          <path d="M10.71 5.05A16 16 0 0 1 22.58 9"></path>
          <path d="M1.42 9a15.91 15.91 0 0 1 4.7-2.88"></path>
          <path d="M8.53 16.11a6 6 0 0 1 6.95 0"></path>
          <line x1="12" y1="20" x2="12.01" y2="20"></line>
        </svg>
      </div>
      <h2>Monitor SARP — Offline</h2>
      <p>
        Não foi possível consultar o SARP.<br>
        A conexão caiu ou o servidor está indisponível.
      </p>
      <p class="monitor-sarp-offline-sub">
        O monitor tentará novamente em breve.<br>
        Você pode fechar este aviso, mas ele reaparecerá se a falha continuar.
      </p>
      <button type="button" id="monitor-sarp-offline-fechar">
        Fechar aviso
      </button>
    </div>
  `;

  document.body.appendChild(overlay);

  document.getElementById('monitor-sarp-offline-fechar')?.addEventListener('click', () => {
    fecharAvisoOffline(false);
  });
}

// Fecha o aviso e, quando solicitado, atualiza somente a listagem de chamados do SARP.
function fecharAvisoOffline(recarregar = false) {
  document.getElementById(OFFLINE_ID)?.remove();

  if (recarregar && isPaginaChamados()) {
    location.reload();
  }
}

// =====================================================
// MODAL DE AVISO DO TESTE NTFY (EFEITO VIDRO)
// =====================================================
function mostrarModalTesteNtfy({
  titulo = 'Teste ntfy',
  mensagem = '',
  tipo = 'success'
} = {}) {
  if (!document.body) {
    return;
  }

  document.getElementById(NTFY_MODAL_ID)?.remove();

  const iconeSvgMapa = {
    success:
      '<svg width="30" height="30" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"></circle><path d="m9 12 2 2 4-4"></path></svg>',
    warning:
      '<svg width="30" height="30" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"></path><line x1="12" y1="9" x2="12" y2="13"></line><line x1="12" y1="17" x2="12.01" y2="17"></line></svg>',
    error:
      '<svg width="30" height="30" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"></circle><line x1="15" y1="9" x2="9" y2="15"></line><line x1="9" y1="9" x2="15" y2="15"></line></svg>'
  };
  // O tipo seleciona apenas ícones conhecidos; título e mensagem são escapados no template.
  const tipoSeguro = iconeSvgMapa[tipo] ? tipo : 'success';

  const modal = document.createElement('div');
  modal.id = NTFY_MODAL_ID;
  modal.setAttribute('data-monitor-theme', temaExtensaoAtual);
  modal.setAttribute('data-status', tipoSeguro);
  modal.innerHTML = `
    <div class="monitor-sarp-ntfy-box" role="dialog" aria-modal="true">
      <div class="monitor-sarp-ntfy-icon ${tipoSeguro}" aria-hidden="true">
        ${iconeSvgMapa[tipoSeguro]}
      </div>
      <h2>${escapeHtml(titulo)}</h2>
      <p>${escapeHtml(mensagem)}</p>
      <button type="button" id="monitor-sarp-ntfy-ok">OK</button>
    </div>
  `;

  document.body.appendChild(modal);

  const fechar = () => {
    document.removeEventListener('keydown', onEsc);
    modal.remove();
  };

  const onEsc = (e) => {
    if (e.key === 'Escape') {
      fechar();
    }
  };

  document.addEventListener('keydown', onEsc);
  modal.addEventListener('click', (e) => {
    if (e.target === modal) {
      fechar();
    }
  });

  const btnOk = document.getElementById('monitor-sarp-ntfy-ok');
  btnOk?.addEventListener('click', fechar);
  btnOk?.focus();
}

// Copia a estrutura da navegação existente do SARP para criar um menu compacto na página.
(function () {
  'use strict';

  const MENU_ID = 'monitor-sarp-menu-superior';
  let fechamentoRegistrado = false;
  let rafPendente = false;

  function iniciarMenuSarp() {
    if (document.getElementById(MENU_ID)) {
      return true;
    }

    const sidebar = document.querySelector('#sidebar');
    if (!sidebar) {
      return false;
    }

    const ancora = encontrarCabecalhoPagina();
    if (!ancora) {
      return false;
    }

    const menus = lerSidebar(sidebar);
    if (!menus.length) {
      return false;
    }

    const menu = criarMenu(menus);
    const faixaUnidade = criarFaixaUnidade(sidebar);
    if (faixaUnidade) {
      ancora.parentNode.insertBefore(faixaUnidade, ancora);
    }
    ancora.parentNode.insertBefore(menu, ancora);
    observarInformacoesUnidade(sidebar, menu);

    configurarFechamentoMenus();
    configurarTema(faixaUnidade || menu);
    sincronizarEnfeitesNatalDOM();

    log(
      '[Monitor SARP] Menu superior criado acima de:',
      ancora.querySelector('strong')?.textContent.trim()
    );

    return true;
  }

  function criarFaixaUnidade(sidebar) {
    const informacoes = Array.from(sidebar.querySelectorAll('.sidebar-header .logo p'))
      .map((paragrafo) => paragrafo.textContent.trim().toLocaleUpperCase('pt-BR'))
      .filter(Boolean);

    const logoOriginal = sidebar.querySelector('.sidebar-header .logo img');
    const faixa = document.createElement('div');
    faixa.id = 'monitor-sarp-unidade';
    faixa.setAttribute('aria-label', 'Unidade, coordenação e setor');
    const grupoInfo = document.createElement('div');
    grupoInfo.className = 'monitor-sarp-unidade-info';

    if (logoOriginal) {
      const logo = document.createElement('img');
      logo.src = logoOriginal.src;
      logo.alt = 'SARP';
      grupoInfo.appendChild(logo);
    }

    informacoes.forEach((texto) => {
      const item = document.createElement('span');
      item.textContent = texto;
      grupoInfo.appendChild(item);
    });
    faixa.appendChild(grupoInfo);

    const controleTema = document.createElement('div');
    controleTema.className = 'monitor-sarp-theme-control';
    const rotuloTema = document.createElement('span');
    rotuloTema.textContent = 'Tema';
    controleTema.appendChild(rotuloTema);

    const botaoTema = document.createElement('button');
    botaoTema.type = 'button';
    botaoTema.className = 'monitor-sarp-theme-toggle';
    botaoTema.title = 'Alternar tema';
    botaoTema.setAttribute('aria-label', 'Alternar tema claro e escuro');
    botaoTema.innerHTML = '<i class="bi bi-moon-stars-fill" aria-hidden="true"></i>';
    controleTema.appendChild(botaoTema);
    faixa.appendChild(controleTema);

    return faixa;
  }

  function observarInformacoesUnidade(sidebar, menu) {
    const cabecalho = sidebar.querySelector('.sidebar-header');
    if (!cabecalho) {
      return;
    }

    const observer = new MutationObserver(() => {
      const faixaAtual = document.getElementById('monitor-sarp-unidade');
      const novaFaixa = criarFaixaUnidade(sidebar);
      const controleTema = faixaAtual?.querySelector('.monitor-sarp-theme-control');
      if (controleTema) {
        novaFaixa.appendChild(controleTema);
      }

      if (!novaFaixa) {
        faixaAtual?.remove();
      } else if (!faixaAtual) {
        menu.parentNode.insertBefore(novaFaixa, menu);
      } else if (!faixaAtual.isEqualNode(novaFaixa)) {
        faixaAtual.replaceWith(novaFaixa);
      }
    });

    observer.observe(cabecalho, {
      attributes: true,
      attributeFilter: ['src'],
      characterData: true,
      childList: true,
      subtree: true
    });
  }

  function encontrarCabecalhoPagina() {
    const cabecalhos = document.querySelectorAll('div.p-3.text-white.bg-primary');

    for (const cabecalho of cabecalhos) {
      if (cabecalho.closest('#sidebar')) {
        continue;
      }

      if (cabecalho.querySelector('h5 strong')) {
        return cabecalho;
      }
    }

    return document.querySelector(
      '#main-content .page-heading, ' +
      '#main-content .page-title, ' +
      '#main-content, ' +
      '#main'
    );
  }

  function lerSidebar(sidebar) {
    const menus = [];

    sidebar.querySelectorAll('.sidebar-menu > .menu').forEach((menu) => {
      menu.querySelectorAll(':scope > .sidebar-item').forEach((item) => {
        const principal = item.querySelector(':scope > .sidebar-link');
        if (!principal) {
          return;
        }

        const span = principal.querySelector('span');
        const icone = principal.querySelector('i');
        const texto = span ? span.textContent.trim() : principal.textContent.trim();
        const submenu = item.querySelector(':scope > .submenu');

        if (!submenu) {
          const href = principal.getAttribute('href');
          if (href && href !== '#') {
            menus.push({
              tipo: 'link',
              texto,
              href,
              icone: icone ? icone.className : ''
            });
          }
          return;
        }

        const filhos = [];
        submenu.querySelectorAll(':scope > .submenu-item').forEach((subItem) => {
          const subLink = subItem.querySelector(':scope > .submenu-link');
          if (!subLink) {
            return;
          }

          const href = subLink.getAttribute('href');
          if (!href || href === '#') {
            return;
          }

          const subSpan = subLink.querySelector('span');
          const subIcon = subLink.querySelector('i');

          filhos.push({
            texto: subSpan ? subSpan.textContent.trim() : subLink.textContent.trim(),
            href,
            icone: subIcon ? subIcon.className : ''
          });
        });

        if (filhos.length) {
          menus.push({
            tipo: 'grupo',
            texto,
            icone: icone ? icone.className : '',
            filhos
          });
        }
      });
    });

    return menus;
  }

  // Constrói os elementos a partir da estrutura lida da barra lateral.
  function criarMenu(menus) {
    const nav = document.createElement('nav');
    nav.id = MENU_ID;
    nav.className = 'monitor-sarp-menu-superior';
    nav.setAttribute('aria-label', 'Menu Monitor SARP');

    const inner = document.createElement('div');
    inner.className = 'monitor-sarp-menu-inner';
    nav.appendChild(inner);

    menus.forEach((item) => {
      if (item.tipo === 'link') {
        criarLinkPrincipal(inner, item);
      } else if (item.tipo === 'grupo') {
        criarGrupo(inner, item);
      }
    });

    return nav;
  }

  function criarLinkPrincipal(container, item) {
    const wrapper = document.createElement('div');
    wrapper.className = 'monitor-sarp-menu-item';

    const link = document.createElement('a');
    link.className = 'monitor-sarp-menu-button';
    link.href = item.href;

    const icon = document.createElement('i');
    icon.className = item.icone;
    const label = document.createElement('span');
    label.textContent = item.texto;

    link.append(icon, label);
    wrapper.appendChild(link);
    container.appendChild(wrapper);
  }

  function criarGrupo(container, item) {
    const wrapper = document.createElement('div');
    wrapper.className = 'monitor-sarp-menu-item monitor-sarp-menu-grupo';

    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'monitor-sarp-menu-button';

    const icon = document.createElement('i');
    icon.className = item.icone;
    const label = document.createElement('span');
    label.textContent = item.texto;
    const arrow = document.createElement('i');
    arrow.className = 'bi bi-chevron-down monitor-sarp-seta';
    button.append(icon, label, arrow);

    const submenu = document.createElement('div');
    submenu.className = 'monitor-sarp-submenu';

    item.filhos.forEach((filho) => {
      const link = document.createElement('a');
      link.className = 'monitor-sarp-submenu-link';
      link.href = filho.href;

      const subIcon = document.createElement('i');
      subIcon.className = filho.icone;
      const subLabel = document.createElement('span');
      subLabel.textContent = filho.texto;

      link.append(subIcon, subLabel);
      submenu.appendChild(link);
    });

    wrapper.append(button, submenu);
    container.appendChild(wrapper);

    button.addEventListener('click', (event) => {
      event.preventDefault();
      event.stopPropagation();

      const estavaAberto = wrapper.classList.contains('aberto');

      container.querySelectorAll('.monitor-sarp-menu-grupo.aberto').forEach((outro) => {
        outro.classList.remove('aberto');
        outro.querySelector(':scope > .monitor-sarp-menu-button')?.classList.remove('ativo');
      });

      if (!estavaAberto) {
        wrapper.classList.add('aberto');
        button.classList.add('ativo');
      }
    });
  }

  function fecharMenusAbertos(menu) {
    menu.querySelectorAll('.monitor-sarp-menu-grupo.aberto').forEach((item) => {
      item.classList.remove('aberto');
      item.querySelector(':scope > .monitor-sarp-menu-button')?.classList.remove('ativo');
    });
  }

  function configurarFechamentoMenus() {
    if (fechamentoRegistrado) {
      return;
    }
    fechamentoRegistrado = true;

    document.addEventListener('click', (event) => {
      const menu = document.getElementById(MENU_ID);
      if (menu && !menu.contains(event.target)) {
        fecharMenusAbertos(menu);
      }
    });
  }

  function configurarTema(container) {
    const botao = container.querySelector('.monitor-sarp-theme-toggle');
    if (!botao) {
      console.warn('[Monitor SARP] Botão de tema não encontrado.');
      return;
    }

    atualizarIconeTema(botao);

    botao.addEventListener('click', (event) => {
      event.preventDefault();
      event.stopPropagation();

      const original = document.querySelector('#toggle-dark');
      if (original) {
        original.click();
        return;
      }

      const html = document.documentElement;
      const atual = html.getAttribute('data-bs-theme');
      const novo = atual === 'dark' ? 'light' : 'dark';
      html.setAttribute('data-bs-theme', novo);
      atualizarIconeTema(botao);
    });

    const observadorTema = new MutationObserver(() => atualizarIconeTema(botao));
    observadorTema.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['data-bs-theme']
    });
  }

  function atualizarIconeTema(botao) {
    const tema = document.documentElement.getAttribute('data-bs-theme');
    const icone = botao.querySelector('i');
    if (!icone) {
      return;
    }

    if (tema === 'dark') {
      botao.classList.add('dark');
      icone.className = 'bi bi-sun-fill';
      botao.title = 'Mudar para tema claro';
      botao.setAttribute('aria-label', 'Mudar para tema claro');
    } else {
      botao.classList.remove('dark');
      icone.className = 'bi bi-moon-stars-fill';
      botao.title = 'Mudar para tema escuro';
      botao.setAttribute('aria-label', 'Mudar para tema escuro');
    }
  }

  function observarPagina() {
    if (!document.body) {
      return;
    }

    const observer = new MutationObserver(() => {
      if (rafPendente || document.getElementById(MENU_ID)) {
        return;
      }

      // Agrupa mutações do DOM no próximo frame para evitar várias tentativas no mesmo ciclo.
      rafPendente = true;
      requestAnimationFrame(() => {
        rafPendente = false;
        if (!document.getElementById(MENU_ID)) {
          iniciarMenuSarp();
        }
      });
    });

    observer.observe(document.body, {
      childList: true,
      subtree: true
    });
  }

  function iniciar() {
    if (iniciarMenuSarp()) {
      observarPagina();
      return;
    }

    let tentativas = 0;
    // O SARP monta a navegação de forma dinâmica; encerra as tentativas após um limite curto.
    const timer = setInterval(() => {
      tentativas++;
      if (iniciarMenuSarp() || tentativas >= 30) {
        clearInterval(timer);
        if (document.getElementById(MENU_ID)) {
          observarPagina();
        }
      }
    }, 500);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', iniciar, { once: true });
  } else {
    iniciar();
  }
})();
