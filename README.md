# Hệ thống xử lý hàng đợi đơn hàng bất đồng bộ trên AWS

Đồ án môn Điện toán đám mây (Cloud Computing) — xây dựng hệ thống tiếp nhận và
xử lý đơn hàng theo kiến trúc bất đồng bộ (asynchronous) trên Amazon Web Services,
khu vực **us-east-1 (N. Virginia)**.

## Giới thiệu

Khi nhiều khách hàng đặt hàng cùng lúc, việc xử lý tuần tự từng đơn ngay trong
request sẽ làm hệ thống chậm và dễ quá tải. Hệ thống này tách luồng **tiếp nhận**
khỏi luồng **xử lý nền**: đơn hàng được tiếp nhận ngay, đưa vào hàng đợi và xử lý
dần phía sau. Nhờ đó giao diện phản hồi nhanh, đơn không bị mất khi tải tăng đột
biến và trạng thái đơn luôn tra cứu được.

Luồng trạng thái của một đơn:

```text
PENDING (Đã tiếp nhận) → PROCESSING (Đang xử lý) → COMPLETED (Hoàn thành)
```

Nếu xử lý thất bại nhiều lần, đơn được chuyển vào Dead-Letter Queue (DLQ) và hệ
thống gửi cảnh báo qua email.

## Kiến trúc hệ thống

```text
Khách hàng
    │
    ▼
Amazon S3 (Static Website) ── giao diện đặt hàng / tra cứu
    │
    ▼
Amazon API Gateway (REST API)
    ├── POST /orders        → Lambda order-intake
    └── GET  /orders/{id}   → Lambda order-lookup
                                  │
Lambda order-intake ──► DynamoDB (bảng Orders, trạng thái PENDING)
    │
    └──► Amazon SQS (orders-queue)
              │
              ▼
         Lambda order-worker ──► S3 (hóa đơn JSON) ──► DynamoDB (COMPLETED)
              │  (lỗi, thử lại tối đa 5 lần)
              ▼
         Amazon SQS DLQ (orders-dlq) ──► Lambda order-dlq-handler
              │
              └──► CloudWatch Alarm ──► Amazon SNS ──► Email cảnh báo
```

## Thành phần AWS đã triển khai

| Dịch vụ | Tài nguyên | Vai trò |
|---|---|---|
| Amazon S3 | `order-queue-frontend-nguyenthihoa-us-east-1` | Host giao diện web tĩnh |
| Amazon API Gateway | `order-queue-api` (stage `prod`) | Cổng REST API, bật CORS |
| AWS Lambda | `order-intake` | Tiếp nhận đơn, ghi DynamoDB, đẩy vào SQS |
| AWS Lambda | `order-lookup` | Tra cứu trạng thái và hóa đơn theo mã đơn |
| AWS Lambda | `order-worker` | Xử lý nền, xuất hóa đơn, cập nhật COMPLETED |
| AWS Lambda | `order-dlq-handler` | Xử lý đơn lỗi trong DLQ |
| Amazon SQS | `orders-queue` | Hàng đợi chính (visibility timeout 30 giây) |
| Amazon SQS | `orders-dlq` | Hàng đợi đơn lỗi (redrive sau 5 lần nhận) |
| Amazon DynamoDB | `Orders` | Lưu trạng thái đơn, khóa phân vùng `orderId` |
| Amazon S3 | `hoa-don-406382424639-us-east-1` | Lưu hóa đơn JSON tại `invoices/<orderId>.json` |
| Amazon CloudWatch | `orders-dlq-has-messages` | Cảnh báo khi DLQ có message |
| Amazon SNS | `orders-alerts` | Gửi email cảnh báo |

Worker được giới hạn **batch size 2** và **maximum concurrency 2** để điều tiết
tải xử lý nền, tránh quá tải các dịch vụ phía sau.

## Tính năng giao diện

- Đặt hàng với danh sách sản phẩm theo nhóm: Thời trang, Mỹ phẩm, Điện tử, Gia dụng.
- Chọn phân loại tương ứng với sản phẩm (kích cỡ, màu, dung tích, dung lượng...),
  ví dụ "Áo thun - Size M", "Son môi - Hồng".
- Tất cả trường thông tin đều bắt buộc: họ tên, số điện thoại, sản phẩm,
  phân loại, số lượng, địa chỉ giao hàng.
