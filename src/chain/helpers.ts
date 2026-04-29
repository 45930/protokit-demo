import { Field, PublicKey, Provable, UInt64 } from "o1js";

// Set element at dynamic index in a fixed-size array of provable values.
// Implemented as Provable.if over each slot; circuit cost is O(n).
export function setAt<T>(arr: T[], index: UInt64, value: T, type: Provable<T>): T[] {
  const idx = index.toFields()[0];
  return arr.map((existing, i) =>
    Provable.if(idx.equals(Field(i)), type, value, existing) as T
  );
}

export function getAt<T>(arr: T[], index: UInt64, type: Provable<T>, zero: T): T {
  const idx = index.toFields()[0];
  let acc: T = zero;
  for (let i = 0; i < arr.length; i++) {
    acc = Provable.if(idx.equals(Field(i)), type, arr[i], acc) as T;
  }
  return acc;
}

export function pubkeyEquals(a: PublicKey, b: PublicKey): import("o1js").Bool {
  return a.x.equals(b.x).and(a.isOdd.toField().equals(b.isOdd.toField()));
}
