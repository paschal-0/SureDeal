import { describe, expect, it } from "vitest";
import { EscrowStatus } from "@prisma/client";
import { isTerminalState, isValidTransition } from "./escrow-engine";

describe("escrow state transitions", () => {
  it("allows valid transitions", () => {
    expect(
      isValidTransition(EscrowStatus.CREATED, EscrowStatus.AWAITING_PAYMENT)
    ).toBe(true);
    expect(
      isValidTransition(EscrowStatus.FUNDED, EscrowStatus.DELIVERED)
    ).toBe(true);
    expect(
      isValidTransition(EscrowStatus.DISPUTED, EscrowStatus.RESOLVED_REFUND)
    ).toBe(true);
  });

  it("rejects invalid transitions", () => {
    expect(
      isValidTransition(EscrowStatus.AWAITING_PAYMENT, EscrowStatus.COMPLETED)
    ).toBe(false);
    expect(
      isValidTransition(EscrowStatus.REFUNDED, EscrowStatus.SETTLED)
    ).toBe(false);
    expect(
      isValidTransition(EscrowStatus.SETTLED, EscrowStatus.DELIVERED)
    ).toBe(false);
  });
});

describe("escrow terminal states", () => {
  it("identifies terminal statuses", () => {
    expect(isTerminalState(EscrowStatus.SETTLED)).toBe(true);
    expect(isTerminalState(EscrowStatus.REFUNDED)).toBe(true);
    expect(isTerminalState(EscrowStatus.CANCELLED)).toBe(true);
    expect(isTerminalState(EscrowStatus.EXPIRED)).toBe(true);
  });

  it("identifies non-terminal statuses", () => {
    expect(isTerminalState(EscrowStatus.CREATED)).toBe(false);
    expect(isTerminalState(EscrowStatus.FUNDED)).toBe(false);
    expect(isTerminalState(EscrowStatus.DISPUTED)).toBe(false);
  });
});
