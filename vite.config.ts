import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

const localServer = { host: '127.0.0.1', port: 5173, strictPort: true }

export default defineConfig({ plugins: [react()], server: localServer, preview: localServer })
