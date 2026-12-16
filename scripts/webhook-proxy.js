// Forwards ONLY the two webhook paths to the backend. Point a public tunnel at this port, never at the backend
// or frontend: the dev profile has password-less resident sign-in and demo accounts.
const http = require('http');

const ALLOWED = /^\/api\/(payments\/webhook\/razorpay|whatsapp\/webhook)(\?.*)?$/;
const backend = { host: '127.0.0.1', port: Number(process.env.SERVER_PORT || 8080) };
const port = Number(process.env.WEBHOOK_PROXY_PORT || 8787);

http.createServer((req, res) => {
  if (!ALLOWED.test(req.url)) {
    res.writeHead(404).end();
    return;
  }
  // The body is piped through untouched, so the providers' signatures still match
  const upstream = http.request({ ...backend, path: req.url, method: req.method, headers: req.headers }, (r) => {
    console.log(`${req.method} ${req.url.split('?')[0]} -> ${r.statusCode}`);
    res.writeHead(r.statusCode, r.headers);
    r.pipe(res);
  });
  upstream.on('error', () => res.writeHead(502).end());
  req.pipe(upstream);
}).listen(port, '127.0.0.1', () => console.log(`Webhook proxy on http://localhost:${port}`));
