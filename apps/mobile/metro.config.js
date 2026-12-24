const { request } = require("node:http");
const { getDefaultConfig } = require("expo/metro-config");

const config = getDefaultConfig(__dirname);
config.resolver.assetExts.push("pmtiles");

// Todo lo que sigue es solo para verla en el navegador (`npm run web`), que sirve para probar.
// SQLite corre como WebAssembly y necesita dos cabeceras.
config.resolver.assetExts.push("wasm");
config.server.enhanceMiddleware = (metro) => (incoming, outgoing, next) => {
  if (incoming.url.startsWith("/v1/")) return forward(incoming, outgoing);
  outgoing.setHeader("Cross-Origin-Embedder-Policy", "credentialless");
  outgoing.setHeader("Cross-Origin-Opener-Policy", "same-origin");
  return metro(incoming, outgoing, next);
};

/** El navegador no deja llamar a otro puerto, así que los pedidos pasan por acá. */
function forward(incoming, outgoing) {
  const call = request({ host: "127.0.0.1", port: 8080, path: incoming.url, headers: incoming.headers }, (answer) => {
    outgoing.writeHead(answer.statusCode, answer.headers);
    answer.pipe(outgoing);
  });
  call.on("error", () => outgoing.writeHead(502).end());
  call.end();
}

module.exports = config;
