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
from urllib.parse import urlparse, unquote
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

# Domains to explicitly exclude from results
EXCLUDED_DOMAINS = {
    'elementssupply.com',
    'systempkg.com'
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

def normalize_smart_quotes(text):
    """
    Normalizes smart double quotes, smart single quotes, and non-breaking spaces
    to their standard ASCII equivalents.
    """
    if not text:
        return ""
    # Replace smart double quotes
    text = re.sub(r'[\u201c\u201d\u201e\u201f\u2033\u2036]', '"', text)
    # Replace smart single quotes/apostrophes
    text = re.sub(r'[\u2018\u2019\u201a\u201b\u2032\u2035]', "'", text)
    # Replace non-breaking spaces
    text = text.replace('\u00a0', ' ')
    return text

def extract_numbers_and_dimensions(text):
    """Extract numbers, decimals, and size specifiers (like 2.75, 21, 4mil)."""
    if not text:
        return set()
    text = normalize_smart_quotes(text)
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
    text = normalize_smart_quotes(text)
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

def parse_thickness(text):
    """
    Extracts thickness (Mil, Micron or Gauge) from text.
    Normalizes gauge to mil (100 gauge = 1 mil).
    """
    if not text:
        return None
    text = normalize_smart_quotes(text)
    match = re.search(r'\b(\d+(?:\.\d+)?)\s*(mil|micron|mic|gauge|ga)\b', text.lower())
    if match:
        val = float(match.group(1))
        unit = match.group(2)
        if unit in ('gauge', 'ga'):
            val = val / 100.0
            unit = 'mil'
        elif unit in ('mic', 'micron'):
            unit = 'micron'
        return (val, unit)
    return None

def parse_pack_size(text):
    """
    Extracts pack size (e.g. 1000/Case, 500 Bags, etc.) from text.
    """
    if not text:
        return None
    text = normalize_smart_quotes(text)
    text_clean = re.sub(r'(\d),(\d{3})', r'\1\2', text.lower())
    # Match things like "1000/cs", "1000/case", "1000 per case", "1000 bags/case", "1000/box", "1000/pack", "1000/rl", "1000/roll"
    match = re.search(r'\b(\d+)\s*(?:bags|pieces|pcs|rolls|rls)?\s*(?:\/|per\s+|\s+in\s+a\s+)?(?:cs|case|box|pack|pkg|roll|rl)\b', text_clean)
    if match:
        return int(match.group(1))
    # Also match plain "pack of 1000" or "box of 1000"
    match2 = re.search(r'\b(?:pack|box|case|roll)\s+of\s+(\d+)\b', text_clean)
    if match2:
        return int(match2.group(1))
    return None

def get_category(text):
    """
    Classifies the text into distinct categories based on keywords.
    Ensures that trash liners are not matched with zip bags, vacuum bags, aprons, etc.
    """
    t = text.lower()
    if 'vacuum' in t or 'vac' in t:
        return 'vacuum'
    if 'garment' in t or 'clothing' in t:
        return 'garment'
    if 'trash' in t or 'garbage' in t or 'liner' in t or 'refuse' in t:
        return 'trash'
    if 'apron' in t:
        return 'apron'
    if 'envelope' in t or 'mailer' in t:
        return 'mailer'
    if 'sheeting' in t or 'tarp' in t:
        return 'sheeting'
    return 'general'

def is_exact_match(product_title, result_title, result_desc):
    """
    Verifies that a search result is an exact match for the product title.
    Uses structural matching (dimension, thickness, pack size, category check).
    """
    res_text = f"{result_title or ''} {result_desc or ''}"
    
    # 1. Category check
    p_cat = get_category(product_title)
    r_cat = get_category(res_text)
    if p_cat != r_cat:
        logger.debug(f"Category mismatch: '{p_cat}' vs '{r_cat}'")
        return False

    # 2. Dimension check
    p_dims = parse_dimensions(product_title)
    r_dims = parse_dimensions(result_title)
    if not r_dims:
        r_dims = parse_dimensions(result_desc)

    if p_dims:
        # Convert dimensions to sorted tuples for order-independence
        sorted_p_dims = {tuple(sorted(d)) for d in p_dims}
        sorted_r_dims = {tuple(sorted(d)) for d in r_dims}
        
        match_found = False
        for p_dim in sorted_p_dims:
            for r_dim in sorted_r_dims:
                if p_dim == r_dim:
                    match_found = True
                    break
                # Handle 2D vs 3D dimension matching
                # Check if the first two dimensions of 3D match the 2D
                if len(p_dim) == 2 and len(r_dim) == 3:
                    if p_dim[0] in r_dim and p_dim[1] in r_dim:
                        match_found = True
                        break
                elif len(p_dim) == 3 and len(r_dim) == 2:
                    if r_dim[0] in p_dim and r_dim[1] in p_dim:
                        match_found = True
                        break
                        
        if not match_found and r_dims:
            logger.debug(f"Dimension mismatch: product {p_dims} vs result {r_dims}")
            return False
    elif r_dims:
        # Product has no dimensions but search result does
        logger.debug(f"Dimension mismatch: Product has no dimensions, but result has {r_dims}")
        return False

    # 3. Thickness/Mil check
    p_thick = parse_thickness(product_title)
    r_thick = parse_thickness(res_text)
    if p_thick and r_thick:
        # Both specified, they must match within tolerance
        if p_thick[1] == r_thick[1]:
            # Same units (e.g. mil or micron)
            # Use a tolerance of 0.15 for mil, 2.5 for micron
            tol = 0.15 if p_thick[1] == 'mil' else 2.5
            if abs(p_thick[0] - r_thick[0]) > tol:
                logger.debug(f"Thickness mismatch: product {p_thick} vs result {r_thick}")
                return False
        else:
            # Different units (mil vs micron)
            # 1 mil = 25.4 microns
            p_val_micron = p_thick[0] * 25.4 if p_thick[1] == 'mil' else p_thick[0]
            r_val_micron = r_thick[0] * 25.4 if r_thick[1] == 'mil' else r_thick[0]
            if abs(p_val_micron - r_val_micron) > 3.5:
                logger.debug(f"Thickness unit mismatch: product {p_thick} vs result {r_thick}")
                return False

    # 4. Pack size/Quantity check
    p_pack = parse_pack_size(product_title)
    r_pack = parse_pack_size(res_text)
    if p_pack and r_pack:
        if p_pack != r_pack:
            logger.debug(f"Pack size mismatch: product {p_pack} vs result {r_pack}")
            return False

    # 5. Fallback keyword check if no structural fields exist
    if not p_dims and not p_thick and not p_pack:
        p_title_words = clean_and_tokenize(product_title)
        r_words = clean_and_tokenize(res_text)
        if not p_title_words:
            return False
        overlap = p_title_words.intersection(r_words)
        overlap_ratio = len(overlap) / len(p_title_words)
        if overlap_ratio < 0.65:
            logger.debug(f"Keyword overlap mismatch: {product_title} vs {res_text} (Ratio: {overlap_ratio:.2f})")
            return False

    return True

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

def is_excluded_domain(url):
    domain = get_domain(url).lower()
    for ed in EXCLUDED_DOMAINS:
        if domain == ed or domain.endswith('.' + ed):
            return True
    return False

def search_ddg_html(query):
    """
    Fetches search listings from DuckDuckGo HTML-only GET interface using httpx with HTTP/2.
    This prevents fingerprint mismatch and blocks/captchas.
    Returns a list of dicts with keys: 'title', 'href', 'body'.
    """
    import httpx
    url = "https://html.duckduckgo.com/html/"
    results = []
    
    # Mirror the same headers we tested successfully to bypass detection
    headers = {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
        'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,image/apng,*/*;q=0.8,application/signed-exchange;v=b3;q=0.7',
        'Accept-Language': 'en-US,en;q=0.9',
        'Accept-Encoding': 'gzip, deflate, br',
        'Referer': 'https://duckduckgo.com/',
    }
    
    try:
        with httpx.Client(http2=True, headers=headers, follow_redirects=True, timeout=8.0) as client:
            response = client.get(url, params={'q': query})
            if response.status_code == 200:
                import base64
                soup = BeautifulSoup(response.text, 'html.parser')
                for res in soup.select('.result__body'):
                    a = res.select_one('.result__a')
                    snippet = res.select_one('.result__snippet')
                    if a and a.get('href'):
                        href = a['href']
                        
                        # Case 1: Standard Redirect (uddg=)
                        if 'uddg=' in href:
                            href = unquote(href.split('uddg=')[1].split('&')[0])
                            
                        # Case 2: Sponsored Ad Redirect (y.js)
                        elif 'y.js' in href and 'u3=' in href:
                            try:
                                u3_encoded = href.split('u3=')[1].split('&')[0]
                                u3_decoded = unquote(u3_encoded)
                                if 'u=' in u3_decoded:
                                    u_encoded = u3_decoded.split('u=')[1].split('&')[0]
                                    u_decoded = unquote(u_encoded)
                                    b64_str = u_encoded.replace('-', '+').replace('_', '/')
                                    padding = len(b64_str) % 4
                                    if padding:
                                        b64_str += '=' * (4 - padding)
                                    decoded = base64.b64decode(b64_str).decode('utf-8', errors='ignore')
                                    href = unquote(decoded)
                            except Exception:
                                pass
                                
                        # Ensure absolute url if relative
                        if href.startswith('/'):
                            href = 'https://duckduckgo.com' + href
                            
                        # If it's still a DuckDuckGo link after decoding attempt, ignore it
                        if 'duckduckgo.com' in href:
                            continue
                            
                        results.append({
                            'title': a.get_text().strip(),
                            'href': href,
                            'body': snippet.get_text().strip() if snippet else ""
                        })
    except Exception as e:
        logger.debug(f"DuckDuckGo HTML GET via httpx/HTTP2 failed: {e}")
    return results

def search_bing_us(query):
    """
    Fetches search listings from Bing Search forced to US market.
    Decodes Bing click tracker redirects via base64.
    Returns a list of dicts with keys: 'title', 'href', 'body'.
    """
    url = "https://www.bing.com/search"
    params = {
        'q': query,
        'setmkt': 'en-US',
        'setlang': 'en',
        'cc': 'US'
    }
    results = []
    try:
        response = requests.get(url, params=params, headers=HEADERS, timeout=8)
        if response.status_code == 200:
            import base64
            soup = BeautifulSoup(response.text, 'html.parser')
            for li in soup.select('li.b_algo'):
                h2 = li.find('h2')
                a = li.find('a')
                p = li.find('p')
                if a and a.get('href') and h2:
                    href = a['href']
                    # Decode Bing click tracking redirects
                    if 'bing.com/ck/a?!' in href and 'u=' in href:
                        match = re.search(r'[?&]u=a[01]([a-zA-Z0-9_-]+={0,2})', href)
                        if match:
                            try:
                                b64_str = match.group(1).replace('-', '+').replace('_', '/')
                                padding = len(b64_str) % 4
                                if padding:
                                    b64_str += '=' * (4 - padding)
                                decoded_url = base64.b64decode(b64_str).decode('utf-8', errors='ignore')
                                if decoded_url.startswith('http'):
                                    href = decoded_url
                            except Exception:
                                pass
                    results.append({
                        'title': h2.get_text().strip(),
                        'href': href,
                        'body': p.get_text().strip() if p else ""
                    })
    except Exception as e:
        logger.debug(f"Bing US search fallback failed: {e}")
    return results

def search_product(product, delay_range=(2.5, 4.5)):
    """
    Searches DuckDuckGo HTML GET for the product title.
    If rate-limited or returns 0 results, automatically falls back to Bing US Search.
    Returns a list of top 10 exact-matching search results.
    """
    title = product.get('title', '')
    if not title:
        return []

    # Clean and simplify search query:
    query = normalize_smart_quotes(title)
    query = re.sub(r'\([\d\w/\s]+\)', '', query) # Remove brackets like (1000/CS) or (300/RL)
    query = re.sub(r'-\s*\d+,\d+\s*/\s*(?:Case|CS|RL|Roll|Pack)\b', '', query, flags=re.IGNORECASE)
    query = re.sub(r'-\s*\d+\s*/\s*(?:Case|CS|RL|Roll|Pack)\b', '', query, flags=re.IGNORECASE)
    query = re.sub(r'-\s*\d+\s*(?:Bags|Rolls|Pieces)?\s*/\s*(?:Case|CS|RL|Roll|Pack)\b', '', query, flags=re.IGNORECASE)
    # Strip quotes
    query = query.replace('"', ' ').replace("'", ' ')
    # Replace multiple spaces
    query = re.sub(r'\s+', ' ', query).strip()

    logger.info(f"Searching: '{query}' (Original: '{title}')")

    raw_results = []
    
    # 1. Try DuckDuckGo HTML GET interface
    logger.info("Trying DuckDuckGo HTML GET...")
    raw_results = search_ddg_html(query)
    
    # 2. Try Bing US search interface if DDG yields nothing or is blocked
    if not raw_results:
        logger.info("DuckDuckGo HTML GET returned 0 results or failed. Retrying with Bing US...")
        time.sleep(random.uniform(*delay_range))
        raw_results = search_bing_us(query)

    # Filter results for exact matching
    matched_results = []
    for res in raw_results:
        res_title = res.get('title', '')
        res_body = res.get('body', '')
        res_url = res.get('href', '')
        
        # Exclude specific domains requested by the user
        if is_excluded_domain(res_url):
            logger.debug(f"Excluding domain match: {res_url}")
            continue
            
        if is_exact_match(title, res_title, res_body):
            matched_results.append(res)

    # Build final list (up to 10), fetching prices if not in snippet
    results = []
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
    logger.info(f"Collected {len(results)} exact-match results (priority domains prioritized) for '{title}'.")
    return results

def load_products(filepath):
    """Loads products from JSON file."""
    if not os.path.exists(filepath):
        logger.error(f"Product file not found: {filepath}")
        sys.exit(1)
    with open(filepath, 'r', encoding='utf-8') as f:
        return json.load(f)

def clean_surrogates(obj):
    """
    Cleans isolated unicode surrogates from data structures to prevent encoding failures on Windows.
    """
    if isinstance(obj, str):
        try:
            return obj.encode('utf-16', 'surrogatepass').decode('utf-16', 'ignore').encode('utf-8', 'ignore').decode('utf-8', 'ignore')
        except Exception:
            return "".join(c for c in obj if not (0xD800 <= ord(c) <= 0xDFFF))
    elif isinstance(obj, list):
        return [clean_surrogates(x) for x in obj]
    elif isinstance(obj, dict):
        return {k: clean_surrogates(v) for k, v in obj.items()}
    return obj

def save_products(products, filepath):
    """Saves products to JSON file atomically to prevent corruption."""
    try:
        # 1. Clean any isolated surrogates from the data structures to prevent encoding failures
        cleaned_products = clean_surrogates(products)
        
        # 2. Serialize to string in memory first
        json_str = json.dumps(cleaned_products, indent=4, ensure_ascii=False)
        
        # 3. Write to a temporary file in the same directory
        temp_filepath = filepath + '.tmp'
        with open(temp_filepath, 'w', encoding='utf-8') as f:
            f.write(json_str)
            
        # 4. Replace original file atomically
        if os.path.exists(temp_filepath):
            try:
                os.replace(temp_filepath, filepath)
            except Exception:
                # Fallback to standard write if atomic replace fails due to locks
                with open(filepath, 'w', encoding='utf-8') as f:
                    f.write(json_str)
                if os.path.exists(temp_filepath):
                    os.remove(temp_filepath)
                    
    except Exception as e:
        logger.error(f"Failed to save products to {filepath}: {e}")
        # Final emergency fallback: try writing with ensure_ascii=True
        try:
            cleaned_products = clean_surrogates(products)
            json_str = json.dumps(cleaned_products, indent=4, ensure_ascii=True)
            with open(filepath, 'w', encoding='utf-8') as f:
                f.write(json_str)
            logger.info(f"Saved products to {filepath} using emergency ensure_ascii=True fallback.")
        except Exception as final_err:
            logger.critical(f"Critical error: could not save database file at all: {final_err}")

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
            # Require len > 0 to identify already processed items since empty arrays represent unsearched/missing products
            processed_ids = {p.get('id') for p in enriched_products if 'search_results' in p and len(p['search_results']) > 0 and p.get('id') is not None}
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

        # Also sync to React frontend database if different from output
        react_output = r'frontend/src/data/elements_supply.json'
        if os.path.abspath(args.output) != os.path.abspath(react_output):
            try:
                save_products(output_list, react_output)
                logger.info(f"Synced progress checkpoint to React frontend: {react_output}")
            except Exception as e:
                logger.debug(f"Failed to sync checkpoint to React frontend: {e}")

    logger.info(f"Enrichment session finished. Enriched {processed_count} products.")

if __name__ == '__main__':
    main()
