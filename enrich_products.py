#!/usr/bin/env python3
"""
Product Search Enricher using DDGS and Live Page Price Parser

Performs web searches for Shopify product titles, gathers top 10 results,
verifies that they are exact matches using dimension check and keyword overlap.
If price is not in the search snippet, it fetches the page HTML and extracts the price
from JSON-LD, meta tags, or common CSS classes.
"""

import os
import sys
import json
import time
import re
import random
import logging
import argparse
from urllib.parse import urlparse
import requests
from bs4 import BeautifulSoup
from ddgs import DDGS

# Setup logging
logging.basicConfig(
    level=logging.INFO,
    format='%(asctime)s [%(levelname)s] %(message)s',
    handlers=[
        logging.StreamHandler(sys.stdout)
    ]
)
logger = logging.getLogger(__name__)

# Headers to mimic a browser
HEADERS = {
    'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
    'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
    'Accept-Language': 'en-US,en;q=0.5'
}

# Stopwords for exact match verification
STOPWORDS = {
    'a', 'an', 'the', 'of', 'and', 'for', 'in', 'on', 'with', 'to', 'at', 'by', 
    'from', 'up', 'about', 'into', 'over', 'after', 'cs', 'case', 'pack', 'pkg',
    'or', 'but', 'is', 'are', 'was', 'were', 'be', 'been', 'being', 'this', 'that'
}

def clean_and_tokenize(text):
    """Clean text by removing punctuation and split into lowercase words, substituting 'x' as a separator."""
    if not text:
        return set()
    # Replace 'x' when it is next to a digit (e.g. 6.5x9.5 -> 6.5 9.5) to fix boundaries
    text_clean = re.sub(r'(\d)\s*x\s*(\d)', r'\1 \2', text.lower())
    cleaned = re.sub(r'[^\w\s\.]', ' ', text_clean)
    words = cleaned.split()
    return {w for w in words if w not in STOPWORDS and len(w) > 0}

def extract_numbers_and_dimensions(text):
    """Extract numbers, decimals, and size specifiers (like 2.75, 21, 4mil)."""
    if not text:
        return set()
    text_clean = re.sub(r'(\d)\s*x\s*(\d)', r'\1 \2', text.lower())
    numbers = re.findall(r'\b\d+(?:\.\d+)?\b', text_clean)
    units = re.findall(r'\b\d+(?:\.\d+)?(?:mil|oz|lb|g|cs|in|mm|cm)\b', text_clean)
    return set(numbers + units)

def parse_dimensions(text):
    """
    Extract dimensional tuples, e.g. "6.5\" x 9.5\"" -> {(6.5, 9.5)}
    Handles 2D and 3D measurements.
    """
    if not text:
        return set()
    # Normalize text by stripping quotes, inch symbols, and spaces
    normalized = text.lower()
    normalized = re.sub(r'[\"\']', '', normalized)
    normalized = re.sub(r'\bin\b', '', normalized)
    # Match number sequences separated by 'x'
    matches = re.findall(r'\b\d+(?:\.\d+)?(?:\s*x\s*\d+(?:\.\d+)?){1,2}\b', normalized)
    dims = []
    for m in matches:
        parts = [float(p.strip()) for p in m.split('x') if p.strip()]
        if len(parts) >= 2:
            dims.append(tuple(parts))
    return set(dims)

