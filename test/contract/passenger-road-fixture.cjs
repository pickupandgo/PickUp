// This preload is used only for the dedicated disposable passenger contract database.
if (process.env.CONTRACT_PASSENGER_ROAD_FIXTURE !== 'true' ||
    !/^postgresql:\/\/rate_card_test@127\.0\.0\.1:55471\/rate_card_passenger_backend_e2e$/.test(process.env.DATABASE_URL || '') ||
    !process.env.RAZORPAY_KEY_ID?.startsWith('rzp_test_')) {
  throw new Error('Passenger road fixture requires the isolated test process');
}
const actualFetch = global.fetch;
global.fetch = async (url, init) => {
  if (String(url) !== 'https://routes.googleapis.com/directions/v2:computeRoutes') return actualFetch(url, init);
  const requested = JSON.parse(init.body);
  const count = (requested.intermediates?.length ?? 0) + 1;
  return Response.json({ routes: [{ distanceMeters: 8000 * count, duration: '600s',
    polyline: { encodedPolyline: 'oashCsvmuMnAf@' },
    legs: Array.from({ length: count }, () => ({ distanceMeters: 8000 })) }] });
};
