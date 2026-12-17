#!/usr/bin/env python3
"""Приход → продажа → долг на 15:00 → уведомление → расчёт грузчика.

Долг на 15:00 (Asia/Tashkent) остаётся открытым, пока это время не наступило.
Уведомление проверяется вторым долгом со сроком «только что»: воркер забирает
его на ближайшем тике и пишет PUSH NOTIFICATION в лог контейнера API.
"""

import json
import os
import subprocess
import sys
import time
import urllib.error
import urllib.request
from datetime import datetime, timedelta, timezone

API = os.environ.get("API", "http://localhost:8090").rstrip("/")
CONTAINER = os.environ.get("API_CONTAINER", "boss-api")
TZ = timezone(timedelta(hours=5))


def db_row(debt_id):
    sql = f"SELECT COALESCE(reminded_at IS NOT NULL, false), status FROM debts WHERE id = {int(debt_id)}"
    raw = subprocess.check_output(
        ["docker", "exec", os.environ.get("DB_CONTAINER", "boss-db"), "psql", "-U", "postgres", "-d", "warehouse", "-tAc", sql],
        text=True,
    ).strip()
    reminded, status = raw.split("|")
    return {"reminded": reminded, "status": status}


def fail(msg):
    print(f"FAIL  {msg}")
    sys.exit(1)


def ok(msg):
    print(f"OK    {msg}")


def call(method, path, body=None, token=None, reason=None):
    data = None if body is None else json.dumps(body).encode()
    req = urllib.request.Request(API + path, data=data, method=method)
    req.add_header("Content-Type", "application/json")
    if token:
        req.add_header("Authorization", "Bearer " + token)
    if reason:
        req.add_header("X-Change-Reason", urllib.request.quote(reason))
    try:
        with urllib.request.urlopen(req, timeout=20) as resp:
            raw = resp.read().decode()
            return json.loads(raw) if raw else {}
    except urllib.error.HTTPError as err:
        detail = err.read().decode()
        fail(f"{method} {path} -> {err.code} {detail}")


def data_of(payload):
    if isinstance(payload, dict) and "data" in payload:
        return payload["data"]
    return payload


