declare module 'node:crypto' {
  export function scrypt(pass: string, salt: Uint8Array, len: number, opt: { N: number; r: number; p: number }, done: (e: Error | null, key: Uint8Array) => void): void;
  export function timingSafeEqual(a: Uint8Array, b: Uint8Array): boolean;
}
