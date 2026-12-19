// Módulo compartilhado: chamados simulados e formatadores de notificação/HUD

// Fixtures locais para testar prévias, alertas e envios sem consultar chamados reais.
export const CHAMADOS_SIMULADOS = [
  {
    id: 990001,
    numero: 'SIM-2026-001',
    status: 'ABERTO',
    setor: 'UGTI - Unidade de Gestão de TI',
    tag_identificador: 'SUPORTE TÉCNICO',
    servico: 'Computador não liga',
    prioridade: 'Alta',
    solicitanteNome: 'Mariana Costa Silva',
    solicitanteTelefone: '(84) 3232-4101',
    descricaoReal: 'Estação de trabalho da sala 04 não apresenta sinal de energia após queda rápida.'
  },
  {
    id: 990002,
    numero: 'SIM-2026-002',
    status: 'ABERTO',
    setor: 'PROTOCOLO CENTRAL',
    tag_identificador: 'SUPORTE TÉCNICO',
    servico: 'Impressora não imprime na rede',
    prioridade: 'Urgente',
    solicitanteNome: 'Carlos Eduardo Lima',
    solicitanteTelefone: '(84) 3232-4112',
    descricaoReal: 'Impressora do balcão está com fila travada e não recebe documentos de protocolo.'
  },
  {
    id: 990003,
    numero: 'SIM-2026-003',
    status: 'ABERTO',
    setor: 'COFIN - Coordenadoria Financeira',
    tag_identificador: 'SISTEMAS',
    servico: 'Erro ao emitir relatório financeiro',
    prioridade: 'Alta',
    solicitanteNome: 'Fernanda Alves Souza',
    solicitanteTelefone: '(84) 3232-4125',
    descricaoReal: 'Sistema retorna erro de sessão ao exportar planilha mensal.'
  },
  {
    id: 990004,
    numero: 'SIM-2026-004',
    status: 'ABERTO',
    setor: 'RH - Recursos Humanos',
    tag_identificador: 'SUPORTE TÉCNICO',
    servico: 'Redefinição de senha de rede',
    prioridade: 'Média',
    solicitanteNome: 'João Paulo Medeiros',
    solicitanteTelefone: '(84) 3232-4130',
    descricaoReal: 'Usuário bloqueado após três tentativas incorretas no login do domínio.'
  },
  {
    id: 990005,
    numero: 'SIM-2026-005',
    status: 'ABERTO',
    setor: 'REGULAÇÃO ESTADUAL',
    tag_identificador: 'INFRAESTRUTURA',
    servico: 'Ponto de rede sem conexão',
    prioridade: 'Urgente',
    solicitanteNome: 'Patrícia Oliveira Dantas',
    solicitanteTelefone: '(84) 3232-4144',
    descricaoReal: 'Terminal da mesa 07 exibindo cabo desconectado desde o início do expediente.'
  },
  {
    id: 990006,
    numero: 'SIM-2026-006',
    status: 'ABERTO',
    setor: 'ALMOXARIFADO CENTRAL',
    tag_identificador: 'SUPORTE TÉCNICO',
    servico: 'Leitor de código de barras sem resposta',
    prioridade: 'Média',
    solicitanteNome: 'Rafael Henrique Nunes',
    solicitanteTelefone: '(84) 3232-4158',
    descricaoReal: 'Leitor USB acende o laser mas não transfere leitura para a tela de entrada.'
  },
  {
    id: 990007,
    numero: 'SIM-2026-007',
    status: 'ABERTO',
    setor: 'FARMÁCIA BÁSICA',
    tag_identificador: 'SISTEMAS',
    servico: 'Lentidão no módulo de dispensação',
    prioridade: 'Alta',
    solicitanteNome: 'Camila Ferreira Rocha',
    solicitanteTelefone: '(84) 3232-4163',
    descricaoReal: 'Tela de consulta de estoque demora mais de 20 segundos para responder.'
  },
  {
    id: 990008,
    numero: 'SIM-2026-008',
    status: 'ABERTO',
    setor: 'OUVIDORIA SUS',
    tag_identificador: 'SUPORTE TÉCNICO',
    servico: 'Configuração de headset e áudio',
    prioridade: 'Baixa',
    solicitanteNome: 'Lucas Gabriel Santos',
    solicitanteTelefone: '(84) 3232-4177',
    descricaoReal: 'Microfone do ramal virtual não capta áudio durante atendimento telefônico.'
  },
  {
    id: 990009,
    numero: 'SIM-2026-009',
    status: 'ABERTO',
    setor: 'DIREÇÃO GERAL',
    tag_identificador: 'SUPORTE TÉCNICO',
    servico: 'Instalação de certificado digital A3',
    prioridade: 'Alta',
    solicitanteNome: 'Beatriz Azevedo Melo',
    solicitanteTelefone: '(84) 3232-4189',
    descricaoReal: 'Necessário configurar token A3 para assinatura eletrônica de processos.'
  },
  {
    id: 990010,
    numero: 'SIM-2026-010',
    status: 'ABERTO',
    setor: 'FATURAMENTO HOSPITALAR',
    tag_identificador: 'INFRAESTRUTURA',
    servico: 'Instabilidade de acesso Wi-Fi corporativo',
    prioridade: 'Média',
    solicitanteNome: 'André Luiz Bezerra',
    solicitanteTelefone: '(84) 3232-4195',
    descricaoReal: 'Notebooks da sala de reunião desconectando da rede corporativa a cada 5 minutos.'
  }
];

