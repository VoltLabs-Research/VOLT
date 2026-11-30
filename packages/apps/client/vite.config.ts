import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import basicSsl from '@vitejs/plugin-basic-ssl';
import voltWebRuntime from '@volt/web-runtime/vite';
import { readableConfig } from '@pollium/readable-react/app/vite';
import fs from 'node:fs';
import path from 'node:path';

export default defineConfig(({ mode }) => {
    const env = loadEnv(mode, __dirname, '');
    const backendTarget = env.VITE_PROXY_API_URL || env.VITE_SERVER_ENDPOINT || 'http://127.0.0.1:8000';
    // Trusted certs from scripts/dev-certs.sh (service workers reject self-signed ones); basic-ssl otherwise.
    const certDir = path.resolve(__dirname, '.certs');
    const devCerts = fs.existsSync(path.join(certDir, 'cert.pem'))
        ? { cert: fs.readFileSync(path.join(certDir, 'cert.pem')), key: fs.readFileSync(path.join(certDir, 'key.pem')) }
        : null;

    return readableConfig({
        base: '/',
        plugins: [react(), tailwindcss(), voltWebRuntime(), ...(devCerts ? [] : [basicSsl()])],
        server: {
            host: '0.0.0.0',
            ...(devCerts ? { https: devCerts } : {}),
            allowedHosts: ['5173--main--volt-development--rodyherrera--frda5i519n648.pit-1.try.coder.app'],
            port: 5170,
            strictPort: true
        },
        resolve: {
            dedupe: ['lucide-react', 'framer-motion', '@floating-ui/react', 'recharts']
        }
    }, {
        api: backendTarget,
        // VOLT's routes carry /api, so the proxy sends them as they are.
        apiPrefix: '/api',
        // The live channel is still socket.io until it moves to Readable's gateways.
        proxy: { '/socket.io': { ws: true } },
        root: __dirname
    });
});
