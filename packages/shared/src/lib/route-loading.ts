/**
 * Configuração centralizada do GlobalPageLoader.
 *
 * Todos os tempos estão em milissegundos.
 * Nenhum número mágico é espalhado em componentes.
 */

/** Delay antes de mostrar o loader. Navegações < 180ms não mostram loader. */
export const ROUTE_LOADING_DELAY = 180;

/** Tempo mínimo que o loader fica visível após aparecer (evita flicker). */
export const ROUTE_LOADING_MIN_DURATION = 350;

/** Após este tempo, troca "Carregando..." por mensagem mais longa. */
export const ROUTE_LOADING_SLOW_THRESHOLD = 8_000;
