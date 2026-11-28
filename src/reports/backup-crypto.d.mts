export interface EncryptedBackup {
  format: 'sangha-bol-encrypted'; version: 1; kdf: 'PBKDF2-SHA256'; iterations: 600000;
  cipher: 'AES-256-GCM'; salt: string; iv: string; ciphertext: string;
}
export const MAX_PLAIN_BACKUP: number;
export const MAX_ENCRYPTED_BACKUP: number;
export function validPassphrase(value: unknown): value is string;
export function encryptBackup(text: string, passphrase: string): Promise<string>;
export function encryptedEnvelope(text: string): EncryptedBackup | null;
export function decryptBackup(envelope: EncryptedBackup, passphrase: string): Promise<string>;
