'use strict';
const QR = require('qrcode-terminal/vendor/QRCode');
module.exports = function qr(data) {
  const q = new QR(-1, 0);
  q.addData(data);
  q.make();
  const side = q.getModuleCount() + 8;
  let d = '';
  q.modules.forEach((row, y) =>
    row.forEach((b, x) => {
      if (b) d += 'M' + (x + 4) + ' ' + (y + 4) + 'h1v1h-1Z';
    }),
  );
  return (
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' +
    side +
    ' ' +
    side +
    '" shape-rendering="crispEdges"><rect width="100%" height="100%" fill="white"/><path fill="#102632" d="' +
    d +
    '"/></svg>'
  );
};
