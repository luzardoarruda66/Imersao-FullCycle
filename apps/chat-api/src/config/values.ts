// Valores de regra (LLD, seção 9, "Valores e configuração").
export const SESSION_DURATION_DAYS = 30;
export const SESSION_DURATION = `${SESSION_DURATION_DAYS}d`;
export const LOGIN_MAX_FAILURES = 5;
export const LOGIN_WAIT_MS = 15 * 60 * 1000;
export const LOGIN_IP_CEILING = 30;
export const LOGIN_IP_CEILING_WINDOW_MS = 15 * 60 * 1000;
export const SESSION_COOKIE_NAME = 'sid';

// Conversas (LLD, seção 9, "Valores e configuração").
export const CHANNEL_NAME_MAX = 80;
export const MESSAGE_TEXT_MAX = 4000;
/** Tamanho da página do histórico, também a leitura sem âncora (as mais recentes). */
export const MESSAGES_PER_PAGE = 50;
/** Acima deste número de membros, o "digitando" não é repassado. */
export const TYPING_MEMBER_LIMIT = 15;
/** Intervalo mínimo entre dois "digitando" da mesma pessoa na mesma conversa; o repetido antes disso é ignorado. */
export const TYPING_MIN_INTERVAL_MS = 1000;
export const INVITE_MAX = 100;

// Tempo real (LLD, seção 9, "Valores e configuração").
export const RECONNECT_RETENTION_MS = 15 * 60 * 1000;
export const SESSION_CHECK_INTERVAL_MS = 2000;
// Prazo sem uso da sessão em ms, para a conferência das conexões abertas; derivado de `SESSION_DURATION`.
export const SESSION_IDLE_MS = SESSION_DURATION_DAYS * 24 * 60 * 60 * 1000;

// Contas (LLD, seção 9, "Valores e configuração").
export const USERNAME_MIN_LENGTH = 3;
export const USERNAME_MAX_LENGTH = 30;
export const PEOPLE_SEARCH_LIMIT = 20;

// Mensagens (LLD, seção 9, "Valores e configuração").
export const QUOTE_EXCERPT_MAX = 140;
/** Prazo para editar e apagar a própria mensagem: 4 horas depois do envio (PRD da F1-05). */
export const EDIT_WINDOW_MS = 4 * 60 * 60 * 1000;

// Perfil (LLD, seção 9, "Valores e configuração").
export const PERSON_NAME_MAX = 80;
export const JOB_TITLE_MAX = 80;
export const PHONE_MAX = 30;
export const STATUS_TEXT_MAX = 100;
export const STATUS_EMOJIS = ['💬', '🎧', '📅', '🍽️', '🏠', '🌴', '🤒'] as const;
/** Sem nenhuma conexão por este tempo, a pessoa fica ausente: recarregar a página não pisca (LLD, "Valores e configuração"). */
export const AWAY_WAIT_MS = 30_000;

/** Notificações por página de Atividade (LLD, "Valores e configuração"). */
export const NOTIFICATIONS_PER_PAGE = 50;

// Agentes (LLD, "Valores e configuração").
export const AGENT_DESCRIPTION_MAX = 500;
/** Agentes por registro do catálogo. */
export const CATALOG_MAX = 100;
/** Validade do identificador de pedido: depois dela, o pedido aberto vence e qualquer transição o grava `expirado`. */
export const AGENT_REQUEST_VALIDITY_MS = 2 * 60 * 1000;
