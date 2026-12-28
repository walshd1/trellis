/* Ambient names the app/src/lib modules may meet at run time, outside the ES module graph (app/src/tsconfig.json). The
 * generated app/lib files run as classic scripts in the page and as CommonJS in Node, so a module may test for these. */

/** Node's CommonJS require (the generated files in Node; lib/kdf.js loads hash-wasm, lib/inbound.js its shapes). */
declare var require: undefined | ((id: string) => any);
/** The page's script loader, a top-level const of js/core/ui-base.js (lib/inbound.js loads lib/inbound-schemas.js). */
declare var lzSrc: undefined | ((src: string) => Promise<unknown>);
/** Node's Buffer, used by the libs that also run on the server (absent in the page: they test typeof Buffer first). */
declare var Buffer: { from(data: string | ArrayLike<number> | ArrayBufferLike, encoding?: string): Uint8Array & { toString(encoding: string): string } };
