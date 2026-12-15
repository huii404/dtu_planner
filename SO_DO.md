# Sơ đồ cây DTU Planner

Mở bản xem trước Markdown để xem sơ đồ tổng quan. Các cây chi tiết bên dưới đọc được trực tiếp trong trình soạn thảo. Tìm tên hàm bằng Ctrl+Shift+F để đi từ điều kiện đến mã nguồn.

```mermaid
graph TD
    A["DTU Planner"] --> B["Tiện ích · tools.js"]
    A --> C["Đăng ký · popup.js"]
    B --> D["Tra cứu môn và lớp"]
    B --> E["Xếp lịch · courseSearch.js"]
    B --> F["Xuất lịch"]
    E --> G["Chỗ và cặp LEC/LAB"]
    E --> H["Tín chỉ và thể dục"]
    E --> I["Thứ, giờ và tuần"]
    E --> J["Dự phòng"]
    F --> K["Excel · TXT · ZIP"]
    C --> L["Nhận diện MyDTU"]
    C --> M["Hàng đợi và lưu trữ"]
    C --> N["Theo dõi · storage"]
    N --> P["Vòng đăng ký · content-script.js"]
    P --> O["Kết quả và đối chiếu"]
```

[Tra cứu](#tra-cứu) · [Xếp lịch](#xếp-lịch) · [Dự phòng và xuất tệp](#dự-phòng-và-xuất-tệp) · [Hàng đợi](#hàng-đợi) · [Đăng ký](#đăng-ký) · [Bảo trì](#bảo-trì)

## Tra cứu

[tools.js](tools.js) gọi [helper/courseSearch.js](helper/courseSearch.js) trên trang Courses công khai.

```text
Tìm & Xếp lịch
├─ loadToolsOptions → chọn năm, kỳ
├─ parseCourseInputList → subjectKey → DS371 và DS 371 chỉ tra một lần
└─ fetchClassesForCourse → tra từng môn
   ├─ Lỗi mạng → báo mã lỗi, tiếp tục xử lý các môn khác
   ├─ findCourseInfo → khớp đúng mã môn → lấy courseid
   │  └─ Không khớp → không có lớp để xếp
   └─ Trang chi tiết môn
      ├─ parseCredits → Số ĐVHT của cả môn, ví dụ 3 (2 LEC + 1 LAB) → 3
      ├─ extractRegistrationCode → mã đăng ký, không dùng classid
      ├─ parseSlotCount → số chỗ còn lại
      └─ parseScheduleSessions → thứ, giờ bắt đầu/kết thúc, khoảng tuần
```

## Xếp lịch

[findValidSchedules](helper/courseSearch.js) trả về một lịch đề xuất. Tiện ích tra cứu toàn bộ danh sách trước khi chọn môn.

1. Gộp mã môn trùng. Chỉ nhận môn có 1–4 tín chỉ nguyên, lớp còn chỗ, có giờ học và mã đăng ký hợp lệ.
2. Ghép LEC và lớp đi kèm theo nhánh, ví dụ AB với AB1. Loại cặp trùng giờ. Trừ tuần hủy theo từng thứ và bỏ buổi dã ngoại khỏi lịch tuần.
3. Tính trần khả thi theo tín chỉ trước khi xét giờ. Thử tổng cao trước rồi ưu tiên môn đứng trước trong TXT. Với mỗi tập môn, thử xếp môn ít lựa chọn lớp trước.
4. Chỉ xem là trùng nếu cùng thứ, giao giờ và giao tuần. Khi thiếu tuần, coi như có thể giao tuần. Hai ca chỉ chạm giờ kết thúc không trùng.
5. Khi đã chọn được tập môn, thử kết thúc tuần học vào thứ 6 rồi thứ 7. Có thể đổi sang cơ sở gần hơn nếu vẫn giữ lịch. Khoảng cách không chặn môn.
6. Khi chạm giới hạn 60.000 bước, trả lịch tốt nhất đã tìm thấy và cảnh báo. explainExclusion giải thích theo lịch được chọn.

### Nhánh tín chỉ

Kỳ hè tối đa 11 TC. Kỳ chính tối đa 19 TC hoặc 20 TC nếu có một môn ES 1 TC, trừ ES 100. Tính theo môn, không cộng lặp LEC và LAB. Không cộng các môn đăng ký ngoài lịch.

## Dự phòng và xuất tệp

```text
setExports
├─ registrationPlan → gộp theo mã đăng ký, ưu tiên ít chỗ trước
├─ findBackupsForCombo
│  ├─ Còn trên 5 chỗ → không tự đề xuất
│  └─ Còn 1–5 chỗ → xét phương án khác cùng môn
│     ├─ Mã khác, nhiều chỗ hơn, đủ lịch, không trùng môn khác
│     ├─ Ưu tiên cùng giờ và tuần, sau đó nhiều chỗ hơn
│     └─ Không tìm được → hiện lý do dưới mã lớp
├─ Excel → lịch, tuần, tổng tín chỉ và ghi chú
├─ TXT → cần đủ một mã đăng ký cho mỗi môn, @ là số chỗ
├─ ZIP → Excel + TXT khi xuất được cả hai
└─ Nạp vào Đăng ký → chuyển phương án và dữ liệu lớp sang popup.js
```

## Hàng đợi

[popup.js](popup.js) quản lý giao diện. [content-script.js](content-script.js) đọc ngữ cảnh và giữ vòng đăng ký để giao diện có thể đóng.

```text
init → khóa dtu-queue → một cửa sổ điều phối
├─ extractPageContext
│  ├─ Ưu tiên kỳ trên URL → liên kết đăng ký → liên kết khác cùng miền
│  ├─ Có nhiều kỳ phù hợp → chặn gửi, yêu cầu mở đúng kỳ
│  └─ Đọc mã sinh viên, mã khung → cho nhập mã sinh viên nếu thiếu
├─ restoreQueue / savePrefs
│  ├─ Thiếu thông tin → bản nháp theo tab trong storage.session
│  ├─ Đủ thông tin → storage.local theo sinh viên, khung, năm, kỳ
│  └─ Đang gửi khi gián đoạn → unknown khi mở lại
├─ addCourseCodes → từ Tiện ích hoặc Nạp TXT
   ├─ syncTerm → chặn nếu khác kỳ đã xác định
   ├─ parseRegistrationTxt → kiểm tra định dạng, mã trùng và dự phòng
   ├─ Giữ lớp đã thành công hoặc cần đối chiếu
   └─ Chỉnh thứ tự, chọn dự phòng, kiểm tra lại khi hàng đợi thay đổi
└─ Theo dõi content script qua storage; popup đóng không dừng lượt
```

## Đăng ký

```text
popup → START_REGISTRATION → content-script.js → helper/registration.js
├─ Thiếu dữ liệu, sai ngữ cảnh, thiếu Captcha hoặc còn unknown → dừng
├─ CHECK_CAPTCHA không đạt → dừng
└─ Lần lượt từng lớp chưa thành công
   ├─ navigator.locks ngăn tab MyDTU khác chạy đồng thời
   ├─ Lưu running → mã hóa → handleRegisterClass
   │  ├─ Kiểm tra lại ngữ cảnh
   │  ├─ Temp → chỉ thử lại lỗi mạng hoặc timeout, tối đa 0–5 lần theo cài đặt
   │  └─ Temp xác nhận → AddClassProcessing → classifyResult
   └─ Xử lý kết quả
      ├─ ok → lưu thành công, tiếp tục
      ├─ full → có dự phòng và allowedBackup còn hợp lệ?
      │  ├─ Có → thử một lớp dự phòng, ghi nhật ký cả hai mã
      │  │  ├─ ok → giữ mã dự phòng
      │  │  ├─ unknown → giữ mã vừa gửi, dừng để đối chiếu
      │  │  └─ Lỗi khác → khôi phục lớp chính, xử lý theo loại lỗi
      │  └─ Không → giữ lớp chính và tiếp tục
      ├─ rejected → ghi nhận lỗi, tiếp tục
      ├─ unknown → dừng, đối chiếu trên MyDTU trước khi gửi lại
      └─ Lỗi khác → dừng lượt, xem thông báo và nhật ký
```

## Bảo trì

| Muốn thay đổi | Nơi kiểm tra |
|---|---|
| Hạn mức, mã thể dục | `creditLimit`, `isPhysicalEducation`, `canAddCourse`, `creditSummary` |
| Ưu tiên ngày và giờ | `findValidSchedules`, `compareOptions`, `hasScheduleConflict` |
| Ngưỡng dự phòng | `findBackupsForCombo`, `setExports` và `addCourseCodes` |
| Định dạng TXT | `buildTxtExport` và `parseRegistrationTxt` |
| Phản hồi đăng ký | `classifyResult`, `runRegistration` |

Chạy `node tests/review-scheduling.test.mjs` để kiểm tra nhánh tín chỉ. Xem [hướng dẫn PDF](output/pdf/DTU-Planner.pdf), [hướng dẫn sử dụng](README.md), [bảng tra lỗi](DANG_KY.md#bảng-tra-lỗi) và [so sánh với bản cũ](COMPARISON.md).
