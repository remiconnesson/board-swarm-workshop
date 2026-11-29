import { createOrder, listOrders, type CheckoutItem } from "@/lib/checkout/store";

type CheckoutRequestBody = {
  customerId?: string;
  items?: CheckoutItem[];
};

export async function GET() {
  return Response.json({ orders: listOrders() });
}

export async function POST(request: Request) {
  let body: CheckoutRequestBody;
  try {
    body = (await request.json()) as CheckoutRequestBody;
  } catch {
    return Response.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  try {
    const order = createOrder(body.customerId ?? "", body.items ?? []);
    return Response.json({ order }, { status: 201 });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Bad request";
    return Response.json({ error: message }, { status: 400 });
  }
}
