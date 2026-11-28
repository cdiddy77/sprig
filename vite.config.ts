import { defineConfig } from 'vite'

// A relative base lets the built app run from any path (for example GitHub Pages).
export default defineConfig({
  base: './',
  build: { target: 'es2022' },
  worker: { format: 'es' },
  // The dev server accepts requests through Tailscale (`tailscale serve`), so a
  // phone on the same tailnet can open the app. This does not change the built app.
  // The host is the IPv4 loopback address, because `tailscale serve` connects to it.
  // The server stays private to this machine: only the Tailscale proxy reaches it.
  server: { host: '127.0.0.1', allowedHosts: ['.ts.net'] },
})
