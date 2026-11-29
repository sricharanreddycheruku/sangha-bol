import type { Lang } from './ledger';
export const LOCAL_KEY: string;
export function localOnly(): boolean;
export function setLocalOnly(value:boolean): void;
export function localRecognizer(w:unknown): any;
export function localAvailability(C:unknown, lang:Lang): Promise<'available'|'downloadable'|'downloading'|'unavailable'>;
export function installLocal(C:unknown,lang:Lang): Promise<boolean>;
export function requireLocal(rec:unknown): boolean;
export function localOutput(voices:SpeechSynthesisVoice[],lang:Lang): SpeechSynthesisVoice | undefined;

export function onLocalOnly(listener:(value:boolean)=>void): () => void;
export function createLocalPreference(storage:()=>Storage|undefined, events?:unknown): {get():boolean;set(next:boolean):void;subscribe(listener:(value:boolean)=>void):()=>void};
