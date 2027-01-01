"""Sinh bộ dữ liệu NHẬP HÀNG LOẠT: 6 lĩnh vực x 10 tác phẩm = 60 file thật + danh sách import.

Kết quả nằm sẵn trong scripts/demo-assets/import nên KHÔNG cần chạy lại để dùng dự án:
    import/import-list.json   danh sách đầy đủ (giao diện đọc file này)
    import/import-list.csv    cùng nội dung ở dạng bảng
    import/files/...          60 file gốc

Chạy lại khi muốn đổi nội dung (cần pillow, numpy và ffmpeg như build.py):
    python scripts/demo-assets/build_import.py
"""
import colorsys
import csv
import json
import subprocess
import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw

sys.path.insert(0, str(Path(__file__).resolve().parent))
import build as B  # noqa: E402

ROOT = B.HERE / "import"
FILES = ROOT / "files"
TMP = B.HERE / ".tmp"
FILES.mkdir(parents=True, exist_ok=True)
TMP.mkdir(exist_ok=True)

ITEMS = []


def add(category, file, title, description, price, transfer="", royalty=10):
    ITEMS.append({
        "file": file, "title": title, "category": category, "description": description,
        "price": price, "transferPrice": transfer, "royalty": royalty,
    })


def write_text(name, text):
    (FILES / name).write_text(text.strip() + "\n", encoding="utf-8", newline="\n")


# =============================================================================
# 1. SÁCH & VĂN BẢN
# =============================================================================
BOOKS = [
    ("sach-01-nhap-mon-python-phan-tich-du-lieu.md", "Nhập môn Python cho phân tích dữ liệu", "0.03", "1.2", 10,
     "Tài liệu 4 phần cho người mới: cài môi trường, đọc dữ liệu bằng pandas, làm sạch và trực quan hóa.",
     [("Chuẩn bị môi trường", "Cài Python 3.12 trở lên và tạo môi trường ảo riêng cho từng dự án bằng `python -m venv .venv`. Môi trường ảo giúp phiên bản thư viện của dự án này không làm hỏng dự án khác."),
      ("Đọc dữ liệu", "Hàm `pandas.read_csv` đọc file CSV thành một DataFrame. Hãy luôn xem `df.head()`, `df.info()` và `df.describe()` trước khi phân tích để biết kiểu dữ liệu và số ô trống."),
      ("Làm sạch", "Ba việc gần như lúc nào cũng phải làm: chuẩn hóa tên cột, xử lý giá trị thiếu bằng `fillna` hoặc `dropna`, và ép kiểu ngày tháng bằng `to_datetime`."),
      ("Trực quan hóa", "Biểu đồ đường cho xu hướng theo thời gian, biểu đồ cột để so sánh nhóm, biểu đồ phân tán để tìm tương quan. Một biểu đồ chỉ nên trả lời một câu hỏi.")]),
    ("sach-02-cam-nang-git-cho-nhom.md", "Cẩm nang Git cho nhóm phát triển", "0.02", "0.9", 10,
     "Quy ước nhánh, cách viết commit, quy trình review và xử lý xung đột cho nhóm 3–10 người.",
     [("Mô hình nhánh", "Giữ `main` luôn chạy được. Mỗi tính năng làm trên một nhánh ngắn hạn tách từ `main` và gộp lại qua pull request trong vòng vài ngày."),
      ("Viết commit", "Dòng đầu tối đa 60 ký tự, bắt đầu bằng động từ: *Thêm*, *Sửa*, *Gỡ*. Phần thân giải thích **vì sao** thay đổi, không lặp lại điều mà diff đã cho thấy."),
      ("Review", "Người review đọc để hiểu chứ không để bắt lỗi chính tả. Mỗi pull request nên dưới 400 dòng thay đổi; lớn hơn thì tách nhỏ."),
      ("Xung đột", "Kéo `main` về nhánh của mình thường xuyên. Khi xung đột, hãy trao đổi với người viết đoạn mã kia trước khi chọn giữ bên nào.")]),
    ("sach-03-so-tay-an-toan-thong-tin.md", "Sổ tay an toàn thông tin cho sinh viên", "0.015", "", 10,
     "Mười thói quen bảo vệ tài khoản, thiết bị và dữ liệu cá nhân, viết ngắn gọn, áp dụng được ngay.",
     [("Mật khẩu", "Dùng trình quản lý mật khẩu và để nó sinh mật khẩu ngẫu nhiên cho từng dịch vụ. Một mật khẩu dùng lại ở hai nơi là hai tài khoản mất cùng lúc."),
      ("Xác thực hai lớp", "Bật xác thực hai lớp cho email trước tiên, vì email là chìa khóa đặt lại mọi tài khoản khác. Ưu tiên ứng dụng sinh mã hơn tin nhắn SMS."),
      ("Lừa đảo", "Không bấm đường dẫn trong tin nhắn giục giã “tài khoản sắp bị khóa”. Tự gõ địa chỉ trang web hoặc mở ứng dụng chính thức để kiểm tra."),
      ("Sao lưu", "Quy tắc 3-2-1: ba bản sao, trên hai loại thiết bị, một bản ở nơi khác. Bản sao lưu chưa từng thử khôi phục thì chưa phải bản sao lưu.")]),
    ("sach-04-huong-dan-viet-bao-cao-khoa-hoc.md", "Hướng dẫn viết báo cáo khoa học", "0.02", "0.8", 10,
     "Cấu trúc IMRaD, cách viết tóm tắt, trình bày bảng biểu và trích dẫn tài liệu tham khảo.",
     [("Cấu trúc", "Phần lớn báo cáo theo khung IMRaD: Mở đầu, Phương pháp, Kết quả và Thảo luận. Người đọc bận rộn sẽ chỉ đọc tóm tắt, hình và kết luận — hãy viết ba phần đó kỹ nhất."),
      ("Tóm tắt", "Trong 200 từ phải trả lời được: vấn đề là gì, làm bằng cách nào, kết quả chính là gì và nó có ý nghĩa ra sao."),
      ("Bảng và hình", "Mỗi bảng, hình phải tự đứng được: có tiêu đề, đơn vị, chú thích. Nếu bỏ một hình mà bài viết không mất gì thì nên bỏ."),
      ("Trích dẫn", "Trích dẫn để người đọc kiểm chứng được, không phải để bài trông dày hơn. Chỉ đưa vào danh mục những tài liệu bạn thực sự đã đọc.")]),
    ("sach-05-tap-tho-mua-nuoc-noi.txt", "Tập thơ “Mùa nước nổi”", "0.01", "0.5", 15,
     "Năm bài thơ ngắn về miền Tây mùa lũ: con nước, bông điên điển, chiếc xuồng và bữa cơm chiều.",
     None),
    ("sach-06-truyen-ngan-chuyen-xe-cuoi-ngay.txt", "Truyện ngắn “Chuyến xe cuối ngày”", "0.01", "0.4", 15,
     "Truyện ngắn về người lái xe buýt tuyến ngoại thành và vị khách quen đi chuyến cuối mỗi tối.",
     None),
    ("sach-07-giao-trinh-sql-can-ban.md", "Giáo trình SQL căn bản", "0.025", "1", 10,
     "Từ SELECT đầu tiên đến JOIN, GROUP BY và chỉ mục, kèm ví dụ trên cơ sở dữ liệu bán hàng.",
     [("Truy vấn đầu tiên", "`SELECT ten, gia FROM san_pham WHERE gia > 100000 ORDER BY gia DESC;` — đọc là: lấy tên và giá của các sản phẩm đắt hơn 100 nghìn, xếp từ đắt đến rẻ."),
      ("Kết bảng", "`JOIN` ghép các dòng của hai bảng theo điều kiện. `INNER JOIN` chỉ giữ dòng khớp ở cả hai bên; `LEFT JOIN` giữ mọi dòng của bảng bên trái."),
      ("Gom nhóm", "`GROUP BY` gom các dòng có cùng giá trị rồi tính tổng hợp bằng `COUNT`, `SUM`, `AVG`. Lọc sau khi gom thì dùng `HAVING`, không dùng `WHERE`."),
      ("Chỉ mục", "Chỉ mục giúp tìm nhanh nhưng làm ghi chậm đi. Đánh chỉ mục cho cột hay xuất hiện trong `WHERE` và `JOIN`, đừng đánh cho mọi cột.")]),
    ("sach-08-cam-nang-khoi-nghiep-tinh-gon.md", "Cẩm nang khởi nghiệp tinh gọn", "0.03", "1.5", 10,
     "Vòng lặp xây dựng – đo lường – học hỏi, sản phẩm khả dụng tối thiểu và cách phỏng vấn khách hàng.",
     [("Giả thuyết trước, sản phẩm sau", "Viết ra điều bạn tin là đúng về khách hàng và vấn đề của họ. Mỗi tuần chọn một giả thuyết rủi ro nhất để kiểm chứng."),
      ("Sản phẩm khả dụng tối thiểu", "MVP không phải phiên bản xấu của sản phẩm, mà là thí nghiệm rẻ nhất để học được một điều cụ thể. Một trang đăng ký cũng có thể là MVP."),
      ("Phỏng vấn khách hàng", "Hỏi về việc họ đã làm, không hỏi về việc họ sẽ làm. “Lần gần nhất bạn gặp vấn đề này là khi nào?” tốt hơn “Bạn có dùng sản phẩm này không?”."),
      ("Đo lường", "Chọn một chỉ số phản ánh giá trị thật, ví dụ tỷ lệ quay lại sau 7 ngày. Lượt tải và lượt xem dễ tăng nhưng ít khi nói lên điều gì.")]),
    ("sach-09-ghi-chep-kien-truc-microservices.md", "Ghi chép kiến trúc microservices", "0.035", "1.8", 10,
     "Khi nào nên tách dịch vụ, giao tiếp đồng bộ và bất đồng bộ, dữ liệu phân tán và quan sát hệ thống.",
     [("Khi nào nên tách", "Bắt đầu bằng một khối thống nhất được chia mô-đun rõ ràng. Chỉ tách dịch vụ khi một phần cần mở rộng riêng, phát hành riêng hoặc do một nhóm riêng sở hữu."),
      ("Giao tiếp", "Gọi đồng bộ đơn giản nhưng lan truyền sự cố. Hàng đợi tin nhắn tách rời các dịch vụ, đổi lại hệ thống chỉ **nhất quán sau cùng**."),
      ("Dữ liệu", "Mỗi dịch vụ sở hữu cơ sở dữ liệu của mình. Hai dịch vụ dùng chung một bảng là một khối thống nhất được triển khai khó hơn."),
      ("Quan sát", "Ba trụ cột: nhật ký, chỉ số và vết truy vấn. Gắn một mã yêu cầu xuyên suốt để lần theo một thao tác qua nhiều dịch vụ.")]),
    ("sach-10-tu-dien-thuat-ngu-blockchain.md", "Từ điển thuật ngữ blockchain Việt – Anh", "0.015", "0.6", 10,
     "Giải thích ngắn gọn hơn 20 thuật ngữ blockchain thường gặp, kèm tên tiếng Anh tương ứng.",
     [("Nền tảng", "**Khối (block)**: gói các giao dịch được ghi cùng lúc. **Mã băm (hash)**: dấu vân tay có độ dài cố định của dữ liệu. **Nút (node)**: máy tính giữ một bản sao sổ cái. **Đồng thuận (consensus)**: cách các nút thống nhất về trạng thái chung."),
      ("Tài khoản", "**Ví (wallet)**: phần mềm giữ khóa riêng. **Khóa riêng (private key)**: bí mật dùng để ký giao dịch. **Địa chỉ (address)**: định danh công khai suy ra từ khóa công khai. **Chữ ký số (digital signature)**: bằng chứng chủ khóa đã đồng ý."),
      ("Hợp đồng thông minh", "**Hợp đồng thông minh (smart contract)**: chương trình chạy trên chuỗi. **Gas**: đơn vị đo công tính toán. **Sự kiện (event)**: nhật ký hợp đồng phát ra. **ABI**: mô tả các hàm để phía ngoài gọi được."),
      ("Tài sản", "**Token**: tài sản do hợp đồng quản lý. **NFT**: token độc nhất. **Hoa hồng (royalty)**: phần tác giả nhận khi tài sản được bán lại. **Ký quỹ (escrow)**: hợp đồng tạm giữ tiền cho tới khi đủ điều kiện.")]),
]

