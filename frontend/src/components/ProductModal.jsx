import React from 'react';
import { X, ExternalLink, Tag, FileText, Barcode, Search } from 'lucide-react';

export default function ProductModal({ product, onClose }) {
  if (!product) return null;

  const handleBackdropClick = (e) => {
    if (e.target === e.currentTarget) {
      onClose();
    }
  };

  return (
    <div 
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40 backdrop-blur-xs transition-all duration-300"
      onClick={handleBackdropClick}
    >
      <div className="relative w-full max-w-3xl max-h-[90vh] overflow-y-auto bg-white rounded-md shadow-2xl text-zinc-800 flex flex-col md:flex-row gap-6 p-6 md:p-8 animate-in fade-in zoom-in duration-150 relative border-none"
        onClick={(e) => e.stopPropagation()}
      >
        
        {/* Close Button - Borderless */}
        <button 
          onClick={onClose}
          className="absolute top-4 right-4 p-1.5 text-zinc-400 hover:text-zinc-900 bg-zinc-50 hover:bg-zinc-100 rounded-sm transition-colors cursor-pointer border-none"
        >
          <X className="w-4 h-4" />
        </button>

        {/* Product Image Section */}
        <div className="w-full md:w-2/5 flex flex-col items-center">
          <div className="w-full aspect-square bg-zinc-50 rounded-sm overflow-hidden flex items-center justify-center relative group border-none">
            {product.image_url ? (
              <img 
                src={product.image_url} 
                alt={product.title} 
                className="w-full h-full object-contain p-2 transition-all duration-300"
                onError={(e) => {
                  e.target.onerror = null;
                  e.target.src = 'https://placehold.co/400?text=No+Image';
                }}
              />
            ) : (
              <div className="text-zinc-400 text-xs font-mono uppercase">No Image</div>
            )}
          </div>

          <div className="mt-5 w-full">
            <span className="text-[10px] font-semibold uppercase tracking-widest text-zinc-400 block mb-1 font-mono">Price</span>
            <div className="text-3xl font-light text-zinc-900 font-mono">
              {product.price ? `$${parseFloat(product.price).toFixed(2)}` : 'N/A'}
            </div>
            {product.compare_at_price && (
              <div className="text-sm text-zinc-400 line-through font-mono mt-1">
                ${parseFloat(product.compare_at_price).toFixed(2)}
              </div>
            )}
          </div>
        </div>

        {/* Product Details Section - Borderless Cards */}
        <div className="w-full md:w-3/5 flex flex-col justify-between">
          <div className="flex-1">
            {/* Title & Brand */}
            <div className="mb-4 pr-8">
              {product.vendor && (
                <span className="text-[9px] font-semibold uppercase tracking-widest text-zinc-500 bg-zinc-100 px-2 py-0.5 rounded-sm inline-block mb-2.5 font-mono border-none">
                  {product.vendor}
                </span>
              )}
              <h2 className="text-xl font-medium leading-snug text-zinc-900">{product.title}</h2>
              <p className="text-[9px] text-zinc-400 font-mono mt-2 uppercase tracking-wide">ID: {product.id || 'N/A'}</p>
            </div>

            {/* Technical details grid - Borderless */}
            <div className="grid grid-cols-2 gap-2.5 mb-4">
              <div className="bg-zinc-50 p-2.5 rounded-sm border-none">
                <div className="flex items-center gap-1 text-[9px] text-zinc-400 font-mono uppercase tracking-wider mb-0.5">
                  <Barcode className="w-3 h-3 text-zinc-400" />
                  <span>SKU</span>
                </div>
                <div className="text-xs font-mono text-zinc-700 truncate font-medium">
                  {product.sku || 'N/A'}
                </div>
              </div>

              <div className="bg-zinc-50 p-2.5 rounded-sm border-none">
                <div className="flex items-center gap-1 text-[9px] text-zinc-400 font-mono uppercase tracking-wider mb-0.5">
                  <Tag className="w-3 h-3 text-zinc-400" />
                  <span>Type</span>
                </div>
                <div className="text-xs font-mono text-zinc-700 truncate font-medium">
                  {product.product_type || 'N/A'}
                </div>
              </div>
            </div>

            {/* Description - Borderless */}
            <div className="mb-4">
              <h3 className="text-[9px] font-mono uppercase tracking-widest text-zinc-400 mb-1.5 flex items-center gap-1">
                <FileText className="w-3.5 h-3.5" />
                Description
              </h3>
              <div className="bg-zinc-50/50 p-3 rounded-sm text-xs text-zinc-600 leading-relaxed max-h-32 overflow-y-auto font-sans border-none">
                {product.description || 'No description provided.'}
              </div>
            </div>

            {/* External Search Matches - Borderless, Unified with PriceAdjustModal */}
            <div className="mb-4">
              <h3 className="text-[9px] font-mono uppercase tracking-widest text-zinc-400 mb-1.5 flex items-center gap-1">
                <Search className="w-3.5 h-3.5 text-zinc-400" />
                Exact Search Matches
              </h3>
              {product.search_results && product.search_results.length > 0 ? (
                <div className="bg-zinc-50/50 rounded-sm max-h-48 overflow-y-auto divide-y divide-zinc-150 border-none">
                  {product.search_results.map((res, i) => (
                    <div key={i} className="p-2 flex items-center justify-between gap-3 text-xs">
                      <div className="min-w-0 flex-1 pr-2">
                        <span className="font-mono text-[9px] text-zinc-400 uppercase tracking-wider block">
                          {res.website}
                        </span>
                        <span className="text-zinc-700 font-medium truncate block" title={res.title}>
                          {res.title}
                        </span>
                      </div>
                      <div className="flex items-center gap-2 flex-shrink-0">
                        {res.price ? (
                          <span className="font-mono text-[10px] font-semibold text-zinc-800 bg-zinc-100 px-1.5 py-0.5 rounded-sm border-none">
                            {res.price}
                          </span>
                        ) : (
                          <span className="text-[10px] text-zinc-400 font-mono italic select-none">
                            No Price
                          </span>
                        )}
                        <a 
                          href={res.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="p-1 hover:bg-zinc-200 rounded-sm transition-colors text-zinc-400 hover:text-black cursor-pointer border-none"
                        >
                          <ExternalLink className="w-3.5 h-3.5" />
                        </a>
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="bg-zinc-50/30 p-4 rounded-sm text-center text-xs text-zinc-400 font-mono uppercase tracking-wider border-none">
                  No search matches enriched yet.
                </div>
              )}
            </div>
          </div>

          {/* Action button */}
          <div className="pt-4 border-t border-zinc-100 flex items-center justify-between gap-4">
            <div className="text-[9px] text-zinc-400 font-mono uppercase">
              {product.updated_at && (
                <span>UPDATED: {new Date(product.updated_at).toLocaleDateString()}</span>
              )}
            </div>
            
            {product.url && (
              <a 
                href={product.url}
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-center gap-1.5 px-4.5 py-2 bg-zinc-900 hover:bg-zinc-800 text-white font-medium font-mono uppercase text-[10px] rounded-sm transition-all cursor-pointer border-none"
              >
                <span>Live Store</span>
                <ExternalLink className="w-3 h-3" />
              </a>
            )}
          </div>

        </div>

      </div>
    </div>
  );
}
