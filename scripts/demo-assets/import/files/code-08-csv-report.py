"""Tổng hợp doanh thu từ file CSV có các cột: ngay (YYYY-MM-DD), san_pham, so_luong, don_gia."""
import csv
import sys
from collections import defaultdict


def load(path):
    with open(path, newline="", encoding="utf-8-sig") as handle:
        for row in csv.DictReader(handle):
            yield row["ngay"][:7], row["san_pham"], int(row["so_luong"]) * float(row["don_gia"])


def summarize(rows):
    by_month = defaultdict(float)
    by_product = defaultdict(float)
    for month, product, revenue in rows:
        by_month[month] += revenue
        by_product[product] += revenue
    return dict(sorted(by_month.items())), dict(sorted(by_product.items(), key=lambda item: -item[1]))


def print_table(title, data):
    print(f"\n{title}")
    print("-" * 36)
    for key, value in data.items():
        print(f"{key:<20}{value:>16,.0f}")
    print(f"{'Tổng':<20}{sum(data.values()):>16,.0f}")


if __name__ == "__main__":
    if len(sys.argv) != 2:
        sys.exit("Cách dùng: python csv-report.py <file.csv>")
    months, products = summarize(load(sys.argv[1]))
    print_table("Doanh thu theo tháng", months)
    print_table("Doanh thu theo sản phẩm", products)
