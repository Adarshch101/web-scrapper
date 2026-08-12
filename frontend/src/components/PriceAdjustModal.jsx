import React, { useState, useEffect } from 'react';
import { X, ShieldAlert, ExternalLink } from 'lucide-react';

export default function PriceAdjustModal({ product, onClose, onSavePrice }) {
  const [customPrice, setCustomPrice] = useState('');

  // Extract all external search matches
  const allResults = product.search_results || [];
  const pricedResults = allResults.filter(r => r.price);

  // Helper to extract the minimum external price
  const minExternalPrice = React.useMemo(() => {
    if (pricedResults.length === 0) return null;
    let minPrice = Infinity;
    pricedResults.forEach(res => {
      const clean = parseFloat(res.price.replace(/[^0-9.]/g, ''));
      if (!isNaN(clean) && clean > 0 && clean < minPrice) {
        minPrice = clean;
      }
    });
    return minPrice === Infinity ? null : minPrice;
  }, [pricedResults]);

  // Prefill the input field: minimum external price if available, otherwise current price
  useEffect(() => {
    if (product) {
      if (minExternalPrice) {
        setCustomPrice(minExternalPrice.toFixed(2));
      } else {
        setCustomPrice(product.price || '');
      }
    }
  }, [product, minExternalPrice]);

  if (!product) return null;

  const handleSave = () => {
    const parsed = parseFloat(customPrice);
    if (!isNaN(parsed) && parsed >= 0) {
      onSavePrice(product.id, parsed.toFixed(2));
      onClose();
    } else {
      alert("Please enter a valid price.");
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40 backdrop-blur-xs">
      <div 
        className="bg-white rounded-md shadow-2xl text-zinc-800 w-full max-w-md p-6 animate-in fade-in zoom-in duration-150 relative border-none"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-4 mb-4 pb-3 border-b border-zinc-100">
          <div>
            <span className="text-[9px] font-bold uppercase tracking-widest text-zinc-400 font-mono">Price Match Manager</span>
            <h2 className="text-sm font-semibold text-zinc-900 mt-0.5 line-clamp-1">{product.title}</h2>
          </div>
          <button 
            onClick={onClose}
            className="p-1 text-zinc-400 hover:text-zinc-900 bg-zinc-50 hover:bg-zinc-100 rounded-sm transition-colors border-none cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Content */}
        <div className="space-y-4">
          {/* Prices Summary Cards */}
          <div className="grid grid-cols-2 gap-3">
            <div className="bg-zinc-50 p-3 rounded-sm text-center">
              <span className="text-[9px] font-bold uppercase tracking-wider text-zinc-450 font-mono block mb-1">Our Current Price</span>
              <span className="text-xl font-bold font-mono text-zinc-900">
                {product.price ? `$${parseFloat(product.price).toFixed(2)}` : 'N/A'}
              </span>
            </div>
            
            <div className="bg-zinc-50 p-3 rounded-sm text-center">
              <span className="text-[9px] font-bold uppercase tracking-wider text-zinc-450 font-mono block mb-1">Min External Price</span>
              <span className="text-xl font-bold font-mono text-zinc-950">
                {minExternalPrice ? `$${minExternalPrice.toFixed(2)}` : 'N/A'}
              </span>
            </div>
          </div>

          {/* Pricing warning if applicable */}
          {minExternalPrice && product.price && parseFloat(product.price) > minExternalPrice && (
            <div className="bg-amber-50 text-amber-800 p-2.5 rounded-sm flex items-start gap-2 text-xs">
              <ShieldAlert className="w-4 h-4 text-amber-600 flex-shrink-0 mt-0.5" />
              <div>
                Our price is higher by <span className="font-semibold font-mono">${(parseFloat(product.price) - minExternalPrice).toFixed(2)}</span>. Match below to stay competitive.
              </div>
            </div>
          )}

          {/* External Matches Price Feed - Maps ALL results (priced and unpriced) */}
          {allResults.length > 0 ? (
            <div>
              <span className="text-[9px] font-bold uppercase tracking-wider text-zinc-400 font-mono block mb-2">Verified Price Feeds</span>
              <div className="bg-zinc-50 p-2 rounded-sm space-y-1.5 max-h-32 overflow-y-auto divide-y divide-zinc-200/50">
                {allResults.map((res, i) => {
                  const isMin = res.price && minExternalPrice && parseFloat(res.price.replace(/[^0-9.]/g, '')) === minExternalPrice;
                  return (
                    <div key={i} className="flex items-center justify-between text-xs py-1.5 first:pt-0 last:pb-0">
                      <div className="min-w-0 flex-1 pr-2">
                        <span className="font-mono text-zinc-650 truncate block" title={res.title}>
                          {res.website}
                        </span>
                        <span className="text-[9px] text-zinc-400 truncate block" title={res.title}>
                          {res.title}
                        </span>
                      </div>
                      <div className="flex items-center gap-2 flex-shrink-0">
                        {isMin && (
                          <span className="text-[8px] font-mono font-bold uppercase tracking-wider bg-zinc-900 text-white px-1.5 py-0.5 rounded-sm">
                            Min
                          </span>
                        )}
                        {res.price ? (
                          <span className="font-semibold font-mono text-zinc-900">{res.price}</span>
                        ) : (
                          <span className="text-[10px] text-zinc-400 font-mono italic">No Price</span>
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
                  );
                })}
              </div>
            </div>
          ) : (
            <div className="bg-zinc-50/50 p-4 rounded-sm text-center text-xs text-zinc-400 font-mono uppercase tracking-wider">
              No price feeds available.
            </div>
          )}

          {/* Interactive Pricing Form */}
          <div className="pt-2 border-t border-zinc-150">
            <span className="text-[9px] font-bold uppercase tracking-wider text-zinc-400 font-mono block mb-2">Adjust Target Price</span>
            
            <div className="flex flex-col gap-3">
              {/* Custom Value Entry */}
              <div className="flex items-center bg-zinc-50 border border-zinc-200 focus-within:border-zinc-900 transition-colors rounded-sm px-3 py-2">
                <span className="text-zinc-400 font-mono select-none font-semibold mr-1.5">$</span>
                <input
                  type="number"
                  step="0.01"
                  value={customPrice}
                  onChange={(e) => setCustomPrice(e.target.value)}
                  className="bg-transparent text-zinc-950 font-mono font-semibold text-sm w-full outline-none border-none p-0 focus:ring-0"
                  placeholder="Enter target price"
                />
              </div>
            </div>
          </div>
        </div>

        {/* Footer actions */}
        <div className="flex items-center justify-end gap-2.5 mt-6 pt-3 border-t border-zinc-100">
          <button
            onClick={onClose}
            className="px-4 py-2 bg-zinc-50 hover:bg-zinc-100 text-zinc-500 hover:text-zinc-800 font-semibold font-mono text-xs rounded-sm transition-colors border-none cursor-pointer"
          >
            Cancel
          </button>
          
          <button
            onClick={handleSave}
            className="px-5 py-2 bg-zinc-900 hover:bg-black text-white font-semibold font-mono text-xs rounded-sm transition-all border-none cursor-pointer"
          >
            Save Target Price
          </button>
        </div>

      </div>
    </div>
  );
}
