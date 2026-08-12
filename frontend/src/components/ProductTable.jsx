import React from 'react';
import { ChevronUp, ChevronDown, ChevronsUpDown, Eye, ArrowDown, Settings } from 'lucide-react';

export default function ProductTable({ 
  products, 
  onSelectProduct, 
  sortConfig, 
  onSort,
  onOpenPriceMatch
}) {
  const getSortIcon = (columnName) => {
    if (sortConfig.key !== columnName) {
      return <ChevronsUpDown className="w-3 h-3 opacity-40 group-hover:opacity-100 transition-opacity text-black" />;
    }
    return sortConfig.direction === 'asc' 
      ? <ChevronUp className="w-3 h-3 text-black" />
      : <ChevronDown className="w-3 h-3 text-black" />;
  };

  // Helper to extract the minimum external price
  const getMinExternalPrice = (search_results) => {
    if (!search_results || search_results.length === 0) return null;
    let minPrice = Infinity;
    search_results.forEach(res => {
      if (res.price) {
        const clean = parseFloat(res.price.replace(/[^0-9.]/g, ''));
        if (!isNaN(clean) && clean > 0 && clean < minPrice) {
          minPrice = clean;
        }
      }
    });
    return minPrice === Infinity ? null : minPrice;
  };

  return (
    <div className="w-full overflow-hidden bg-white">
      <div className="overflow-x-auto w-full max-h-[70vh] scrollbar-thin">
        <table className="w-full text-left border-collapse table-auto">
          {/* Table Header */}
          <thead className="sticky top-0 bg-white border-b border-zinc-255 z-10">
            <tr>
              {/* ID Column */}
              <th 
                onClick={() => onSort('id')}
                className="group px-3 py-2.5 text-[10px] font-bold uppercase tracking-wider text-zinc-900 cursor-pointer select-none hover:text-black transition-colors"
              >
                <div className="flex items-center gap-1 font-mono">
                  <span>ID</span>
                  {getSortIcon('id')}
                </div>
              </th>

              {/* Title Column */}
              <th 
                onClick={() => onSort('title')}
                className="group px-3 py-2.5 text-[10px] font-bold uppercase tracking-wider text-zinc-900 cursor-pointer select-none hover:text-black transition-colors w-1/3"
              >
                <div className="flex items-center gap-1 font-mono">
                  <span>Title</span>
                  {getSortIcon('title')}
                </div>
              </th>

              {/* Vendor Column */}
              <th className="px-3 py-2.5 text-[10px] font-bold uppercase tracking-wider text-zinc-900 font-mono">
                Vendor
              </th>

              {/* Store Price Column */}
              <th 
                onClick={() => onSort('price')}
                className="group px-3 py-2.5 text-[10px] font-bold uppercase tracking-wider text-zinc-900 cursor-pointer select-none hover:text-black transition-colors"
              >
                <div className="flex items-center gap-1 font-mono">
                  <span>Price</span>
                  {getSortIcon('price')}
                </div>
              </th>

              {/* External Matches Column */}
              <th className="px-3 py-2.5 text-[10px] font-bold uppercase tracking-wider text-zinc-900 font-mono">
                External Matches
              </th>

              {/* Adjust Price Column */}
              <th className="px-3 py-2.5 text-[10px] font-bold uppercase tracking-wider text-zinc-900 font-mono text-center">
                Adjust Price
              </th>

              {/* Action Column */}
              <th className="px-3 py-2.5 text-[10px] font-bold uppercase tracking-wider text-zinc-900 text-center font-mono">
                Actions
              </th>
            </tr>
          </thead>

          {/* Table Body */}
          <tbody className="divide-y divide-zinc-100 bg-white">
            {products.length > 0 ? (
              products.map((product) => {
                const minExternalPrice = getMinExternalPrice(product.search_results);
                const currentPrice = product.price ? parseFloat(product.price) : 0;
                
                // Strictly overpriced if store price is strictly greater than external min price
                const canMatchPrice = minExternalPrice && currentPrice > minExternalPrice;

                return (
                  <tr 
                    key={product.handle + '-' + product.id}
                    className="hover:bg-zinc-50 transition-colors group cursor-pointer"
                    onClick={() => onSelectProduct(product)}
                  >
                    {/* ID */}
                    <td className="px-3 py-2 text-[11px] font-mono text-zinc-500 group-hover:text-zinc-800 transition-colors">
                      {product.id || 'N/A'}
                    </td>

                    {/* Title & Image Info */}
                    <td className="px-3 py-2 text-xs text-zinc-900 group-hover:text-black transition-colors font-medium">
                      <div className="flex items-center gap-2.5">
                        <div className="w-7 h-7 rounded-sm bg-zinc-50 border border-zinc-100 flex items-center justify-center overflow-hidden flex-shrink-0">
                          {product.image_url ? (
                            <img 
                              src={product.image_url} 
                              alt={product.title} 
                              className="w-full h-full object-contain p-0.5 transition-all duration-300"
                              onError={(e) => {
                                e.target.onerror = null;
                                e.target.src = 'https://placehold.co/40?text=x';
                              }}
                            />
                          ) : (
                            <span className="text-zinc-400 text-[9px] font-mono">N/A</span>
                          )}
                        </div>
                        <span className="truncate max-w-xs md:max-w-md block">
                          {product.title}
                        </span>
                      </div>
                    </td>

                    {/* Vendor */}
                    <td className="px-3 py-2 text-xs font-mono text-zinc-700 group-hover:text-zinc-955 transition-colors">
                      {product.vendor || 'N/A'}
                    </td>

                    {/* Price */}
                    <td className="px-3 py-2 text-xs font-semibold text-zinc-955 font-mono transition-colors">
                      {product.price ? `$${parseFloat(product.price).toFixed(2)}` : 'N/A'}
                    </td>

                    {/* External Matches Badges - Maps ALL Search Results directly (priced & unpriced) */}
                    <td className="px-3 py-2 text-xs" onClick={(e) => e.stopPropagation()}>
                      {product.search_results && product.search_results.length > 0 ? (
                        <div className="flex flex-wrap gap-1 max-w-xs md:max-w-md">
                          {product.search_results.map((res, i) => (
                            <a
                              key={i}
                              href={res.url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center text-[9px] font-mono font-medium px-1.5 py-0.5 bg-zinc-100 hover:bg-zinc-200 rounded-sm text-zinc-700 hover:text-black border-none transition-all"
                              title={res.title}
                            >
                              {res.website}{res.price ? `: ${res.price}` : ''}
                            </a>
                          ))}
                        </div>
                      ) : (
                        <span className="text-[10px] text-zinc-400 font-mono select-none">—</span>
                      )}
                    </td>

                    {/* Adjust Price Column */}
                    <td className="px-3 py-2 text-xs text-center" onClick={(e) => e.stopPropagation()}>
                      {canMatchPrice ? (
                        <button
                          onClick={() => onOpenPriceMatch(product)}
                          className="inline-flex items-center gap-1 px-3 py-1 text-[10px] font-mono font-bold uppercase tracking-wider bg-amber-600 hover:bg-amber-700 text-white rounded-sm border-none cursor-pointer"
                          title={`Click to match strictly lower external price: $${minExternalPrice.toFixed(2)}`}
                        >
                          <ArrowDown className="w-2.5 h-2.5" />
                          <span>Match Price</span>
                        </button>
                      ) : (
                        <button
                          onClick={() => onOpenPriceMatch(product)}
                          className="inline-flex items-center gap-1 px-3 py-1 bg-zinc-100 hover:bg-zinc-200 text-zinc-700 hover:text-zinc-955 font-mono text-[10px] uppercase font-bold rounded-sm border-none cursor-pointer transition-colors"
                          title="Open price adjustment wizard"
                        >
                          <Settings className="w-2.5 h-2.5" />
                          <span>Adjust</span>
                        </button>
                      )}
                    </td>

                    {/* Actions */}
                    <td className="px-3 py-2 text-sm text-center" onClick={(e) => e.stopPropagation()}>
                      <button
                        onClick={() => onSelectProduct(product)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 text-[10px] font-mono uppercase bg-zinc-100 hover:bg-zinc-955 text-zinc-700 rounded-sm border-none transition-all cursor-pointer font-semibold"
                      >
                        <Eye className="w-3 h-3" />
                        <span>View</span>
                      </button>
                    </td>
                  </tr>
                );
              })
            ) : (
              <tr>
                <td colSpan="7" className="px-3 py-8 text-center text-zinc-500 text-xs font-mono uppercase tracking-wider">
                  No matching items found.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
