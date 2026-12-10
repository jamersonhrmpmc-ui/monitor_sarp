// Monitor SARP - Help Controller
document.addEventListener('DOMContentLoaded', () => {
  const btnThemeHelp = document.getElementById('btnThemeHelp');
  const themeLabelHelp = document.getElementById('themeLabelHelp');
  let temaAtual = 'dark';

  // Aplica o tema comum às páginas do popup e das opções.
  function aplicarTema(tema) {
    temaAtual = tema === 'light' ? 'light' : 'dark';
    document.documentElement.setAttribute('data-monitor-theme', temaAtual);
    if (themeLabelHelp) {
      themeLabelHelp.textContent = temaAtual === 'light' ? 'Tema Escuro' : 'Tema Claro';
    }
  }

  chrome.storage.sync.get({ extensionTheme: 'dark' }, (data) => {
    aplicarTema(data.extensionTheme);
  });

  // Mantém a página de ajuda sincronizada com mudanças de tema feitas em outra tela.
  chrome.storage.onChanged.addListener((changes, areaName) => {
    if (areaName === 'sync' && changes.extensionTheme) {
      aplicarTema(changes.extensionTheme.newValue);
    }
  });

  btnThemeHelp?.addEventListener('click', () => {
    // Atualiza a interface imediatamente e persiste a escolha para as demais telas.
    const novoTema = temaAtual === 'dark' ? 'light' : 'dark';
    aplicarTema(novoTema);
    chrome.storage.sync.set({ extensionTheme: novoTema });
  });
});
