import React, { useState, useMemo } from 'react';
import productsData from './data/elements_supply.json';
import ProductTable from './components/ProductTable';
import ProductModal from './components/ProductModal';
import PriceAdjustModal from './components/PriceAdjustModal';
import { Search, RotateCcw, Package, ArrowRight, ArrowLeft } from 'lucide-react';

export default function App() {
  // Load products catalog into local state to support editing
  const [products, setProducts] = useState(productsData);
  const [searchQuery, setSearchQuery] = useState('');
  const [showEnrichedOnly, setShowEnrichedOnly] = useState(false);
  const [currentPage, setCurrentPage] = useState(1);
  const [itemsPerPage] = useState(15); // Fixed to 15 items per page by default
  const [sortConfig, setSortConfig] = useState({ key: 'title', direction: 'asc' });
  const [selectedProduct, setSelectedProduct] = useState(null);
  
  // State to track which product is currently having its price adjusted
  const [adjustingProduct, setAdjustingProduct] = useState(null);

  // Precompute the total number of products that have search results
  const enrichedCount = useMemo(() => {
    return products.filter(p => p.search_results && p.search_results.length > 0).length;
  }, [products]);

  // Handle inline price update and auto-save silently to disk and live Shopify site
  const handleUpdatePrice = async (productId, newPrice) => {
    const updatedProducts = products.map(p => {
      if (p.id === productId) {
        return { ...p, price: String(newPrice) };
      }
      return p;
    });
    
    // Update local React state instantly
    setProducts(updatedProducts);

    // Auto-save changes to the source JSON file on disk and Shopify API in the background
    try {
      const res = await fetch('/api/save-prices', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          productId,
          newPrice,
          updatedProducts
        })
      });
      const resJson = await res.json();
      console.log('Update result:', resJson.message, resJson.shopifyMessage || '');
    } catch (err) {
      console.error('Failed to auto-save price adjustments:', err);
    }
  };

  // 1. Filter products locally based on query and toggle state
  const filteredProducts = useMemo(() => {
    return products.filter(product => {
      // If "Enriched Only" filter is active, require search results
      if (showEnrichedOnly) {
        const hasResults = product.search_results && product.search_results.length > 0;
        if (!hasResults) return false;
      }

      const q = searchQuery.toLowerCase().trim();
      if (!q) return true;
      
      const idMatch = product.id ? String(product.id).includes(q) : false;
      const titleMatch = product.title ? product.title.toLowerCase().includes(q) : false;
      const vendorMatch = product.vendor ? product.vendor.toLowerCase().includes(q) : false;
      const skuMatch = product.sku ? product.sku.toLowerCase().includes(q) : false;
      const typeMatch = product.product_type ? product.product_type.toLowerCase().includes(q) : false;

      return idMatch || titleMatch || vendorMatch || skuMatch || typeMatch;
    });
  }, [products, searchQuery, showEnrichedOnly]);

  // Reset page when search query changes
  const handleSearchChange = (e) => {
    setSearchQuery(e.target.value);
    setCurrentPage(1);
  };

  // Reset all filters
  const resetFilters = () => {
    setSearchQuery('');
    setShowEnrichedOnly(false);
    setSortConfig({ key: 'title', direction: 'asc' });
    setCurrentPage(1);
  };

  // 2. Sort filtered products
  const sortedProducts = useMemo(() => {
    const sortableItems = [...filteredProducts];
    if (sortConfig.key !== null) {
      sortableItems.sort((a, b) => {
        let valA = a[sortConfig.key];
        let valB = b[sortConfig.key];

        // Parse price values as floats for numeric comparison
        if (sortConfig.key === 'price') {
          valA = valA ? parseFloat(valA) : 0;
          valB = valB ? parseFloat(valB) : 0;
        } else {
          valA = valA ? String(valA).toLowerCase() : '';
          valB = valB ? String(valB).toLowerCase() : '';
        }

        if (valA < valB) {
          return sortConfig.direction === 'asc' ? -1 : 1;
        }
        if (valA > valB) {
          return sortConfig.direction === 'asc' ? 1 : -1;
        }
        return 0;
      });
    }
    return sortableItems;
  }, [filteredProducts, sortConfig]);

  // Handle column header clicks for sorting
  const handleSort = (key) => {
    let direction = 'asc';
    if (sortConfig.key === key && sortConfig.direction === 'asc') {
      direction = 'desc';
    }
    setSortConfig({ key, direction });
  };

  // 3. Paginate sorted products
  const paginatedProducts = useMemo(() => {
    const startIndex = (currentPage - 1) * itemsPerPage;
    return sortedProducts.slice(startIndex, startIndex + itemsPerPage);
  }, [sortedProducts, currentPage, itemsPerPage]);

  const totalPages = Math.ceil(sortedProducts.length / itemsPerPage);

  const startRecord = (currentPage - 1) * itemsPerPage + 1;
  const endRecord = Math.min(currentPage * itemsPerPage, sortedProducts.length);

  // Generate pagination page numbers for a cleaner, smart pagination bar
  const paginationRange = useMemo(() => {
    const range = [];
    const maxVisiblePages = 5;

    if (totalPages <= maxVisiblePages) {
      for (let i = 1; i <= totalPages; i++) range.push(i);
    } else {
      let start = Math.max(currentPage - 2, 1);
      let end = Math.min(start + maxVisiblePages - 1, totalPages);

      if (end === totalPages) {
        start = Math.max(end - maxVisiblePages + 1, 1);
      }

      if (start > 1) {
        range.push(1);
        if (start > 2) range.push('...');
      }

      for (let i = start; i <= end; i++) {
        range.push(i);
      }

      if (end < totalPages) {
        if (end < totalPages - 1) range.push('...');
        range.push(totalPages);
      }
    }
    return range;
  }, [currentPage, totalPages]);

  return (
    <div className="min-h-screen bg-white text-zinc-800 font-sans pt-2 pb-4 px-4 md:pt-3 md:pb-6 md:px-6 selection:bg-zinc-900 selection:text-white">
      
      {/* Main Container */}
      <div className="w-full mx-auto px-1 sm:px-2 md:px-4">
        
        {/* Minimal Header */}
        <header className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 mb-3 pb-2 border-b border-zinc-100">
          <div>
            <div className="flex items-center gap-1.5 mb-1">
              <Package className="w-3.5 h-3.5 text-zinc-400" />
              <span className="text-[10px] font-semibold uppercase tracking-wider text-zinc-400 font-mono">Catalog Dashboard</span>
            </div>
            <h1 className="text-xl md:text-2xl font-light tracking-tight text-zinc-900 uppercase">Elements Supply</h1>
            <p className="text-zinc-500 text-[11px] mt-0.5">
              Viewing <span className="text-zinc-900 font-medium">{products.length}</span> items in a compact design.
            </p>
          </div>

          {/* Stats indicator */}
          <div className="flex items-center gap-3">
            <span className="bg-zinc-50 text-zinc-500 text-[10px] px-2.5 py-1 rounded-sm font-mono tracking-wider font-semibold">
              ENRICHED: {enrichedCount} / {products.length}
            </span>
          </div>
        </header>

        {/* Minimal Search/Filters Toolbar */}
        <section className="flex flex-col sm:flex-row items-center gap-3 mb-2.5">
          <div className="relative w-full sm:w-72 flex-shrink-0">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-zinc-400" />
            <input 
              type="text" 
              placeholder="Search items..."
              value={searchQuery}
              onChange={handleSearchChange}
              className="w-full pl-9 pr-3 py-1.5 bg-zinc-50 hover:bg-zinc-100 focus:bg-zinc-50 rounded-sm text-zinc-800 text-xs outline-none transition-all placeholder:text-zinc-400 focus:ring-0 border-none"
            />
          </div>

          {/* Enriched Only toggle */}
          <button
            onClick={() => {
              setShowEnrichedOnly(!showEnrichedOnly);
              setCurrentPage(1);
            }}
            className={`flex items-center gap-1.5 px-3 py-1.5 text-[10px] transition-all cursor-pointer rounded-sm uppercase tracking-wider font-mono border-none ${
              showEnrichedOnly 
                ? 'bg-zinc-900 text-white' 
                : 'bg-zinc-50 text-zinc-500 hover:bg-zinc-100 hover:text-black'
            }`}
          >
            <span>Show Enriched Only ({enrichedCount})</span>
          </button>

          {/* Reset Filters */}
          {(searchQuery || showEnrichedOnly || sortConfig.key !== 'title' || sortConfig.direction !== 'asc') && (
            <button
              onClick={resetFilters}
              className="flex items-center gap-1 px-3 py-1.5 text-[10px] bg-zinc-50 hover:bg-zinc-100 transition-all cursor-pointer rounded-sm uppercase tracking-wider font-mono text-zinc-500 border-none"
            >
              <RotateCcw className="w-3 h-3" />
              <span>Clear</span>
            </button>
          )}

          {/* Records summary */}
          <div className="ml-auto text-[10px] text-zinc-400 font-mono tracking-wider">
            {filteredProducts.length > 0 ? (
              <span>SHOWING {startRecord}-{endRecord} OF {filteredProducts.length}</span>
            ) : (
              <span>0 RESULTS</span>
            )}
          </div>
        </section>

        {/* Compact Product Table */}
        <main className="mb-3">
          <ProductTable 
            products={paginatedProducts} 
            onSelectProduct={setSelectedProduct} 
            sortConfig={sortConfig}
            onSort={handleSort}
            onOpenPriceMatch={setAdjustingProduct}
          />
        </main>

        {/* Clean Pagination Bar */}
        {totalPages > 1 && (
          <footer className="flex flex-col sm:flex-row items-center justify-between gap-4 py-3 border-t border-zinc-100">
            <div className="text-[10px] text-zinc-400 font-mono tracking-wider uppercase">
              PAGE {currentPage} OF {totalPages}
            </div>

            {/* Pagination Controls */}
            <div className="flex items-center gap-1">
              {/* Prev button */}
              <button
                onClick={() => setCurrentPage(prev => Math.max(prev - 1, 1))}
                disabled={currentPage === 1}
                className="flex items-center justify-center p-2 bg-zinc-50 hover:bg-zinc-100 disabled:bg-zinc-50 disabled:opacity-30 text-zinc-800 rounded-sm transition-all cursor-pointer disabled:cursor-not-allowed border-none"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
              </button>

              {/* Number Buttons */}
              <div className="flex items-center gap-0.5">
                {paginationRange.map((page, idx) => {
                  if (page === '...') {
                    return (
                      <span key={`dots-${idx}`} className="px-1.5 py-0.5 text-zinc-350 font-mono text-xs select-none">
                        ...
                      </span>
                    );
                  }
                  return (
                    <button
                      key={`page-${page}`}
                      onClick={() => setCurrentPage(page)}
                      className={`min-w-[28px] h-[28px] flex items-center justify-center text-[11px] font-mono rounded-sm transition-all cursor-pointer border-none ${
                        currentPage === page
                          ? 'bg-zinc-900 text-white font-semibold'
                          : 'bg-zinc-50 text-zinc-500 hover:bg-zinc-100 hover:text-zinc-955'
                      }`}
                    >
                      {page}
                    </button>
                  );
                })}
              </div>

              {/* Next button */}
              <button
                onClick={() => setCurrentPage(prev => Math.min(prev + 1, totalPages))}
                disabled={currentPage === totalPages}
                className="flex items-center justify-center p-2 bg-zinc-50 hover:bg-zinc-100 disabled:bg-zinc-50 disabled:opacity-30 text-zinc-800 rounded-sm transition-all cursor-pointer disabled:cursor-not-allowed border-none"
              >
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </footer>
        )}

      </div>

      {/* Product Detail Modal */}
      {selectedProduct && (
        <ProductModal 
          product={selectedProduct} 
          onClose={() => setSelectedProduct(null)} 
        />
      )}

      {/* Price Adjust Modal */}
      {adjustingProduct && (
        <PriceAdjustModal
          product={adjustingProduct}
          onClose={() => setAdjustingProduct(null)}
          onSavePrice={handleUpdatePrice}
        />
      )}

    </div>
  );
}
