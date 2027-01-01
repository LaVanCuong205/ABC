"""Chạy toàn bộ dự án Nexus Copyright bằng một file.

Dùng làm Startup Item trong Visual Studio (Open Folder): chọn start.py rồi bấm nút chạy.
File này chỉ gọi `node scripts/dev.mjs` - script đó bật blockchain cục bộ, triển khai
hợp đồng, nạp dữ liệu demo và mở giao diện tại http://localhost:5173.
"""
import os
import shutil
import subprocess
import sys

ROOT = os.path.dirname(os.path.abspath(__file__))


def main() -> int:
    node = shutil.which("node")
    if not node:
        print("Không tìm thấy Node.js. Hãy cài Node.js 22+ từ https://nodejs.org rồi chạy lại.")
        return 1

    process = subprocess.Popen([node, os.path.join(ROOT, "scripts", "dev.mjs"), *sys.argv[1:]], cwd=ROOT)
    try:
        return process.wait()
    except KeyboardInterrupt:
        return 0
    finally:
        # Đóng cửa sổ / dừng debug: diệt cả cây tiến trình để không còn node, vite chiếm cổng
        if process.poll() is None:
            if os.name == "nt":
                subprocess.run(["taskkill", "/pid", str(process.pid), "/T", "/F"], capture_output=True)
            else:
                process.terminate()


if __name__ == "__main__":
    code = main()
    if code:
        try:
            input("Có lỗi xảy ra. Nhấn Enter để đóng...")
        except EOFError:
            pass
    sys.exit(code)
