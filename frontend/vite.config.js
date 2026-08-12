import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import fs from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'

const __filename = fileURLToPath(import.meta.url)
const __dirname = path.dirname(__filename)

// https://vite.dev/config/
export default defineConfig({
  plugins: [
    react(), 
    tailwindcss(),
    {
      name: 'save-prices-api',
      configureServer(server) {
        server.middlewares.use((req, res, next) => {
          // Normalize URL to handle potential queries or formatting variations
          const requestUrl = req.url ? req.url.split('?')[0] : '';
          
          if (requestUrl === '/api/save-prices' && req.method === 'POST') {
            let body = '';
            req.on('data', chunk => {
              body += chunk;
            });
            req.on('end', () => {
              try {
                const data = JSON.parse(body);
                
                // 1. Write to React src/data/elements_supply.json
                const filePath = path.resolve(__dirname, 'src/data/elements_supply.json');
                fs.writeFileSync(filePath, JSON.stringify(data, null, 4), 'utf-8');
                
                // 2. Write to root elements_supply.json (in the workspace root, one level up)
                const rootPath = path.resolve(__dirname, '../elements_supply.json');
                fs.writeFileSync(rootPath, JSON.stringify(data, null, 4), 'utf-8');

                // 3. Write to root elements_supply_enriched.json (in the workspace root, if it exists)
                const rootEnrichedPath = path.resolve(__dirname, '../elements_supply_enriched.json');
                if (fs.existsSync(rootEnrichedPath)) {
                  fs.writeFileSync(rootEnrichedPath, JSON.stringify(data, null, 4), 'utf-8');
                }
                
                res.writeHead(200, { 
                  'Content-Type': 'application/json',
                  'Access-Control-Allow-Origin': '*' 
                });
                res.end(JSON.stringify({ success: true, message: 'Prices saved successfully across all database files' }));
              } catch (err) {
                res.writeHead(500, { 
                  'Content-Type': 'application/json',
                  'Access-Control-Allow-Origin': '*'
                });
                res.end(JSON.stringify({ success: false, error: err.message }));
              }
            });
          } else {
            next();
          }
        });
      }
    }
  ],
})
