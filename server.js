const express = require('express');
const cors = require('cors');
const path = require('path');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const db = require('./database');

const app = express();
const PORT = 3000;
const JWT_SECRET = 'apex-store-secret-key-change-in-production';

app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

// --- Auth Middleware ---
function authenticateToken(req, res, next) {
  const authHeader = req.headers['authorization'];
  const token = authHeader && authHeader.split(' ')[1];
  if (!token) return res.status(401).json({ error: 'Authentication required.' });

  jwt.verify(token, JWT_SECRET, (err, user) => {
    if (err) return res.status(403).json({ error: 'Invalid or expired token.' });
    req.user = user;
    next();
  });
}

function requireAdmin(req, res, next) {
  if (!req.user || req.user.role !== 'admin') {
    return res.status(403).json({ error: 'Admin access required.' });
  }
  next();
}

// --- Auth Routes ---
app.post('/api/auth/register', (req, res) => {
  const { name, email, password } = req.body;
  if (!name || !email || !password) {
    return res.status(400).json({ error: 'Name, email, and password are required.' });
  }

  const hashedPassword = bcrypt.hashSync(password, 10);
  db.run(
    'INSERT INTO users (name, email, password, role) VALUES (?, ?, ?, ?)',
    [name, email.toLowerCase(), hashedPassword, 'customer'],
    function (err) {
      if (err) {
        if (err.message.includes('UNIQUE')) {
          return res.status(409).json({ error: 'Email already registered.' });
        }
        return res.status(500).json({ error: err.message });
      }
      const user = { id: this.lastID, name, email: email.toLowerCase(), role: 'customer' };
      const token = jwt.sign(user, JWT_SECRET, { expiresIn: '24h' });
      res.status(201).json({ token, user });
    }
  );
});

app.post('/api/auth/login', (req, res) => {
  const { email, password } = req.body;
  if (!email || !password) {
    return res.status(400).json({ error: 'Email and password are required.' });
  }

  db.get('SELECT * FROM users WHERE email = ?', [email.toLowerCase()], (err, row) => {
    if (err) return res.status(500).json({ error: err.message });
    if (!row || !bcrypt.compareSync(password, row.password)) {
      return res.status(401).json({ error: 'Invalid email or password.' });
    }

    const user = { id: row.id, name: row.name, email: row.email, role: row.role };
    const token = jwt.sign(user, JWT_SECRET, { expiresIn: '24h' });
    res.json({ token, user });
  });
});

// --- Product Routes ---
app.get('/api/products', (req, res) => {
  const query = `
    SELECT p.*, 
           COALESCE(AVG(r.rating), 0) as avg_rating, 
           COUNT(r.id) as review_count
    FROM products p
    LEFT JOIN reviews r ON p.id = r.product_id
    GROUP BY p.id
  `;
  db.all(query, [], (err, rows) => {
    if (err) return res.status(500).json({ error: err.message });
    res.json(rows);
  });
});

// Admin: Create Product
app.post('/api/products', authenticateToken, requireAdmin, (req, res) => {
  const { name, description, price, image_url, category, stock } = req.body;
  if (!name || price === undefined) {
    return res.status(400).json({ error: 'Product name and price are required.' });
  }
  db.run(
    'INSERT INTO products (name, description, price, image_url, category, stock) VALUES (?, ?, ?, ?, ?, ?)',
    [name, description || '', Number(price), image_url || 'https://via.placeholder.com/500x300', category || 'General', Number(stock || 10)],
    function (err) {
      if (err) return res.status(500).json({ error: err.message });
      res.status(201).json({ id: this.lastID, message: 'Product created.' });
    }
  );
});

// Admin: Update Product
app.put('/api/products/:id', authenticateToken, requireAdmin, (req, res) => {
  const { name, description, price, image_url, category, stock } = req.body;
  db.run(
    `UPDATE products 
     SET name = ?, description = ?, price = ?, image_url = ?, category = ?, stock = ? 
     WHERE id = ?`,
    [name, description || '', Number(price), image_url || '', category || 'General', Number(stock || 0), req.params.id],
    function (err) {
      if (err) return res.status(500).json({ error: err.message });
      res.json({ message: 'Product updated.' });
    }
  );
});

