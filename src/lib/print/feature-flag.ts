/**
 * Print system uses Handlebars + JSON settings (Phase 8).
 * NEXT_PUBLIC_PRINT_ENGINE is ignored; kept only to avoid breaking existing .env files.
 */
import type { PrintEngine } from './contracts';

export const getPrintEngine = (): PrintEngine => 'handlebars';

export const isHandlebarsPrintEngine = (): boolean => true;
