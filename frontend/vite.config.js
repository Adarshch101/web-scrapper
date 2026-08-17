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
            req.on('end', async () => {
              try {
                const payload = JSON.parse(body);
                
                // Extract parameters from payload
                const { productId, newPrice, updatedProducts } = payload;
                
                if (!updatedProducts) {
                  throw new Error('Missing updatedProducts in request body');
                }

                // 1. Write updated database states to React src/data/elements_supply.json
                const filePath = path.resolve(__dirname, 'src/data/elements_supply.json');
                fs.writeFileSync(filePath, JSON.stringify(updatedProducts, null, 4), 'utf-8');
                
                // 2. Write to root elements_supply.json (in the workspace root, one level up)
                const rootPath = path.resolve(__dirname, '../elements_supply.json');
                fs.writeFileSync(rootPath, JSON.stringify(updatedProducts, null, 4), 'utf-8');

                // 3. Write to root elements_supply_enriched.json (in the workspace root, if it exists)
                const rootEnrichedPath = path.resolve(__dirname, '../elements_supply_enriched.json');
                if (fs.existsSync(rootEnrichedPath)) {
                  fs.writeFileSync(rootEnrichedPath, JSON.stringify(updatedProducts, null, 4), 'utf-8');
                }

                // 4. Live Shopify API Update Integration
                const shopifyToken = process.env.SHOPIFY_API_TOKEN;
                const shopifyStore = process.env.SHOPIFY_STORE_DOMAIN;
                let shopifyUpdated = false;
                let shopifyMessage = '';

                if (shopifyToken && shopifyStore && productId && newPrice) {
                  try {
                    console.log(`[Shopify API] Fetching variants for Product ID ${productId}...`);
                    const variantsUrl = `https://${shopifyStore}/admin/api/2024-01/products/${productId}/variants.json`;
                    const getRes = await fetch(variantsUrl, {
                      headers: {
                        'X-Shopify-Access-Token': shopifyToken
                      }
                    });
                    
                    if (!getRes.ok) {
                      throw new Error(`Failed to fetch variants from Shopify. Status: ${getRes.status}`);
                    }
                    
                    const getJson = await getRes.json();
                    
                    if (getJson.variants && getJson.variants.length > 0) {
                      const variantId = getJson.variants[0].id;
                      console.log(`[Shopify API] Updating price of Variant ID ${variantId} to $${newPrice}...`);
                      
                      const updateUrl = `https://${shopifyStore}/admin/api/2024-01/variants/${variantId}.json`;
                      const putRes = await fetch(updateUrl, {
                        method: 'PUT',
                        headers: {
                          'X-Shopify-Access-Token': shopifyToken,
                          'Content-Type': 'application/json'
                        },
                        body: JSON.stringify({
                          variant: {
                            id: variantId,
                            price: String(newPrice)
                          }
                        })
                      });
                      
                      if (!putRes.ok) {
                        throw new Error(`Failed to update price on Shopify. Status: ${putRes.status}`);
                      }
                      
                      shopifyUpdated = true;
                      shopifyMessage = `Product ID ${productId} successfully synced with Shopify Store.`;
                      console.log(`[Shopify API] Successfully updated price on live store.`);
                    } else {
                      throw new Error(`No variants found for product ID ${productId}`);
                    }
                  } catch (shopifyErr) {
                    console.error('[Shopify API Error] Sync failed:', shopifyErr.message);
                    shopifyMessage = `Local DB updated, but Shopify sync failed: ${shopifyErr.message}`;
                  }
                } else {
                  shopifyMessage = 'Local DB updated. (Shopify sync skipped: credentials not configured)';
                }
                
                res.writeHead(200, { 
                  'Content-Type': 'application/json',
                  'Access-Control-Allow-Origin': '*' 
                });
                res.end(JSON.stringify({ 
                  success: true, 
                  message: 'Prices saved successfully across all database files',
                  shopifySynced: shopifyUpdated,
                  shopifyMessage
                }));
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