// Admin: Delete Product
app.delete('/api/products/:id', authenticateToken, requireAdmin, (req, res) => {
  db.run('DELETE FROM products WHERE id = ?', [req.params.id], function (err) {
    if (err) return res.status(500).json({ error: err.message });
    res.json({ message: 'Product deleted.' });
  });
});

// --- Reviews Routes ---
app.get('/api/products/:id/reviews', (req, res) => {
  db.all(
    'SELECT * FROM reviews WHERE product_id = ? ORDER BY created_at DESC',
    [req.params.id],
    (err, rows) => {
      if (err) return res.status(500).json({ error: err.message });
      res.json(rows);
    }
  );
});

app.post('/api/products/:id/reviews', (req, res) => {
  const { reviewer_name, rating, comment } = req.body;
  if (!reviewer_name || !rating) {
    return res.status(400).json({ error: 'Name and rating are required.' });
  }
  db.run(
    'INSERT INTO reviews (product_id, reviewer_name, rating, comment) VALUES (?, ?, ?, ?)',
    [req.params.id, reviewer_name, rating, comment || ''],
    function (err) {
      if (err) return res.status(500).json({ error: err.message });
      res.status(201).json({ id: this.lastID, message: 'Review added successfully!' });
    }
  );
});

// --- Orders Routes ---
app.post('/api/orders', authenticateToken, (req, res) => {
  const { customer_name, customer_email, shipping_address, items } = req.body;
  if (!customer_name || !customer_email || !shipping_address || !items || items.length === 0) {
    return res.status(400).json({ error: 'All fields and at least one cart item are required.' });
  }

  const total_amount = items.reduce((sum, item) => sum + item.price * item.quantity, 0);

  db.serialize(() => {
    db.run('BEGIN TRANSACTION');
    db.run(
      'INSERT INTO orders (user_id, customer_name, customer_email, shipping_address, total_amount) VALUES (?, ?, ?, ?, ?)',
      [req.user.id, customer_name, customer_email, shipping_address, total_amount],
      function (err) {
        if (err) {
          db.run('ROLLBACK');
          return res.status(500).json({ error: err.message });
        }

        const orderId = this.lastID;
        const itemStmt = db.prepare(
          'INSERT INTO order_items (order_id, product_id, product_name, quantity, price_at_purchase) VALUES (?, ?, ?, ?, ?)'
        );

        items.forEach((item) => {
          itemStmt.run(orderId, item.id, item.name, item.quantity, item.price);
        });

        itemStmt.finalize((err) => {
          if (err) {
            db.run('ROLLBACK');
            return res.status(500).json({ error: err.message });
          }
          db.run('COMMIT');
          res.status(201).json({ orderId, total_amount, message: 'Order placed successfully!' });
        });
      }
    );
  });
});

// Get Order History (Admins see all orders; customers see their own)
app.get('/api/orders', authenticateToken, (req, res) => {
  const query = req.user.role === 'admin'
    ? 'SELECT * FROM orders ORDER BY created_at DESC'
    : 'SELECT * FROM orders WHERE user_id = ? ORDER BY created_at DESC';
  const params = req.user.role === 'admin' ? [] : [req.user.id];

  db.all(query, params, (err, orders) => {
    if (err) return res.status(500).json({ error: err.message });
    if (orders.length === 0) return res.json([]);

    db.all('SELECT * FROM order_items', [], (err, items) => {
      if (err) return res.status(500).json({ error: err.message });

      const ordersWithItems = orders.map((order) => ({
        ...order,
        items: items.filter((item) => item.order_id === order.id),
      }));
      res.json(ordersWithItems);
    });
  });
});

app.listen(PORT, () => {
  console.log(`Server running at http://localhost:${PORT}`);
});