- Sau khi gửi, giao diện hiển thị mã đơn và tự động cập nhật trạng thái mỗi 2 giây
  theo 3 bước: Đã tiếp nhận → Đang xử lý → Hoàn thành.
- Tra cứu đơn hàng theo mã đơn (orderId).
- Mở hóa đơn điện tử dạng bill ngay trên giao diện, có chức năng in hóa đơn.

Truy cập bản đã triển khai:
http://order-queue-frontend-nguyenthihoa-us-east-1.s3-website-us-east-1.amazonaws.com

## Chạy giao diện ở máy local

```bash
git clone https://github.com/hoalvm/Order-Queue-Processing-System-on-AWS.git
cd Order-Queue-Processing-System-on-AWS/frontend
python -m http.server 8000
```

Sau đó mở trình duyệt tại http://localhost:8000. Giao diện chạy local vẫn gọi
API trên AWS nên đặt hàng, tra cứu và mở hóa đơn hoạt động như bản đã triển khai.
Giữ Terminal đang chạy server, bấm Ctrl+C khi muốn dừng.

## Cấu trúc thư mục

```text
.
├── frontend/
│   ├── index.html          # Cấu trúc trang đặt hàng / tra cứu
│   ├── css/
│   │   └── style.css       # Định dạng giao diện
│   └── js/
│       └── app.js          # Logic gọi API, danh mục sản phẩm, hóa đơn
└── backend/
    └── order-lookup/
        └── lambda_function.py   # Lambda tra cứu đơn hàng
```

## API

Base URL: `https://5hbz5hl06d.execute-api.us-east-1.amazonaws.com/prod`

### Đặt hàng

```http
POST /orders
Content-Type: application/json

{
  "customerName": "Nguyen Van Test",
  "phone": "0900000000",
  "productName": "Áo thun - Size M",
  "quantity": 1,
  "address": "Dia chi test"
}
```

Phản hồi `202 Accepted`:

```json
{ "orderId": "ord-xxxxxxxxxxxx", "status": "PENDING" }
```

### Tra cứu đơn hàng

```http
GET /orders/{orderId}
```

Phản hồi gồm `orderId`, `status`, `customerName`, `phone`, `address`,
`productName`, `quantity`, `invoiceUrl`, `createdAt`, `updatedAt`.
Mã đơn không tồn tại trả về `404`.

## Kịch bản kiểm thử

1. Mở trang web, điền đầy đủ thông tin, chọn sản phẩm **Áo thun**, kích cỡ **Size M**,
   bấm **Gửi đơn hàng**.
2. Kiểm tra giao diện hiển thị "Đặt hàng thành công" kèm mã đơn.
3. Quan sát khung tra cứu tự cập nhật trạng thái
   **PENDING → PROCESSING → COMPLETED** trong vài giây.
4. Bấm **Mở hóa đơn**, kiểm tra bill hiển thị đúng thông tin đơn.
5. Tra cứu lại bằng mã đơn vừa tạo, kiểm tra kết quả COMPLETED.
6. Tra cứu mã `test-not-found`, kiểm tra hệ thống báo không tìm thấy đơn.

### Kết quả kiểm thử tải (22/12/2026)

| Kịch bản | Kết quả |
|---|---|
| 1 đơn qua giao diện web | Hoàn thành trong khoảng 3–4 giây |
| 10 đơn gửi đồng thời | Tiếp nhận đủ 10/10 trong 2,2 giây, hoàn thành toàn bộ sau 22 giây |
| 50 đơn gửi bằng script gọi API | Gửi trong 20,6 giây, hoàn thành toàn bộ sau 100 giây |

Kết quả cho thấy luồng tiếp nhận phản hồi nhanh nhờ hàng đợi đệm tải, còn thời
gian hoàn thành phụ thuộc giới hạn worker xử lý tối đa 2 đơn đồng thời.

## Hạn chế và hướng phát triển

- S3 Static Website chỉ hỗ trợ HTTP; có thể bổ sung CloudFront để có HTTPS.
- SQS Standard đảm bảo giao message ít nhất một lần (at-least-once), worker cần
  xử lý idempotent để tránh tạo hóa đơn trùng.
- Hóa đơn hiện lưu dạng JSON; có thể phát triển thêm bản PDF và gửi qua email.
- Có thể tăng maximum concurrency của worker khi cần xử lý lượng đơn lớn hơn.