def is_exact_match(product_title, result_title, result_desc):
    """
    Verifies that a search result is an exact match for the product title.
    1. Dimension Check: Dimension values (e.g. 6.5x9.5) must strictly intersect.
    2. Numbers/Dimensions check: All numbers/units in the product title must exist in the result.
    3. Keyword overlap: At least 65% of product title words must overlap with the result title + body.
    """
    p_title_words = clean_and_tokenize(product_title)
    if not p_title_words:
        return False
        
    result_text = f"{result_title or ''} {result_desc or ''}"
    r_words = clean_and_tokenize(result_text)
    
    # 1. Strict Dimension Checks
    p_dims = parse_dimensions(product_title)
    r_title_dims = parse_dimensions(result_title)
    
    if p_dims:
        # If product title has dimensions, the result must match
        if not r_title_dims:
            # Fallback to search body/description dimensions
            r_body_dims = parse_dimensions(result_desc)
            if not p_dims.intersection(r_body_dims):
                logger.debug(f"Dimension mismatch: Product dimensions {p_dims} not found in search description {r_body_dims}")
                return False
        else:
            # Both have dimensions, they must strictly match/intersect
            if not p_dims.intersection(r_title_dims):
                logger.debug(f"Dimension mismatch: Product dimensions {p_dims} do not match result title dimensions {r_title_dims}")
                return False
    elif r_title_dims:
        # Product has no dimensions but search title lists dimensions -> sizing mismatch
        logger.debug(f"Dimension mismatch: Product has no dimensions, but result title lists {r_title_dims}")
        return False

    # 2. Number/Dimension check
    p_nums = extract_numbers_and_dimensions(product_title)
    r_nums = extract_numbers_and_dimensions(result_text)
    
    for num in p_nums:
        if num not in r_nums:
            try:
                float_val = float(num)
                matched = False
                for r_num in r_nums:
                    try:
                        if abs(float(r_num) - float_val) < 0.001:
                            matched = True
                            break
                    except ValueError:
                        continue
                if not matched:
                    logger.debug(f"Dimension mismatch: Number '{num}' not found in search result numbers {r_nums}")
                    return False
            except ValueError:
                logger.debug(f"Dimension mismatch: Number/unit '{num}' not found in search result numbers {r_nums}")
                return False

    # 3. Keyword overlap check
    overlap = p_title_words.intersection(r_words)
    overlap_ratio = len(overlap) / len(p_title_words)
    
    logger.debug(f"Overlap check: '{product_title}' VS '{result_title}' - Ratio: {overlap_ratio:.2f}")
    return overlap_ratio >= 0.65

def extract_price_from_snippet(text):
    """Extract price value (e.g., $12.34 or $12) from snippet using regex, ignoring $0.00."""
    if not text:
        return None
    matches = re.findall(r'\$\d+(?:\.\d{2})?', text)
    for price in matches:
        if price not in ("$0.00", "$0", "$0.0"):
            return price
    return None

def fetch_price_from_url(url, timeout=3.5):
    """
    Fetches the destination URL and parses it using BeautifulSoup.
    Attempts to extract the product price from JSON-LD schema, meta elements, or CSS classes,
    ignoring cart subtotals ($0.00).
    """
    try:
        logger.debug(f"Fetching page to extract price: {url}")
        response = requests.get(url, headers=HEADERS, timeout=timeout)
        if response.status_code != 200:
            return None
            
        soup = BeautifulSoup(response.text, 'html.parser')
        
        # Heuristic 1: Look in JSON-LD structured data (Product Schema)
        for script in soup.find_all('script', type='application/ld+json'):
            try:
                data = json.loads(script.string or '')
                items = data if isinstance(data, list) else [data]
                for item in items:
                    if not isinstance(item, dict):
                        continue
                    if item.get('@type') == 'Product' or 'offers' in item:
                        offers = item.get('offers', {})
                        if isinstance(offers, dict) and 'price' in offers:
                            p = f"${offers['price']}"
                            if p not in ("$0.00", "$0", "$0.0"):
                                return p
                        elif isinstance(offers, list) and len(offers) > 0 and 'price' in offers[0]:
                            p = f"${offers[0]['price']}"
                            if p not in ("$0.00", "$0", "$0.0"):
                                return p
            except Exception:
                continue

        # Heuristic 2: Look in HTML meta tags
        meta_selectors = [
            ('property', 'product:price:amount'),
            ('name', 'twitter:data1'),
            ('property', 'og:price:amount'),
            ('itemprop', 'price')
        ]
        for name, val in meta_selectors:
            meta_tag = soup.find('meta', {name: val})
            if meta_tag:
                content = meta_tag.get('content')
                if content:
                    prices = re.findall(r'\d+(?:\.\d+)?', content)
                    if prices:
                        p = f"${prices[0]}"
                        if p not in ("$0.00", "$0", "$0.0"):
                            return p

        # Heuristic 3: Check common price class selectors and custom data attributes
        price_selectors = [
            '[data-pc-price]', '[data-pb-unit]', '.es-pdp__price',
            '.price', '.amount', '.product-price', '[class*="price-item"]', 
            '.price-item', '[class*="current-price"]', '.current-price'
        ]
        for selector in price_selectors:
            elements = soup.select(selector)
            for el in elements:
                txt = el.get_text().strip()
                prices = re.findall(r'\$\d+(?:\.\d{2})?', txt)
                for p in prices:
                    if p not in ("$0.00", "$0", "$0.0"):
                        return p

        # Heuristic 4: Direct text regex match, scanning for first non-zero price
        text_content = soup.get_text()
        prices = re.findall(r'\$\d+(?:\.\d{2})?', text_content)
        for p in prices:
            if p not in ("$0.00", "$0", "$0.0"):
                return p
            
    except Exception as e:
        logger.debug(f"Failed to fetch price from URL {url}: {e}")
        
    return None

