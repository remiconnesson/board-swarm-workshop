export type CheckoutItem = {
  sku: string;
  quantity: number;
  unitPriceCents: number;
};

export type Order = {
  id: string;
  customerId: string;
  items: CheckoutItem[];
  totalCents: number;
  createdAt: string;
};

const orders: Order[] = [];

export function createOrder(customerId: string, items: CheckoutItem[]): Order {
  if (!customerId.trim()) {
    throw new Error("customerId is required");
  }
  if (items.length === 0) {
    throw new Error("at least one item is required");
  }

  const totalCents = items.reduce((sum, item) => {
    if (item.quantity <= 0 || item.unitPriceCents < 0) {
      throw new Error(`invalid item ${item.sku}`);
    }
    return sum + item.quantity * item.unitPriceCents;
  }, 0);

  const order: Order = {
    id: `ord_${Date.now().toString(36)}_${orders.length + 1}`,
    customerId,
    items,
    totalCents,
    createdAt: new Date().toISOString(),
  };

  orders.push(order);
  return order;
}

export function listOrders(): Order[] {
  return [...orders];
}

export function resetOrders(): void {
  orders.length = 0;
}
