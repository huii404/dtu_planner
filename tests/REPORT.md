# Báo cáo Fix, Nâng cấp & Benchmark Logic Xếp Lịch DTU

Tài liệu này tổng hợp toàn bộ các bản sửa lỗi, nâng cấp, suy luận thiết kế, kịch bản kiểm thử và kết quả benchmark cho module xếp lịch ([courseSearch.js](../helper/courseSearch.js), [tools.js](../tools.js), [popup.js](../popup.js)).

---

## 1. Tóm tắt các điểm đã sửa / nâng cấp

| Hạng mục | Trước đây | Sau nâng cấp | File |
|---|---|---|---|
| **Hạn mức tín chỉ kỳ hè** | Dùng chung trần 19/20 TC cho mọi kỳ | Tự nhận diện kỳ hè (`isSummerSemester`) và áp trần cứng **11 TC**. Kỳ chính giữ nguyên **19 TC** (hoặc **20 TC** khi có 1 môn GDTC). | `helper/courseSearch.js`, `tools.js` |
| **Lọc buổi `Dã Ngoại`** | Gộp dòng giờ học nên dòng giờ Dã Ngoại (VD `POS 351 B/D/F`) bị tính thành lịch cố định hàng tuần → trùng lịch ảo | Đọc song song `cells[6]` (Giờ), `cells[7]` (Phòng), `cells[8]` (Địa điểm); bỏ qua các buổi có địa điểm/phòng chứa `Dã Ngoại` và gắn `campus` vào từng buổi học. | `helper/courseSearch.js` |
| **Nhiều khoảng tuần (`weeks`)** | Chỉ parse 1 khoảng `21--30`; chuỗi `21--25, 27--30` bị lỗi thành `NaN` | `parseWeekRanges` đọc tất cả khoảng tuần và kiểm tra giao khoảng tuần thực tế (`weeksOverlap`). | `helper/courseSearch.js` |
| **Cột Tình trạng Triển khai (`cells[11]`)** | Chưa đọc | Đọc `deployStatus` từ `cells[11]` và loại lớp đã hủy / ngưng / kết thúc trong `isOpenClass`. | `helper/courseSearch.js` |
| **Ghép cặp hình thức lớp & lọc thiếu `regCode`** | Chỉ ghép `LEC` + `LAB/PRACTICE/THỰC HÀNH`; lớp `LEC` thiếu `regCode` vẫn có thể bị chọn | Mở rộng ghép `LEC` với `LAB`, `PRAC`, `SEM`, `DEM`, `DIS`, `CLC`, `EXP`, `STU`, `TUT`, `REC`, `TH` theo `sectionKey` (VD `AB` + `AB1`); ưu tiên loại phương án thiếu `regCode` khi môn đã có phương án hợp lệ. | `helper/courseSearch.js` |
| **`parseCredits`** | Neo `$` cuối chuỗi → trả về `null` nếu có chữ `"tín chỉ"` / `"ĐVHT"` | Hỗ trợ thêm hậu tố `tín chỉ`, `TC`, `ĐVHT` và phần mô tả trong ngoặc. | `helper/courseSearch.js` |
| **Ưu tiên tổng tín chỉ & thứ tự file TXT (hỗ trợ TXT 30–40 TC)** | Tối ưu theo số môn nhiều nhất → có thể chọn nhiều môn 2 TC ở cuối file thay vì môn 3–4 TC ở đầu file, dễ hụt tín chỉ | Cải tiến trực tiếp `findValidSchedules`: dùng `maxReachableCredits` (subset-sum DP) tính trần tín chỉ đạt được thực tế, tối ưu **tổng tín chỉ sát trần nhất** (19/20/11 TC), giữ nguyên thứ tự ưu tiên từ trên xuống dưới của file TXT và dừng ngay khi chạm trần (`MAX_SEARCH_NODES = 60000`). | `helper/courseSearch.js` |
| **Ưu tiên cơ sở gần cho các ca gần giờ cùng ngày** | Không xét cơ sở; `scheduleOptions` loại luôn các lớp cùng giờ khác cơ sở | **Không chặn khác cơ sở** (vẫn xếp bình thường nếu chỉ có cơ sở xa). Nhận diện đủ cụm trung tâm (`Quang Trung`, `Nguyễn Văn Linh`, `Phan Thanh`, **`Phan Văn Trị`**) và `Hòa Khánh Nam`; chạy `optimizeCampusProximity` để tự thế lớp gần cơ sở hơn khi 2 ca cùng ngày cách nhau `<= 90` phút. | `helper/courseSearch.js` |
| **Regex lưu `studentId` nhập tay** | `/^d+$/` (thiếu `\`, luôn sai với số) | Sửa thành `/^\d+$/`. | `popup.js` |

---

## 2. Suy luận thiết kế: Ưu tiên cơ sở gần (Soft Preference)

- **Tại sao KHÔNG chặn (hard constraint)?**
  Tại DTU, việc di chuyển giữa các cơ sở là đặc thù phổ biến và giảng viên thường linh động cho sinh viên vào trễ vài phút. Nếu chặn cứng, sinh viên có thể bị rớt mất môn cần học trong kỳ.
- **Cách tính khoảng cách (`classifyCampus` & `campusDistance`):**
  - `0` điểm phạt: Cùng cơ sở (VD cùng `Hòa Khánh Nam`, cùng `03 Quang Trung`), hoặc một trong hai buổi là `Online` / chưa rõ địa điểm.
  - `1` điểm phạt: Cùng cụm trung tâm Đà Nẵng (`Quang Trung` ↔ `Nguyễn Văn Linh` ↔ `Phan Thanh` ↔ `Phan Văn Trị`, cách nhau ~0.5–2 km).
  - `2` điểm phạt: Khác cụm (VD `Hòa Khánh Nam` ↔ khu vực trung tâm, cách ~8–10 km).
- **Ngưỡng thời gian `NEARBY_GAP_MIN = 90` phút:**
  Chỉ tính phạt cho 2 buổi học **cùng ngày, có giao tuần học** và cách nhau `0..90` phút (như ca 1 `07:00–09:00` nối tiếp ca 2 `09:15–11:00`). Sáng học 1 ca, tối học 1 ca (cách > 90 phút) có `0` điểm phạt.
- **Cơ chế thế lớp (`optimizeCampusProximity`):**
  Sau khi tìm được lịch đạt tối đa số môn (tôn trọng thứ tự T2–T6 → T7 → CN và hạn mức tín chỉ), thuật toán duyệt tối đa 3 lượt tối ưu cục bộ:
  1. **Tầng 0 (ưu tiên cao nhất):** Nếu có lớp **cùng khung giờ** nhưng ở cơ sở gần hơn (giảm `campusProximityPenalty`), thế ngay vào mà không làm thay đổi giờ học.
  2. **Tầng 1:** Nếu vẫn còn điểm phạt > 0, xét các lớp khác giờ của cùng môn **không trùng lịch với các môn còn lại** và không đẩy sang ngày cuối tuần xấu hơn, thế vào nếu giảm điểm phạt.
  3. Hòa điểm phạt → ưu tiên lớp còn **nhiều chỗ hơn**.

---

## 3. Cách chạy kiểm thử & benchmark

```bash
# Chạy toàn bộ unit test (8 nhóm kiểm thử)
node --test tests/scheduling.test.mjs

# Chạy benchmark hiệu năng xếp lịch (3 kịch bản, mỗi kịch bản 30 vòng lặp)
node tests/benchmark.mjs
```

---

## 4. Kết quả thực nghiệm (Node v24.16.0)

### Unit tests (`tests/scheduling.test.mjs`)
- **10/10 PASS** (tổng thời gian ~88 ms):
  1. Lọc buổi `Dã Ngoại` trên dữ liệu thật `POS 351 B` / `POS 351 D` → không trùng lịch ảo.
  2. Nhiều khoảng tuần (`21--25, 27--30` vs `26` vs `28--30`).
  3. `parseCredits` với nhiều biến thể định dạng DTU.
  4. Lọc lớp bị hủy ở cột `Tình trạng Triển khai` (`cells[11]`).
  5. Ghép `LEC` + `SEM` theo nhánh `AB` + `AB1` và bỏ qua nhánh `AA` thiếu `regCode`.
  6. Hạn mức tín chỉ kỳ chính (`19/20`) và kỳ hè (`11`).
  7. Ưu tiên cơ sở gần (`Hòa Khánh Nam`, `Quang Trung`, `Phan Thanh`, `78A Phan Văn Trị`, `Online`) mà không chặn khi chỉ có cơ sở xa.
  8. Kiểm tra regex `/^\d+$/` trong `popup.js`.
  9. Danh sách TXT > 30 TC: tự bù môn dự phòng khi môn chính hết chỗ/trùng lịch, đạt đúng `19/19` TC và bỏ qua các môn dư phía sau.
  10. Ưu tiên tổng tín chỉ cao hơn (`18` TC từ 6 môn đầu file) thay vì số môn nhiều hơn nhưng ít tín chỉ hơn (`14` TC).

### Benchmark (`tests/benchmark.mjs`)

| Kịch bản | Môn đầu vào | Môn xếp được | Tín chỉ | Điểm phạt cơ sở | Trung bình (ms) | P95 (ms) |
|---|---:|---:|---:|---:|---:|---:|
| Kỳ chính (8 môn × 15 lớp) | 8 | 8 | 19/20 | 0 | 2.286 | 5.878 |
| Kỳ chính nặng (12 môn × 25 lớp) | 12 | 8 | 20/20 | 0 | 5.246 | 6.243 |
| TXT dư 40 TC (15 môn × 15 lớp) | 15 | 8 | 20/20 | 0 | 3.062 | 3.815 |
| Kỳ hè (6 môn × 12 lớp, max 11 TC) | 6 | 4 | 11/11 | 0 | 0.801 | 0.963 |

**Nhận xét:** Sau khi chuyển tiêu chí sang tối ưu tổng tín chỉ sát trần theo thứ tự TXT, kịch bản Kỳ chính nặng tăng từ `19/20` → **`20/20` TC**, Kỳ hè tăng từ `10/11` → **`11/11` TC**, và kịch bản TXT dư **40 TC (15 môn)** đạt kịch trần **`20/20` TC** chỉ trong **3.06 ms** với `campusPenalty = 0`.
