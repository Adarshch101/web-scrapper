#!/usr/bin/env python3
"""
Shopify Scraper

A robust python script to scrape products from any Shopify website.
It supports:
1. API Method: Querying `/products.json` (extremely fast, paginated, outputs full product details).
2. HTML Method: Parsing the `/collections/all` page using BeautifulSoup with fallback heuristics
   for various Shopify themes.
"""

import os
import sys
import json
import csv
import time
import argparse
import logging
from urllib.parse import urlparse, urljoin
import requests
from bs4 import BeautifulSoup

# Setup logging
logging.basicConfig(
    level=logging.INFO,
    format='%(asctime)s [%(levelname)s] %(message)s',
    handlers=[
        logging.StreamHandler(sys.stdout)
    ]
)
logger = logging.getLogger(__name__)

# Common request headers to mimic a browser
HEADERS = {
    'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
    'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,image/webp,*/*;q=0.8',
    'Accept-Language': 'en-US,en;q=0.5',
    'Referer': 'https://www.google.com/'
}

class ShopifyScraper:
    def __init__(self, base_url, delay=1.0):
        self.base_url = self.clean_url(base_url)
        self.delay = delay
        self.session = requests.Session()
        self.session.headers.update(HEADERS)

    def clean_url(self, url):
        """Clean and normalize the base URL."""
        if not url.startswith(('http://', 'https://')):
            url = 'https://' + url
        parsed = urlparse(url)
        # We only need scheme and netloc (domain)
        cleaned = f"{parsed.scheme}://{parsed.netloc}"
        return cleaned

    def scrape_via_api(self):
        """
        Scrapes Shopify products via the standard products.json API.
        Returns a list of parsed products.
        """
        logger.info(f"Attempting API scraping at {self.base_url}/products.json...")
        products = []
        page = 1
        limit = 250

        while True:
            api_url = f"{self.base_url}/products.json?limit={limit}&page={page}"
            logger.info(f"Fetching API page {page}...")
            
            try:
                response = self.session.get(api_url, timeout=15)
                time.sleep(self.delay)

                if response.status_code == 404:
                    logger.warning("Received 404 error. The products.json API might be disabled or blocked.")
                    break
                elif response.status_code != 200:
                    logger.warning(f"Received status code {response.status_code} from API.")
                    break

                # Shopify sometimes redirects to homepage if endpoint is disabled
                if response.url != api_url and '/products.json' not in response.url:
                    logger.warning("Request was redirected away from products.json endpoint.")
                    break

                try:
                    data = response.json()
                except json.JSONDecodeError:
                    logger.warning("Response could not be parsed as JSON. API endpoint may be disabled/blocked.")
                    break

                page_products = data.get('products', [])
                if not page_products:
                    logger.info("No more products returned by API.")
                    break

                logger.info(f"Found {len(page_products)} products on page {page}.")
                for p in page_products:
                    # Flatten product structure for unified output format
                    variants = p.get('variants', [])
                    price = None
                    compare_at_price = None
                    sku = None
                    
                    if variants:
                        price = variants[0].get('price')
                        compare_at_price = variants[0].get('compare_at_price')
                        sku = variants[0].get('sku')

                    images = p.get('images', [])
                    image_url = images[0].get('src') if images else None

                    product_info = {
                        'id': p.get('id'),
                        'title': p.get('title'),
                        'handle': p.get('handle'),
                        'url': f"{self.base_url}/products/{p.get('handle', '')}",
                        'vendor': p.get('vendor'),
                        'product_type': p.get('product_type'),
                        'created_at': p.get('created_at'),
                        'updated_at': p.get('updated_at'),
                        'price': price,
                        'compare_at_price': compare_at_price,
                        'sku': sku,
                        'image_url': image_url,
                        'description': BeautifulSoup(p.get('body_html') or '', 'html.parser').get_text(separator=' ').strip()
                    }
                    products.append(product_info)

                # If we received less than the limit, we're on the last page
                if len(page_products) < limit:
                    break

                page += 1

            except Exception as e:
                logger.error(f"Error fetching API: {e}")
                break

        return products

    def scrape_via_html(self):
        """
        Scrapes products from the store catalog page (/collections/all) using BeautifulSoup.
        Returns a list of parsed products.
        """
        logger.info(f"Falling back to HTML scraping at {self.base_url}/collections/all...")
        products = []
        page = 1

        # Heuristic selectors for product items and details in various Shopify themes
        container_selectors = [
            '.product-card', '.grid-view-item', '.product-grid-item', '.product-item',
            '.card-wrapper', '.product-wrap', '[class*="product-card"]', '[class*="product-item"]',
            '.grid__item', 'div.product'
        ]
        
        title_selectors = [
            '.product-title', '.product-card__title', '.card__heading', '.full-unstyled-link',
            '[class*="title"]', 'h3', 'h2', 'p.title', 'a.product-item__title'
        ]
        
        price_selectors = [
            '.price', '.product-card__price', '.price__container', '.price-item',
            '[class*="price"]', '.money', 'span.price'
        ]

        while True:
            catalog_url = f"{self.base_url}/collections/all?page={page}"
            logger.info(f"Fetching HTML catalog page {page}...")

            try:
                response = self.session.get(catalog_url, timeout=15)
                time.sleep(self.delay)

                if response.status_code != 200:
                    logger.warning(f"Received status code {response.status_code} from HTML page.")
                    break

                soup = BeautifulSoup(response.text, 'html.parser')
                
                # Check for product containers
                product_nodes = []
                for selector in container_selectors:
                    nodes = soup.select(selector)
                    # We want selectors that successfully find elements, but filter out noise
                    if nodes and len(nodes) > 1:
                        product_nodes = nodes
                        logger.debug(f"Found product nodes using selector: {selector}")
                        break

                # If no container selector matched, try to find any link to /products/ as a product wrapper
                if not product_nodes:
                    # Let's search for unique divs that contain links starting with "/products/"
                    product_links = soup.find_all('a', href=lambda h: h and '/products/' in h)
                    seen_parents = set()
                    for link in product_links:
                        parent = link.parent
                        # Go up a few levels to find the item wrapper
                        depth = 0
                        while parent and depth < 3:
                            if parent.name in ['div', 'li'] and parent not in seen_parents:
                                seen_parents.add(parent)
                                product_nodes.append(parent)
                                break
                            parent = parent.parent
                            depth += 1

                if not product_nodes:
                    logger.info(f"No product nodes found on page {page}. Stopping.")
                    break

                logger.info(f"Found {len(product_nodes)} potential product elements on page {page}.")
                page_product_count = 0

                for node in product_nodes:
                    # 1. Extract Product Link/Handle
                    link_node = node.find('a', href=lambda h: h and '/products/' in h)
                    if not link_node:
                        # Try inside node
                        link_node = node if (node.name == 'a' and node.get('href') and '/products/' in node.get('href')) else None
                    
                    if not link_node:
                        continue

                    href = link_node.get('href')
                    full_link = urljoin(self.base_url, href)
                    parsed_link = urlparse(full_link)
                    handle = parsed_link.path.split('/')[-1]

                    # 2. Extract Product Title
                    title = ""
                    for selector in title_selectors:
                        t_node = node.select_one(selector)
                        if t_node:
                            title = t_node.get_text().strip()
                            if title:
                                break
                    if not title and link_node:
                        title = link_node.get_text().strip()
                    if not title:
                        # Fallback to the first non-empty text node
                        title = node.get_text(separator=' ').strip().split('\n')[0]

                    # 3. Extract Price
                    price = ""
                    for selector in price_selectors:
                        p_node = node.select_one(selector)
                        if p_node:
                            price = p_node.get_text().strip()
                            # Clean up multi-line prices or sale badges
                            price = " ".join(price.split())
                            if price:
                                break
                    
                    # 4. Extract Image
                    img_node = node.find('img')
                    image_url = ""
                    if img_node:
                        # Check data-src, src, srcset, etc.
                        image_url = img_node.get('data-src') or img_node.get('src') or img_node.get('data-srcset') or img_node.get('srcset')
                        if image_url:
                            # Clean up protocol-relative URLs
                            if image_url.startswith('//'):
                                image_url = 'https:' + image_url
                            # If it's a srcset list, grab the first element
                            if ',' in image_url:
                                image_url = image_url.split(',')[0].strip().split(' ')[0]
                            image_url = urljoin(self.base_url, image_url)

                    # Deduplicate products on the same page
                    if not any(p['handle'] == handle for p in products):
                        product_info = {
                            'id': None,
                            'title': title,
                            'handle': handle,
                            'url': full_link,
                            'vendor': None,
                            'product_type': None,
                            'created_at': None,
                            'updated_at': None,
                            'price': price,
                            'compare_at_price': None,
                            'sku': None,
                            'image_url': image_url,
                            'description': ""
                        }
                        products.append(product_info)
                        page_product_count += 1

                logger.info(f"Successfully parsed {page_product_count} unique products from page {page}.")
                
                # Check for "Next" button in pagination
                next_button = soup.find('a', href=lambda h: h and 'page=' in h and f'page={page+1}' in h)
                if not next_button:
                    # Let's try general next sibling checks or class contains next
                    next_button = soup.find(class_=lambda c: c and 'next' in c.lower() and ('pagination' in c.lower() or 'pager' in c.lower() or 'nav' in c.lower()))
                    if next_button and next_button.name != 'a':
                        next_button = next_button.find('a')

                # If we couldn't find a next button and successfully found products, try simple URL incrementing
                if not next_button and page_product_count > 0:
                    # If we parsed products, try fetching page+1 blindly. We will stop when page_product_count == 0
                    page += 1
                elif next_button:
                    page += 1
                else:
                    logger.info("No next page navigation found. Scraping complete.")
                    break

            except Exception as e:
                logger.error(f"Error fetching HTML page {page}: {e}")
                break

        return products

    def scrape(self, method='auto'):
        """Scrapes products using the specified method."""
        products = []
        if method in ('auto', 'api'):
            products = self.scrape_via_api()
        
        if not products and method in ('auto', 'html'):
            logger.info("API method failed or returned 0 items. Trying HTML Scraper fallback...")
            products = self.scrape_via_html()

        return products

