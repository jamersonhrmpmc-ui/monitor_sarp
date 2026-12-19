// Monitor SARP - Options Controller
import {
  CHAMADOS_SIMULADOS,
  formatarData,
  formatarMensagemNtfy,
  isUrlHttpValida,
  montarItemResumoHud
} from '../shared/chamados-simulados.js';

document.addEventListener('DOMContentLoaded', () => {
  const targetSelector = document.getElementById('targetSelector');
  const ntfyURL = document.getElementById('ntfyurl');
  const btnSave = document.getElementById('btnSave');
  const saveStatus = document.getElementById('saveStatus');

  const btnThemeOptions = document.getElementById('btnThemeOptions');
  const themeLabel = document.getElementById('themeLabel');
  const filterStyleOptions = document.querySelectorAll('input[name="tableFilterStyle"]');
  const filterStyleStatus = document.getElementById('filterStyleStatus');
  const skinOptions = document.querySelectorAll('input[name="pageSkin"]');
  const skinStatus = document.getElementById('skinStatus');

  const simQuantidadeRange = document.getElementById('simQuantidadeRange');
  const simQuantidadeSelect = document.getElementById('simQuantidadeSelect');
  const simQuantidadeValor = document.getElementById('simQuantidadeValor');
  const simEnviarNtfy = document.getElementById('simEnviarNtfy');
  const simSalvarRegistros = document.getElementById('simSalvarRegistros');
  const simExibirAlertas = document.getElementById('simExibirAlertas');
  const simPreviewList = document.getElementById('simPreviewList');
  const previewResumo = document.getElementById('previewResumo');
  const btnSimularChamados = document.getElementById('btnSimularChamados');
  const btnLimparRegistros = document.getElementById('btnLimparRegistros');
  const simStatus = document.getElementById('simStatus');

  const timersStatus = new WeakMap();
  let temaAtual = 'dark';
  let estiloFiltroSalvo = 'original';
  let skinSalva = 'original';
  const estilosFiltroValidos = ['original', 'soft', 'glass', 'underline'];
  const skinsValidas = ['original', 'graphite', 'aurora', 'lavender', 'obsidian', 'emerald', 'amber', 'medieval', 'futuristic', 'winxp', 'christmas', 'nature'];

  // Todas as telas da extensão usam a preferência compartilhada de tema.
  function aplicarTema(tema) {
    temaAtual = tema === 'light' ? 'light' : 'dark';
    document.documentElement.setAttribute('data-monitor-theme', temaAtual);
    themeLabel.textContent = temaAtual === 'light' ? 'Tema Escuro' : 'Tema Claro';
  }

  function mostrarStatus(elemento, mensagem, cor, duracaoMs = 3000) {
    // Substitui o temporizador anterior do mesmo elemento para não ocultar uma mensagem nova.
    const anterior = timersStatus.get(elemento);
    if (anterior) {
      clearTimeout(anterior);
    }

    elemento.textContent = mensagem;
    elemento.style.color = cor;
    elemento.style.opacity = '1';

    const novoTimer = setTimeout(() => {
      elemento.style.opacity = '0';
      elemento.style.color = '';
      timersStatus.delete(elemento);
    }, duracaoMs);

    timersStatus.set(elemento, novoTimer);
  }

  function selecionarEstiloFiltro(estilo) {
    const estiloValido = estilosFiltroValidos.includes(estilo) ? estilo : 'original';
    filterStyleOptions.forEach((opcao) => {
      opcao.checked = opcao.value === estiloValido;
    });
    return estiloValido;
  }

  function selecionarSkin(skin) {
    const skinValida = skinsValidas.includes(skin) ? skin : 'original';
    skinOptions.forEach((opcao) => {
      opcao.checked = opcao.value === skinValida;
    });
    return skinValida;
  }

  function atualizarPreviaSimulacao(qtd) {
    // Mantém controle, rótulo e prévia alinhados, limitando a seleção aos dados de exemplo.
    const quantidade = Math.min(Math.max(Number.parseInt(qtd, 10) || 1, 1), CHAMADOS_SIMULADOS.length);
    simQuantidadeRange.value = String(quantidade);
    simQuantidadeSelect.value = String(quantidade);
    simQuantidadeValor.textContent =
      quantidade === 1 ? '1 chamado' : `${quantidade} chamados`;
    previewResumo.textContent = `Mostrando ${quantidade} de ${CHAMADOS_SIMULADOS.length} chamados simulados`;

    simPreviewList.replaceChildren();
    CHAMADOS_SIMULADOS.slice(0, quantidade).forEach((item) => {
      const card = document.createElement('div');
      card.className = 'preview-item';

      const top = document.createElement('div');
      top.className = 'preview-item-top';

      const num = document.createElement('strong');
      num.textContent = item.numero;
      const prio = document.createElement('span');
      prio.textContent = item.prioridade;
      top.append(num, prio);

      const user = document.createElement('div');
      user.className = 'preview-item-user';
      user.textContent = `Solicitante: ${item.solicitanteNome}`;

      const desc = document.createElement('div');
      desc.className = 'preview-item-desc';
      desc.textContent = item.servico;

      const meta = document.createElement('div');
      meta.className = 'preview-item-meta';
      meta.textContent = `${item.setor} • ${item.tag_identificador}`;

      card.append(top, user, desc, meta);
      simPreviewList.appendChild(card);
    });
  }

  function enviarMensagemParaAbasSegura(abas, payload) {
    for (const tab of abas) {
      if (!tab?.id || tab.id < 0) continue;
      try {
        const p = chrome.tabs.sendMessage(tab.id, payload);
        if (p && typeof p.catch === 'function') {
          p.catch(() => {});
        }
      } catch {
        // Ignora abas sem content script ativo
      }
    }
  }

  async function enviarParaNtfyDireto(mensagem, ntfyUrl) {
    // Limita o tempo de espera para que a tela de opções não fique presa a um servidor sem resposta.
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 15000);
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
      return response.ok;
    } catch {
      return false;
    } finally {
      clearTimeout(timer);
    }
  }

  // Fallback local caso o Service Worker esteja desatualizado/desconectado antes do reload da extensão
  async function executarSimulacaoDireta({
    quantidade,
    enviarNtfy,
    registrarNosUltimos,
    exibirAlertaNavegador
  }) {
    // Repete localmente o fluxo de simulação quando o background não reconhece a ação.
    const qtd = Math.min(Math.max(Number.parseInt(quantidade, 10) || 1, 1), CHAMADOS_SIMULADOS.length);
    const agora = Date.now();
    const selecionados = CHAMADOS_SIMULADOS.slice(0, qtd).map((item, idx) => ({
      ...item,
      criadoEm: new Date(agora - idx * 1000).toISOString()
    }));

    let enviadasNtfy = 0;
    let falhasNtfy = 0;

    if (enviarNtfy) {
      const { ntfyURL: urlSalva = '' } = await chrome.storage.sync.get(['ntfyURL']);
      const ntfyUrlLimpa = String(urlSalva || ntfyURL.value || '').trim();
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
        const ok = await enviarParaNtfyDireto(mensagem, ntfyUrlLimpa);
        if (ok) enviadasNtfy++;
        else falhasNtfy++;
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
      if (chrome.storage?.session) {
        await chrome.storage.session.set({
          ultimosChamados: loteHud,
          atualizadoEm
        });
      }
      const abasSarp = await chrome.tabs.query({ url: 'https://sarp.saude.rn.gov.br/*' });
      enviarMensagemParaAbasSegura(abasSarp, {
        action: 'ATUALIZAR_HUD_CHAMADOS',
        chamados: loteHud,
        atualizadoEm
      });
    }

    if (exibirAlertaNavegador) {
      const batchId = `sim-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
      const abasHttp = await chrome.tabs.query({ url: ['http://*/*', 'https://*/*'] });
      enviarMensagemParaAbasSegura(abasHttp, {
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

  async function limparRegistrosDireto() {
    if (chrome.storage?.session) {
      await chrome.storage.session.remove(['ultimosChamados', 'atualizadoEm']);
    }
    const abasSarp = await chrome.tabs.query({ url: 'https://sarp.saude.rn.gov.br/*' });
    enviarMensagemParaAbasSegura(abasSarp, {
      action: 'ATUALIZAR_HUD_CHAMADOS',
      chamados: [],
      atualizadoEm: null
    });
    return { success: true };
  }

  function enviarMensagemBackground(mensagem) {
    // Adapta a API de callback do runtime para permitir await e detectar falhas de conexão.
    return new Promise((resolve) => {
      chrome.runtime.sendMessage(mensagem, (resposta) => {
        if (chrome.runtime.lastError) {
          resolve({
            __erroConexao: true,
            error: chrome.runtime.lastError.message
          });
          return;
        }
        resolve(resposta || { __erroConexao: true });
      });
    });
  }

  // Carregar preferências salvas
  chrome.storage.sync.get(
    {
      targetSelector: 'TODOS',
      ntfyURL: '',
      extensionTheme: 'dark',
      tableFilterStyle: 'original',
      pageSkin: 'original'
    },
    (items) => {
      targetSelector.value = items.targetSelector || 'TODOS';
      ntfyURL.value = items.ntfyURL || '';
      aplicarTema(items.extensionTheme);
      estiloFiltroSalvo = selecionarEstiloFiltro(items.tableFilterStyle);
      skinSalva = selecionarSkin(items.pageSkin);
    }
  );

  chrome.storage.onChanged.addListener((changes, areaName) => {
    if (areaName === 'sync' && changes.pageSkin) {
      skinSalva = selecionarSkin(changes.pageSkin.newValue);
    }

    if (areaName === 'sync' && changes.tableFilterStyle) {
      estiloFiltroSalvo = selecionarEstiloFiltro(changes.tableFilterStyle.newValue);
    }

    if (areaName === 'sync' && changes.extensionTheme) {
      aplicarTema(changes.extensionTheme.newValue);
    }
  });

  btnThemeOptions.addEventListener('click', () => {
    const novoTema = temaAtual === 'dark' ? 'light' : 'dark';
    aplicarTema(novoTema);
    chrome.storage.sync.set({ extensionTheme: novoTema });
  });

  filterStyleOptions.forEach((opcao) => {
    opcao.addEventListener('change', () => {
      if (!opcao.checked) return;

      chrome.storage.sync.set({ tableFilterStyle: opcao.value }, () => {
        if (chrome.runtime.lastError) {
          selecionarEstiloFiltro(estiloFiltroSalvo);
          mostrarStatus(
            filterStyleStatus,
            'Não foi possível salvar o estilo dos filtros.',
            '#ef4444'
          );
          return;
        }

        estiloFiltroSalvo = opcao.value;
        mostrarStatus(filterStyleStatus, 'Estilo aplicado e salvo.', '#10b981', 2200);
      });
    });
  });

  skinOptions.forEach((opcao) => {
    opcao.addEventListener('change', () => {
      if (!opcao.checked) return;

      chrome.storage.sync.set({ pageSkin: opcao.value }, () => {
        if (chrome.runtime.lastError) {
          selecionarSkin(skinSalva);
          mostrarStatus(skinStatus, 'Não foi possível salvar a skin.', '#ef4444');
          return;
        }

        skinSalva = opcao.value;
        mostrarStatus(skinStatus, 'Skin aplicada e salva.', '#10b981', 2200);
      });
    });
  });

  // Salvar preferências
  btnSave.addEventListener('click', () => {
    const ntfyUrl = ntfyURL.value.trim();

    if (!ntfyUrl) {
      mostrarStatus(saveStatus, 'Preencha a URL!', '#ef4444', 3000);
      return;
    }

    if (!isUrlHttpValida(ntfyUrl)) {
      mostrarStatus(saveStatus, 'URL inválida! Use http:// ou https://', '#ef4444', 3500);
      return;
    }

    const config = {
      targetSelector: targetSelector.value || 'TODOS',
      ntfyURL: ntfyUrl
    };

    btnSave.disabled = true;
    chrome.storage.sync.set(config, () => {
      btnSave.disabled = false;
      if (chrome.runtime.lastError) {
        mostrarStatus(saveStatus, 'Erro ao salvar preferências!', '#ef4444', 3000);
        return;
      }
      mostrarStatus(saveStatus, 'Preferências salvas com sucesso!', '#10b981', 2500);
    });
  });

  // Controles de quantidade da simulação (1..10)
  simQuantidadeRange.addEventListener('input', (e) => {
    atualizarPreviaSimulacao(e.target.value);
  });

  simQuantidadeSelect.addEventListener('change', (e) => {
    atualizarPreviaSimulacao(e.target.value);
  });

  atualizarPreviaSimulacao(1);

  // Executar simulação
  btnSimularChamados.addEventListener('click', async () => {
    const quantidade = Number.parseInt(simQuantidadeSelect.value, 10) || 1;
    const enviarNtfy = simEnviarNtfy.checked;
    const registrarNosUltimos = simSalvarRegistros.checked;
    const exibirAlertaNavegador = simExibirAlertas.checked;

    if (!enviarNtfy && !registrarNosUltimos && !exibirAlertaNavegador) {
      mostrarStatus(
        simStatus,
        'Selecione pelo menos uma opção de simulação (ntfy, registros ou alertas).',
        '#f59e0b',
        3500
      );
      return;
    }

    btnSimularChamados.disabled = true;
    btnLimparRegistros.disabled = true;
    mostrarStatus(simStatus, 'Executando simulação...', '#38bdf8', 10000);

    try {
      const payload = {
        quantidade,
        enviarNtfy,
        registrarNosUltimos,
        exibirAlertaNavegador
      };

      let resposta = await enviarMensagemBackground({
        action: 'SIMULAR_CHAMADOS',
        payload
      });

      // Usa o fallback apenas quando o background está indisponível ou não reconhece a ação.
      if (resposta?.__erroConexao || resposta?.status === 'unknown_action') {
        resposta = await executarSimulacaoDireta(payload);
      }

      if (!resposta?.success) {
        mostrarStatus(
          simStatus,
          resposta?.error || 'Não foi possível executar a simulação.',
          '#ef4444',
          4500
        );
        return;
      }

      const partes = [`${resposta.totalSimulados} chamado(s) simulado(s)`];
      if (enviarNtfy) {
        partes.push(
          resposta.falhasNtfy > 0
            ? `ntfy: ${resposta.enviadasNtfy} ok / ${resposta.falhasNtfy} falha(s)`
            : `ntfy: ${resposta.enviadasNtfy} enviado(s)`
        );
      }
      if (resposta.registrado) {
        partes.push('salvo nos registros');
      }
      if (resposta.alertaExibido) {
        partes.push('alertas exibidos');
      }

      const cor = resposta.falhasNtfy > 0 ? '#f59e0b' : '#10b981';
      mostrarStatus(simStatus, `Concluído: ${partes.join(' • ')}.`, cor, 5000);
    } catch (erro) {
      mostrarStatus(
        simStatus,
        erro?.message || 'Erro ao executar a simulação.',
        '#ef4444',
        4500
      );
    } finally {
      btnSimularChamados.disabled = false;
      btnLimparRegistros.disabled = false;
    }
  });

  // Limpar registros simulados/recentes do HUD
  btnLimparRegistros.addEventListener('click', async () => {
    btnLimparRegistros.disabled = true;
    try {
      let resposta = await enviarMensagemBackground({ action: 'LIMPAR_REGISTROS_HUD' });
      // A limpeza usa o mesmo fallback da simulação para suportar um worker antigo/desconectado.
      if (resposta?.__erroConexao || resposta?.status === 'unknown_action') {
        resposta = await limparRegistrosDireto();
      }

      if (!resposta?.success) {
        mostrarStatus(simStatus, 'Erro ao limpar registros do HUD.', '#ef4444', 3000);
        return;
      }
      mostrarStatus(simStatus, 'Registros do HUD limpos com sucesso.', '#10b981', 3000);
    } catch {
      mostrarStatus(simStatus, 'Erro ao limpar registros do HUD.', '#ef4444', 3000);
    } finally {
      btnLimparRegistros.disabled = false;
    }
  });
});
