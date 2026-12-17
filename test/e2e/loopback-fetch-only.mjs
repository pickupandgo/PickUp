const localOrigins = new Set(
  [process.env.AUTH_JWKS_URL, process.env.RAZORPAY_API_BASE_URL].map((value) => {
    const url = new URL(value);
    if (url.protocol !== 'http:' || url.hostname !== '127.0.0.1') {
      throw new Error('The E2E HTTP fixtures must run on IPv4 loopback');
    }
    return url.origin;
  }),
);

const fetchFromNode = globalThis.fetch;
globalThis.fetch = (input, options) => {
  const url = new URL(input instanceof Request ? input.url : input);
  if (!localOrigins.has(url.origin)) {
    throw new Error('Outbound HTTP is disabled during the local E2E suite');
  }
  return fetchFromNode(input, { ...options, redirect: 'error' });
};
