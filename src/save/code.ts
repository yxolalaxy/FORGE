/** Sauvegarde en code texte à copier-coller : JSON compressé (gzip) puis base64. */
import { decodeSave } from './codec';

const PREFIX = 'FORGE1:';
/** Octets convertis par paquet : au-delà, `fromCharCode` dépasse la pile. */
const CHUNK = 0x8000;

async function pipe(bytes: Uint8Array<ArrayBuffer>, through: CompressionStream | DecompressionStream): Promise<Uint8Array> {
  const stream = new Blob([bytes]).stream().pipeThrough(through);
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

export async function toSaveCode(json: string): Promise<string> {
  const bytes = await pipe(new TextEncoder().encode(json), new CompressionStream('gzip'));
  let binary = '';
  for (let i = 0; i < bytes.length; i += CHUNK) binary += String.fromCharCode(...bytes.subarray(i, i + CHUNK));
  return PREFIX + btoa(binary);
}

/** Texte de la sauvegarde, ou null si le code est illisible ou la partie invalide. */
export async function fromSaveCode(code: string): Promise<string | null> {
  const clean = code.replace(/\s+/g, '');
  if (!clean.startsWith(PREFIX)) return null;
  try {
    const binary = atob(clean.slice(PREFIX.length));
    const bytes = Uint8Array.from(binary, (c) => c.charCodeAt(0));
    const json = new TextDecoder().decode(await pipe(bytes, new DecompressionStream('gzip')));
    return decodeSave(json) === null ? null : json;
  } catch {
    return null;
  }
}