def get_domain(url):
    """Extract clean domain name (e.g., amazon.com) from URL."""
    try:
        parsed = urlparse(url)
        domain = parsed.netloc
        if domain.startswith('www.'):
            domain = domain[4:]
        return domain
    except Exception:
        return ""

def search_product(product, delay_range=(2.5, 4.5)):
    """
    Searches DuckDuckGo (via DDGS) for the product title.
    Returns a list of top 10 exact-matching search results.
    """
    title = product.get('title', '')
    if not title:
        return []

    clean_title = title.replace('"', ' ').replace("'", ' ').strip()
    query = f'"{clean_title}"'
    logger.info(f"Searching: {query}")
    
    results = []
    raw_results = []
    
    try:
        with DDGS() as ddgs:
            raw_results = list(ddgs.text(query, max_results=20))
    except Exception as e:
        logger.warning(f"Quoted query issues: {e}. Retrying unquoted...")
        try:
            time.sleep(random.uniform(*delay_range))
            with DDGS() as ddgs:
                raw_results = list(ddgs.text(clean_title, max_results=20))
        except Exception as ex:
            logger.error(f"Search failed: {ex}")
            return None

    # Filter results for exact matching
    matched_results = []
    for res in raw_results:
        res_title = res.get('title', '')
        res_body = res.get('body', '')
        res_url = res.get('href', '')
        
        if is_exact_match(title, res_title, res_body):
            matched_results.append(res)

    # Unquoted search fallback
    if not matched_results and query != clean_title:
        logger.info(f"Quoted search returned 0 matches. Retrying unquoted fallback...")
        try:
            time.sleep(random.uniform(*delay_range))
            with DDGS() as ddgs:
                raw_results = list(ddgs.text(clean_title, max_results=20))
            for res in raw_results:
                res_title = res.get('title', '')
                res_body = res.get('body', '')
                res_url = res.get('href', '')
                if is_exact_match(title, res_title, res_body):
                    matched_results.append(res)
        except Exception as e:
            logger.error(f"Unquoted search fallback failed: {e}")

    # Build final list (up to 10), fetching prices if not in snippet
    # Limit live URL price fetches to top 3 to prevent script from running too slowly
    url_price_fetch_limit = 3
    url_price_fetched_count = 0

    for res in matched_results:
        if len(results) >= 10:
            break
            
        res_title = res.get('title', '')
        res_body = res.get('body', '')
        res_url = res.get('href', '')
        
        website = get_domain(res_url)
        price = extract_price_from_snippet(res_body) or extract_price_from_snippet(res_title)
        
        # If no price found in snippet, fetch from URL (up to limit)
        if not price and url_price_fetched_count < url_price_fetch_limit:
            price = fetch_price_from_url(res_url)
            url_price_fetched_count += 1
            # Add a slight politeness delay between fetches
            time.sleep(0.5)

        results.append({
            'website': website,
            'title': res_title,
            'price': price,
            'url': res_url
        })
        logger.debug(f"Final match: [{website}] {res_title} (Price: {price})")

    time.sleep(random.uniform(*delay_range))
    logger.info(f"Collected {len(results)} exact-match results for '{title}'.")
    return results

