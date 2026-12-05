/* Fixture for app/test/h-speech.smoke.js: a tiny synthetic whisper.cpp model (ggml file format, about 7 MB, made in memory),
 * so the real WebAssembly runtime (js/ai/stt-whisper-worker.js) can load a model and transcribe without downloading one.
 * It is a valid "tiny"-type model (4 encoder layers, 1 decoder layer, width 32, the multilingual 51,865-token vocabulary, all
 * float32) whose weights are zero except for a hand-set token chain: whatever the audio, greedy decoding after the prompt
 * (start, language, task and timestamp tokens) gives " hello" → " world" → end of text, so a working pipeline transcribes
 * any recording as "hello world". How: the decoder's tied token embedding puts each chain token on its own axis; the one MLP
 * maps axis k to axis k + 1, and the final layer norm + embedding product then picks the next token of the chain. It says
 * nothing about recognition quality; it proves loading, decoding, the worker protocol and the text path.
 *   makeModel() → Buffer;  HELLO_WORLD = "hello world" (the transcript it produces) */
"use strict";
const HELLO = 31373, WORLD = 995, SPACE = 220, EOT = 50257, SOT = 50258;

/** The model as a Buffer (ggml magic, hyper-parameters, mel filters, vocabulary, tensors). */
function makeModel() {
  const d = 32, nVocab = 51865, nAudioCtx = 1500, nTextCtx = 448, nMels = 80, heads = 2, words = 50257;
  const chunks = [];
  const i32 = (...a) => { const b = Buffer.alloc(4 * a.length); a.forEach((v, i) => b.writeInt32LE(v, i * 4)); chunks.push(b); };
  i32(0x67676d6c); // "ggml"
  i32(nVocab, nAudioCtx, d, heads, 4, nTextCtx, d, heads, 1, nMels, 0); // 4 encoder layers = the "tiny" type; ftype 0 = f32
  i32(nMels, 201); chunks.push(Buffer.alloc(nMels * 201 * 4)); // mel filters (zero: the audio doesn't matter)
  i32(words); // text tokens; whisper.cpp needs " " (suppress_blank) and adds the special tokens itself
  for (let t = 0; t < words; t++) { const s = Buffer.from(t === HELLO ? " hello" : t === WORLD ? " world" : t === SPACE ? " " : "x" + t); i32(s.length); chunks.push(s); }
  const tensor = (name, ne, fill) => { const data = new Float32Array(ne.reduce((a, b) => a * b, 1)); if (fill) fill(data); const nb = Buffer.from(name); i32(ne.length, nb.length, 0, ...ne); chunks.push(nb, Buffer.from(data.buffer)); };
  const one = a => a.fill(1);
  tensor("encoder.positional_embedding", [d, nAudioCtx]);
  tensor("encoder.conv1.weight", [3, nMels, d]); tensor("encoder.conv1.bias", [1, d]);
  tensor("encoder.conv2.weight", [3, d, d]); tensor("encoder.conv2.bias", [1, d]);
  tensor("encoder.ln_post.weight", [d]); tensor("encoder.ln_post.bias", [d]);
  const block = (p, cross, mlp) => {
    tensor(p + "mlp_ln.weight", [d], cross ? one : null); tensor(p + "mlp_ln.bias", [d]);
    tensor(p + "mlp.0.weight", [d, 4 * d], mlp && mlp.w1); tensor(p + "mlp.0.bias", [4 * d]);
    tensor(p + "mlp.2.weight", [4 * d, d], mlp && mlp.w2); tensor(p + "mlp.2.bias", [d]);
    tensor(p + "attn_ln.weight", [d]); tensor(p + "attn_ln.bias", [d]);
    tensor(p + "attn.query.weight", [d, d]); tensor(p + "attn.query.bias", [d]);
    tensor(p + "attn.key.weight", [d, d]);
    tensor(p + "attn.value.weight", [d, d]); tensor(p + "attn.value.bias", [d]);
    tensor(p + "attn.out.weight", [d, d]); tensor(p + "attn.out.bias", [d]);
    if (!cross) return;
    tensor(p + "cross_attn_ln.weight", [d]); tensor(p + "cross_attn_ln.bias", [d]);
    tensor(p + "cross_attn.query.weight", [d, d]); tensor(p + "cross_attn.query.bias", [d]);
    tensor(p + "cross_attn.key.weight", [d, d]);
    tensor(p + "cross_attn.value.weight", [d, d]); tensor(p + "cross_attn.value.bias", [d]);
    tensor(p + "cross_attn.out.weight", [d, d]); tensor(p + "cross_attn.out.bias", [d]);
  };
  for (let l = 0; l < 4; l++) block("encoder.blocks." + l + ".", false);
  const C = 4, M = 10, AX = { start: 0, hello: 1, world: 2, eot: 3 };
  tensor("decoder.positional_embedding", [d, nTextCtx]);
  tensor("decoder.token_embedding.weight", [d, nVocab], a => {
    const put = (tok, k) => { a[tok * d + k] = C; };
    for (let t = SOT; t < nVocab; t++) put(t, AX.start); // start, languages, tasks, no-timestamps and every timestamp
    put(HELLO, AX.hello); put(WORLD, AX.world); put(EOT, AX.eot);
  });
  tensor("decoder.ln.weight", [d], one); tensor("decoder.ln.bias", [d]);
  block("decoder.blocks.0.", true, {
    w1: a => { a[0 * d + AX.start] = 1; a[1 * d + AX.hello] = 1; a[2 * d + AX.world] = 1; }, // hidden unit k reads axis k
    w2: a => { a[AX.hello * 4 * d + 0] = M; a[AX.world * 4 * d + 1] = M; a[AX.eot * 4 * d + 2] = M; }, // and writes axis k + 1
  });
  return Buffer.concat(chunks);
}
module.exports = { makeModel, HELLO_WORLD: "hello world" };
