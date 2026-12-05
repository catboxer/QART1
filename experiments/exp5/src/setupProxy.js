// Dev-only (react-scripts start; ignored by `npm run build`).
// `netlify dev` proxies this dev server and was returning decompressed bodies
// while keeping the upstream `Content-Encoding: br` header, which the browser
// rejects (ERR_CONTENT_DECODING_FAILED -> blank page). Dropping
// Accept-Encoding makes webpack-dev-server send uncompressed responses.
module.exports = function (app) {
  app.use((req, _res, next) => {
    delete req.headers['accept-encoding'];
    next();
  });
};
