if (location.hostname === 'hedgerow.lol') {
  const beacon = document.createElement('script');
  beacon.defer = true;
  beacon.src = 'https://static.cloudflareinsights.com/beacon.min.js';
  beacon.dataset.cfBeacon = '{"token": "f5d18e98ca454772a8dfcd12829cda56"}';
  document.head.append(beacon);
}
