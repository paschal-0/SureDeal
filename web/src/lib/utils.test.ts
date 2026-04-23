import { describe, expect, it } from "vitest";
import { calculateFee, generateReference, toKobo, toNaira } from "./utils";

describe("utils.calculateFee", () => {
  it("applies minimum fee for small transactions", () => {
    const fee = calculateFee(toKobo(500));
    expect(fee).toBe(toKobo(250));
  });

  it("applies 2.5% at 50,000 naira boundary", () => {
    const fee = calculateFee(toKobo(50000));
    expect(fee).toBe(toKobo(1250));
  });

  it("applies 2.0% in mid tier", () => {
    const fee = calculateFee(toKobo(50001));
    expect(fee).toBe(BigInt(100002));
  });

  it("applies 1.5% in high tier", () => {
    const fee = calculateFee(toKobo(600000));
    expect(fee).toBe(toKobo(9000));
  });
});

describe("utils amount converters", () => {
  it("converts naira to kobo and back", () => {
    const kobo = toKobo(1234.56);
    expect(kobo).toBe(BigInt(123456));
    expect(toNaira(kobo)).toBe(1234.56);
  });
});

describe("utils.generateReference", () => {
  it("generates prefixed unique-looking references", () => {
    const ref = generateReference("ESC");
    expect(ref).toMatch(/^ESC-[A-Z0-9]+-[A-Z0-9]{6}$/);
  });
});
