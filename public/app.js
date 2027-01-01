let products = [];
let cart = JSON.parse(localStorage.getItem('apex_cart')) || [];
let token = localStorage.getItem('apex_token') || null;
let currentUser = JSON.parse(localStorage.getItem('apex_user')) || null;

document.addEventListener('DOMContentLoaded', () => {
  updateAuthUI();
  loadProducts();
  updateCartUI();
});

function authHeaders() {
  return {
    'Content-Type': 'application/json',
    'Authorization': `Bearer ${token}`
  };
}

function updateAuthUI() {
  const isLoggedIn = !!token && !!currentUser;
  const isAdmin = isLoggedIn && currentUser.role === 'admin';

  document.getElementById('btn-auth').style.display = isLoggedIn ? 'none' : 'inline-block';
  document.getElementById('btn-logout').style.display = isLoggedIn ? 'inline-block' : 'none';
  document.getElementById('btn-orders').style.display = isLoggedIn ? 'inline-block' : 'none';
  document.getElementById('btn-admin').style.display = isAdmin ? 'inline-block' : 'none';

  if (isLoggedIn) {
    document.getElementById('cust-name').value = currentUser.name;
    document.getElementById('cust-email').value = currentUser.email;
  }
}

function switchView(viewName) {
  if (viewName === 'orders' && !token) return switchView('auth');
  if (viewName === 'admin' && (!currentUser || currentUser.role !== 'admin')) return switchView('catalog');

  document.querySelectorAll('.view').forEach(v => v.classList.remove('active'));
  document.querySelectorAll('.nav-btn').forEach(b => b.classList.remove('active'));
  document.getElementById(`view-${viewName}`).classList.add('active');
  const btn = document.getElementById(`btn-${viewName}`);
  if (btn) btn.classList.add('active');

  if (viewName === 'orders') loadOrders();
  if (viewName === 'cart') updateCartUI();
  if (viewName === 'admin') renderAdminProducts();
}

// --- Authentication ---
async function handleLogin(e) {
  e.preventDefault();
  const res = await fetch('/api/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      email: document.getElementById('login-email').value,
      password: document.getElementById('login-password').value
    })
  });
  const data = await res.json();
  if (!res.ok) return alert(data.error || 'Login failed');

  token = data.token;
  currentUser = data.user;
  localStorage.setItem('apex_token', token);
  localStorage.setItem('apex_user', JSON.stringify(currentUser));
  updateAuthUI();
  switchView(currentUser.role === 'admin' ? 'admin' : 'catalog');
}

async function handleRegister(e) {
  e.preventDefault();
  const res = await fetch('/api/auth/register', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      name: document.getElementById('reg-name').value,
      email: document.getElementById('reg-email').value,
      password: document.getElementById('reg-password').value
    })
  });
  const data = await res.json();
  if (!res.ok) return alert(data.error || 'Registration failed');

  token = data.token;
  currentUser = data.user;
  localStorage.setItem('apex_token', token);
  localStorage.setItem('apex_user', JSON.stringify(currentUser));
  updateAuthUI();
  switchView('catalog');
}

function logout() {
  token = null;
  currentUser = null;
  localStorage.removeItem('apex_token');
  localStorage.removeItem('apex_user');
  updateAuthUI();
  switchView('catalog');
}

// --- Product Catalog ---
async function loadProducts() {
  const res = await fetch('/api/products');
  products = await res.json();
  const grid = document.getElementById('product-grid');
  grid.innerHTML = products.map(p => `
    <div class="card">
      <img src="${p.image_url}" alt="${p.name}" />
      <div class="card-body">
        <div class="card-title">${p.name}</div>
        <div class="card-desc">${p.description}</div>
        <div class="price-rating">
          <span class="price">$${Number(p.price).toFixed(2)}</span>
          <span class="rating" onclick="openReviewModal(${p.id}, '${p.name.replace(/'/g, "\\'")}')">
            ★ ${Number(p.avg_rating).toFixed(1)} (${p.review_count})
          </span>
        </div>
        <div class="card-actions">
          <button class="btn-primary" onclick="addToCart(${p.id})">Add to Cart</button>
          <button class="btn-secondary" onclick="openReviewModal(${p.id}, '${p.name.replace(/'/g, "\\'")}')">Reviews</button>
        </div>
      </div>
    </div>
  `).join('');

  if (document.getElementById('view-admin').classList.contains('active')) {
    renderAdminProducts();
  }
}

