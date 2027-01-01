const sqlite3 = require('sqlite3').verbose();
const bcrypt = require('bcryptjs');
const path = require('path');

const dbPath = path.resolve(__dirname, 'store.db');
const db = new sqlite3.Database(dbPath, (err) => {
  if (err) {
    console.error('Error opening database:', err.message);
  } else {
    console.log('Connected to SQLite database.');
    initDatabase();
  }
});

function initDatabase() {
  db.serialize(() => {
    // 1. Users Table
    db.run(`CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      email TEXT UNIQUE NOT NULL,
      password TEXT NOT NULL,
      role TEXT DEFAULT 'customer',
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )`);

    // 2. Products Table
    db.run(`CREATE TABLE IF NOT EXISTS products (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      description TEXT,
      price REAL NOT NULL,
      image_url TEXT,
      category TEXT,
      stock INTEGER DEFAULT 10
    )`);

    // 3. Orders Table
    db.run(`CREATE TABLE IF NOT EXISTS orders (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER,
      customer_name TEXT NOT NULL,
      customer_email TEXT NOT NULL,
      shipping_address TEXT NOT NULL,
      total_amount REAL NOT NULL,
      status TEXT DEFAULT 'Completed',
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (user_id) REFERENCES users(id)
    )`);

    // 4. Order Items Table
    db.run(`CREATE TABLE IF NOT EXISTS order_items (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      order_id INTEGER,
      product_id INTEGER,
      product_name TEXT,
      quantity INTEGER,
      price_at_purchase REAL,
      FOREIGN KEY (order_id) REFERENCES orders(id),
      FOREIGN KEY (product_id) REFERENCES products(id)
    )`);

    // 5. Reviews Table
    db.run(`CREATE TABLE IF NOT EXISTS reviews (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      product_id INTEGER NOT NULL,
      reviewer_name TEXT NOT NULL,
      rating INTEGER NOT NULL CHECK(rating >= 1 AND rating <= 5),
      comment TEXT,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (product_id) REFERENCES products(id)
    )`);

    // Seed Admin User if not exists
    db.get('SELECT id FROM users WHERE email = ?', ['admin@apexstore.com'], (err, row) => {
      if (!row) {
        const hashedPassword = bcrypt.hashSync('admin123', 10);
        db.run(
          'INSERT INTO users (name, email, password, role) VALUES (?, ?, ?, ?)',
          ['Store Admin', 'admin@apexstore.com', hashedPassword, 'admin'],
          () => console.log('Default admin seeded: admin@apexstore.com / admin123')
        );
      }
    });

    // Seed initial products if empty
    db.get('SELECT COUNT(*) as count FROM products', (err, row) => {
      if (row && row.count === 0) {
        const stmt = db.prepare(`INSERT INTO products (name, description, price, image_url, category, stock) VALUES (?, ?, ?, ?, ?, ?)`);
        const seedProducts = [
          ['Mechanical Keyboard', 'Tactile RGB wireless mechanical keyboard with aluminum frame.', 89.99, 'https://images.unsplash.com/photo-1595225476474-87563907a212?w=500', 'Electronics', 15],
          ['Noise-Canceling Headphones', 'Over-ear wireless headphones with 40-hour battery life.', 149.50, 'https://images.unsplash.com/photo-1505740420928-5e560c06d30e?w=500', 'Electronics', 12],
          ['Minimalist Desk Lamp', 'Adjustable LED desk lamp with warm and cool light modes.', 45.00, 'https://images.unsplash.com/photo-1507473885765-e6ed057f782c?w=500', 'Home Office', 25],
          ['Ergonomic Mouse', 'Precision wireless mouse designed for long coding sessions.', 59.99, 'https://images.unsplash.com/photo-1527864550417-7fd91fc51a46?w=500', 'Electronics', 20]
        ];
        seedProducts.forEach(p => stmt.run(p));
        stmt.finalize();
        console.log('Seeded initial products into database.');
      }
    });
  });
}

module.exports = db;