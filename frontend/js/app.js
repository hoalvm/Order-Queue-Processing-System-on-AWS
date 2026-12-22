const API_BASE_URL = "https://5hbz5hl06d.execute-api.us-east-1.amazonaws.com/prod";
let pollTimer = null;

const esc = (v) => String(v ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));

function formatDateTime(value) {
  if (!value) return value;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleString("vi-VN");
}

function stepsHtml(status) {
  const order = ["PENDING", "PROCESSING", "COMPLETED"];
  const idx = order.indexOf(status);
  const labels = ["Đã tiếp nhận", "Đang xử lý", "Hoàn thành"];
  return `<div class="steps">${labels.map((label, i) => {
    const cls = status === "FAILED" ? "" : (i < idx ? "done" : (i === idx ? "active" : ""));
    const mark = i < idx || status === "COMPLETED" && i === 2 ? "✓" : String(i + 1);
    return `${i ? '<div class="bar"></div>' : ''}<div class="step ${cls}"><div class="dot">${mark}</div>${label}</div>`;
  }).join("")}</div>`;
}

function orderHtml(data, title) {
  const status = data.status || "PENDING";
  let html = `<div><strong>${esc(title)}</strong></div>`;
  html += `<p>Mã đơn: <span class="order-id">${esc(data.orderId)}</span></p>`;
  html += `<span class="badge ${esc(status)}">${esc(status)}</span>`;
  html += stepsHtml(status);
  const rows = [];
  if (data.customerName) rows.push(["Khách hàng", data.customerName]);
  if (data.productName) rows.push(["Sản phẩm", data.productName]);
  if (data.quantity !== undefined && data.quantity !== null) rows.push(["Số lượng", data.quantity]);
  if (data.createdAt) rows.push(["Thời gian tạo", formatDateTime(data.createdAt)]);
  if (data.updatedAt) rows.push(["Cập nhật cuối", formatDateTime(data.updatedAt)]);
  if (rows.length) {
    html += `<dl class="meta">${rows.map(([k,v]) => `<dt>${esc(k)}</dt><dd>${esc(v)}</dd>`).join("")}</dl>`;
  }
  if (data.invoiceUrl) {
    html += `<button type="button" class="invoice" onclick="showInvoice('${esc(data.orderId)}')">Mở hóa đơn</button>`;
  } else if (status !== "FAILED") {
    html += `<p class="note">Hóa đơn sẽ xuất hiện tại đây khi đơn chuyển sang COMPLETED.</p>`;
  }
  return html;
}

async function fetchOrder(orderId) {
  const res = await fetch(`${API_BASE_URL}/orders/${encodeURIComponent(orderId)}`);
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.message || `Không tra cứu được đơn (HTTP ${res.status})`);
  return data;
}

async function lookup(orderId, target) {
  const data = await fetchOrder(orderId);
  target.innerHTML = orderHtml(data, "Kết quả tra cứu");
  const createResult = document.getElementById("createResult");
  if (createResult && createResult.textContent.includes(orderId)) {
    createResult.innerHTML = orderHtml(data, "Đặt hàng thành công");
  }
  return data;
}

function startPolling(orderId) {
  clearInterval(pollTimer);
  const target = document.getElementById("lookupResult");
  let tries = 0;
  pollTimer = setInterval(async () => {
    tries += 1;
    try {
      const data = await lookup(orderId, target);
      if (data.status === "COMPLETED" || data.status === "FAILED" || tries >= 30) {
        clearInterval(pollTimer);
      }
    } catch (e) {
      if (tries >= 30) clearInterval(pollTimer);
    }
  }, 2000);
}


const CATALOG = {
  "Áo thun": {label: "Kích cỡ", options: ["Size S", "Size M", "Size L", "Size XL"]},
  "Áo sơ mi": {label: "Kích cỡ", options: ["Size S", "Size M", "Size L", "Size XL"]},
  "Quần jean": {label: "Kích cỡ", options: ["Size 28", "Size 29", "Size 30", "Size 31", "Size 32"]},
  "Váy": {label: "Kích cỡ", options: ["Size S", "Size M", "Size L"]},
  "Giày thể thao": {label: "Kích cỡ", options: ["Size 38", "Size 39", "Size 40", "Size 41", "Size 42", "Size 43"]},
  "Son môi": {label: "Màu", options: ["Đỏ", "Hồng", "Cam đất", "Nude"]},
  "Kem dưỡng da": {label: "Dung tích", options: ["50 ml", "100 ml"]},
  "Sữa rửa mặt": {label: "Dung tích", options: ["100 ml", "150 ml"]},
  "Nước hoa": {label: "Dung tích", options: ["30 ml", "50 ml", "100 ml"]},
  "Tai nghe": {label: "Loại", options: ["Có dây", "Không dây"]},
  "Chuột không dây": {label: "Màu", options: ["Đen", "Trắng", "Xám"]},
  "Bàn phím": {label: "Loại", options: ["Có dây", "Không dây"]},
  "Sạc dự phòng": {label: "Dung lượng", options: ["10000 mAh", "20000 mAh"]},
  "Bình giữ nhiệt": {label: "Dung tích", options: ["500 ml", "750 ml", "1000 ml"]},
  "Đèn bàn": {label: "Màu", options: ["Trắng", "Đen"]},
  "Máy xay sinh tố": {label: "Dung tích", options: ["1 lít", "1.5 lít"]}
};