// --- Admin Product CRUD ---
function renderAdminProducts() {
  const list = document.getElementById('admin-products-list');
  list.innerHTML = products.map(p => `
    <div class="admin-list-item">
      <div>
        <strong>${p.name}</strong><br />
        <small>$${Number(p.price).toFixed(2)} | Stock: ${p.stock} | ${p.category}</small>
      </div>
      <div class="admin-item-actions">
        <button class="btn-secondary btn-small" onclick="editProduct(${p.id})">Edit</button>
        <button class="btn-danger" onclick="deleteProduct(${p.id})">Delete</button>
      </div>
    </div>
  `).join('');
}

function editProduct(id) {
  const p = products.find(item => item.id === id);
  if (!p) return;
  document.getElementById('admin-form-title').textContent = `Edit Product #${p.id}`;
  document.getElementById('admin-prod-id').value = p.id;
  document.getElementById('admin-prod-name').value = p.name;
  document.getElementById('admin-prod-cat').value = p.category || '';
  document.getElementById('admin-prod-price').value = p.price;
  document.getElementById('admin-prod-stock').value = p.stock;
  document.getElementById('admin-prod-img').value = p.image_url || '';
  document.getElementById('admin-prod-desc').value = p.description || '';
}

function resetAdminForm() {
  document.getElementById('admin-form-title').textContent = 'Add New Product';
  document.getElementById('admin-product-form').reset();
  document.getElementById('admin-prod-id').value = '';
}

async function saveProduct(e) {
  e.preventDefault();
  const id = document.getElementById('admin-prod-id').value;
  const payload = {
    name: document.getElementById('admin-prod-name').value,
    category: document.getElementById('admin-prod-cat').value,
    price: Number(document.getElementById('admin-prod-price').value),
    stock: Number(document.getElementById('admin-prod-stock').value),
    image_url: document.getElementById('admin-prod-img').value,
    description: document.getElementById('admin-prod-desc').value
  };

  const url = id ? `/api/products/${id}` : '/api/products';
  const method = id ? 'PUT' : 'POST';

  const res = await fetch(url, { method, headers: authHeaders(), body: JSON.stringify(payload) });
  if (!res.ok) return alert('Failed to save product.');
  resetAdminForm();
  await loadProducts();
}

async function deleteProduct(id) {
  if (!confirm('Delete this product?')) return;
  const res = await fetch(`/api/products/${id}`, { method: 'DELETE', headers: authHeaders() });
  if (!res.ok) return alert('Failed to delete product.');
  await loadProducts();
}

// --- Cart & Checkout ---
function addToCart(productId) {
  const product = products.find(p => p.id === productId);
  const existing = cart.find(item => item.id === productId);
  if (existing) existing.quantity += 1;
  else cart.push({ ...product, quantity: 1 });
  saveCart();
}

function removeFromCart(productId) {
  cart = cart.filter(item => item.id !== productId);
  saveCart();
}

function saveCart() {
  localStorage.setItem('apex_cart', JSON.stringify(cart));
  updateCartUI();
}

