import React from 'react';
import { ChevronUp, ChevronDown, ChevronsUpDown, Eye } from 'lucide-react';

export default function ProductTable({ 
  products, 
  onSelectProduct, 
  sortConfig, 
  onSort 
}) {
  const getSortIcon = (columnName) => {
    if (sortConfig.key !== columnName) {
      return <ChevronsUpDown className="w-3 h-3 opacity-30 group-hover:opacity-100 transition-opacity text-zinc-800" />;
    }
    return sortConfig.direction === 'asc' 
      ? <ChevronUp className="w-3 h-3 text-zinc-900" />
      : <ChevronDown className="w-3 h-3 text-zinc-900" />;
  };

  return (
    <div className="w-full overflow-hidden bg-white">
      <div className="overflow-x-auto w-full max-h-[65vh] scrollbar-thin">
        <table className="w-full text-left border-collapse table-auto">
          {/* Table Header */}
          <thead className="sticky top-0 bg-white border-b border-zinc-100 z-10">
            <tr>
              {/* ID Column */}
              <th 
                onClick={() => onSort('id')}
                className="group px-3 py-2 text-[10px] font-semibold uppercase tracking-wider text-zinc-400 cursor-pointer select-none hover:text-zinc-900 transition-colors"
              >
                <div className="flex items-center gap-1 font-mono">
                  <span>ID</span>
                  {getSortIcon('id')}
                </div>
              </th>

              {/* Title Column */}
              <th 
                onClick={() => onSort('title')}
                className="group px-3 py-2 text-[10px] font-semibold uppercase tracking-wider text-zinc-400 cursor-pointer select-none hover:text-zinc-900 transition-colors w-1/2"
              >
                <div className="flex items-center gap-1 font-mono">
                  <span>Title</span>
                  {getSortIcon('title')}
                </div>
              </th>

              {/* Vendor Column */}
              <th className="px-3 py-2 text-[10px] font-semibold uppercase tracking-wider text-zinc-400 font-mono">
                Vendor
              </th>

              {/* Price Column */}
              <th 
                onClick={() => onSort('price')}
                className="group px-3 py-2 text-[10px] font-semibold uppercase tracking-wider text-zinc-400 cursor-pointer select-none hover:text-zinc-900 transition-colors"
              >
                <div className="flex items-center gap-1 font-mono">
                  <span>Price</span>
                  {getSortIcon('price')}
                </div>
              </th>

              {/* Action Column */}
              <th className="px-3 py-2 text-[10px] font-semibold uppercase tracking-wider text-zinc-400 text-center font-mono">
                Actions
              </th>
            </tr>
          </thead>

          {/* Table Body */}
          <tbody className="divide-y divide-zinc-100 bg-white">
            {products.length > 0 ? (
              products.map((product) => (
                <tr 
                  key={product.handle + '-' + product.id}
                  className="hover:bg-zinc-50/50 transition-colors group cursor-pointer"
                  onClick={() => onSelectProduct(product)}
                >
                  {/* ID */}
                  <td className="px-3 py-2 text-[11px] font-mono text-zinc-400 group-hover:text-zinc-650 transition-colors">
                    {product.id || 'N/A'}
                  </td>

                  {/* Title & Image Info */}
                  <td className="px-3 py-2 text-xs text-zinc-800 group-hover:text-zinc-950 transition-colors">
                    <div className="flex items-center gap-2.5">
                      <div className="w-7 h-7 rounded-sm bg-zinc-50 border border-zinc-150 flex items-center justify-center overflow-hidden flex-shrink-0">
                        {product.image_url ? (
                          <img 
                            src={product.image_url} 
                            alt={product.title} 
                            className="w-full h-full object-contain p-0.5 grayscale group-hover:grayscale-0 transition-all duration-300"
                            onError={(e) => {
                              e.target.onerror = null;
                              e.target.src = 'https://placehold.co/40?text=x';
                            }}
                          />
                        ) : (
                          <span className="text-zinc-400 text-[9px] font-mono">N/A</span>
                        )}
                      </div>
                      <span className="truncate max-w-xs md:max-w-md block font-medium">
                        {product.title}
                      </span>
                    </div>
                  </td>

                  {/* Vendor */}
                  <td className="px-3 py-2 text-xs font-mono text-zinc-500 group-hover:text-zinc-700 transition-colors">
                    {product.vendor || 'N/A'}
                  </td>

                  {/* Price */}
                  <td className="px-3 py-2 text-xs font-semibold text-zinc-800 group-hover:text-zinc-950 font-mono transition-colors">
                    {product.price ? `$${parseFloat(product.price).toFixed(2)}` : 'N/A'}
                  </td>

                  {/* Actions */}
                  <td className="px-3 py-2 text-xs text-center" onClick={(e) => e.stopPropagation()}>
                    <button
                      onClick={() => onSelectProduct(product)}
                      className="inline-flex items-center gap-1 px-2 py-0.5 text-[10px] font-mono uppercase bg-transparent hover:bg-zinc-900 text-zinc-400 hover:text-white rounded-sm border border-zinc-200 hover:border-zinc-900 transition-all cursor-pointer"
                    >
                      <Eye className="w-3 h-3" />
                      <span>View</span>
                    </button>
                  </td>
                </tr>
              ))
            ) : (
              <tr>
                <td colSpan="5" className="px-3 py-8 text-center text-zinc-400 text-xs font-mono uppercase tracking-wider">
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
