// A PNG stores its pixel dimensions in the IHDR chunk: an 8 byte signature, then a 4
// byte chunk length and the 4 byte type "IHDR", then the width and height as big endian
// uint32 at byte offsets 16 and 20. Decoding them straight from the downloaded bytes
// proves the export landed the exact template pixels, independent of the viewport and
// device pixel ratio, which is the whole point of a fixed template (ADR-0041). Reading
// the four IHDR bytes needs no PNG decoder dependency.
export function pngSize(bytes: Buffer): { width: number; height: number } {
  return { width: bytes.readUInt32BE(16), height: bytes.readUInt32BE(20) };
}