function updateCartUI() {
  document.getElementById('cart-count').textContent = cart.reduce((sum, i) => sum + i.quantity, 0);
  const container = document.getElementById('cart-items');
  if (cart.length === 0) {
    container.innerHTML = '<p>Your cart is empty.</p>';
    document.getElementById('cart-total').textContent = '$0.00';
    return;
  }
  let total = 0;
  container.innerHTML = cart.map(item => {
    const subtotal = item.price * item.quantity;
    total += subtotal;
    return `
      <div class="cart-item">
        <div>
          <strong>${item.name}</strong><br />
          <small>$${Number(item.price).toFixed(2)} x ${item.quantity} = $${subtotal.toFixed(2)}</small>
        </div>
        <button class="btn-secondary btn-small" onclick="removeFromCart(${item.id})">Remove</button>
      </div>
    `;
  }).join('');
  document.getElementById('cart-total').textContent = `$${total.toFixed(2)}`;
}

async function placeOrder(e) {
  e.preventDefault();
  if (!token) {
    alert('Please log in or register to complete your purchase.');
    return switchView('auth');
  }
  if (cart.length === 0) return alert('Your cart is empty!');

  const payload = {
    customer_name: document.getElementById('cust-name').value,
    customer_email: document.getElementById('cust-email').value,
    shipping_address: document.getElementById('cust-address').value,
    items: cart
  };

  const res = await fetch('/api/orders', {
    method: 'POST',
    headers: authHeaders(),
    body: JSON.stringify(payload)
  });

  if (res.ok) {
    const data = await res.json();
    alert(`Order #${data.orderId} placed successfully!`);
    cart = [];
    saveCart();
    document.getElementById('checkout-form').reset();
    switchView('orders');
  } else {
    alert('Failed to place order.');
  }
}

// --- Orders ---
async function loadOrders() {
  const res = await fetch('/api/orders', { headers: authHeaders() });
  const orders = await res.json();
  const container = document.getElementById('orders-list');

  if (!Array.isArray(orders) || orders.length === 0) {
    container.innerHTML = '<p>No orders found yet.</p>';
    return;
  }

  container.innerHTML = orders.map(order => `
    <div class="order-card">
      <div class="order-header">
        <strong>Order #${order.id} — ${order.customer_name}</strong>
        <span>$${Number(order.total_amount).toFixed(2)} (${order.status})</span>
      </div>
      <p><small>Shipping to: ${order.shipping_address} | Date: ${new Date(order.created_at).toLocaleString()}</small></p>
      <ul class="order-items-list" style="margin-top: 0.6rem;">
        ${order.items.map(i => `<li>• ${i.product_name} (x${i.quantity}) — $${Number(i.price_at_purchase).toFixed(2)}</li>`).join('')}
      </ul>
    </div>
  `).join('');
}

// --- Reviews Modal ---
async function openReviewModal(productId, productName) {
  document.getElementById('review-product-id').value = productId;
  document.getElementById('modal-product-title').textContent = `Reviews: ${productName}`;
  document.getElementById('review-modal').classList.add('open');

  const res = await fetch(`/api/products/${productId}/reviews`);
  const reviews = await res.json();
  const list = document.getElementById('reviews-list');

  if (reviews.length === 0) {
    list.innerHTML = '<p><small>No reviews yet. Be the first!</small></p>';
  } else {
    list.innerHTML = reviews.map(r => `
      <div class="review-item">
        <strong>${r.reviewer_name}</strong> — <span style="color:#d97706;">${'★'.repeat(r.rating)}</span>
        <p>${r.comment}</p>
      </div>
    `).join('');
  }
}

function closeReviewModal() {
  document.getElementById('review-modal').classList.remove('open');
}

async function submitReview(e) {
  e.preventDefault();
  const productId = document.getElementById('review-product-id').value;
  const payload = {
    reviewer_name: document.getElementById('reviewer-name').value,
    rating: Number(document.getElementById('review-rating').value),
    comment: document.getElementById('review-comment').value
  };

  const res = await fetch(`/api/products/${productId}/reviews`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload)
  });

  if (res.ok) {
    document.getElementById('review-form').reset();
    loadProducts();
    openReviewModal(productId, document.getElementById('modal-product-title').textContent.replace('Reviews: ', ''));
  }
}