export const CLOUD_KEY: string;
export function createCloudConsent(storage: () => Pick<Storage, 'getItem' | 'setItem'> | undefined, events?: Pick<Window, 'addEventListener'>): {
  allowed(): boolean; set(next: boolean): boolean; signal(): AbortSignal; subscribe(listener: () => void): () => boolean;
};
export function cloudAllowed(): boolean;
export function setCloudAllowed(next: boolean): boolean;
export function cloudSignal(): AbortSignal;
export function onCloudConsent(listener: () => void): () => boolean;
