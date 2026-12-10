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

function isPaginaChamados() {
  const path = window.location.pathname.replace(/\/+$/, '') || '/';
  return path === '/ti/chamados';
}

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
  if (document.getElementById('monitor-sarp-hud') || !document.body) {
    return;
  }

  const hud = document.createElement('div');
  hud.id = 'monitor-sarp-hud';
  hud.innerHTML = `
    <div class="monitor-hud-content">
      <span class="monitor-pulse"></span>
      <span class="monitor-text">
        <b>Monitor SARP Ativo</b>
      </span>
    </div>
  `;

  document.body.appendChild(hud);
}

// REMOVE HUD
function removeMonitorHUD() {
  document.getElementById('monitor-sarp-hud')?.remove();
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
          </div>
          <div class="monitor-sarp-info-conteudo"></div>
        </div>

        <div class="monitor-sarp-contadores">
          <div class="monitor-sarp-contador">
            <div class="monitor-sarp-contador-icone aberto">
              <i class="bi bi-ticket-perforated"></i>
            </div>
            <div class="monitor-sarp-contador-info">
              <span>Abertos</span>
              <strong id="monitor-sarp-abertos">0</strong>
            </div>
          </div>

          <div class="monitor-sarp-contador">
            <div class="monitor-sarp-contador-icone atendimento">
              <i class="bi bi-headset"></i>
            </div>
            <div class="monitor-sarp-contador-info">
              <span>Em Atendimento</span>
              <strong id="monitor-sarp-atendimentos">0</strong>
            </div>
          </div>

          <div class="monitor-sarp-contador">
            <div class="monitor-sarp-contador-icone pendente">
              <i class="bi bi-ticket"></i>
            </div>
            <div class="monitor-sarp-contador-info">
              <span>Pendentes</span>
              <strong id="monitor-sarp-pendentes">0</strong>
            </div>
          </div>

          <div class="monitor-sarp-contador">
            <div class="monitor-sarp-contador-icone fechado">
              <i class="bi bi-ticket-detailed"></i>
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
    ancora.parentNode.insertBefore(menu, ancora);

    configurarFechamentoMenus();
    configurarTema(menu);

    log(
      '[Monitor SARP] Menu superior criado acima de:',
      ancora.querySelector('strong')?.textContent.trim()
    );

    return true;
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

    return null;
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

    const espaco = document.createElement('div');
    espaco.className = 'monitor-sarp-menu-espaco';
    inner.appendChild(espaco);

    const tema = document.createElement('button');
    tema.type = 'button';
    tema.className = 'monitor-sarp-theme-toggle';
    tema.title = 'Alternar tema';
    tema.innerHTML = `
      <span class="monitor-sarp-theme-track">
        <span class="monitor-sarp-theme-thumb">
          <i class="bi bi-moon-stars-fill"></i>
        </span>
      </span>
    `;
    inner.appendChild(tema);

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

  function configurarTema(menu) {
    const botao = menu.querySelector('.monitor-sarp-theme-toggle');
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
    const thumb = botao.querySelector('.monitor-sarp-theme-thumb');
    const icone = thumb?.querySelector('i');

    if (!thumb || !icone) {
      return;
    }

    if (tema === 'dark') {
      botao.classList.add('dark');
      icone.className = 'bi bi-sun-fill';
      botao.title = 'Mudar para tema claro';
    } else {
      botao.classList.remove('dark');
      icone.className = 'bi bi-moon-stars-fill';
      botao.title = 'Mudar para tema escuro';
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
