import { QUOTE_EXCERPT_MAX } from '../config/values.js';

/**
 * O trecho de uma mensagem, na citação e na notificação: até `QUOTE_EXCERPT_MAX` caracteres (de verdade, sem partir um
 * emoji), com reticências se cortou.
 */
export function excerptOf(text: string): string {
  const characters = Array.from(text);
  return characters.length <= QUOTE_EXCERPT_MAX ? text : `${characters.slice(0, QUOTE_EXCERPT_MAX).join('')}…`;
}
