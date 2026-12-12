# Sơ đồ cây DTU Credit Helper

Mở bản xem trước Markdown để xem sơ đồ tổng quan. Các cây chi tiết bên dưới đọc được trực tiếp trong trình soạn thảo. Tìm tên hàm bằng Ctrl+Shift+F để đi từ điều kiện đến mã nguồn.

```mermaid
graph TD
    A["DTU Credit Helper"] --> B["Tiện ích · tools.js"]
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
    C --> N["Gửi từng lớp · content-script.js"]
    N --> O["Kết quả và đối chiếu"]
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

Điểm vào là `findValidSchedules`. Mục tiêu là xếp được nhiều môn nhất trong hạn mức. Một môn có thể chiếm hai dòng trên thời khóa biểu.

```text
findValidSchedules
├─ Tạo phương án từng môn → scheduleOptions
│  ├─ Chưa biết tín chỉ → bỏ môn và báo lý do
│  ├─ isOpenClass → loại lớp đóng, hết chỗ hoặc không rõ số chỗ
│  ├─ buildCourseOptions
│  │  ├─ Có cả LEC và LAB → ghép cùng nhánh, không trùng giờ
│  │  │  └─ A + A1 → 1 môn, số chỗ bằng phần ít chỗ hơn
│  │  └─ Chỉ một loại → mỗi lớp là một lựa chọn
│  └─ Cùng toàn bộ giờ và tuần, đủ mã → ưu tiên nhiều chỗ hơn
├─ capacity → ước lượng số môn tối đa trước khi xét xung đột
│  └─ Dùng chung canAddCourse với search để kiểm tra tín chỉ
├─ search → thử theo thứ tự nhập, ngày sớm rồi ca sớm
│  ├─ Lượt 1 → thứ 2–6
│  ├─ Chưa đạt mục tiêu → lượt 2 cho phép thêm thứ 7
│  ├─ Vẫn thiếu → lượt 3 cho phép Chủ nhật, giữ lịch nhiều môn nhất
│  └─ Khi thử mỗi phương án
│     ├─ Vượt tín chỉ hoặc đã có một môn thể dục và định thêm môn thể dục → bỏ
│     ├─ Có buổi ngoài phạm vi ngày đang thử → thử lớp khác
│     ├─ hasScheduleConflict → cùng thứ và chồng giờ?
│     │  ├─ Không, kể cả hai ca nối tiếp → có thể xếp
│     │  ├─ Có, nhưng hai khoảng tuần tách biệt → có thể xếp
│     │  └─ Có, tuần giao nhau hoặc chưa rõ → thử lớp khác
│     └─ Thử môn tiếp theo, quay lui nếu cần, có thể bỏ qua môn
└─ renderScheduleResults → tổng tín chỉ, môn bị bỏ, lý do và lịch
```

### Nhánh tín chỉ

```text
canAddCourse → kiểm tra khi thêm một môn
├─ isPhysicalEducation → mã ES kèm số, khác ES 100, đúng 1 tín chỉ?
│  ├─ Có, lịch đã có thể dục → bỏ phương án này dù còn dư tín chỉ
│  └─ Có, chưa có thể dục → cho phép tổng mới đến 20
└─ Môn thông thường
   ├─ Lịch đã có thể dục → tổng mới tối đa 20
   └─ Lịch chưa có thể dục → tổng mới tối đa 19
```

**Phạm vi:** mỗi lần xếp lịch độc lập. `creditSummary` gộp theo mã môn khi tính tổng cho giao diện và Excel. Hàng đợi gộp từ nhiều nguồn và các môn đã đăng ký trước trên MyDTU chưa được tính chung.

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

[popup.js](popup.js) điều phối popup và trang riêng. [content-script.js](content-script.js) đọc ngữ cảnh MyDTU.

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
└─ addCourseCodes → từ Tiện ích hoặc Nạp TXT
   ├─ syncTerm → chặn nếu khác kỳ đã xác định
   ├─ parseRegistrationTxt → kiểm tra định dạng, mã trùng và dự phòng
   ├─ Giữ lớp đã thành công hoặc cần đối chiếu
   └─ Chỉnh thứ tự, chọn dự phòng, kiểm tra lại khi hàng đợi thay đổi
```

## Đăng ký

```text
handleRegisterAll
├─ Thiếu dữ liệu, sai ngữ cảnh, thiếu Captcha hoặc còn unknown → dừng
├─ CHECK_CAPTCHA không đạt → dừng
└─ Lần lượt từng lớp chưa thành công → submitCourse
   ├─ Lưu running → registerWithRetry → handleRegisterClass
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
| Phản hồi đăng ký | `classifyResult`, `submitCourse`, `handleRegisterAll` |

Chạy `node --test test/credits.test.mjs` để kiểm tra nhánh tín chỉ. Xem [hướng dẫn sử dụng](README.md), [bảng tra lỗi](DANG_KY.md#bảng-tra-lỗi) và [so sánh với bản cũ](COMPARISON.md).