document.getElementById("productName").addEventListener("change", (event) => {
  const variantSelect = document.getElementById("variant");
  const variantLabel = document.getElementById("variantLabel");
  const item = CATALOG[event.target.value];
  variantSelect.innerHTML = "";
  if (!item) {
    variantLabel.textContent = "Phân loại *";
    variantSelect.disabled = true;
    variantSelect.innerHTML = '<option value="">-- Chọn sản phẩm trước --</option>';
    return;
  }
  variantLabel.textContent = item.label + " *";
  variantSelect.disabled = false;
  variantSelect.innerHTML = `<option value="">-- Chọn ${item.label.toLowerCase()} --</option>` +
    item.options.map(option => `<option value="${option}">${option}</option>`).join("");
});

document.getElementById("orderForm").addEventListener("submit", async (event) => {
  event.preventDefault();
  const btn = document.getElementById("orderBtn");
  const out = document.getElementById("createResult");
  const payload = {
    customerName: document.getElementById("customerName").value.trim(),
    phone: document.getElementById("phone").value.trim(),
    productName: document.getElementById("variant").value ? `${document.getElementById("productName").value} - ${document.getElementById("variant").value}` : document.getElementById("productName").value,
    quantity: Number(document.getElementById("quantity").value),
    address: document.getElementById("address").value.trim()
  };
  if (!payload.customerName || !payload.phone || !document.getElementById("productName").value || !document.getElementById("variant").value || !payload.address || !Number.isInteger(payload.quantity) || payload.quantity <= 0) {
    out.innerHTML = `<span class="error">Vui lòng nhập đầy đủ tất cả thông tin, số lượng là số nguyên lớn hơn 0.</span>`;
    return;
  }
  btn.disabled = true;
  btn.textContent = "Đang gửi đơn...";
  out.innerHTML = "Đang gửi đơn tới hệ thống...";
  try {
    const res = await fetch(`${API_BASE_URL}/orders`, {
      method: "POST",
      headers: {"Content-Type": "application/json"},
      body: JSON.stringify(payload)
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || data.message || `Gửi đơn thất bại (HTTP ${res.status})`);
    out.innerHTML = orderHtml(data, "Đặt hàng thành công");
    document.getElementById("orderId").value = data.orderId;
    document.getElementById("lookupResult").innerHTML = "Đang tự động cập nhật trạng thái đơn...";
    startPolling(data.orderId);
  } catch (e) {
    out.innerHTML = `<span class="error">Không gửi được đơn: ${esc(e.message)}</span>`;
  } finally {
    btn.disabled = false;
    btn.textContent = "Gửi đơn hàng";
  }
});

document.getElementById("lookupForm").addEventListener("submit", async (event) => {
  event.preventDefault();
  const btn = document.getElementById("lookupBtn");
  const out = document.getElementById("lookupResult");
  const orderId = document.getElementById("orderId").value.trim();
  if (!orderId) return;
  clearInterval(pollTimer);
  btn.disabled = true;
  btn.textContent = "Đang tra cứu...";
  out.innerHTML = "Đang tra cứu...";
  try {
    await lookup(orderId, out);
  } catch (e) {
    out.innerHTML = `<span class="error">${esc(e.message)}</span>`;
  } finally {
    btn.disabled = false;
    btn.textContent = "Tra cứu";
  }
});


const invoiceCache = {};

async function showInvoice(orderId) {
  const modal = document.getElementById("invoiceModal");
  const body = document.getElementById("invoiceBody");
  document.getElementById("invoiceCode").textContent = "Mã đơn: " + orderId;
  body.innerHTML = "<p>Đang tải hóa đơn...</p>";
  modal.hidden = false;
  try {
    let invoice = invoiceCache[orderId];
    if (!invoice) {
      const orderResponse = await fetch(`${API_BASE_URL}/orders/${encodeURIComponent(orderId)}`);
      const order = await orderResponse.json();
      invoice = {orderId: order.orderId, status: order.status, orderData: order};
      if (order.invoiceUrl) {
        try {
          const invoiceResponse = await fetch(order.invoiceUrl);
          if (invoiceResponse.ok) invoice = await invoiceResponse.json();
        } catch (error) { /* Dùng dữ liệu đơn hàng nếu không đọc được file hóa đơn. */ }
      }
      invoiceCache[orderId] = invoice;
    }
    const data = invoice.orderData || {};
    const rows = [
      ["Khách hàng", data.customerName],
      ["Số điện thoại", data.phone],
      ["Địa chỉ giao hàng", data.address],
      ["Sản phẩm", data.productName],
      ["Số lượng", data.quantity],
      ["Trạng thái", invoice.status],
      ["Thời gian tạo đơn", formatDateTime(data.createdAt)],
      ["Thời gian xuất hóa đơn", formatDateTime(invoice.generatedAt)]
    ].filter(([, value]) => value !== undefined && value !== null && value !== "");
    body.innerHTML = rows.map(([label, value]) =>
      `<div class="invoice-row"><span>${esc(label)}</span><strong class="${label === "Trạng thái" ? "invoice-status" : ""}">${esc(value)}</strong></div>`
    ).join("");
  } catch (error) {
    body.innerHTML = "<p>Không tải được hóa đơn. Vui lòng thử lại sau.</p>";
  }
}

function closeInvoice() {
  document.getElementById("invoiceModal").hidden = true;
}

document.getElementById("closeInvoice").addEventListener("click", closeInvoice);
document.getElementById("doneInvoice").addEventListener("click", closeInvoice);
document.getElementById("printInvoice").addEventListener("click", () => window.print());
document.getElementById("invoiceModal").addEventListener("click", (event) => {
  if (event.target.id === "invoiceModal") closeInvoice();
});
