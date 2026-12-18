// Monitor SARP - Popup Controller
document.addEventListener('DOMContentLoaded', () => {
  const toggleMonitoring = document.getElementById('toggleMonitoring');
  const statusText = document.getElementById('statusText');
  const statusDot = document.getElementById('statusDot');
  const helpNoticeLink = document.getElementById('helpNoticeLink');
  const optionsNoticeLink = document.getElementById('optionsNoticeLink');
  const testarntfy = document.getElementById('testarntfy');
  const testarntfyLabel = document.getElementById('testarntfyLabel');
  const btnOptions = document.getElementById('btnOptions');
  const btnHelp = document.getElementById('btnHelp');
  const btnTheme = document.getElementById('btnTheme');
  const iconSun = document.getElementById('iconSun');
  const iconMoon = document.getElementById('iconMoon');
  const interfaceToggles = [
    { element: document.getElementById('toggleTopMenu'), key: 'uiShowTopMenu', defaultValue: true },
    { element: document.getElementById('toggleSidebar'), key: 'uiShowSidebar', defaultValue: true },
    {
      element: document.getElementById('toggleIntegratedProfile'),
      key: 'uiIntegrateUser',
      defaultValue: false
    }
  ];

  const popupModal = document.getElementById('popupModal');
  const popupModalIcon = document.getElementById('popupModalIcon');
  const popupModalTitle = document.getElementById('popupModalTitle');
  const popupModalMessage = document.getElementById('popupModalMessage');
  const popupModalOk = document.getElementById('popupModalOk');

  let testeEmAndamento = false;
  let temaAtual = 'dark';

  function aplicarTema(tema) {
    temaAtual = tema === 'light' ? 'light' : 'dark';
    document.documentElement.setAttribute('data-monitor-theme', temaAtual);

    if (temaAtual === 'light') {
      iconSun.style.display = 'none';
      iconMoon.style.display = 'block';
      btnTheme.title = 'Mudar para tema escuro';
    } else {
      iconSun.style.display = 'block';
      iconMoon.style.display = 'none';
      btnTheme.title = 'Mudar para tema claro';
    }
  }

  function updateStatusUI(isActive) {
    if (isActive) {
      statusText.textContent = 'Ativo e Escaneando';
      statusText.classList.remove('paused');
      statusDot.classList.remove('paused');
    } else {
      statusText.textContent = 'Monitor Parado';
      statusText.classList.add('paused');
      statusDot.classList.add('paused');
    }
  }

  // Carrega as preferências persistidas para que o popup reflita o estado atual ao abrir.
  chrome.storage.sync.get([
    'isActive',
    'extensionTheme',
    ...interfaceToggles.map(({ key }) => key)
  ], (data) => {
    const isActive = data.isActive === true;
    toggleMonitoring.checked = isActive;
    updateStatusUI(isActive);
    aplicarTema(data.extensionTheme);
    interfaceToggles.forEach(({ element, key, defaultValue }) => {
      element.checked = typeof data[key] === 'boolean' ? data[key] : defaultValue;
    });
  });

  // Mantém popup sincronizado caso estado ou tema mude externamente
  chrome.storage.onChanged.addListener((changes, areaName) => {
    if (areaName !== 'sync') return;

    if (changes.isActive) {
      const isActive = changes.isActive.newValue === true;
      toggleMonitoring.checked = isActive;
      updateStatusUI(isActive);
    }

    if (changes.extensionTheme) {
      aplicarTema(changes.extensionTheme.newValue);
    }

    interfaceToggles.forEach(({ element, key, defaultValue }) => {
      if (changes[key]) {
        element.checked = typeof changes[key].newValue === 'boolean'
          ? changes[key].newValue
          : defaultValue;
      }
    });
  });

  interfaceToggles.forEach(({ element, key }) => {
    element.addEventListener('change', () => {
      const valorAnterior = !element.checked;
      element.disabled = true;
      chrome.storage.sync.set({ [key]: element.checked }, () => {
        element.disabled = false;
        if (chrome.runtime.lastError) {
          console.error(
            `[Monitor SARP] Não foi possível salvar a preferência ${key}:`,
            chrome.runtime.lastError.message
          );
          element.checked = valorAnterior;
        }
      });
    });
  });

  // Alternar tema da extensão (não altera tema do site SARP)
  btnTheme.addEventListener('click', () => {
    const novoTema = temaAtual === 'dark' ? 'light' : 'dark';
    aplicarTema(novoTema);
    chrome.storage.sync.set({ extensionTheme: novoTema });
  });

  // Alternar monitoramento (background é a fonte única de verdade)
  toggleMonitoring.addEventListener('change', (e) => {
    const isActive = e.target.checked;
    toggleMonitoring.disabled = true;
    updateStatusUI(isActive);

    chrome.runtime.sendMessage(
      {
        action: 'TOGGLE_MONITORING',
        payload: { isActive }
      },
      (resposta) => {
        toggleMonitoring.disabled = false;
        if (chrome.runtime.lastError || !resposta?.success) {
          const revertido = !isActive;
          toggleMonitoring.checked = revertido;
          updateStatusUI(revertido);
        }
      }
    );
  });

  function abrirOpcoes() {
    if (chrome.runtime.openOptionsPage) {
      chrome.runtime.openOptionsPage();
    } else {
      window.open(chrome.runtime.getURL('options/options.html'));
    }
  }

  function abrirAjuda() {
    chrome.tabs.create({
      url: chrome.runtime.getURL('help/help.html')
    });
  }

  btnOptions.addEventListener('click', abrirOpcoes);
  optionsNoticeLink.addEventListener('click', abrirOpcoes);
  btnHelp.addEventListener('click', abrirAjuda);
  helpNoticeLink.addEventListener('click', abrirAjuda);
  testarntfy.addEventListener('click', testeNtfy);

  popupModalOk.addEventListener('click', () => {
    popupModal.hidden = true;
  });

  popupModal.addEventListener('click', (e) => {
    if (e.target === popupModal) {
      popupModal.hidden = true;
    }
  });

  function mostrarModalPopup({ titulo, mensagem, tipo }) {
    const iconesSvg = {
      success:
        '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"></circle><path d="m9 12 2 2 4-4"></path></svg>',
      warning:
        '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"></path><line x1="12" y1="9" x2="12" y2="13"></line><line x1="12" y1="17" x2="12.01" y2="17"></line></svg>',
      error:
        '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"></circle><line x1="15" y1="9" x2="9" y2="15"></line><line x1="9" y1="9" x2="15" y2="15"></line></svg>'
    };
    // Limita a classe e o SVG a tipos predefinidos; o texto usa textContent.
    const tipoSeguro = iconesSvg[tipo] ? tipo : 'success';
    popupModalIcon.className = `popup-modal-icon ${tipoSeguro}`;
    popupModalIcon.innerHTML = iconesSvg[tipoSeguro];
    popupModalTitle.textContent = titulo;
    popupModalMessage.textContent = mensagem;
    popupModal.hidden = false;
    popupModalOk.focus();
  }

  async function exibirAvisoTesteNtfy({ titulo, mensagem, tipo }) {
    // Prefere mostrar o resultado dentro do SARP e usa o popup se não houver content script disponível.
    try {
      const abasSarp = await chrome.tabs.query({ url: 'https://sarp.saude.rn.gov.br/*' });
      let exibidoNoSarp = false;

      for (const aba of abasSarp) {
        if (!aba.id) continue;
        try {
          await chrome.tabs.sendMessage(aba.id, {
            action: 'EXIBIR_MODAL_TESTE_NTFY',
            payload: { titulo, mensagem, tipo }
          });
          exibidoNoSarp = true;
        } catch {
          // Aba pode ainda estar carregando ou sem content script ativo
        }
      }

      if (!exibidoNoSarp) {
        mostrarModalPopup({ titulo, mensagem, tipo });
      }
    } catch {
      mostrarModalPopup({ titulo, mensagem, tipo });
    }
  }

  function isUrlHttpValida(urlString) {
    try {
      const parsed = new URL(urlString);
      return parsed.protocol === 'http:' || parsed.protocol === 'https:';
    } catch {
      return false;
    }
  }

  async function testeNtfy() {
    if (testeEmAndamento) {
      return;
    }

    testeEmAndamento = true;
    testarntfy.disabled = true;
    const textoOriginal = testarntfyLabel.textContent;
    testarntfyLabel.textContent = 'Enviando teste...';

    try {
      const { ntfyURL = '' } = await chrome.storage.sync.get(['ntfyURL']);
      const ntfyUrlLimpa = String(ntfyURL || '').trim();

      if (!ntfyUrlLimpa) {
        await exibirAvisoTesteNtfy({
          titulo: 'URL ntfy não configurada',
          mensagem: 'Configure a URL do ntfy antes de fazer o teste.',
          tipo: 'warning'
        });
        return;
      }

      if (!isUrlHttpValida(ntfyUrlLimpa)) {
        await exibirAvisoTesteNtfy({
          titulo: 'URL ntfy inválida',
          mensagem: 'A URL do ntfy configurada é inválida. Use http:// ou https://.',
          tipo: 'warning'
        });
        return;
      }

      // O botão envia somente uma mensagem de teste, não os dados de chamados reais.
      const mensagem = '🧪 TESTE CONCLUIDO\n\nMonitor SARP funcionando corretamente.';
      const sucesso = await enviarParaNtfy(mensagem, ntfyUrlLimpa);

      if (sucesso) {
        await exibirAvisoTesteNtfy({
          titulo: 'Teste ntfy enviado',
          mensagem: 'Teste do ntfy enviado com sucesso!',
          tipo: 'success'
        });
      } else {
        await exibirAvisoTesteNtfy({
          titulo: 'Falha no teste ntfy',
          mensagem: 'Não foi possível enviar o teste do ntfy. Verifique a URL configurada.',
          tipo: 'error'
        });
      }
    } catch (erro) {
      console.warn('[Monitor SARP] Erro durante o teste:', erro);
      await exibirAvisoTesteNtfy({
        titulo: 'Erro no teste ntfy',
        mensagem: 'Ocorreu um erro ao testar o ntfy. Verifique a URL configurada.',
        tipo: 'error'
      });
    } finally {
      testeEmAndamento = false;
      testarntfy.disabled = false;
      testarntfyLabel.textContent = textoOriginal;
    }
  }

  async function enviarParaNtfy(mensagem, ntfyUrl) {
    // Evita deixar o popup preso caso o servidor configurado não responda.
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 10000);

    try {
      const response = await fetch(ntfyUrl, {
        method: 'POST',
        headers: {
          'Title': 'Monitor SARP',
          'Priority': 'high'
        },
        body: mensagem,
        signal: controller.signal
      });

      if (!response.ok) {
        const data = await response.text().catch(() => '');
        console.error('[Monitor SARP] Erro ntfy:', response.status, data);
        return false;
      }

      return true;
    } catch (error) {
      console.warn('[Monitor SARP] Falha ao enviar para o ntfy:', error);
      return false;
    } finally {
      clearTimeout(timer);
    }
  }
});