def load_products(filepath):
    """Loads products from JSON file."""
    if not os.path.exists(filepath):
        logger.error(f"Product file not found: {filepath}")
        sys.exit(1)
    with open(filepath, 'r', encoding='utf-8') as f:
        return json.load(f)

def save_products(products, filepath):
    """Saves products to JSON file."""
    with open(filepath, 'w', encoding='utf-8') as f:
        json.dump(products, f, indent=4, ensure_ascii=False)

def main():
    parser = argparse.ArgumentParser(description="Google/Web Search Product Enriched script with HTML Price Parser")
    parser.add_argument('--input', type=str, default='elements_supply.json', help="Input JSON file path")
    parser.add_argument('--output', type=str, default='elements_supply_enriched.json', help="Output JSON file path")
    parser.add_argument('--limit', type=str, default='10', help="Number of products to process (use 'all' for all)")
    parser.add_argument('--delay-min', type=float, default=2.5, help="Minimum delay between requests")
    parser.add_argument('--delay-max', type=float, default=4.5, help="Maximum delay between requests")

    args = parser.parse_args()

    products = load_products(args.input)
    logger.info(f"Loaded {len(products)} products from {args.input}")

    enriched_products = []
    processed_ids = set()
    
    if os.path.exists(args.output):
        try:
            enriched_products = load_products(args.output)
            processed_ids = {p.get('id') for p in enriched_products if 'search_results' in p and p.get('id') is not None}
            logger.info(f"Resuming progress: {len(processed_ids)} products already enriched in {args.output}")
        except Exception as e:
            logger.warning(f"Could not load existing progress file {args.output}: {e}. Starting fresh.")
            enriched_products = []

    enriched_dict = {p.get('id'): p for p in enriched_products if p.get('id') is not None}

    # Determine limit
    limit = len(products)
    if args.limit.lower() != 'all':
        try:
            limit = int(args.limit)
        except ValueError:
            logger.error(f"Invalid limit value: {args.limit}")
            sys.exit(1)

    processed_count = 0
    errors_count = 0
    consecutive_blocks = 0

    for idx, product in enumerate(products):
        if processed_count >= limit:
            logger.info(f"Limit of {limit} products reached. Stopping.")
            break

        product_id = product.get('id')
        if product_id in processed_ids:
            if product_id not in enriched_dict:
                match_p = next((p for p in enriched_products if p.get('id') == product_id), None)
                if match_p:
                    enriched_dict[product_id] = match_p
            continue

        logger.info(f"[{processed_count + 1}/{limit}] Processing: {product.get('title')} (ID: {product_id})")
        
        # Search web
        results = search_product(product, delay_range=(args.delay_min, args.delay_max))
        
        if results is None:
            logger.warning("Search rate-limited. Pausing to cool off...")
            consecutive_blocks += 1
            errors_count += 1
            if consecutive_blocks >= 2:
                logger.error("Too many consecutive blocks. Stopping process.")
                break
            time.sleep(20)
            continue
        
        consecutive_blocks = 0
        
        # Attach search results
        enriched_product = product.copy()
        enriched_product['search_results'] = results
        
        enriched_dict[product_id] = enriched_product
        processed_ids.add(product_id)
        processed_count += 1

        # Checkpoint: Save immediately
        output_list = []
        for orig_p in products:
            orig_id = orig_p.get('id')
            if orig_id in enriched_dict:
                output_list.append(enriched_dict[orig_id])
            else:
                output_list.append(orig_p)

        save_products(output_list, args.output)
        logger.info(f"Saved progress checkpoint to {args.output}")

    logger.info(f"Enrichment session finished. Enriched {processed_count} products.")

if __name__ == '__main__':
    main()
