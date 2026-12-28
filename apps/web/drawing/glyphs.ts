import { dots } from "./iso.ts";
const patterns = {
  bench: [0b00001, 0b00101, 0b00101, 0b10101, 0b10101],
  concepts: [0b10001, 0b01010, 0b00100, 0b01010, 0b10001],
  explore: [0b11000, 0b11000, 0b00100, 0b00011, 0b00011],
  simulate: [0b00100, 0b01110, 0b11011, 0b01110, 0b00100],
  evidence: [0b00001, 0b00010, 0b10100, 0b01000, 0b00000],
  archive: [0b11111, 0b00000, 0b11110, 0b00000, 0b11000],
  invite: [0b11111, 0b10001, 0b10101, 0b10001, 0b11111],
  link: [0b11000, 0b10100, 0b01010, 0b00101, 0b00011],
};
export type Glyph = keyof typeof patterns;
export const glyph = (name: Glyph) => dots(patterns[name]);
