import type { StockItem } from './game'

export const ITEMS_PER_CARTON=6
export const MAX_ORDER_CARTONS=200

/** Shared supermarket assortment. New stock starts at zero and is ordered at the supplier terminal. */
export const productCatalog: StockItem[] = [
  { id: 'rice', name: 'Basmati Rice', category: 'Grocery', price: 120, cost: 72, qty: 4, max: 18, color: '#c7904b', form: 'bag', unit: '1 kg' },
  { id: 'masala', name: 'Masala Pack', category: 'Grocery', price: 45, cost: 24, qty: 5, max: 18, color: '#e33b34', form: 'sachet', unit: '100 g' },
  { id: 'milk', name: 'Fresh Milk', category: 'Chilled', price: 32, cost: 18, qty: 0, max: 18, color: '#e9f3f6', form: 'carton', unit: '500 ml' },
  { id: 'juice', name: 'Mango Juice', category: 'Drinks', price: 55, cost: 29, qty: 0, max: 18, color: '#f2a51d', form: 'bottle', unit: '1 L' },
  { id: 'bread', name: 'Bakery Bread', category: 'Bakery', price: 40, cost: 20, qty: 0, max: 18, color: '#c98747', form: 'loaf', unit: '400 g' },
  { id: 'banana', name: 'Banana Bunch', category: 'Produce', price: 35, cost: 16, qty: 0, max: 18, color: '#edcb3b', form: 'produce', unit: '1 bunch' },

  { id: 'atta', name: 'Whole Wheat Atta', category: 'Grocery', price: 68, cost: 43, qty: 0, max: 18, color: '#b98b54', form: 'bag', unit: '1 kg' },
  { id: 'toor-dal', name: 'Toor Dal', category: 'Grocery', price: 92, cost: 61, qty: 0, max: 18, color: '#d3a14c', form: 'bag', unit: '500 g' },
  { id: 'moong-dal', name: 'Moong Dal', category: 'Grocery', price: 78, cost: 51, qty: 0, max: 18, color: '#90a84d', form: 'bag', unit: '500 g' },
  { id: 'chana-dal', name: 'Chana Dal', category: 'Grocery', price: 74, cost: 48, qty: 0, max: 18, color: '#d6a541', form: 'bag', unit: '500 g' },
  { id: 'sugar', name: 'Fine Sugar', category: 'Grocery', price: 48, cost: 31, qty: 0, max: 18, color: '#ede3c9', form: 'bag', unit: '1 kg' },
  { id: 'salt', name: 'Iodised Salt', category: 'Grocery', price: 24, cost: 13, qty: 0, max: 18, color: '#91a8bd', form: 'sachet', unit: '1 kg' },
  { id: 'sunflower-oil', name: 'Sunflower Oil', category: 'Grocery', price: 148, cost: 112, qty: 0, max: 18, color: '#e8b43d', form: 'bottle', unit: '1 L' },
  { id: 'poha', name: 'Thick Poha', category: 'Grocery', price: 52, cost: 34, qty: 0, max: 18, color: '#d3c49b', form: 'bag', unit: '500 g' },

  { id: 'curd', name: 'Fresh Curd', category: 'Chilled', price: 38, cost: 23, qty: 0, max: 18, color: '#f5f0dc', form: 'tub', unit: '400 g' },
  { id: 'paneer', name: 'Malai Paneer', category: 'Chilled', price: 96, cost: 67, qty: 0, max: 18, color: '#fff0c4', form: 'carton', unit: '200 g' },
  { id: 'butter', name: 'Salted Butter', category: 'Chilled', price: 58, cost: 39, qty: 0, max: 18, color: '#e8c36b', form: 'carton', unit: '100 g' },
  { id: 'cheese', name: 'Cheese Slices', category: 'Chilled', price: 82, cost: 56, qty: 0, max: 18, color: '#f3b84e', form: 'carton', unit: '200 g' },
  { id: 'yogurt', name: 'Mango Yogurt', category: 'Chilled', price: 42, cost: 26, qty: 0, max: 18, color: '#f0ad55', form: 'tub', unit: '100 g' },
  { id: 'eggs', name: 'Farm Eggs', category: 'Chilled', price: 78, cost: 55, qty: 0, max: 18, color: '#d9c2a0', form: 'carton', unit: '6 pcs' },
  { id: 'lassi', name: 'Sweet Lassi', category: 'Chilled', price: 35, cost: 22, qty: 0, max: 18, color: '#f2dfae', form: 'bottle', unit: '250 ml' },

  { id: 'orange-juice', name: 'Orange Juice', category: 'Drinks', price: 58, cost: 31, qty: 0, max: 18, color: '#ef8a23', form: 'carton', unit: '1 L' },
  { id: 'cola', name: 'Classic Cola', category: 'Drinks', price: 40, cost: 22, qty: 0, max: 18, color: '#772d35', form: 'bottle', unit: '500 ml' },
  { id: 'bottled-water', name: 'Himalayan Water', category: 'Drinks', price: 20, cost: 9, qty: 0, max: 18, color: '#75bdd0', form: 'bottle', unit: '1 L' },
  { id: 'lemon-soda', name: 'Nimbu Soda', category: 'Drinks', price: 32, cost: 17, qty: 0, max: 18, color: '#a7bd47', form: 'can', unit: '300 ml' },
  { id: 'cold-coffee', name: 'Cold Coffee', category: 'Drinks', price: 65, cost: 39, qty: 0, max: 18, color: '#81563c', form: 'bottle', unit: '250 ml' },
  { id: 'coconut-water', name: 'Tender Coconut Water', category: 'Drinks', price: 52, cost: 31, qty: 0, max: 18, color: '#b9c57a', form: 'carton', unit: '200 ml' },
  { id: 'ginger-ale', name: 'Ginger Ale', category: 'Drinks', price: 48, cost: 26, qty: 0, max: 18, color: '#c79a48', form: 'can', unit: '300 ml' },

  { id: 'pav-buns', name: 'Mumbai Pav Buns', category: 'Bakery', price: 32, cost: 17, qty: 0, max: 18, color: '#d7a25f', form: 'loaf', unit: '6 pcs' },
  { id: 'garlic-bread', name: 'Garlic Bread', category: 'Bakery', price: 68, cost: 39, qty: 0, max: 18, color: '#c9854d', form: 'loaf', unit: '250 g' },
  { id: 'rusk', name: 'Elaichi Rusk', category: 'Bakery', price: 42, cost: 24, qty: 0, max: 18, color: '#c88b51', form: 'box', unit: '200 g' },
  { id: 'fruit-cake', name: 'Fruit Cake', category: 'Bakery', price: 55, cost: 31, qty: 0, max: 18, color: '#a96b42', form: 'box', unit: '250 g' },
  { id: 'muffins', name: 'Choco Muffins', category: 'Bakery', price: 72, cost: 43, qty: 0, max: 18, color: '#7e513f', form: 'tub', unit: '4 pcs' },
  { id: 'jeera-cookies', name: 'Jeera Cookies', category: 'Bakery', price: 45, cost: 25, qty: 0, max: 18, color: '#c59a63', form: 'box', unit: '180 g' },

  { id: 'apples', name: 'Shimla Apples', category: 'Produce', price: 110, cost: 76, qty: 0, max: 18, color: '#c64d42', form: 'produce', unit: '500 g' },
  { id: 'tomatoes', name: 'Farm Tomatoes', category: 'Produce', price: 38, cost: 22, qty: 0, max: 18, color: '#d94f3e', form: 'produce', unit: '500 g' },
  { id: 'potatoes', name: 'Potatoes', category: 'Produce', price: 30, cost: 17, qty: 0, max: 18, color: '#b58c5b', form: 'produce', unit: '1 kg' },
  { id: 'onions', name: 'Red Onions', category: 'Produce', price: 36, cost: 20, qty: 0, max: 18, color: '#a65355', form: 'produce', unit: '1 kg' },
  { id: 'spinach', name: 'Baby Spinach', category: 'Produce', price: 28, cost: 15, qty: 0, max: 18, color: '#3f8a4c', form: 'produce', unit: '1 bunch' },
  { id: 'cucumbers', name: 'Green Cucumbers', category: 'Produce', price: 34, cost: 19, qty: 0, max: 18, color: '#4d9651', form: 'produce', unit: '500 g' },

  { id: 'potato-chips', name: 'Masala Potato Chips', category: 'Snacks', price: 25, cost: 13, qty: 0, max: 18, color: '#e89a28', form: 'sachet', unit: '70 g' },
  { id: 'bhujia', name: 'Aloo Bhujia', category: 'Snacks', price: 35, cost: 19, qty: 0, max: 18, color: '#d39b2f', form: 'sachet', unit: '150 g' },
  { id: 'masala-peanuts', name: 'Masala Peanuts', category: 'Snacks', price: 30, cost: 16, qty: 0, max: 18, color: '#9e6538', form: 'sachet', unit: '100 g' },
  { id: 'corn-puffs', name: 'Corn Puffs', category: 'Snacks', price: 20, cost: 10, qty: 0, max: 18, color: '#efb739', form: 'sachet', unit: '55 g' },
  { id: 'chocolate-bar', name: 'Dark Chocolate Bar', category: 'Snacks', price: 45, cost: 25, qty: 0, max: 18, color: '#694238', form: 'box', unit: '80 g' },
  { id: 'instant-noodles', name: 'Masala Instant Noodles', category: 'Snacks', price: 18, cost: 9, qty: 0, max: 18, color: '#e5bd42', form: 'sachet', unit: '70 g' },
  { id: 'chakli', name: 'Crispy Chakli', category: 'Snacks', price: 40, cost: 22, qty: 0, max: 18, color: '#bf7136', form: 'jar', unit: '150 g' },
  { id: 'papad', name: 'Punjabi Masala Papad', category: 'Snacks', price: 32, cost: 17, qty: 0, max: 18, color: '#cda56a', form: 'sachet', unit: '200 g' },

  { id: 'detergent', name: 'Fresh Laundry Powder', category: 'Household', price: 92, cost: 61, qty: 0, max: 18, color: '#4a9cad', form: 'bag', unit: '1 kg' },
  { id: 'dishwash-liquid', name: 'Lemon Dishwash Liquid', category: 'Household', price: 72, cost: 44, qty: 0, max: 18, color: '#93bd46', form: 'bottle', unit: '500 ml' },
  { id: 'floor-cleaner', name: 'Neem Floor Cleaner', category: 'Household', price: 105, cost: 69, qty: 0, max: 18, color: '#58a887', form: 'bottle', unit: '500 ml' },
  { id: 'toilet-rolls', name: 'Soft Tissue Rolls', category: 'Household', price: 64, cost: 41, qty: 0, max: 18, color: '#e2ded4', form: 'tub', unit: '2 rolls' },

  { id: 'bathing-soap', name: 'Sandalwood Soap', category: 'Personal Care', price: 38, cost: 21, qty: 0, max: 18, color: '#c9ad74', form: 'box', unit: '125 g' },
  { id: 'shampoo', name: 'Herbal Shampoo', category: 'Personal Care', price: 88, cost: 58, qty: 0, max: 18, color: '#7c9b54', form: 'bottle', unit: '180 ml' },
  { id: 'toothpaste', name: 'Mint Toothpaste', category: 'Personal Care', price: 56, cost: 35, qty: 0, max: 18, color: '#67a6ad', form: 'carton', unit: '150 g' },
  { id: 'hair-oil', name: 'Coconut Hair Oil', category: 'Personal Care', price: 78, cost: 49, qty: 0, max: 18, color: '#b3853e', form: 'bottle', unit: '200 ml' },

  // New hat and cap collection for the premium hatstand.
  { id: 'fedora', name: 'Classic Fedora Hat', category: 'Accessories', price: 185, cost: 112, qty: 0, max: 18, color: '#4b4038', form: 'hat', unit: '1 pc' },
  { id: 'bucket-hat', name: 'Canvas Bucket Hat', category: 'Accessories', price: 145, cost: 86, qty: 0, max: 18, color: '#d1b58a', form: 'hat', unit: '1 pc' },
  { id: 'beanie', name: 'Winter Knit Beanie', category: 'Accessories', price: 125, cost: 72, qty: 0, max: 18, color: '#536b80', form: 'hat', unit: '1 pc' },
  { id: 'sunhat', name: 'Wide-Brim Sun Hat', category: 'Accessories', price: 210, cost: 128, qty: 0, max: 18, color: '#c9a56d', form: 'hat', unit: '1 pc' },
  { id: 'cowboy-hat', name: 'Western Cowboy Hat', category: 'Accessories', price: 240, cost: 148, qty: 0, max: 18, color: '#8a5b37', form: 'hat', unit: '1 pc' },
  { id: 'beret', name: 'French Beret', category: 'Accessories', price: 165, cost: 98, qty: 0, max: 18, color: '#7c3e49', form: 'hat', unit: '1 pc' },
  { id: 'cloche-hat', name: 'Vintage Cloche Hat', category: 'Accessories', price: 195, cost: 118, qty: 0, max: 18, color: '#665849', form: 'hat', unit: '1 pc' },
  { id: 'pork-pie-hat', name: 'Pork Pie Hat', category: 'Accessories', price: 205, cost: 122, qty: 0, max: 18, color: '#303a43', form: 'hat', unit: '1 pc' },
  { id: 'floppy-hat', name: 'Floppy Beach Hat', category: 'Accessories', price: 175, cost: 104, qty: 0, max: 18, color: '#d8c49b', form: 'hat', unit: '1 pc' },
  { id: 'flat-cap', name: 'Heritage Flat Cap', category: 'Accessories', price: 155, cost: 92, qty: 0, max: 18, color: '#65715a', form: 'hat', unit: '1 pc' },
  { id: 'sport-cap', name: 'Sport Baseball Cap', category: 'Accessories', price: 95, cost: 54, qty: 0, max: 18, color: '#df443d', form: 'cap', unit: '1 pc' },
  { id: 'navy-cap', name: 'Navy Everyday Cap', category: 'Accessories', price: 89, cost: 50, qty: 0, max: 18, color: '#294a73', form: 'cap', unit: '1 pc' },
  { id: 'mesh-cap', name: 'Mesh Trucker Cap', category: 'Accessories', price: 105, cost: 62, qty: 0, max: 18, color: '#e7e1d4', form: 'cap', unit: '1 pc' },
  { id: 'running-cap', name: 'Lightweight Running Cap', category: 'Accessories', price: 115, cost: 68, qty: 0, max: 18, color: '#46a37c', form: 'cap', unit: '1 pc' },
  { id: 'logo-cap', name: 'Classic Logo Cap', category: 'Accessories', price: 99, cost: 58, qty: 0, max: 18, color: '#d6a53c', form: 'cap', unit: '1 pc' },
]
