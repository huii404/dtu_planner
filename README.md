# DTU Credit Helper

Tra cứu lớp từ Courses, xếp lịch và quản lý hàng đợi đăng ký cá nhân trên MyDTU. Xem [Hướng dẫn đăng ký, nhật ký và xử lý lỗi](DANG_KY.md) trước khi sử dụng. Nút Đăng ký gửi yêu cầu thật từ phiên đăng nhập hiện tại.

**[Sơ đồ cây chức năng, điều kiện và vị trí sửa code](SO_DO.md)**

## Giới hạn tín chỉ

**Tìm & Xếp lịch** cho phép tối đa **19 tín chỉ** thông thường. Có thể chọn **một môn thể dục 1 tín chỉ** để đạt **20 tín chỉ**. Kiểm tra hạn mức cá nhân và các môn đã đăng ký trên MyDTU trước khi gửi.

| Danh sách | Kết quả |
|---|---|
| 19 tín chỉ thường + 1 tín chỉ thường | Chọn tổ hợp tối đa 19 tín chỉ |
| 19 tín chỉ thường + ES 101 (1 tín chỉ) | Cho phép 20 tín chỉ |
| CS 464 gồm 2 LEC + 1 LAB | Tính 3 tín chỉ một lần |

Nguồn là ô bên cạnh **Số ĐVHT** trong trang chi tiết từng môn trên Courses. Môn chưa đọc được số tín chỉ sẽ bị bỏ qua và có thông báo. Nhận diện thể dục theo mã ES kèm số, đúng 1 tín chỉ, loại ES 100 (quốc phòng). Lớp dự phòng thay thế lớp chính nên không cộng thêm tín chỉ.

Tổng chỉ bao gồm lịch vừa xếp. Khi gộp nhiều lịch, nhập TXT hoặc giữ lớp cũ trong hàng đợi, hãy cộng cả những môn ngoài lịch này. TXT đăng ký vẫn dùng định dạng `DTU-REG/2`, trong đó `@n` là số chỗ.

## Quy trình xếp lịch