POEMS = """TẬP THƠ “MÙA NƯỚC NỔI”

1. Con nước về

Tháng bảy nước tràn đồng,
ruộng nhà thành biển nhỏ.
Cha chống xuồng ra ngõ,
thăm lại bờ ranh xưa.

2. Bông điên điển

Vàng một dải ven kinh,
bông nở theo con nước.
Má hái từ tinh mơ,
chiều thơm nồi canh chua.

3. Chiếc xuồng

Xuồng nhỏ chở cả nhà,
chở luôn mùa đi học.
Mái dầm khua lóc cóc,
sách vở bọc ni lông.

4. Bữa cơm chiều

Cá linh kho nước mía,
dĩa bông súng chấm kèm.
Ngoài hiên trời nhá nhem,
tiếng ếch kêu ran đồng.

5. Nước giựt

Tháng mười nước rút dần,
phù sa nằm lại ruộng.
Cha cười nhìn đất mượt:
“Sang năm trúng mùa rồi.”
"""

STORY = """CHUYẾN XE CUỐI NGÀY

Chuyến xe buýt số 12 rời bến lúc chín giờ kém mười lăm, và trong sáu năm ông Tư cầm lái, nó chưa trễ lần nào.

Khách chuyến cuối thường thưa: vài công nhân tan ca, một cô bán vé số, đôi khi là cậu sinh viên ngủ gục bên cửa kính. Nhưng có một người lần nào cũng có mặt. Bà cụ lên xe ở trạm chợ, ngồi hàng ghế thứ hai, ôm cái giỏ nhựa đã sờn quai.

Bà không bao giờ nói đi đâu. Bà xuống ở trạm cuối, đứng nhìn theo cho tới khi xe quay đầu, rồi mới chậm rãi đi vào con hẻm nhỏ.

Một tối mưa lớn, xe chỉ còn hai người. Ông Tư hỏi qua kính chiếu hậu:

— Trễ vậy mà ngày nào bà cũng đi, có ai đón không?

Bà cụ cười, mở giỏ. Bên trong là mấy hộp cơm còn ấm.

— Thằng con tôi gác đêm ở kho hàng cuối tuyến. Nó hay bỏ bữa. Tôi nấu, tôi mang ra.

— Sao bà không để nó tự về lấy?

— Thì nó cũng nói vậy. — Bà kéo lại tấm áo mưa. — Nhưng mà ngồi xe chú, tôi có nửa tiếng được yên. Về nhà một mình thì buồn.

Ông Tư không hỏi nữa. Từ hôm đó, tới trạm chợ ông luôn dừng lâu hơn một chút, kể cả khi sân ga vắng người. Và ở trạm cuối, ông bắt đầu chờ cho tới khi bóng bà cụ khuất hẳn vào hẻm rồi mới quay đầu xe.

Chuyến xe số 12 từ đó về bến trễ hai phút. Không ai phàn nàn.
"""


