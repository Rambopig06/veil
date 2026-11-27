// The on-device model accepts at most 9,216 tokens per request (prompt + input),
// so transcripts are split on paragraph boundaries into small chunks.
export function chunkTranscript(text: string, maxChars = 3500): string[] {
  const paras = text.split(/\n\s*\n|\n(?=\S+\s*:)/);
  const chunks: string[] = [];
  let cur = '';
  for (const p of paras) {
    const piece = p.trim();
    if (!piece) continue;
    if (piece.length > maxChars) {
      if (cur) { chunks.push(cur); cur = ''; }
      for (let i = 0; i < piece.length; i += maxChars) chunks.push(piece.slice(i, i + maxChars));
      continue;
    }
    if ((cur + '\n\n' + piece).length > maxChars && cur) {
      chunks.push(cur);
      cur = piece;
    } else {
      cur = cur ? `${cur}\n\n${piece}` : piece;
    }
  }
  if (cur) chunks.push(cur);
  return chunks;
}
