## THERE NO API OR DATABASE FOR THIS PROJECT IT FRONTEND ONLY USES JSON FILE FOR ALL THE DATA AND UPDATE 


# Elements Supply Scrapper & Pricing Dashboard


This system allows you to scrape product catalogs, locate identical competitor listings online, extract their prices in real-time, and match or adjust your prices dynamically through a unified, borderless frontend panel.

---

## 📂 Project Structure

├── elements_supply.json            # Base product catalog database
├── elements_supply_enriched.json   # Enriched catalog containing verified web matches
├── DOCUMENTATION.md                # Comprehensive project documentation
└── frontend/                       # Vite React App Dashboard
    ├── vite.config.js              # Vite server config with multi-sync database API
    ├── src/
    │   ├── App.jsx                 # Dashboard parent state and routing coordinator
    │   ├── index.css               # Geist font integration and borderless variables
    │   ├── components/
    │   │   ├── ProductTable.jsx    # Table listing products with competitor price badges
    │   │   ├── ProductModal.jsx    # Product details drawer listing all web feeds
    │   │   └── PriceAdjustModal.jsx# Target pricing wizard with prefilled inputs
    │   └── data/
    │       └── elements_supply.json# React data layer catalog source



### React Frontend Dashboard
  - When saving prices inside the Match Price modal, it automatically writes the update to:
    1. `frontend/src/data/elements_supply.json`
    2. `elements_supply.json` (root database)
    3. `elements_supply_enriched.json` (enriched database)
  - This keeps your scraper, database records, and frontend views constantly in sync.

### Interactive Modals
- **Price Match Manager Modal (`PriceAdjustModal.jsx`)**:
  - Automatically **prefills** the custom price input box with the **minimum external price** (or current price if unavailable).
  - Displays **all** search feeds with domains, titles, extracted prices, and direct clickable external links.
  - Highlights whether our price is uncompetitive.
  - Automatically triggers the silent background file write on save.
- **Product Detail Modal (`ProductModal.jsx`)**:
  - Displays product specifications, descriptions, and high-resolution thumbnail images in native colors.
  - Renders **all** exact matched search results, showing domain, title, parsed prices, or a placeholder if no price is available.



## Products which dont have any match

    - while searching for specific product either the size(like 10*10) or thickness(like 2ml) is not matching exactly

## Prodcut price update
    - in adjust or match modal the minimum price is autofilled and can be assigned custom price
## Adjust button
    - if the price of the other same products on other websites is higher or exactly same as our product
## Match button
    - if the price of the other same products on other websites is strictly less related to our product