def make_books():
    for file, title, price, transfer, royalty, description, sections in BOOKS:
        if sections is None:
            write_text(file, POEMS if "tho" in file else STORY)
        else:
            body = [f"# {title}", "", f"> {description}", ""]
            for index, (heading, paragraph) in enumerate(sections, 1):
                body += [f"## {index}. {heading}", "", paragraph, ""]
            body += ["---", "", "*Tài liệu thuộc bộ dữ liệu mẫu của Nexus Copyright.*"]
            write_text(file, "\n".join(body))
        add("Sách & Văn bản", file, title, description, price, transfer, royalty)


# =============================================================================
# 2. ÂM NHẠC & AUDIO
# =============================================================================
PROGRESSIONS = {
    "dm": ([([50, 53, 57, 60], 38), ([47, 50, 53, 55], 43), ([48, 52, 55, 59], 36), ([45, 48, 52, 55], 33)], [57, 60, 62, 64, 65, 67, 69, 72, 74, 76]),
    "c": ([([48, 52, 55, 59], 36), ([45, 48, 52, 55], 33), ([41, 45, 48, 52], 41), ([43, 47, 50, 53], 43)], [60, 62, 64, 67, 69, 72, 74, 76, 79]),
    "am": ([([45, 48, 52, 55], 33), ([41, 45, 48, 52], 41), ([48, 52, 55, 59], 36), ([43, 47, 50, 55], 43)], [57, 60, 62, 64, 67, 69, 72, 74, 76]),
    "f": ([([41, 45, 48, 52], 41), ([43, 47, 50, 53], 43), ([45, 48, 52, 55], 33), ([48, 52, 55, 59], 36)], [60, 62, 65, 67, 69, 72, 74, 77]),
}
TRACKS = [
    ("nhac-01-ca-phe-sang.mp3", "Cà phê sáng", "Lo-fi nhẹ 72 BPM cho vlog buổi sáng và video nấu ăn.", 72, "c", 31, "0.02", "0.9"),
    ("nhac-02-mua-ngoai-hien.mp3", "Mưa ngoài hiên", "Giai điệu trầm, chậm, hợp làm nền cho podcast kể chuyện.", 66, "am", 32, "0.02", ""),
    ("nhac-03-duong-ve-nha.mp3", "Đường về nhà", "Nhạc nền ấm áp 80 BPM cho video du lịch, nhật ký hành trình.", 80, "f", 33, "0.025", "1.1"),
    ("nhac-04-thu-vien-dem.mp3", "Thư viện đêm", "Nhịp đều, ít biến động, dành cho video học bài và tập trung.", 70, "dm", 34, "0.02", ""),
    ("nhac-05-nang-tren-ban-cong.mp3", "Nắng trên ban công", "Tươi sáng 86 BPM, hợp video giới thiệu sản phẩm thủ công.", 86, "c", 35, "0.03", "1.3"),
    ("nhac-06-ga-tau-cu.mp3", "Ga tàu cũ", "Hoài niệm, chậm rãi, dùng cho phim ngắn và phóng sự ảnh.", 64, "am", 36, "0.02", "0.8"),
    ("nhac-07-pho-len-den.mp3", "Phố lên đèn", "Lo-fi thành thị 82 BPM cho video đêm và livestream trò chuyện.", 82, "dm", 37, "0.025", ""),
    ("nhac-08-canh-dong-chieu.mp3", "Cánh đồng chiều", "Thư thái 74 BPM, làm nền cho video thiên nhiên và thiền.", 74, "f", 38, "0.02", "1"),
    ("nhac-09-ban-phim-khuya.mp3", "Bàn phím khuya", "Nhịp đều 88 BPM cho video lập trình và hậu trường làm việc.", 88, "am", 39, "0.03", ""),
    ("nhac-10-tam-biet-mua-he.mp3", "Tạm biệt mùa hè", "Bản kết nhẹ nhàng 76 BPM cho đoạn cuối video và lời cảm ơn.", 76, "c", 40, "0.025", "1.2"),
]


def make_music():
    for file, title, description, bpm, key, seed, price, transfer in TRACKS:
        progression, scale = PROGRESSIONS[key]
        track = B.lofi_track(seed=seed, bpm=bpm, bars=6, progression=progression, scale=scale)
        wav = TMP / "track.wav"
        B.write_wav(wav, track)
        B.ffmpeg("-i", wav, "-c:a", "libmp3lame", "-b:a", "160k", "-metadata", f"title={title}", FILES / file)
        seconds = round(track.shape[0] / B.SR)
        add("Âm nhạc & Audio", file, f"Nhạc nền lo-fi “{title}”", f"{description} File MP3 160 kbps, dài {seconds} giây.", price, transfer, 15)


# =============================================================================
# 3. HÌNH ẢNH & ĐỒ HỌA
# =============================================================================
def hue_shift(image, degrees, saturation=1.0):
    hsv = np.asarray(image.convert("HSV")).astype(np.int32)
    hsv[..., 0] = (hsv[..., 0] + int(degrees / 360 * 255)) % 256
    hsv[..., 1] = np.clip(hsv[..., 1] * saturation, 0, 255)
    return Image.fromarray(hsv.astype(np.uint8), "HSV").convert("RGB")


