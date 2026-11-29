import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  plugins: [react()],
  // in dev, Vite serves the UI and forwards the WebSocket to the running daemon
  server: { proxy: { '/ws': { target: 'ws://127.0.0.1:8080', ws: true } } },
})