def save_to_json(products, filepath):
    """Saves products list to a JSON file."""
    with open(filepath, 'w', encoding='utf-8') as f:
        json.dump(products, f, indent=4, ensure_ascii=False)
    logger.info(f"Saved {len(products)} products to JSON: {filepath}")

def save_to_csv(products, filepath):
    """Saves products list to a CSV file."""
    if not products:
        logger.warning("No products to save to CSV.")
        return

    headers = [
        'id', 'title', 'handle', 'url', 'vendor', 'product_type', 
        'created_at', 'updated_at', 'price', 'compare_at_price', 
        'sku', 'image_url', 'description'
    ]

    with open(filepath, 'w', newline='', encoding='utf-8') as f:
        writer = csv.DictWriter(f, fieldnames=headers)
        writer.writeheader()
        for p in products:
            # Safe-guard headers if additional items exist
            row = {h: p.get(h, '') for h in headers}
            writer.writerow(row)
    logger.info(f"Saved {len(products)} products to CSV: {filepath}")

def main():
    parser = argparse.ArgumentParser(description="Shopify Store Product Scraper")
    parser.add_argument('--url', type=str, required=True, help="Base URL of the Shopify store (e.g. https://allbirds.com)")
    parser.add_argument('--output', type=str, default='products', help="Base path for the output file (without extension)")
    parser.add_argument('--format', type=str, choices=['csv', 'json', 'both'], default='both', help="Output format")
    parser.add_argument('--method', type=str, choices=['auto', 'api', 'html'], default='auto', help="Scraping method to use")
    parser.add_argument('--delay', type=float, default=1.0, help="Politeness delay between requests (seconds)")

    args = parser.parse_args()

    logger.info(f"Initializing Shopify scraper for: {args.url}")
    scraper = ShopifyScraper(args.url, delay=args.delay)
    
    start_time = time.time()
    products = scraper.scrape(method=args.method)
    duration = time.time() - start_time

    logger.info(f"Scraping finished. Found {len(products)} total products in {duration:.2f} seconds.")

    if not products:
        logger.warning("No products scraped. Check if the website is a valid public Shopify store, or if bot protection blocked the request.")
        return

    # Create directory for output if it doesn't exist
    out_dir = os.path.dirname(args.output)
    if out_dir and not os.path.exists(out_dir):
        os.makedirs(out_dir)

    if args.format in ('json', 'both'):
        save_to_json(products, f"{args.output}.json")
    if args.format in ('csv', 'both'):
        save_to_csv(products, f"{args.output}.csv")

if __name__ == '__main__':
    main()
