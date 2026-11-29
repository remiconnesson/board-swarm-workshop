import assert from "node:assert/strict";
import { beforeEach, describe, it } from "node:test";
import { createOrder, listOrders, resetOrders } from "./store";

describe("checkout store", () => {
  beforeEach(() => {
    resetOrders();
  });

  it("creates an order and calculates totalCents", () => {
    const order = createOrder("cust_1", [
      { sku: "burger", quantity: 2, unitPriceCents: 1200 },
      { sku: "fries", quantity: 1, unitPriceCents: 450 },
    ]);

    assert.equal(order.totalCents, 2850);
    assert.equal(listOrders().length, 1);
  });

  it("rejects empty item lists", () => {
    assert.throws(() => createOrder("cust_1", []), /at least one item/);
  });
});