def abstract_painting(seed, hue, width=1600, height=1000):
    """Tranh trừu tượng: các hình tròn và dải màu bán trong suốt chồng lên nhau."""
    rng = np.random.default_rng(seed)

    def colour(offset, light, alpha):
        r, g, b = colorsys.hls_to_rgb(((hue + offset) % 360) / 360, light, 0.7)
        return int(r * 255), int(g * 255), int(b * 255), alpha

    image = Image.new("RGBA", (width, height), colour(0, 0.12, 255))
    for _ in range(26):
        layer = Image.new("RGBA", (width, height), (0, 0, 0, 0))
        draw = ImageDraw.Draw(layer)
        x, y = rng.integers(0, width), rng.integers(0, height)
        radius = int(rng.integers(60, 360))
        fill = colour(float(rng.choice([0, 30, 160, 200])), float(rng.uniform(0.35, 0.7)), int(rng.integers(70, 150)))
        if rng.random() < 0.7:
            draw.ellipse([x - radius, y - radius, x + radius, y + radius], fill=fill)
        else:
            draw.polygon([(x, y - radius), (x + radius, y + radius // 2), (x - radius, y + radius // 2)], fill=fill)
        image = Image.alpha_composite(image, layer)
    return image.convert("RGB")


IMAGES = [
    ("anh-01-hoang-hon-tim.jpg", "Hoàng hôn tím trên dãy núi", "Phong cảnh núi nhiều lớp trong ánh hoàng hôn tím.", lambda: hue_shift(B.sunrise_painting(seed=3), 300), "0.02", "1"),
    ("anh-02-rung-suong-xanh.jpg", "Rừng sương xanh", "Dãy núi phủ sương tông xanh lục, hợp làm hình nền.", lambda: hue_shift(B.sunrise_painting(seed=9), 160, 0.8), "0.02", "0.9"),
    ("anh-03-binh-minh-dao-xa.jpg", "Bình minh đảo xa", "Mặt trời mọc sau các lớp đảo đá, tông cam đỏ.", lambda: B.sunrise_painting(seed=21), "0.025", "1.2"),
    ("anh-04-nui-bang-lam.jpg", "Núi băng lam", "Dãy núi lạnh tông xanh lam, phong cách tối giản.", lambda: hue_shift(B.sunrise_painting(seed=33), 220, 0.75), "0.02", ""),
    ("anh-05-pho-dem-xanh.jpg", "Phố đêm ánh xanh", "Phố cổ về đêm với đèn lồng tông xanh ngọc.", lambda: hue_shift(B.old_quarter_painting(seed=4), 140), "0.02", "1"),
    ("anh-06-pho-co-dem-ram.jpg", "Phố cổ đêm rằm", "Dãy nhà phố cổ sáng đèn, đèn lồng đỏ giăng ngang.", lambda: B.old_quarter_painting(seed=12), "0.03", "1.5"),
    ("anh-07-pho-hong-dem-hoi.jpg", "Phố hồng đêm hội", "Biến thể tông hồng tím của phố đêm lễ hội.", lambda: hue_shift(B.old_quarter_painting(seed=27), 310), "0.02", ""),
    ("anh-08-truu-tuong-san-ho.jpg", "Trừu tượng “San hô”", "Tranh trừu tượng hình tròn chồng lớp, tông cam san hô.", lambda: abstract_painting(5, 14), "0.015", "0.7"),
    ("anh-09-truu-tuong-dai-duong.jpg", "Trừu tượng “Đại dương”", "Tranh trừu tượng tông xanh biển, hợp ảnh bìa bài viết.", lambda: abstract_painting(8, 205), "0.015", "0.7"),
    ("anh-10-truu-tuong-rung-thu.jpg", "Trừu tượng “Rừng thu”", "Tranh trừu tượng tông vàng lá, dùng làm nền slide.", lambda: abstract_painting(13, 48), "0.015", ""),
]


def make_images():
    for file, title, description, painter, price, transfer in IMAGES:
        image = painter()
        image.save(FILES / file, quality=88, optimize=True)
        add("Hình ảnh & Đồ họa", file, f"Tranh số “{title}”" if "Trừu tượng" not in title else title,
            f"{description} File JPEG {image.width}×{image.height}.", price, transfer, 10)


# =============================================================================
# 4. PHẦN MỀM & SOURCE CODE
# =============================================================================
CODE = [
    ("code-01-simple-token.sol", "Token ERC-20 tối giản", "Hợp đồng token ERC-20 dựa trên OpenZeppelin, có giới hạn tổng cung và quyền đúc của chủ sở hữu.", "0.04", "2", '''
// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import {ERC20} from "@openzeppelin/contracts/token/ERC20/ERC20.sol";
import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";

/// @title SimpleToken - token ERC-20 có giới hạn tổng cung
contract SimpleToken is ERC20, Ownable {
    uint256 public immutable cap;

    error CapExceeded(uint256 requested, uint256 available);

    constructor(string memory name_, string memory symbol_, uint256 cap_) ERC20(name_, symbol_) Ownable(msg.sender) {
        cap = cap_;
    }

    /// @notice Chủ sở hữu đúc thêm token, không vượt quá `cap`.
    function mint(address to, uint256 amount) external onlyOwner {
        uint256 available = cap - totalSupply();
        if (amount > available) revert CapExceeded(amount, available);
        _mint(to, amount);
    }

    /// @notice Người giữ token tự đốt token của mình.
    function burn(uint256 amount) external {
        _burn(msg.sender, amount);
    }
}
'''),
    ("code-02-token-vesting.sol", "Hợp đồng trả dần token (vesting)", "Khóa token và mở dần tuyến tính theo thời gian cho một người thụ hưởng, có giai đoạn chờ (cliff).", "0.05", "2.5", '''
// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";

/// @title LinearVesting - mở khóa token tuyến tính sau giai đoạn chờ
contract LinearVesting {
    IERC20 public immutable token;
    address public immutable beneficiary;
    uint64 public immutable start;
    uint64 public immutable cliff;
    uint64 public immutable duration;
    uint256 public released;

    event Released(uint256 amount);

    constructor(IERC20 token_, address beneficiary_, uint64 cliffSeconds, uint64 durationSeconds) {
        require(beneficiary_ != address(0) && durationSeconds >= cliffSeconds && durationSeconds > 0, "Tham so sai");
        token = token_;
        beneficiary = beneficiary_;
        start = uint64(block.timestamp);
        cliff = start + cliffSeconds;
        duration = durationSeconds;
    }

    /// @notice Tổng số token đã được mở khóa tính tới hiện tại.
    function vested() public view returns (uint256) {
        uint256 total = token.balanceOf(address(this)) + released;
        if (block.timestamp < cliff) return 0;
        if (block.timestamp >= start + duration) return total;
        return (total * (block.timestamp - start)) / duration;
    }

    function release() external {
        uint256 amount = vested() - released;
        require(amount > 0, "Chua co token de nhan");
        released += amount;
        require(token.transfer(beneficiary, amount), "Chuyen token that bai");
        emit Released(amount);
    }
}
'''),
    ("code-03-simple-escrow.sol", "Hợp đồng ký quỹ hai bên", "Người mua gửi tiền vào hợp đồng; tiền chỉ về người bán khi người mua xác nhận, hoặc hoàn lại khi quá hạn.", "0.04", "", '''
// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

/// @title SimpleEscrow - ký quỹ cho một giao dịch giữa người mua và người bán
contract SimpleEscrow {
    address public immutable buyer;
    address payable public immutable seller;
    uint256 public immutable deadline;
    bool public settled;

    event Confirmed(uint256 amount);
    event Refunded(uint256 amount);

    constructor(address payable seller_, uint256 holdSeconds) payable {
        require(msg.value > 0 && seller_ != address(0), "Tham so sai");
        buyer = msg.sender;
        seller = seller_;
        deadline = block.timestamp + holdSeconds;
    }

    /// @notice Người mua xác nhận đã nhận hàng, tiền về người bán.
    function confirm() external {
        require(msg.sender == buyer && !settled, "Khong hop le");
        settled = true;
        uint256 amount = address(this).balance;
        (bool ok, ) = seller.call{value: amount}("");
        require(ok, "Chuyen tien that bai");
        emit Confirmed(amount);
    }

    /// @notice Quá hạn mà người mua chưa xác nhận thì người mua lấy lại tiền.
    function refund() external {
        require(msg.sender == buyer && !settled && block.timestamp > deadline, "Chua the hoan tien");
        settled = true;
        uint256 amount = address(this).balance;
        (bool ok, ) = payable(buyer).call{value: amount}("");
        require(ok, "Hoan tien that bai");
        emit Refunded(amount);
    }
}
'''),
    ("code-04-debounce-throttle.js", "Tiện ích debounce và throttle", "Hai hàm giới hạn tần suất gọi hàm cho sự kiện cuộn trang, gõ phím, đổi kích thước cửa sổ.", "0.01", "0.4", '''
/**
 * Trì hoãn gọi `fn` cho tới khi không còn lời gọi mới trong `wait` mili giây.
 * Dùng cho ô tìm kiếm: chỉ gửi yêu cầu khi người dùng ngừng gõ.
 */
export function debounce(fn, wait = 250) {
  let timer = null
  const debounced = (...args) => {
    clearTimeout(timer)
    timer = setTimeout(() => {
      timer = null
      fn(...args)
    }, wait)
  }
  debounced.cancel = () => clearTimeout(timer)
  return debounced
}

/**
 * Gọi `fn` tối đa một lần mỗi `interval` mili giây; lời gọi cuối cùng không bị mất.
 * Dùng cho sự kiện cuộn trang và kéo thả.
 */
export function throttle(fn, interval = 100) {
  let last = 0
  let timer = null
  return (...args) => {
    const remaining = interval - (Date.now() - last)
    clearTimeout(timer)
    if (remaining <= 0) {
      last = Date.now()
      fn(...args)
    } else {
      timer = setTimeout(() => {
        last = Date.now()
        fn(...args)
      }, remaining)
    }
  }
}
'''),
    ("code-05-merkle-tree.js", "Cây Merkle bằng JavaScript", "Dựng cây Merkle từ danh sách lá, sinh bằng chứng và kiểm tra bằng chứng với SHA-256 của Web Crypto.", "0.03", "1.2", '''
const encoder = new TextEncoder()

async function sha256(bytes) {
  return new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))
}

const concat = (a, b) => {
  const out = new Uint8Array(a.length + b.length)
  out.set(a)
  out.set(b, a.length)
  return out
}

/** Dựng toàn bộ các tầng của cây; tầng 0 là lá, tầng cuối là gốc. */
export async function buildTree(values) {
  if (values.length === 0) throw new Error('Cần ít nhất một lá')
  let level = await Promise.all(values.map((value) => sha256(encoder.encode(value))))
  const levels = [level]
  while (level.length > 1) {
    const next = []
    for (let i = 0; i < level.length; i += 2) {
      // Số lá lẻ: nhân đôi nút cuối
      next.push(await sha256(concat(level[i], level[i + 1] ?? level[i])))
    }
    level = next
    levels.push(level)
  }
  return levels
}

/** Bằng chứng cho lá thứ `index`: danh sách nút anh em từ lá lên gốc. */
export function proofFor(levels, index) {
  const proof = []
  for (let depth = 0; depth < levels.length - 1; depth++) {
    const level = levels[depth]
    const sibling = index % 2 === 0 ? index + 1 : index - 1
    proof.push({ hash: level[sibling] ?? level[index], left: index % 2 === 1 })
    index = Math.floor(index / 2)
  }
  return proof
}

export async function verify(value, proof, root) {
  let hash = await sha256(encoder.encode(value))
  for (const step of proof) {
    hash = await sha256(step.left ? concat(step.hash, hash) : concat(hash, step.hash))
  }
  return hash.every((byte, i) => byte === root[i])
}
'''),
    ("code-06-rate-limiter.ts", "Bộ giới hạn tần suất (token bucket)", "Lớp TypeScript giới hạn số yêu cầu theo thuật toán thùng token, dùng cho API và bot.", "0.02", "0.9", '''
/** Bộ giới hạn tần suất theo thuật toán thùng token. */
export class TokenBucket {
  private tokens: number
  private updatedAt: number

  /**
   * @param capacity   số yêu cầu tối đa được dồn lại
   * @param refillRate số token được nạp lại mỗi giây
   */
  constructor(
    private readonly capacity: number,
    private readonly refillRate: number,
    private readonly now: () => number = Date.now,
  ) {
    if (capacity <= 0 || refillRate <= 0) throw new RangeError('capacity và refillRate phải lớn hơn 0')
    this.tokens = capacity
    this.updatedAt = now()
  }

  private refill(): void {
    const current = this.now()
    const elapsedSeconds = (current - this.updatedAt) / 1000
    this.tokens = Math.min(this.capacity, this.tokens + elapsedSeconds * this.refillRate)
    this.updatedAt = current
  }

  /** Trả về true và trừ token nếu yêu cầu được phép đi qua. */
  tryConsume(cost = 1): boolean {
    this.refill()
    if (this.tokens < cost) return false
    this.tokens -= cost
    return true
  }

  /** Số mili giây phải chờ để có đủ `cost` token. */
  waitTime(cost = 1): number {
    this.refill()
    return this.tokens >= cost ? 0 : Math.ceil(((cost - this.tokens) / this.refillRate) * 1000)
  }
}
'''),
    ("code-07-lru-cache.py", "Bộ nhớ đệm LRU bằng Python", "Lớp LRUCache dùng OrderedDict, có thống kê tỷ lệ trúng và decorator ghi nhớ kết quả hàm.", "0.015", "0.6", '''
from collections import OrderedDict
from functools import wraps


class LRUCache:
    """Bộ nhớ đệm loại bỏ phần tử lâu không dùng nhất khi đầy."""

    def __init__(self, capacity: int = 128):
        if capacity <= 0:
            raise ValueError("capacity phải lớn hơn 0")
        self.capacity = capacity
        self._items: OrderedDict = OrderedDict()
        self.hits = 0
        self.misses = 0

    def get(self, key, default=None):
        if key not in self._items:
            self.misses += 1
            return default
        self._items.move_to_end(key)
        self.hits += 1
        return self._items[key]

    def put(self, key, value) -> None:
        self._items[key] = value
        self._items.move_to_end(key)
        if len(self._items) > self.capacity:
            self._items.popitem(last=False)

    @property
    def hit_rate(self) -> float:
        total = self.hits + self.misses
        return self.hits / total if total else 0.0

    def __len__(self) -> int:
        return len(self._items)


def memoize(capacity: int = 128):
    """Decorator ghi nhớ kết quả của hàm thuần theo tham số vị trí."""

    def decorator(func):
        cache = LRUCache(capacity)
        missing = object()

        @wraps(func)
        def wrapper(*args):
            value = cache.get(args, missing)
            if value is missing:
                value = func(*args)
                cache.put(args, value)
            return value

        wrapper.cache = cache
        return wrapper

    return decorator
'''),
    ("code-08-csv-report.py", "Script tổng hợp báo cáo từ CSV", "Đọc file CSV bán hàng, gom doanh thu theo tháng và theo sản phẩm, in bảng tổng hợp ra màn hình.", "0.015", "", '''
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
    print(f"\\n{title}")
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
'''),
    ("code-09-binary-search.py", "Tìm kiếm nhị phân và các biến thể", "Ba hàm tìm kiếm nhị phân: vị trí chính xác, cận dưới, cận trên — kèm kiểm thử tự chạy.", "0.01", "0.3", '''
"""Tìm kiếm nhị phân trên danh sách đã sắp xếp tăng dần."""


def lower_bound(items, target):
    """Vị trí đầu tiên có giá trị >= target."""
    low, high = 0, len(items)
    while low < high:
        mid = (low + high) // 2
        if items[mid] < target:
            low = mid + 1
        else:
            high = mid
    return low


def upper_bound(items, target):
    """Vị trí đầu tiên có giá trị > target."""
    low, high = 0, len(items)
    while low < high:
        mid = (low + high) // 2
        if items[mid] <= target:
            low = mid + 1
        else:
            high = mid
    return low


def binary_search(items, target):
    """Vị trí của target, hoặc -1 nếu không có."""
    index = lower_bound(items, target)
    return index if index < len(items) and items[index] == target else -1


def count(items, target):
    """Số lần target xuất hiện."""
    return upper_bound(items, target) - lower_bound(items, target)


if __name__ == "__main__":
    data = [1, 3, 3, 3, 7, 9, 12]
    assert binary_search(data, 7) == 4
    assert binary_search(data, 4) == -1
    assert lower_bound(data, 3) == 1 and upper_bound(data, 3) == 4
    assert count(data, 3) == 3 and count(data, 5) == 0
    assert binary_search([], 1) == -1
    print("Tất cả kiểm thử đều đạt")
'''),
    ("code-10-date-utils.ts", "Tiện ích ngày tháng tiếng Việt", "Các hàm TypeScript định dạng ngày, tính khoảng cách thời gian kiểu “3 ngày trước” và ngày làm việc.", "0.015", "0.5", '''
const DAY_MS = 24 * 60 * 60 * 1000

/** Định dạng ngày kiểu Việt Nam: 05/03/2026. */
export function formatDate(date: Date): string {
  const pad = (value: number) => String(value).padStart(2, '0')
  return `${pad(date.getDate())}/${pad(date.getMonth() + 1)}/${date.getFullYear()}`
}

/** Khoảng cách thời gian dạng lời: "vừa xong", "5 phút trước", "3 ngày trước". */
export function timeAgo(date: Date, now: Date = new Date()): string {
  const seconds = Math.max(0, Math.floor((now.getTime() - date.getTime()) / 1000))
  if (seconds < 60) return 'vừa xong'
  if (seconds < 3600) return `${Math.floor(seconds / 60)} phút trước`
  if (seconds < 86400) return `${Math.floor(seconds / 3600)} giờ trước`
  if (seconds < 30 * 86400) return `${Math.floor(seconds / 86400)} ngày trước`
  return formatDate(date)
}

/** Số ngày trọn vẹn giữa hai mốc, không phụ thuộc giờ trong ngày. */
export function daysBetween(from: Date, to: Date): number {
  const start = Date.UTC(from.getFullYear(), from.getMonth(), from.getDate())
  const end = Date.UTC(to.getFullYear(), to.getMonth(), to.getDate())
  return Math.round((end - start) / DAY_MS)
}

/** Cộng thêm số ngày làm việc, bỏ qua thứ Bảy và Chủ nhật. */
export function addBusinessDays(date: Date, days: number): Date {
  const result = new Date(date)
  let remaining = days
  while (remaining > 0) {
    result.setDate(result.getDate() + 1)
    const weekday = result.getDay()
    if (weekday !== 0 && weekday !== 6) remaining--
  }
  return result
}
'''),
]


def make_code():
    for file, title, description, price, transfer, source in CODE:
        write_text(file, source)
        add("Phần mềm & Source Code", file, title, description, price, transfer, 5)


# =============================================================================
# 5. KHÓA HỌC & VIDEO
# =============================================================================
LESSONS = [
    ("Hàm băm là gì?", ["Biến dữ liệu bất kỳ thành chuỗi độ dài cố định", "Đổi một ký tự, mã băm đổi hoàn toàn", "Không thể suy ngược từ mã băm ra dữ liệu"]),
    ("Cây Merkle", ["Băm từng cặp lá cho tới khi còn một gốc", "Gốc Merkle đại diện cho cả khối giao dịch", "Chứng minh một giao dịch chỉ cần log₂(n) mã băm"]),
    ("Khóa công khai và chữ ký số", ["Khóa riêng dùng để ký, tuyệt đối không chia sẻ", "Khóa công khai cho mọi người kiểm tra chữ ký", "Địa chỉ ví được suy ra từ khóa công khai"]),
    ("Bằng chứng công việc (PoW)", ["Thợ đào thử số ngẫu nhiên để tìm mã băm hợp lệ", "Tốn điện nên gian lận rất đắt", "Chuỗi dài nhất được coi là chuỗi đúng"]),
    ("Bằng chứng cổ phần (PoS)", ["Người xác thực đặt cọc tài sản để được chọn", "Gian lận thì mất tiền cọc", "Tiết kiệm năng lượng hơn PoW rất nhiều"]),
    ("Ethereum và EVM", ["EVM là máy ảo chạy giống nhau trên mọi nút", "Mỗi phép tính đều tốn gas", "Trạng thái gồm số dư và bộ nhớ của hợp đồng"]),
    ("Hợp đồng thông minh đầu tiên", ["Viết bằng Solidity, biên dịch ra bytecode", "Triển khai một lần, mã không đổi được", "Gọi hàm bằng giao dịch có chữ ký"]),
    ("Token ERC-20 và NFT ERC-721", ["ERC-20: mọi token giống hệt nhau", "ERC-721: mỗi token là duy nhất", "Chuẩn chung giúp ví và sàn nào cũng hiểu"]),
    ("Kết nối DApp với ví", ["Giao diện đọc dữ liệu qua nút RPC", "Ví ký giao dịch, trang web không giữ khóa", "Luôn kiểm tra đúng mạng trước khi gửi"]),
    ("Bảo mật hợp đồng thông minh", ["Kiểm tra – cập nhật – rồi mới chuyển tiền", "Chống re-entrancy bằng nonReentrant", "Viết kiểm thử cho cả kịch bản tấn công"]),
]
LESSON_SECONDS = 8


def render_lesson(number, title, bullets, audio, out):
    background = B.make_background()
    small = background.reduce(B.SS)
    process = subprocess.Popen(
        [B.FFMPEG, "-y", "-hide_banner", "-loglevel", "error", "-f", "rawvideo", "-pix_fmt", "rgb24",
         "-s", f"{B.VW}x{B.VH}", "-r", str(B.FPS), "-i", "-", "-i", str(audio),
         "-c:v", "libx264", "-preset", "medium", "-crf", "24", "-pix_fmt", "yuv420p",
         "-c:a", "aac", "-b:a", "96k", "-shortest", "-movflags", "+faststart", str(out)],
        stdin=subprocess.PIPE,
    )
    for index in range(LESSON_SECONDS * B.FPS):
        t = index / B.FPS
        canvas = background.copy()
        pen = B.Pen(canvas)
        pen.text((64, 44), f"WEB3 THỰC CHIẾN · BÀI {number}/10", 17, B.INDIGO, B.appear(t, 0.1), bold=True)
        pen.text((64, 78), title, 50, B.INK, B.appear(t, 0.3), bold=True)
        pen.line([(64, 160), (64 + 220 * B.appear(t, 0.6, 0.8), 160)], B.INDIGO, 1, 4)
        for row, text in enumerate(bullets):
            alpha = B.appear(t, 1.3 + row * 1.5)
            y = 230 + row * 92
            pen.box(64, y, 1152, 72, fill=B.PANEL, alpha=alpha, radius=14)
            pen.circle(104, y + 36, 17, fill=B.INDIGO, alpha=alpha, bg=B.PANEL)
            pen.text((104, y + 36), str(row + 1), 19, B.INK, alpha, bold=True, anchor="mm", bg=B.INDIGO)
            pen.text((140, y + 17), text, 28, B.INK, alpha, bg=B.PANEL)
        pen.d.rectangle([0, (B.VH - 6) * B.SS, B.VW * B.SS, B.VH * B.SS], fill=B.PANEL)
        pen.d.rectangle([0, (B.VH - 6) * B.SS, int(B.VW * B.SS * t / LESSON_SECONDS), B.VH * B.SS], fill=B.INDIGO)
        pen.text((B.VW - 64, B.VH - 44), "© Nguyễn Hoài An · Nexus Copyright", 15, B.MUTED, 0.8, anchor="ra")
        frame = canvas.reduce(B.SS)
        fade = min(B.ease(t / 0.4), B.ease((LESSON_SECONDS - t) / 0.8))
        process.stdin.write((Image.blend(small, frame, fade) if fade < 1 else frame).tobytes())
    process.stdin.close()
    if process.wait() != 0:
        raise RuntimeError("ffmpeg không mã hóa được video")


def make_videos():
    progression, scale = PROGRESSIONS["c"]
    for number, (title, bullets) in enumerate(LESSONS, 1):
        music = B.lofi_track(seed=60 + number, bpm=84, bars=4, progression=progression, scale=scale, length=LESSON_SECONDS) * 0.55
        wav = TMP / "lesson.wav"
        B.write_wav(wav, music)
        file = f"video-{number:02d}-web3-thuc-chien.mp4"
        render_lesson(number, title, bullets, wav, FILES / file)
        add("Khóa học & Video", file, f"Web3 thực chiến — Bài {number}: {title}",
            f"Video tóm tắt bài {number}/10 của khóa Web3 thực chiến: {'; '.join(bullets).lower()}. MP4 1280×720, dài {LESSON_SECONDS} giây, có nhạc nền.",
            "0.02", "" if number % 3 else "1", 20)
        print(f"    video {number}/10", flush=True)


# =============================================================================
# 6. LĨNH VỰC KHÁC
# =============================================================================
def csv_text(header, rows):
    return "\n".join([",".join(header)] + [",".join(str(cell) for cell in row) for row in rows])


def make_other():
    rng = np.random.default_rng(77)
    category = "Lĩnh vực Khác"

    days = [(f"2026-03-{d:02d}", round(22 + 6 * np.sin(d / 5) + rng.normal(0, 1.2), 1), int(np.clip(70 + rng.normal(0, 9), 40, 98)), round(max(0, rng.normal(2, 5)), 1)) for d in range(1, 31)]
    write_text("khac-01-du-lieu-thoi-tiet-mau.csv", csv_text(["ngay", "nhiet_do_c", "do_am_phan_tram", "luong_mua_mm"], days))
    add(category, "khac-01-du-lieu-thoi-tiet-mau.csv", "Bộ dữ liệu thời tiết mẫu 30 ngày", "Dữ liệu tổng hợp nhiệt độ, độ ẩm, lượng mưa theo ngày để thực hành phân tích và vẽ biểu đồ. File CSV 30 dòng.", "0.01", "0.3")

    months = [(f"2025-{m:02d}", int(180 + 25 * m + rng.normal(0, 30)), int(40 + 6 * m + rng.normal(0, 8)), int((180 + 25 * m) * 0.31)) for m in range(1, 13)]
    write_text("khac-02-doanh-thu-mau-12-thang.csv", csv_text(["thang", "doanh_thu_trieu", "so_don_hang", "loi_nhuan_trieu"], months))
    add(category, "khac-02-doanh-thu-mau-12-thang.csv", "Dữ liệu doanh thu mẫu 12 tháng", "Số liệu giả lập doanh thu, số đơn hàng và lợi nhuận theo tháng cho bài tập bảng điều khiển kinh doanh.", "0.01", "")

    palette = {"ten": "Bảng màu Hoàng hôn", "mau": [{"ten": "Cam chính", "hex": "#F97316"}, {"ten": "Tím đậm", "hex": "#7C3AED"}, {"ten": "Vàng nắng", "hex": "#FACC15"}, {"ten": "Xanh đêm", "hex": "#1E1B4B"}, {"ten": "Kem nền", "hex": "#FFF7ED"}], "goi_y": {"nen": "#FFF7ED", "chu": "#1E1B4B", "nhan": "#F97316"}}
    write_text("khac-03-bang-mau-hoang-hon.json", json.dumps(palette, ensure_ascii=False, indent=2))
    add(category, "khac-03-bang-mau-hoang-hon.json", "Bảng màu thương hiệu “Hoàng hôn”", "Bộ 5 màu kèm gợi ý dùng cho nền, chữ và điểm nhấn. File JSON nhập được vào công cụ thiết kế.", "0.008", "0.2")

    quiz = [{"cau": q, "lua_chon": o, "dap_an": a} for q, o, a in [
        ("Mã băm SHA-256 dài bao nhiêu bit?", ["128", "160", "256", "512"], 2),
        ("NFT tuân theo chuẩn nào?", ["ERC-20", "ERC-721", "ERC-4626", "ERC-2612"], 1),
        ("Đơn vị đo công tính toán trên Ethereum là gì?", ["Wei", "Gas", "Gwei", "Nonce"], 1),
        ("Chuẩn nào khai báo hoa hồng cho tác giả?", ["ERC-2981", "ERC-165", "ERC-1155", "ERC-777"], 0),
        ("Lỗi nào xảy ra khi hợp đồng bị gọi lại trước khi cập nhật số dư?", ["Tràn số", "Re-entrancy", "Front-running", "Phishing"], 1),
        ("Ai giữ khóa riêng trong ví phi lưu ký?", ["Sàn giao dịch", "Người dùng", "Thợ đào", "Nhà phát triển"], 1),
        ("Sự kiện (event) được lưu ở đâu?", ["Storage", "Nhật ký giao dịch", "Bộ nhớ tạm", "Calldata"], 1),
        ("Giới hạn kích thước mã hợp đồng theo EIP-170 là bao nhiêu?", ["12 KB", "24 KB", "48 KB", "Không giới hạn"], 1),
        ("Cơ chế đồng thuận của Ethereum hiện nay là gì?", ["PoW", "PoS", "PoA", "DPoS"], 1),
        ("Từ khóa nào cho phép hàm nhận ETH?", ["view", "pure", "payable", "external"], 2),
    ]]
    write_text("khac-04-trac-nghiem-blockchain.json", json.dumps({"chu_de": "Blockchain cơ bản", "cau_hoi": quiz}, ensure_ascii=False, indent=2))
    add(category, "khac-04-trac-nghiem-blockchain.json", "Bộ 10 câu hỏi trắc nghiệm blockchain", "Ngân hàng câu hỏi có đáp án về mã băm, token, gas và bảo mật hợp đồng. File JSON dùng cho ứng dụng thi thử.", "0.012", "0.4")

    calendar = [(f"Tuần {w}", day, topic, channel) for w in range(1, 5) for day, topic, channel in [("Thứ Hai", "Bài hướng dẫn", "Blog"), ("Thứ Tư", "Video ngắn", "Mạng xã hội"), ("Thứ Sáu", "Bản tin tổng hợp", "Email")]]
    write_text("khac-05-lich-bien-tap-4-tuan.csv", csv_text(["tuan", "ngay", "loai_noi_dung", "kenh"], calendar))
    add(category, "khac-05-lich-bien-tap-4-tuan.csv", "Mẫu lịch biên tập nội dung 4 tuần", "Khung lịch đăng bài 3 buổi mỗi tuần cho blog, mạng xã hội và email. File CSV mở bằng Excel.", "0.008", "")

    write_text("khac-06-mau-hop-dong-cap-phep.txt", """MẪU HỢP ĐỒNG CẤP PHÉP SỬ DỤNG NỘI DUNG SỐ

Bên cấp phép (Bên A): ........................................
Bên được cấp phép (Bên B): ...................................

Điều 1. Đối tượng
Bên A cho phép Bên B sử dụng tác phẩm “....................” (mã băm SHA-256: ....................) theo các điều khoản dưới đây.

Điều 2. Phạm vi
Giấy phép không độc quyền, không chuyển nhượng. Bên B được dùng tác phẩm cho mục đích: ....................
Bên B không được bán lại, cấp phép lại hoặc tuyên bố mình là tác giả.

Điều 3. Thời hạn và phí
Thời hạn: ........ tháng kể từ ngày ký. Phí cấp phép: ........ thanh toán một lần.

Điều 4. Chấm dứt
Giấy phép tự chấm dứt khi hết hạn hoặc khi Bên B vi phạm Điều 2. Sau khi chấm dứt, Bên B ngừng sử dụng tác phẩm trong sản phẩm mới.

Điều 5. Giải quyết tranh chấp
Hai bên ưu tiên thương lượng. Bản ghi đăng ký tác phẩm trên blockchain được dùng làm chứng cứ về thời điểm xác lập quyền.

Đại diện Bên A                                Đại diện Bên B
""")
    add(category, "khac-06-mau-hop-dong-cap-phep.txt", "Mẫu hợp đồng cấp phép nội dung số", "Mẫu hợp đồng 5 điều khoản cho việc cấp phép không độc quyền một tác phẩm số. Văn bản tham khảo, cần luật sư rà soát trước khi dùng.", "0.015", "0.5")

    write_text("khac-07-mau-ke-hoach-du-an.md", """# Mẫu kế hoạch dự án một trang

## Mục tiêu
Một câu mô tả kết quả cần đạt và cách biết là đã đạt.

## Phạm vi
- **Làm**: ba hạng mục quan trọng nhất.
- **Không làm**: những việc dễ bị hiểu nhầm là thuộc dự án.

## Mốc thời gian
1. Tuần 1–2: khảo sát và chốt yêu cầu
2. Tuần 3–6: xây dựng bản đầu tiên
3. Tuần 7: kiểm thử với người dùng thật
4. Tuần 8: phát hành và bàn giao

## Rủi ro
- Thiếu người ở giai đoạn kiểm thử → chuẩn bị danh sách người dùng thử từ tuần 3.
- Yêu cầu thay đổi muộn → mọi thay đổi sau tuần 2 phải ghi rõ đánh đổi về thời gian.

## Người chịu trách nhiệm
Mỗi hạng mục chỉ có **một** người chịu trách nhiệm chính.
""")
    add(category, "khac-07-mau-ke-hoach-du-an.md", "Mẫu kế hoạch dự án một trang", "Khung kế hoạch gọn trong một trang: mục tiêu, phạm vi, mốc thời gian, rủi ro và người chịu trách nhiệm.", "0.008", "0.2")

    keywords = [(k, int(rng.integers(200, 9000)), level) for k, level in [("đăng ký bản quyền online", "Cao"), ("bản quyền số là gì", "Trung bình"), ("cách bảo vệ tác phẩm trên mạng", "Trung bình"), ("nft bản quyền", "Thấp"), ("thuê nhạc nền có bản quyền", "Cao"), ("mua ảnh có bản quyền", "Cao"), ("chứng nhận tác giả", "Trung bình"), ("hoa hồng tác giả nft", "Thấp"), ("kiểm tra đạo văn", "Cao"), ("giấy phép sử dụng nội dung", "Trung bình")]]
    write_text("khac-08-tu-khoa-seo-ban-quyen.csv", csv_text(["tu_khoa", "luot_tim_uoc_tinh", "muc_canh_tranh"], keywords))
    add(category, "khac-08-tu-khoa-seo-ban-quyen.csv", "Bộ từ khóa SEO chủ đề bản quyền số", "Mười từ khóa kèm lượt tìm ước tính (số liệu minh họa) và mức cạnh tranh để lập kế hoạch nội dung.", "0.01", "")

    preset = {"ten": "Phim điện ảnh ấm", "phoi_sang": 0.1, "tuong_phan": 12, "vung_sang": -18, "vung_toi": 14, "nhiet_do_mau": 6200, "do_bao_hoa": -8, "hat_nhieu": 14, "tach_tong": {"vung_sang": "#F2C185", "vung_toi": "#2E4057"}}
    write_text("khac-09-preset-mau-phim-am.json", json.dumps(preset, ensure_ascii=False, indent=2))
    add(category, "khac-09-preset-mau-phim-am.json", "Preset chỉnh màu “Phim điện ảnh ấm”", "Bộ thông số chỉnh màu ảnh phong cách phim: phơi sáng, tương phản, tách tông và hạt nhiễu. File JSON.", "0.008", "0.2")

    write_text("khac-10-checklist-ra-mat-san-pham.md", """# Checklist ra mắt sản phẩm

## Hai tuần trước
- Chốt danh sách tính năng, ngừng nhận yêu cầu mới
- Viết trang giới thiệu và câu hỏi thường gặp
- Mời 10 người dùng thử, ghi lại mọi chỗ họ khựng lại

## Một tuần trước
- Sửa các lỗi chặn đường đi chính
- Chuẩn bị kịch bản hỗ trợ khách hàng
- Thử khôi phục từ bản sao lưu

## Ngày ra mắt
1. Kiểm tra lại đường đăng ký và thanh toán
2. Bật theo dõi lỗi và cảnh báo
3. Đăng thông báo theo đúng thứ tự kênh đã định
4. Phân công người trực trong 12 giờ đầu

## Một tuần sau
- Tổng hợp phản hồi thành ba nhóm: sửa ngay, cân nhắc, không làm
- Viết lại điều đã học cho lần ra mắt kế tiếp
""")
    add(category, "khac-10-checklist-ra-mat-san-pham.md", "Checklist ra mắt sản phẩm", "Danh sách việc cần làm theo bốn mốc: hai tuần trước, một tuần trước, ngày ra mắt và một tuần sau.", "0.008", "")


# =============================================================================
def main():
    for name, step in [("Sách & văn bản", make_books), ("Âm nhạc", make_music), ("Hình ảnh", make_images),
                       ("Mã nguồn", make_code), ("Video", make_videos), ("Lĩnh vực khác", make_other)]:
        print(f"- {name}...", flush=True)
        step()

    (ROOT / "import-list.json").write_text(
        json.dumps({"version": 1, "note": "Danh sách nhập hàng loạt của Nexus Copyright. Cột `file` là tên file trong thư mục files/.", "items": ITEMS},
                   ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    with open(ROOT / "import-list.csv", "w", newline="", encoding="utf-8-sig") as handle:
        writer = csv.DictWriter(handle, fieldnames=["file", "title", "category", "description", "price", "transferPrice", "royalty"])
        writer.writeheader()
        writer.writerows(ITEMS)

    total = sum((FILES / item["file"]).stat().st_size for item in ITEMS)
    counts = {}
    for item in ITEMS:
        counts[item["category"]] = counts.get(item["category"], 0) + 1
    print(f"Xong: {len(ITEMS)} tác phẩm, {total / 1024 / 1024:.1f} MB")
    for category, amount in counts.items():
        print(f"  {amount:3d}  {category}")
    for item in TMP.iterdir():
        item.unlink()
    TMP.rmdir()


if __name__ == "__main__":
    sys.stdout.reconfigure(encoding="utf-8")
    main()