def main():
    health = call("GET", "/health")
    if health.get("status") != "ok":
        fail(f"health: {health}")
    ok(f"API {API} отвечает")

    password = os.environ.get("LOGIN_PASSWORD", "")
    if not password:
        fail("задайте LOGIN_PASSWORD: LOGIN_PASSWORD='…' python3 scripts/scenario.py")
    login = data_of(call("POST", "/api/v1/auth/login", {"username": "boss", "password": password}))
    token = login.get("token")
    if not token:
        fail(f"нет токена: {login}")
    ok(f"вход boss, пользователь {login.get('user', {}).get('full_name')}")

    stamp = datetime.now(TZ).strftime("%H%M%S")
    supplier = data_of(call("POST", "/api/v1/counterparties", {
        "name": f"Снаб {stamp}",
        "phone": "+998900000001",
        "is_supplier": True,
        "is_buyer": False,
    }, token))
    buyer = data_of(call("POST", "/api/v1/counterparties", {
        "name": f"ИП Сценарий {stamp}",
        "phone": "+998900000002",
        "is_supplier": False,
        "is_buyer": True,
    }, token))
    product = data_of(call("POST", "/api/v1/products", {
        "sku": f"SC-{stamp}",
        "name": f"Арматура сценарий {stamp}",
        "base_unit_id": 1,
        "conversion_factor": 50,
        "min_stock_ton": 0.5,
    }, token))
    today = datetime.now(TZ).date().isoformat()

    receipt = data_of(call("POST", "/api/v1/receipts", {
        "doc_number": f"SC-PN-{stamp}",
        "doc_date": today,
        "supplier_id": supplier["id"],
        "product_id": product["id"],
        "qty_ton": 4,
        "unit_price_ton": 1000,
    }, token))
    if abs(receipt["qty_pcs"] - 200) > 0.001 or abs(receipt["total_amount"] - 4000) > 0.001:
        fail(f"приход: ждали 200 шт и 4000, получили {receipt['qty_pcs']} шт и {receipt['total_amount']}")
    ok(f"приход {receipt['doc_number']}: 4.000 т = {receipt['qty_pcs']:.0f} шт, сумма {receipt['total_amount']:.0f}")

    due_local = datetime.now(TZ).replace(hour=15, minute=0, second=0, microsecond=0)
    sale = data_of(call("POST", "/api/v1/sales", {
        "doc_number": f"SC-RN-{stamp}",
        "doc_date": today,
        "buyer_id": buyer["id"],
        "product_id": product["id"],
        "qty_ton": 1,
        "unit_price_ton": 1800,
        "create_debt": True,
        "debt_due_at": due_local.astimezone(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "notes": "долг к 15:00",
    }, token))
    if abs(sale["qty_pcs"] - 50) > 0.001 or abs(sale["total_amount"] - 1800) > 0.001 or not sale.get("debt_id"):
        fail(f"продажа: {sale}")
    debt = call("GET", f"/api/v1/debts/{sale['debt_id']}", token=token)
    due_at = datetime.fromisoformat(debt["due_at"].replace("Z", "+00:00")).astimezone(TZ)
    if due_at.hour != 15 or due_at.minute != 0:
        fail(f"срок долга не 15:00: {debt['due_at']}")
    if abs(debt["amount_ton"] - 1) > 0.001 or abs(debt["amount_money"] - 1800) > 0.001:
        fail(f"сумма долга: {debt}")
    ok(f"продажа {sale['doc_number']}: 1.000 т = 50 шт, долг #{debt['id']} на {due_at.strftime('%d.%m.%Y %H:%M')} (+05), статус {debt['status']}")

    stock = call("GET", f"/api/v1/stock/{product['id']}", token=token)
    row = stock[0] if isinstance(stock, list) else stock
    if abs(row["stock_ton"] - 3) > 0.001 or abs(row["stock_pcs"] - 150) > 0.001:
        fail(f"остаток: {row}")
    ok(f"остаток после продажи: {row['stock_ton']:.3f} т / {row['stock_pcs']:.0f} шт")

    if debt.get("reminded_at"):
        fail("долг на 15:00 уже помечен как уведомлённый")
    ok("до 15:00 воркер этот долг не забирает")

    device_token = f"scenario-{stamp}-phone"
    call("POST", "/api/v1/devices", {"token": device_token, "platform": "android", "phone": buyer["phone"]}, token)
    ok(f"телефон зарегистрирован: {device_token}")

    notify_due = datetime.now(timezone.utc) - timedelta(seconds=5)
    notify_sale = data_of(call("POST", "/api/v1/sales", {
        "doc_number": f"SC-PUSH-{stamp}",
        "doc_date": today,
        "buyer_id": buyer["id"],
        "product_id": product["id"],
        "qty_ton": 0.2,
        "unit_price_ton": 1800,
        "create_debt": True,
        "debt_due_at": notify_due.strftime("%Y-%m-%dT%H:%M:%SZ"),
        "notes": "проверка push: срок уже наступил",
    }, token))
    notify_id = notify_sale["debt_id"]
    ok(f"долг #{notify_id} со сроком в прошлом создан, ждём тик воркера")

    deadline = time.time() + 80
    logged = ""
    while time.time() < deadline:
        logged = subprocess.check_output(["docker", "logs", "--since", "3m", CONTAINER], stderr=subprocess.STDOUT, text=True)
        sent = (
            "Debt notification sent" in logged
            and "Срок возврата долга наступил" in logged
            and (f'"debt_id":{notify_id}' in logged or f'"debt_id": {notify_id}' in logged or f'"debt_id":"{notify_id}"' in logged)
        )
        if sent:
            break
        time.sleep(2)
    else:
        fail(f"в логе {CONTAINER} нет push по долгу #{notify_id}")
    notified = db_row(notify_id)
    if notified["reminded"] != "t":
        fail(f"reminded_at пустой у долга #{notify_id}: {notified}")
    ok(f"push отправлен на {device_token}: «Срок возврата долга наступил», долг #{notify_id}, статус {notified['status']}")

    still = db_row(debt["id"])
    if still["reminded"] == "t":
        fail("долг на 15:00 уведомлён раньше срока")
    ok(f"долг #{debt['id']} по-прежнему ждёт 15:00, статус {still['status']}")

    loader = data_of(call("POST", "/api/v1/loaders", {
        "full_name": f"Грузчик {stamp}",
        "phone": "+998900000003",
        "is_active": True,
    }, token))
    work = data_of(call("POST", f"/api/v1/loaders/{loader['id']}/work", {
        "loader_id": loader["id"],
        "work_date": today,
        "shift_start": "09:00",
        "shift_end": "13:00",
        "product_id": product["id"],
        "tons_moved": 2,
        "work_type": "loading",
        "rate_per_ton": 80,
        "rate_per_hour": 25,
    }, token))
    # 2 т × 80 + 4 ч × 25 = 260; штуки = 2 × 50
    if abs(work["hours_worked"] - 4) > 0.001 or abs(work["earnings"] - 260) > 0.001 or abs(work["pcs_moved"] - 100) > 0.001:
        fail(f"смена: {work}")
    earnings = call("GET", f"/api/v1/loaders/{loader['id']}/earnings", token=token)
    if abs(earnings["earnings"] - 260) > 0.001:
        fail(f"сумма заработка: {earnings}")
    ok(f"{loader['full_name']}: 2.000 т = {work['pcs_moved']:.0f} шт, {work['hours_worked']:.0f} ч, заработок {work['earnings']:.0f}")
    print("Сценарий пройден.")


if __name__ == "__main__":
    main()