Nhập TXT mã môn ở **Tiện ích**, chọn **Tìm & Xếp lịch** rồi tải **Excel + TXT (.zip)**. Đọc [cách nạp TXT ưu tiên ít chỗ](DANG_KY.md#từ-txt-mã-môn-tới-excel-và-txt-đăng-ký) để dùng lại kết quả tại tab Đăng ký.

1. Tra cứu từng mã môn riêng, lấy các lớp từ trang chi tiết môn học.
2. Gộp mã môn viết khác nhau như `DS371` và `DS 371`. Loại dòng lặp theo mã đăng ký và loại lớp để giữ đủ LEC/LAB dùng chung mã.
3. Lọc chỗ được áp dụng mặc định: chỉ nhận lớp có số chỗ parse được và lớn hơn 0. Số âm, 0, hoặc không rõ sẽ bị loại vì không thể xác nhận lớp còn chỗ.
4. Với môn chỉ có LEC (ví dụ POS 351), mỗi lớp LEC là một phương án thay thế. Chọn đúng một phương án cho môn.
5. Với môn có cả LEC và LAB, ghép lớp theo mã nhánh cuối sau khi bỏ chữ số cuối: A+A1, BIS+BIS1. Mỗi cặp là một phương án; không chọn LEC/LAB riêng hoặc nhiều lớp cùng môn.
6. Tính số môn tối đa có thể xếp trong hạn mức trước khi xét trùng giờ. Thử đạt số môn đó từ thứ 2 đến thứ 6, sau đó mở rộng đến thứ 7, cuối cùng đến Chủ nhật. Nếu vẫn thiếu, giữ lịch nhiều môn nhất tìm được trên cả tuần. Duyệt môn theo thứ tự nhập, ưu tiên ngày sớm rồi ca sớm. Mục tiêu là số môn, nên tổng tín chỉ có thể thấp hơn hạn mức.
7. Nếu hai phương án có cùng toàn bộ giờ và tuần học, ưu tiên phương án còn nhiều chỗ hơn (lấy số nhỏ nhất của cặp LEC/LAB). Hai ca trùng giờ vẫn xếp được nếu khoảng tuần tách biệt, ví dụ `21--25` và `26--30`. Nếu thiếu hoặc không đọc được tuần, vẫn tính trùng giờ. Khi có xung đột, thử lớp kế tiếp để xếp được nhiều môn nhất.
8. Chỉ so sánh lịch tuần chuẩn `T2`–`T7`/`CN`. Bỏ phần học bù theo ngày, tuần hủy và các ghi chú lịch học bù, bổ sung, dã ngoại. Một lịch chỉ có ngày học cụ thể mà không có lịch tuần không đủ dữ liệu để kiểm tra xung đột tuần.
9. Kết quả và file xuất là **danh sách chính đã lọc**: mỗi môn chỉ còn lớp đã chọn; các lớp ứng viên khác không xuất hiện trong danh sách này. Với môn còn `<= 5` chỗ, hệ thống gợi ý thêm tối đa một lớp **backup** (ưu tiên cùng giờ học, nhiều chỗ hơn lớp chính và không trùng các môn khác).

## Các điểm quan trọng khi sửa

- Không thay `findValidSchedules` bằng việc chỉ chọn lớp đầu tiên hoặc chỉ trả một tổ hợp bất kỳ.
- Không tạo tổ hợp chứa hai lớp khác nhau của cùng một môn, ngoại trừ đúng một cặp LEC+LAB đã ghép.
- Không ghép chỉ dựa vào chữ cái đầu: các nhánh như `BIS` và `BIS1` cần được giữ nguyên tiền tố trước khi bỏ số cuối.
- Khử hàng lặp theo `regCode` và `type` trước khi tạo lựa chọn để dữ liệu giảng viên không nhân đôi tổ hợp.
- Khi bật lọc chỗ, giá trị `null` không được xem là còn chỗ.
- Xung đột khoảng giờ dùng điều kiện nửa mở: `startA < endB && startB < endA`; hai ca nối tiếp đúng mốc không trùng.
- Với môn còn tối đa 5 chỗ, xem lý do thiếu dự phòng ngay dưới mã lớp trong tab Tiện ích.

## Các hàm chính

- `fetchClassesForCourse` và `parseCredits`: đọc số tín chỉ trên trang chi tiết và tải các dòng lớp. Khi DTU đổi giao diện, kiểm tra `span.title` và ô `td` kế tiếp.
- `creditLimit`, `isPhysicalEducation`, `creditSummary` trong [helper/courseSearch.js](helper/courseSearch.js) quản lý hạn mức, ngoại lệ và tổng hiển thị. `capacity` trong `findValidSchedules` bỏ qua nhánh không thể đạt mục tiêu. Chỉ sắp theo số tín chỉ để ước lượng, vẫn duyệt theo thứ tự người dùng nhập.
- `uniqueClasses`: loại dòng trùng mã đăng ký.
- `buildCourseOptions`: tạo các lựa chọn đơn hoặc cặp LEC/LAB.
- `parseScheduleSessions`: parse giờ tuần và bỏ ghi chú lịch đặc biệt.
- `findValidSchedules`: backtracking theo thứ tự môn, ưu tiên ngày/ca sớm và trả lịch chính cùng dữ liệu đã lọc.
- `findBackupsForCombo`: tìm lớp dự phòng nhiều chỗ hơn cho các môn `<= 5` chỗ, ưu tiên lớp cùng giờ và không trùng lịch.
- `buildTxtExport` / `buildExcelExport`: xuất lịch đã chọn dạng văn bản (kèm chú thích `# Backup:` nếu có) hoặc Excel có định dạng, cột tự căn độ rộng và lịch sắp theo thứ.

## Kiểm thử và bảo trì

Chạy `node --test test/credits.test.mjs` bằng Node.js 24 tại thư mục dự án. Bộ test dùng dữ liệu mô phỏng, không gửi yêu cầu đăng ký. Sau khi sửa giao diện, reload extension, tìm lại lịch và đối chiếu tổng tín chỉ trên tab Tiện ích với ghi chú Excel. Xem thêm [luồng xử lý](COMPARISON.md) và [bảng tra lỗi](DANG_KY.md#bảng-tra-lỗi).

## Tham khảo quy trình DTU

- [Courses.duytan.edu.vn](https://courses.duytan.edu.vn/)
- [Sổ tay sinh viên DTU, mục đăng ký tín chỉ](https://med.duytan.edu.vn/media/63764/so-tay-sv-khoa-y.pdf#page=6): lập lịch dự kiến, lấy mã đăng ký lớp, kiểm tra trùng giờ/lịch và chỗ còn.
- [Thông báo đăng ký HK I 2026–2027](https://files01.duytan.edu.vn/svruploads/ktienghan-duytan/uploads/files/639224660457890797-Thong-bao-ve-viec-dang-ky-hoc-phan-HK-I-NH-26-27.pdf#page=3): yêu cầu sinh viên tự kiểm tra lịch; nêu giới hạn việc dùng công cụ bên thứ ba để đăng ký.

Hãy tuân thủ quy định của trường về công cụ bên thứ ba và kiểm tra kết quả trên MyDTU.

