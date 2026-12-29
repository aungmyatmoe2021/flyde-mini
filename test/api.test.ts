import { beforeEach, describe, expect, it } from "vitest";
import { app, WEBHOOK_SECRET } from "../src/app";
import { db, resetDb } from "../src/db";

beforeEach(() => resetDb());

const post = (path: string, body: unknown, headers: Record<string, string> = {}) =>
  app.request(path, {
    method: "POST",
    headers: { "content-type": "application/json", ...headers },
    body: JSON.stringify(body),
  });

describe("API", () => {
  it("lists products", async () => {
    const res = await app.request("/products");
    expect(res.status).toBe(200);
    const json = (await res.json()) as { data: unknown[] };
    expect(json.data.length).toBe(4);
  });

  it("refuses to place an order without a user", async () => {
    const res = await post("/orders", { lines: [{ productId: 1, quantity: 1 }] });
    expect(res.status).toBe(401);
  });

  it("places an order at the standard price for a first-time customer", async () => {
    const res = await post(
      "/orders",
      { lines: [{ productId: 1, quantity: 1 }] },
      { "x-user-id": "u_alice" },
    );
    expect(res.status).toBe(201);
    const json = (await res.json()) as { data: { total: string; status: string } };
    expect(json.data.status).toBe("pending");
    expect(json.data.total).toBe("153.99");
  });

  it("rejects an unknown product", async () => {
    const res = await post(
      "/orders",
      { lines: [{ productId: 999, quantity: 1 }] },
      { "x-user-id": "u_alice" },
    );
    expect(res.status).toBe(400);
  });

  it("does not allow a user to view another customer's order", async () => {
    const created = await post(
      "/orders",
      { lines: [{ productId: 1, quantity: 1 }] },
      { "x-user-id": "u_alice" },
    );
    const { data } = (await created.json()) as { data: { id: number } };

    const ownerResponse = await app.request(`/orders/${data.id}`, {
      headers: { "x-user-id": "u_alice" },
    });
    const otherUserResponse = await app.request(`/orders/${data.id}`, {
      headers: { "x-user-id": "u_bob" },
    });

    expect(ownerResponse.status).toBe(200);
    expect(otherUserResponse.status).toBe(404);
  });

  it("awards referral credit only once for the referred customer's first order", async () => {
    const createOrder = async () => {
      const response = await post(
        "/orders",
        { lines: [{ productId: 1, quantity: 1 }] },
        { "x-user-id": "u_bob" },
      );
      const { data } = (await response.json()) as { data: { id: number } };
      return data.id;
    };
    const payOrder = (orderId: number) =>
      post(
        "/webhooks/payment",
        { orderId, paymentId: `payment-${orderId}`, status: "paid" },
        { "x-webhook-secret": WEBHOOK_SECRET },
      );

    const firstOrderId = await createOrder();
    expect((await payOrder(firstOrderId)).status).toBe(200);
    expect((await payOrder(firstOrderId)).status).toBe(200);
    expect(db.users.find((user) => user.id === "u_alice")?.credit).toBe("5.00");

    const secondOrderId = await createOrder();
    expect((await payOrder(secondOrderId)).status).toBe(200);
    expect(db.users.find((user) => user.id === "u_alice")?.credit).toBe("5.00");
  });
});
