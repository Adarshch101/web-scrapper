import React, { useState, useMemo } from 'react';
import productsData from './data/elements_supply.json';
import ProductTable from './components/ProductTable';
import ProductModal from './components/ProductModal';
import { Search, RotateCcw, Package, ArrowRight, ArrowLeft } from 'lucide-react';

export default function App() {
  const [searchQuery, setSearchQuery] = useState('');
  const [currentPage, setCurrentPage] = useState(1);
  const [itemsPerPage, setItemsPerPage] = useState(15);
  const [sortConfig, setSortConfig] = useState({ key: 'title', direction: 'asc' });
  const [selectedProduct, setSelectedProduct] = useState(null);

  // 1. Filter products locally based on query
  const filteredProducts = useMemo(() => {
    return productsData.filter(product => {
      const q = searchQuery.toLowerCase().trim();
      if (!q) return true;
      
      const idMatch = product.id ? String(product.id).includes(q) : false;
      const titleMatch = product.title ? product.title.toLowerCase().includes(q) : false;
      const vendorMatch = product.vendor ? product.vendor.toLowerCase().includes(q) : false;
      const skuMatch = product.sku ? product.sku.toLowerCase().includes(q) : false;
      const typeMatch = product.product_type ? product.product_type.toLowerCase().includes(q) : false;

      return idMatch || titleMatch || vendorMatch || skuMatch || typeMatch;
    });
  }, [searchQuery]);

  // Reset page when search query changes
  const handleSearchChange = (e) => {
    setSearchQuery(e.target.value);
    setCurrentPage(1);
  };

  // Reset all filters
  const resetFilters = () => {
    setSearchQuery('');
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
    <div className="min-h-screen bg-white text-zinc-800 font-sans p-4 md:p-6 selection:bg-zinc-900 selection:text-white">
      
      {/* Main Container */}
      <div className="max-w-7xl mx-auto">
        
        {/* Minimal Header with Enhanced Off-Black and Muted Text Colors */}
        <header className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-6 pb-4 border-b border-zinc-100">
          <div>
            <div className="flex items-center gap-1.5 mb-1.5">
              <Package className="w-3.5 h-3.5 text-zinc-400" />
              <span className="text-[10px] font-semibold uppercase tracking-wider text-zinc-400 font-mono">Catalog Dashboard</span>
            </div>
            <h1 className="text-2xl md:text-3xl font-light tracking-tight text-zinc-900 uppercase">Elements Supply</h1>
            <p className="text-zinc-500 text-xs mt-0.5">
              Viewing <span className="text-zinc-900 font-medium">{productsData.length}</span> items in a clean layout.
            </p>
          </div>

          <div className="flex items-center gap-2">
            <span className="bg-zinc-50 border border-zinc-200 text-zinc-500 text-[10px] px-2.5 py-1 rounded-sm font-mono tracking-wider">
              LOCAL DATA
            </span>
          </div>
        </header>

        {/* Minimal Statistics Row with Muted Secondary Labels */}
        <section className="grid grid-cols-2 md:grid-cols-4 gap-px bg-zinc-200 border border-zinc-200 rounded-sm overflow-hidden mb-6">
          <div className="bg-white p-3">
            <div className="text-zinc-400 text-[9px] uppercase tracking-wider font-mono mb-0.5">Total Catalog</div>
            <div className="text-xl font-light leading-tight text-zinc-900">{productsData.length}</div>
          </div>
          <div className="bg-white p-3">
            <div className="text-zinc-400 text-[9px] uppercase tracking-wider font-mono mb-0.5">Found Products</div>
            <div className="text-xl font-light leading-tight text-zinc-700">{filteredProducts.length}</div>
          </div>
          <div className="bg-white p-3">
            <div className="text-zinc-400 text-[9px] uppercase tracking-wider font-mono mb-0.5">Per Page</div>
            <select 
              value={itemsPerPage} 
              onChange={(e) => {
                setItemsPerPage(Number(e.target.value));
                setCurrentPage(1);
              }}
              className="bg-transparent text-zinc-900 text-xl font-light leading-tight outline-none cursor-pointer border-none p-0 focus:ring-0 appearance-none"
            >
              <option value="15" className="bg-white text-zinc-950">15 items</option>
              <option value="30" className="bg-white text-zinc-950">30 items</option>
              <option value="50" className="bg-white text-zinc-950">50 items</option>
              <option value="100" className="bg-white text-zinc-950">100 items</option>
            </select>
          </div>
          <div className="bg-white p-3">
            <div className="text-zinc-400 text-[9px] uppercase tracking-wider font-mono mb-0.5">Sorted By</div>
            <div className="text-xs font-mono text-zinc-600 truncate mt-0.5 uppercase tracking-wide">
              {sortConfig.key} ({sortConfig.direction})
            </div>
          </div>
        </section>

        {/* Minimal Search/Filters Toolbar with Clean Text Contrast */}
        <section className="flex flex-col sm:flex-row items-center gap-3 mb-4">
          <div className="relative w-full sm:w-80 flex-shrink-0">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-zinc-400" />
            <input 
              type="text" 
              placeholder="Search items..."
              value={searchQuery}
              onChange={handleSearchChange}
              className="w-full pl-9 pr-3 py-1.5 bg-white border border-zinc-200 focus:border-zinc-800 rounded-sm text-zinc-800 text-xs outline-none transition-all placeholder:text-zinc-400 focus:ring-0"
            />
          </div>

          {/* Reset Filters */}
          {(searchQuery || sortConfig.key !== 'title' || sortConfig.direction !== 'asc') && (
            <button
              onClick={resetFilters}
              className="flex items-center gap-1 px-3 py-1.5 text-[10px] bg-zinc-50 border border-zinc-200 hover:bg-zinc-900 hover:text-white hover:border-zinc-900 transition-all cursor-pointer rounded-sm uppercase tracking-wider font-mono text-zinc-650"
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
        <main className="mb-4">
          <ProductTable 
            products={paginatedProducts} 
            onSelectProduct={setSelectedProduct} 
            sortConfig={sortConfig}
            onSort={handleSort}
          />
        </main>

        {/* Clean Pagination Bar (Enhanced Text Colors) */}
        {totalPages > 1 && (
          <footer className="flex flex-col sm:flex-row items-center justify-between gap-4 py-4 border-t border-zinc-150">
            <div className="text-[10px] text-zinc-400 font-mono tracking-wider uppercase">
              PAGE {currentPage} OF {totalPages}
            </div>

            {/* Pagination Controls */}
            <div className="flex items-center gap-1">
              {/* Prev button */}
              <button
                onClick={() => setCurrentPage(prev => Math.max(prev - 1, 1))}
                disabled={currentPage === 1}
                className="flex items-center justify-center p-2 border border-zinc-200 hover:border-zinc-800 disabled:border-zinc-100 hover:bg-zinc-50 disabled:opacity-30 disabled:hover:bg-transparent disabled:hover:border-zinc-100 text-zinc-800 rounded-sm transition-all cursor-pointer disabled:cursor-not-allowed"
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
                      className={`min-w-[28px] h-[28px] flex items-center justify-center text-[11px] font-mono border rounded-sm transition-all cursor-pointer ${
                        currentPage === page
                          ? 'bg-zinc-900 text-white border-zinc-900 font-semibold'
                          : 'bg-transparent text-zinc-500 border-zinc-200 hover:border-zinc-800 hover:text-zinc-950'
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
                className="flex items-center justify-center p-2 border border-zinc-200 hover:border-zinc-800 disabled:border-zinc-100 hover:bg-zinc-50 disabled:opacity-30 disabled:hover:bg-transparent disabled:hover:border-zinc-100 text-zinc-800 rounded-sm transition-all cursor-pointer disabled:cursor-not-allowed"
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

    </div>
  );
}
