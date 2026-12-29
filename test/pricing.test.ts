import { describe, expect, it } from "vitest";
import { db, resetDb } from "../src/db";
import {
  computeTotals,
  isPriceLockActive,
  lastSinglePenDispatch,
} from "../src/lib/pricing";
import type { Order } from "../src/types";

const DAY = 24 * 60 * 60 * 1000;
const now = new Date("2027-01-20T10:00:00Z");

describe("lastSinglePenDispatch", () => {
  it("returns the most recent single-pen dispatch", () => {
    const orders: Order[] = [
      {
        id: 2,
        userId: "u_alice",
        status: "dispatched",
        lines: [{ productId: 1, quantity: 1, unitPrice: "109.00" }],
        subtotal: "109.00",
        vat: "0.00",
        delivery: "4.99",
        total: "113.99",
        createdAt: new Date("2027-01-10T09:00:00Z"),
        dispatchedAt: new Date("2027-01-10T09:00:00Z"),
        paymentId: null,
      },
      {
        id: 1,
        userId: "u_alice",
        status: "dispatched",
        lines: [{ productId: 1, quantity: 1, unitPrice: "109.00" }],
        subtotal: "109.00",
        vat: "0.00",
        delivery: "4.99",
        total: "113.99",
        createdAt: new Date("2027-01-15T09:00:00Z"),
        dispatchedAt: new Date("2027-01-15T09:00:00Z"),
        paymentId: null,
      },
    ];

    expect(lastSinglePenDispatch(orders, db.products)?.toISOString()).toBe(
      "2027-01-15T09:00:00.000Z",
    );
  });
});

describe("isPriceLockActive", () => {
  it("is off when there was no previous single pen", () => {
    expect(isPriceLockActive(null, now)).toBe(false);
  });
  it("is on 24 days after dispatch", () => {
    expect(isPriceLockActive(new Date(now.getTime() - 24 * DAY), now)).toBe(true);
  });
  it("expires exactly 25 days after dispatch", () => {
    expect(isPriceLockActive(new Date(now.getTime() - 25 * DAY), now)).toBe(false);
  });
  it("is off 25 days and 1 hour after dispatch", () => {
    const dispatched = new Date(now.getTime() - 25 * DAY - 60 * 60 * 1000);
    expect(isPriceLockActive(dispatched, now)).toBe(false);
  });
});

describe("computeTotals", () => {
  resetDb();

  it("adds delivery to a zero-VAT order", () => {
    const t = computeTotals(
      [{ productId: 1, quantity: 1, unitPrice: "109.00" }],
      db.products,
      "4.99",
    );
    expect(t).toEqual({
      subtotal: "109.00",
      vat: "0.00",
      delivery: "4.99",
      total: "113.99",
    });
  });

  it("works out the VAT included in a 20% item", () => {
    const t = computeTotals(
      [{ productId: 3, quantity: 1, unitPrice: "12.00" }],
      db.products,
      "4.99",
    );
    expect(t.vat).toBe("2.00");
    expect(t.total).toBe("16.99");
  });
});
