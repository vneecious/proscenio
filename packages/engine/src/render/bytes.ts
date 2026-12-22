// Every JavaScript runtime has these, but their types live in the DOM and Node libraries, which the engine does not use.
declare function btoa(data: string): string;
declare function atob(data: string): string;
declare const TextEncoder: new () => { encode(text: string): Uint8Array };

const CHUNK = 0x8000;

export function toBase64(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i += CHUNK)
    binary += String.fromCharCode(...bytes.subarray(i, i + CHUNK));
  return btoa(binary);
}

export const fromBase64 = (text: string): Uint8Array => Uint8Array.from(atob(text), (c) => c.charCodeAt(0));

/** Text as UTF-8. */
export const toBytes = (text: string): Uint8Array => new TextEncoder().encode(text);
export const toBase64Text = (text: string): string => toBase64(toBytes(text));
