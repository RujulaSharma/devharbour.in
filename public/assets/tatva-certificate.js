window.DevHarbourCertificateWorkspace.mount({
  event: 'tatva',
  endpoint: '/api/tatva-certificate',
  verify: '/api/certificates/verify/',
  idPattern: /^TA-26-[A-F0-9]{24}$/,
  page: '/tatva-certificate/',
  filename: 'TATVA-2026-Participation.pdf',
});
