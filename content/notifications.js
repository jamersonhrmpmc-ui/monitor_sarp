// Avisos de novos chamados em todas as páginas HTTP/HTTPS.
(() => {
  // Evita registrar listeners e criar avisos duplicados se o script for injetado novamente.
  if (window.__monitorSarpNotificationsLoaded) {
    return;
  }
  window.__monitorSarpNotificationsLoaded = true;

  const isSarpPage = window.location.origin === 'https://sarp.saude.rn.gov.br';
  let chamadosNaoLidos = 0;
  let tituloOriginal = document.title;
  let temaAtual = 'dark';
  let skinAtual = 'original';
  const batchesProcessados = new Set();

  // Aplica tema e skin salvos ao aviso atual e acompanha alterações feitas nas opções.
  function aplicarAparenciaNoCard(tema, skin) {
    const temaDaPagina = isSarpPage
      ? document.documentElement.getAttribute('data-bs-theme')
      : null;
    temaAtual = (temaDaPagina === 'light' || temaDaPagina === 'dark')
      ? temaDaPagina
      : (tema === 'light' ? 'light' : 'dark');

    const skinDaPagina = isSarpPage
      ? document.documentElement.getAttribute('data-monitor-skin')
      : null;
    const skinEfetiva = skinDaPagina || skin;
    skinAtual = ['original', 'graphite', 'aurora', 'lavender'].includes(skinEfetiva)
      ? skinEfetiva
      : 'original';
    const aviso = document.getElementById('monitor-sarp-aviso-novos-chamados');
    if (aviso) {
      aviso.setAttribute('data-monitor-theme', temaAtual);
      aviso.setAttribute('data-monitor-skin', skinAtual);
    }
  }

  chrome.storage.sync.get(['extensionTheme', 'pageSkin'], (data) => {
    aplicarAparenciaNoCard(data?.extensionTheme, data?.pageSkin);
  });

  chrome.storage.onChanged.addListener((changes, areaName) => {
    if (areaName === 'sync' && (changes.extensionTheme || changes.pageSkin)) {
      chrome.storage.sync.get(['extensionTheme', 'pageSkin'], (data) => {
        aplicarAparenciaNoCard(data?.extensionTheme, data?.pageSkin);
      });
    }
  });

  if (isSarpPage) {
    const observadorAparencia = new MutationObserver(() => {
      chrome.storage.sync.get(['extensionTheme', 'pageSkin'], (data) => {
        aplicarAparenciaNoCard(data?.extensionTheme, data?.pageSkin);
      });
    });
    observadorAparencia.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['data-bs-theme', 'data-monitor-skin']
    });
  }

  chrome.runtime.onMessage.addListener((request) => {
    if (
      request?.action === 'NOVOS_CHAMADOS_DETECTADOS' &&
      Number.isInteger(request.quantidade) &&
      request.quantidade > 0
    ) {
      if (request.batchId) {
        // A mesma notificação pode alcançar a aba mais de uma vez; mantém uma janela limitada de IDs.
        if (batchesProcessados.has(request.batchId)) {
          return;
        }
        batchesProcessados.add(request.batchId);
        if (batchesProcessados.size > 50) {
          const primeiro = batchesProcessados.values().next().value;
          batchesProcessados.delete(primeiro);
        }
      }

      mostrarAvisoNovosChamados(request.quantidade);
    }
  });

  function mostrarAvisoNovosChamados(quantidade) {
    // Apenas a aba do SARP altera seu título; nas demais páginas o contador fica no aviso.
    if (isSarpPage) {
      if (chamadosNaoLidos === 0) {
        tituloOriginal = document.title;
      }
      chamadosNaoLidos += quantidade;
      document.title = `(${chamadosNaoLidos}) ${tituloOriginal}`;
    } else {
      chamadosNaoLidos += quantidade;
    }

    let aviso = document.getElementById('monitor-sarp-aviso-novos-chamados');

    if (!aviso) {
      aviso = document.createElement('div');
      aviso.id = 'monitor-sarp-aviso-novos-chamados';
      aviso.setAttribute('data-monitor-theme', temaAtual);
      aviso.setAttribute('data-monitor-skin', skinAtual);
      aviso.setAttribute('role', 'status');
      aviso.setAttribute('aria-live', 'polite');

      const indicador = document.createElement('span');
      indicador.className = 'monitor-sarp-aviso-icone';
      indicador.textContent = '!';

      const texto = document.createElement('div');
      texto.className = 'monitor-sarp-aviso-texto';

      const titulo = document.createElement('strong');
      titulo.textContent = 'Nova notificação SARP';
      texto.appendChild(titulo);

      const mensagem = document.createElement('span');
      mensagem.id = 'monitor-sarp-aviso-mensagem';
      texto.appendChild(mensagem);

      const fechar = document.createElement('button');
      fechar.type = 'button';
      fechar.className = 'monitor-sarp-aviso-fechar';
      fechar.setAttribute('aria-label', 'Fechar notificação');
      fechar.textContent = '×';
      fechar.addEventListener('click', fecharAvisoNovosChamados);

      aviso.append(indicador, texto, fechar);
      document.body.appendChild(aviso);
    } else {
      aviso.setAttribute('data-monitor-theme', temaAtual);
      aviso.setAttribute('data-monitor-skin', skinAtual);
    }

    const mensagem = document.getElementById('monitor-sarp-aviso-mensagem');
    if (mensagem) {
      mensagem.textContent =
        chamadosNaoLidos === 1
          ? '1 chamado novo recebido.'
          : `${chamadosNaoLidos} chamados novos recebidos.`;
    }
  }

  function fecharAvisoNovosChamados() {
    document.getElementById('monitor-sarp-aviso-novos-chamados')?.remove();
    chamadosNaoLidos = 0;
    if (isSarpPage) {
      document.title = tituloOriginal;
    }
  }
})();