// Aceita somente URLs absolutas HTTP(S), usadas como destino de notificações.
export function isUrlHttpValida(urlString) {
  if (!urlString) return false;
  try {
    const parsed = new URL(urlString);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

// Converte datas para o formato usado nas mensagens e mantém um fallback legível.
export function formatarData(dataISO) {
  if (!dataISO) return '-';
  try {
    const data = new Date(dataISO);
    if (Number.isNaN(data.getTime())) return String(dataISO);
    return data.toLocaleString('pt-BR', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit'
    });
  } catch {
    return String(dataISO);
  }
}

export function formatarMensagemNtfy(chamado, detalhe = {}) {
  const {
    nome = null,
    telefone = null,
    descricaoReal = null,
    andar = null,
    sistema = null,
    equipamento = null,
    usuarioAlvo = null,
    setorFallback = null,
    servicoFallback = null
  } = detalhe || {};

  const setorTexto = chamado.setor || setorFallback || '-';
  const servicoTexto = chamado.servico || servicoFallback || '-';
  const tipoTexto = chamado.tag_identificador || chamado.tipo || '-';

  const extras = [];
  if (andar) extras.push(`📍 Andar/Sala: ${andar}`);
  if (sistema) extras.push(`🧩 Sistema: ${sistema}`);
  if (equipamento) extras.push(`🖥️ Equipamento: ${equipamento}`);
  if (usuarioAlvo) extras.push(`🪪 Usuário ref.: ${usuarioAlvo}`);

  const descricaoLimpa = [descricaoReal, chamado.descricao]
    .map((v) => String(v || '').trim())
    .find((v) => v && v.toUpperCase() !== 'N/A');

  const descricaoFinal =
    descricaoLimpa ||
    (extras.length > 0
      ? 'Sem descrição detalhada (ver detalhes acima ou no SARP).'
      : 'Sem descrição detalhada (olhar no SARP).');

  const blocoExtras = extras.length > 0 ? `\n${extras.join('\n')}` : '';

  return `
🚨 NOVO CHAMADO NO SARP
📋 Chamado: ${chamado.numero}

👤 Solicitante: ${nome || 'Não informado'}
📞 Telefone: ${telefone || 'Não informado'}
🏢 Setor: ${setorTexto}
🖥️ TIPO: ${tipoTexto}

🛠️ Serviço: ${servicoTexto}
⚠️ Prioridade: ${chamado.prioridade || '-'}
📌 Status: ${chamado.status || '-'}
📅 Data: ${formatarData(chamado.criadoEm)}${blocoExtras}

📝 Descrição:
${descricaoFinal}
  `.trim();
}

export function montarItemResumoHud(chamado, detalhe = {}) {
  const {
    nome = null,
    telefone = null,
    setorFallback = null,
    servicoFallback = null
  } = detalhe || {};

  // Mantém o registro visual enxuto em comparação com os dados completos do chamado.
  return {
    id: chamado.id,
    numero: chamado.numero,
    nome: nome || 'Não informado',
    setor: chamado.setor || setorFallback || '-',
    telefone: telefone || null,
    servico: chamado.servico || servicoFallback || null,
    prioridade: chamado.prioridade || null,
    tipo: chamado.tag_identificador || chamado.tipo || '-'
  };
}
