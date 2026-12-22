import json
import os
from decimal import Decimal

import boto3
from boto3.dynamodb.conditions import Key  # noqa: F401  (kept for future query use)

TABLE_NAME = os.environ.get("ORDERS_TABLE", "Orders")
table = boto3.resource("dynamodb").Table(TABLE_NAME)

CORS_HEADERS = {
    "Content-Type": "application/json",
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Headers": "Content-Type",
    "Access-Control-Allow-Methods": "GET,POST,OPTIONS",
}


def _default(obj):
    if isinstance(obj, Decimal):
        return int(obj) if obj == int(obj) else float(obj)
    raise TypeError


def response(status_code, body):
    return {
        "statusCode": status_code,
        "headers": CORS_HEADERS,
        "body": json.dumps(body, default=_default, ensure_ascii=False),
    }


def lambda_handler(event, context):
    """GET /orders/{id} -> order status + invoice link from DynamoDB."""
    path_params = event.get("pathParameters") or {}
    order_id = path_params.get("id") or path_params.get("orderId")

    if not order_id:
        return response(400, {"message": "Missing order id"})

    result = table.get_item(Key={"orderId": order_id})
    item = result.get("Item")

    if not item:
        return response(404, {"message": "Order not found", "orderId": order_id})

    return response(200, {
        "orderId": item.get("orderId"),
        "status": item.get("status"),  # PENDING | PROCESSING | COMPLETED
        "customerName": item.get("customerName"),
        "phone": item.get("phone"),
        "address": item.get("address"),
        "productName": item.get("productName"),
        "quantity": item.get("quantity"),
        "invoiceUrl": item.get("invoiceUrl"),
        "createdAt": item.get("createdAt"),
        "updatedAt": item.get("updatedAt"),
    })
