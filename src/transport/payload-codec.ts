import type { Zstd } from '@hpcc-js/wasm-zstd';
import { MAX_PAYLOAD, type PayloadCoding } from '../modem/params';

const ascii = (s: string) => [...new TextEncoder().encode(s)];
// V1 fixed wire codebook. It covers short common binary fields, including
// nibble-aligned log entries, plus frequently repeated table vocabulary.
const phrases: readonly number[][] = [
  [0,0,0,0], [0,0,0], [0,0], [0xff,0xff], [0xff,0x73,0x02],
  [0x77,0x02], [0x73,0x02], [0x70,0x20], [0x30,0x20],
  [0xf0,0x01], [0x01,0x00], [0xff,0x77,0x02],
  ...['Station', 'Lighthouse', 'captain', 'titanium', 'energy', 'outpost', 'Flagship', 'round', 'table',
    'Ready', 'Blue', 'Gold', 'Coral', 'Jade', 'Violet', 'Azure', ' the ', ' to ', ' at '].map(ascii),
];
const firstToken = 0xc0;
const escape = 0xdf;
if (phrases.length > escape - firstToken) throw new Error('Codebook exceeds the reserved token range.');
const byFirst = new Map<number, { phrase: number[]; token: number }[]>();
phrases.forEach((phrase, index) => {
  const list = byFirst.get(phrase[0]) ?? [];
  list.push({ phrase, token: firstToken + index });
  byFirst.set(phrase[0], list);
});
for (const list of byFirst.values()) list.sort((a, b) => b.phrase.length - a.phrase.length);

function codebookEncode(input: Uint8Array): Uint8Array {
  const result: number[] = [];
  for (let offset = 0; offset < input.length;) {
    const byte = input[offset];
    const entry = byFirst.get(byte)?.find(({ phrase }) => phrase.every((b, i) => b === input[offset + i]));
    if (entry) {
      result.push(entry.token);
      offset += entry.phrase.length;
    } else {
      if (byte >= firstToken && byte <= escape) result.push(escape);
      result.push(byte);
      offset++;
    }
  }
  return Uint8Array.from(result);
}

function codebookDecode(input: Uint8Array): Uint8Array {
  const result: number[] = [];
  for (let i = 0; i < input.length; i++) {
    const byte = input[i];
    if (byte === escape) {
      const literal = input[++i];
      if (literal === undefined || literal < firstToken || literal > escape) throw new Error('Invalid codebook escape.');
      result.push(literal);
    } else if (byte >= firstToken && byte < escape) {
      const phrase = phrases[byte - firstToken];
      if (!phrase) throw new Error('Unknown codebook entry.');
      result.push(...phrase);
    } else result.push(byte);
    if (result.length > MAX_PAYLOAD) throw new Error('Expanded frame exceeds the transport MTU.');
  }
  return Uint8Array.from(result);
}

// Our encoder emits one independent single-segment standard frame with a
// one-byte content size. Validate it before a WASM decoder allocates output.
function boundedZstdSize(data: Uint8Array): number {
  if (data.length < 9 || data[0] !== 0x28 || data[1] !== 0xb5 || data[2] !== 0x2f || data[3] !== 0xfd || data[4] !== 0x20)
    throw new Error('Invalid small Zstandard frame.');
  let offset = 6;
  while (offset + 3 <= data.length) {
    const block = data[offset] | (data[offset + 1] << 8) | (data[offset + 2] << 16);
    const type = (block >> 1) & 3;
    if (type === 3) break;
    offset += 3 + (type === 1 ? 1 : block >>> 3);
    if (block & 1) {
      if (offset === data.length) return data[5];
      break;
    }
  }
  throw new Error('Incomplete Zstandard frame.');
}

export interface PackedPayload { coding: PayloadCoding; bytes: Uint8Array }

export class PayloadCodec {
  constructor(private zstd: Zstd) {}
  pack(input: Uint8Array): PackedPayload {
    if (input.length > MAX_PAYLOAD) throw new RangeError('Payload exceeds the transport MTU.');
    let best: PackedPayload = { coding: 'raw', bytes: input };
    const choose = (coding: PayloadCoding, bytes: Uint8Array) => {
      if (bytes.length < best.bytes.length) best = { coding, bytes };
    };
    const tokens = codebookEncode(input);
    choose('codebook', tokens);
    // A standard frame needs at least nine bytes, even before useful data.
    if (best.bytes.length > 9) {
      choose('zstd', this.zstd.compress(input, 1));
      const changed = tokens.length !== input.length || tokens.some((byte, i) => byte !== input[i]);
      if (changed && tokens.length <= MAX_PAYLOAD && best.bytes.length > 9) {
        choose('codebook-zstd', this.zstd.compress(tokens, 1));
      }
    }
    return best;
  }

  unpack(coding: PayloadCoding, bytes: Uint8Array): Uint8Array {
    if (bytes.length > MAX_PAYLOAD) throw new RangeError('Payload exceeds the transport MTU.');
    if (coding === 'zstd' || coding === 'codebook-zstd') {
      const size = boundedZstdSize(bytes);
      bytes = this.zstd.decompress(bytes);
      if (bytes.length !== size) throw new Error('Wrong Zstandard content size.');
    }
    return coding === 'codebook' || coding === 'codebook-zstd' ? codebookDecode(bytes) : bytes;
  }
}

let instance: Promise<PayloadCodec> | undefined;
export function loadPayloadCodec(): Promise<PayloadCodec> {
  return instance ??= import('@hpcc-js/wasm-zstd').then(({ Zstd }) => Zstd.load()).then(lib => new PayloadCodec(lib)).catch(error => { instance = undefined; throw error; });
}
