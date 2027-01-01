// A stand-in for Razorpay's API, for the automatic tests and for trying the site without a Razorpay account.
// Alone: `npx tsx test-razorpay.ts 4120`, then start the server with RAZORPAY_KEY_ID=rzp_test_x, RAZORPAY_KEY_SECRET=x
// and RAZORPAY_TEST_API_URL=http://127.0.0.1:4120. The real payment window still needs real test keys.
import { createHmac } from 'node:crypto';
import http from 'node:http';
import { pathToFileURL } from 'node:url';

export type FakePayment = { id: string; status: 'created' | 'authorized' | 'captured' | 'failed'; created_at: number; acquirer_data?: { rrn: string } };
type FakeOrder = { id: string; amount: number; currency: string; receipt: string; status: string; amount_paid: number; request: any; payments: FakePayment[] };

export const startRazorpay = async (port: number) => {
  const orders = new Map<string, FakeOrder>();
  const fake = {
    orders,
    /** down: errors. slow: never answers. refused: wrong keys. */
    mode: 'ok' as 'ok' | 'down' | 'slow' | 'refused',
    /** What happens when someone pays. Only a captured payment makes the order paid. */
    pay(id: string, status: FakePayment['status'] = 'captured', { amount, at = Date.now() }: { amount?: number; at?: number } = {}) {
      const order = orders.get(id)!;
      const n = order.payments.length + 1;
      order.payments.push({ id: `pay_${id.slice(6)}_${n}`, status, created_at: Math.floor(at / 1000), acquirer_data: { rrn: `5${String(Date.now()).slice(-8)}${String(n).padStart(3, '0')}` } });
      order.status = status === 'captured' ? 'paid' : 'attempted';
      if (status === 'captured') order.amount_paid = amount ?? order.amount;
    },
    /** The body and signature of the message Razorpay sends after a payment */
    webhook(id: string, secret: string) {
      const { payments: _, request: __, ...entity } = orders.get(id)!;
      const body = JSON.stringify({ event: 'order.paid', payload: { order: { entity } } });
      return { body, signature: createHmac('sha256', secret).update(body).digest('hex') };
    },
    close: () => server.close()
  };
  const server = http.createServer(async (req, res) => {
    let raw = '';
    for await (const chunk of req) raw += chunk;
    const answer = (code: number, body: unknown) => { res.writeHead(code, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(body)); };
    const [, version, , id, part] = new URL(req.url!, 'http://x').pathname.split('/');
    if (version === 'control') { // used by browser tests: {"mode":"down"} or {"pay":"order_1","status":"captured"}
      const { mode, pay, status, ...options } = JSON.parse(raw || '{}');
      if (mode) fake.mode = mode;
      if (pay) fake.pay(pay, status, options);
      return answer(200, [...orders.values()]);
    }
    if (fake.mode === 'slow') return;
    if (fake.mode === 'down') return answer(502, { error: { code: 'SERVER_ERROR', description: 'down' } });
    if (fake.mode === 'refused') return answer(401, { error: { code: 'BAD_REQUEST_ERROR', description: 'Authentication failed' } });
    if (req.method === 'POST') {
      const request = JSON.parse(raw);
      const order: FakeOrder = { id: `order_${Date.now().toString(36)}${orders.size + 1}`, amount: request.amount, currency: request.currency, receipt: request.receipt, status: 'created', amount_paid: 0, request, payments: [] };
      orders.set(order.id, order);
      return answer(200, order);
    }
    if (!id) return answer(200, { items: [] });
    const order = orders.get(id);
    if (!order) return answer(400, { error: { code: 'BAD_REQUEST_ERROR', description: 'The id provided does not exist' } });
    answer(200, part === 'payments' ? { items: order.payments } : order);
  });
  await new Promise<void>(resolve => server.listen(port, '127.0.0.1', resolve));
  return fake;
};

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  const port = Number(process.argv[2]) || 4110;
  startRazorpay(port).then(() => console.log(`Razorpay stand-in on http://127.0.0.1:${port}`));
}
