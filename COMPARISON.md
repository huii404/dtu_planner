# So sánh 2 phiên bản: `Helper-DTU` (v1.0) vs `dtu-tchi` (v2.0.0)

> Tài liệu lịch sử cho phiên bản 1.0 và 2.0.0. Để sử dụng DTU Planner, xem [hướng dẫn hiện tại](README.md).

Tài liệu này đối chiếu chi tiết giữa mã nguồn gốc (`Helper-DTU`) và bản nâng cấp (`dtu-tchi`) để thuận tiện kiểm tra và khoanh vùng lỗi (debug) khi chạy thực tế trên cổng **MyDTU** (ASP.NET WebForms C#).

---

## 1. Bảng đối chiếu tổng quan

| Thành phần | Bản cũ (`Helper-DTU` v1.0) | Bản nâng cấp (`dtu-tchi` v2.0.0) | Lý do thay đổi |
| :--- | :--- | :--- | :--- |
| **Build & Thư mục `helper/`** | `popup.js` require `./helper/index.js` nhưng thiếu source `helper/`, phải chạy qua `dist/popup.bundle.js` (Webpack + Axios + jQuery + CryptoJS). | Không cần build step. Dùng ES Modules thuần (`popup.js` + `helper/crypto.js`) và `popup.css` nội bộ. | Dễ sửa trực tiếp, không phụ thuộc CDN hay file bundle bị mất source. |
| **`manifest.json`** | Khai báo `webRequestBlocking`, `background`, `*://*.google.com/` trong `permissions`; `host_permissions: ["<all_urls>"]`; content script chạy trên mọi trang HTTP/HTTPS. | Chuẩn MV3: `permissions: ["tabs", "storage"]`, `host_permissions: ["https://mydtu.duytan.edu.vn/*", "https://courses.duytan.edu.vn/*"]`, content script chỉ chạy trên `mydtu.duytan.edu.vn`. | Sửa lỗi sai chuẩn Manifest V3 và thu hẹp quyền đúng phạm vi MyDTU. |
| **`background.js`** | Dùng `chrome.webRequest.onBeforeRequest` gọi `chrome.runtime.sendMessage` dù popup chưa mở. | Chỉ giữ `onInstalled` log cơ bản. | Tránh lỗi `Receiving end does not exist` trong Service Worker MV3. |
| **Gửi request & Cookie** | Popup dùng `axios` tự gán header `Cookie: ASP.NET_SessionId=...` (bị trình duyệt chặn vì `Cookie` là forbidden header) và hardcode `Referer` `semesterid=76&yearid=74`. | Popup gửi message sang `content-script.js`; `content-script.js` gọi `fetch(..., { credentials: "include" })` ngay trong context của trang `mydtu.duytan.edu.vn`. | Trình duyệt tự đính kèm cookie `HttpOnly` (`ASP.NET_SessionId`), `Origin` và `Referer` chuẩn của trang hiện tại. |
| **Mã hóa AES** | Dùng `crypto-js` (`AES.encrypt` với `keySize: 128` nhưng key 32 byte UTF-8, IV `7061737323313233`). | Dùng Web Crypto API (`crypto.subtle.encrypt` `AES-CBC`, PKCS#7, key 32 byte = AES-256-CBC) trong `helper/crypto.js`. | Loại bỏ thư viện ngoài; đã kiểm chứng cho ra chuỗi Base64 giống hệt. |
| **Tham số đăng ký** | Tự lấy `semesterid`, `yearid` từ URL; người dùng nhập `studentId`; **hardcode `curriculumId = 700`**. | Tab Tiện ích gợi ý kỳ theo ngày. Tab Đăng ký ưu tiên URL rồi liên kết đăng ký cùng miền, chặn gửi nếu có nhiều kỳ không phân biệt được. Đọc mã sinh viên và mã khung từ MyDTU. Mã sinh viên nhập tay được nhớ cục bộ và có thể sửa. | Không cần tự điền tay ID học kỳ và tránh lỗi sai `curriculumId` giữa các khóa/ngành. |
| **Số lượng môn & Retry** | Chỉ chọn được **1 môn/lần** (`haveCourse = true`); không có timeout hay retry khi nghẽn mạng. | Hỗ trợ **hàng đợi nhiều môn** (cách nhau bởi dấu phẩy/khoảng trắng), gửi tuần tự từng môn, có `AbortController` timeout 10s và tùy chọn retry (0–5 lần) cho lỗi mạng ở Temp trước khi gửi. | Phù hợp đăng ký cặp Lý thuyết + Thực hành và hạn chế lỗi khi server lag. |

---

## Xếp lịch trước khi đăng ký

Bản hiện tại bổ sung bước xếp lịch độc lập với hàng đợi. Xem [quy tắc tính tín chỉ](README.md#giới-hạn-tín-chỉ).

1. `tools.js` chuẩn hóa mã môn, tra cứu theo kỳ và báo lỗi từng môn.
2. `helper/courseSearch.js` đọc Số ĐVHT, chỗ trống và tuần học. Khi ghép LEC/LAB, số tín chỉ lấy từ môn, số chỗ lấy theo phần ít chỗ hơn.
3. `findValidSchedules` duyệt từng môn theo hạn mức 19/20, xét giờ và tuần, mở rộng từ thứ 6 đến Chủ nhật nếu cần. `creditSummary` tính tổng theo mã môn duy nhất.
4. `findBackupsForCombo` xét các lớp còn lại của cùng môn. `tools.js` hiển thị tổng tín chỉ và lý do thiếu dự phòng. Excel giữ tổng, TXT giữ mã đăng ký và số chỗ để nạp lại.
5. `popup.js` gộp lớp được chọn vào hàng đợi. Hạn mức xếp lịch không bao gồm các mã đã có từ lần nạp khác.

## 2. Chi tiết luồng xử lý mới (để đối chiếu khi debug)

```text
[popup.js]
  ├── init() ──► chrome.tabs.sendMessage(GET_CONTEXT) ──► [content-script.js]
  │                                                         └── Đọc URL + DOM lấy yearid, semesterid, studentId, curriculumId
  │
  ├── loadCaptcha() ──► sendMessage(LOAD_CAPTCHA) ──────► [content-script.js]
  │                                                         ├── POST LoadCaptcha.aspx/Temp { termVal }
  │                                                         ├── GET  LoadCaptcha.aspx?cdate=...
  │                                                         └── GET  JpegImage.aspx?t=... ──► trả Base64 về popup
  │
  └── handleRegisterAll()
        ├── sendMessage(CHECK_CAPTCHA) ──────────────────► POST LoadCaptcha.aspx/CheckCapt { captValue }
        └── Lặp từng môn trong hàng đợi:
              ├── encryptRegistrationPara(...) ──────────► [helper/crypto.js] (AES-256-CBC + Base64)
              └── sendMessage(REGISTER_CLASS) ───────────► [content-script.js]
                                                            ├── POST LoadCaptcha.aspx/Temp { termVal }
                                                            └── POST RegistrationProcessing.aspx/AddClassProcessing { encryptedPara }
```

---

## 3. Checklist khoanh vùng bug khi chạy thực tế trên MyDTU

Nếu gặp lỗi khi test trực tiếp trên cổng trường, kiểm tra theo các mục sau:

1. **Báo lỗi `"Không kết nối được với trang MyDTU. Hãy tải lại (F5) tab MyDTU."`**
   * *Nguyên nhân:* Tab MyDTU được mở **trước khi** cài/reload extension nên `content-script.js` chưa được inject vào tab đó.
   * *Khắc phục:* Nhấn F5 tải lại trang MyDTU rồi mở lại popup.

2. **Không nhận diện `curriculumId` khi mở popup**
   * *Nguyên nhân:* Mã gốc minh họa nút đăng ký dùng `onclick="Add_Click(..., studentId, curriculumId, ...)"`; selector cũ chỉ tìm `AddClass`/`DangKy` nên bỏ sót tham số này.
   * *Khắc phục:* Bản hiện tại đã dò `Add_Click` và tự lấy mã đứng ngay sau `studentId`. Không nhập mã ngành tuyển sinh thay thế. Nếu không thấy nút đăng ký có handler trên trang, mở trang danh sách lớp có nút đó rồi tải lại MyDTU; nút gửi vẫn bị khóa khi thiếu mã khung.

3. **Môn đầu tiên thành công, môn thứ 2 báo lỗi Captcha**
   * *Nguyên nhân:* Tùy đợt, server ASP.NET có thể xóa hoặc giữ Captcha trong `Session` sau 1 lần gọi `AddClassProcessing`.
   * *Khắc phục:* Nếu server xóa Captcha sau mỗi môn, cần bấm **Tải Captcha** lại cho môn tiếp theo (hoặc bổ sung bước nhập Captcha mới nếu muốn tách từng môn).

4. **`AddClassProcessing` trả về thông báo lỗi giải mã / tham số không hợp lệ**
   * *Nguyên nhân:* Kiểm tra lại thứ tự chuỗi ghép trong `popup.js`: `classRegCode,yearId,semesterId,studentId,curriculumId,captcha`, hoặc kiểm tra xem phía MyDTU có thay đổi key/IV AES hay không.
   * *Đối chiếu nhanh:* Trong bản cũ (`Helper-DTU/dist/popup.bundle.js`) và `mydtu-dangkytinchi/main.py`, thứ tự và key/IV giống hệt bản v2.0.0.
