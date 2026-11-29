// The one Workers runtime class the Worker source uses beyond the web worker library,
// typed only as far as it is used. It passes exactly the given number of bytes, and
// errors once more arrive or when the input ends short.
declare class FixedLengthStream extends TransformStream<
  Uint8Array,
  Uint8Array
> {
  constructor(expectedLength: number);
}
