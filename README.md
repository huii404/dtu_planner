# DTU Credit Helper

Tra cứu lớp từ Courses, xếp lịch và quản lý hàng đợi đăng ký cá nhân trên MyDTU. Xem [Hướng dẫn đăng ký, nhật ký và xử lý lỗi](DANG_KY.md) trước khi sử dụng. Nút Đăng ký gửi yêu cầu thật từ phiên đăng nhập hiện tại.

## Quy trình xếp lịch

Nhập TXT mã môn ở **Tiện ích**, chọn **Tìm & Xếp lịch** rồi tải **Excel + TXT (.zip)**. Đọc [cách nạp TXT ưu tiên ít chỗ](DANG_KY.md#từ-txt-mã-môn-tới-excel-và-txt-đăng-ký) để dùng lại kết quả tại tab Đăng ký.

1. Tra cứu từng mã môn riêng, lấy các lớp từ trang chi tiết môn học.
2. Gộp các dòng mô tả cùng một mã đăng ký. DTU có thể lặp lớp theo từng giảng viên; mã đăng ký là định danh lớp để loại trùng.
3. Lọc chỗ được áp dụng mặc định: chỉ nhận lớp có số chỗ parse được và lớn hơn 0. Số âm, 0, hoặc không rõ sẽ bị loại vì không thể xác nhận lớp còn chỗ.
4. Với môn chỉ có LEC (ví dụ POS 351), mỗi lớp LEC là một phương án thay thế. Chọn đúng một phương án cho môn.
5. Với môn có cả LEC và LAB, ghép lớp theo mã nhánh cuối sau khi bỏ chữ số cuối: A+A1, BIS+BIS1. Mỗi cặp là một phương án; không chọn LEC/LAB riêng hoặc nhiều lớp cùng môn.
6. Duyệt môn theo thứ tự người dùng nhập. Trong mỗi môn, ưu tiên lớp có ngày học tuần sớm nhất; cùng ngày thì ưu tiên ca sớm nhất. Các ca chuẩn gồm 07:00, 09:15, 13:00, 15:15 và 17:45.
7. Nếu lớp đang thử bị trùng giờ với lớp đã chọn, quay lui và thử lớp kế tiếp. Chọn lịch bao phủ nhiều môn nhất; nếu xếp đủ được tất cả môn, lấy lịch đầu tiên theo thứ tự ưu tiên trên.
8. Chỉ so sánh lịch tuần chuẩn `T2`–`T7`/`CN`. Bỏ phần học bù theo ngày, tuần hủy và các ghi chú lịch học bù, bổ sung, dã ngoại. Một lịch chỉ có ngày học cụ thể mà không có lịch tuần không đủ dữ liệu để kiểm tra xung đột tuần.
9. Kết quả và file xuất là **danh sách chính đã lọc**: mỗi môn chỉ còn lớp đã chọn; các lớp ứng viên khác không xuất hiện trong danh sách này. Với môn còn `<= 5` chỗ, hệ thống gợi ý thêm tối đa một lớp **backup** (ưu tiên cùng giờ học, nhiều chỗ hơn lớp chính và không trùng các môn khác).

## Các điểm quan trọng khi sửa

- Không thay `findValidSchedules` bằng việc chỉ chọn lớp đầu tiên hoặc chỉ trả một tổ hợp bất kỳ.
- Không tạo tổ hợp chứa hai lớp khác nhau của cùng một môn, ngoại trừ đúng một cặp LEC+LAB đã ghép.
- Không ghép chỉ dựa vào chữ cái đầu: các nhánh như `BIS` và `BIS1` cần được giữ nguyên tiền tố trước khi bỏ số cuối.
- Khử hàng lặp theo `regCode` trước khi tạo lựa chọn để dữ liệu giảng viên không nhân đôi tổ hợp.
- Khi bật lọc chỗ, giá trị `null` không được xem là còn chỗ.
- Xung đột khoảng giờ dùng điều kiện nửa mở: `startA < endB && startB < endA`; hai ca nối tiếp đúng mốc không trùng.
- Nguồn chỉ cho biết giờ tuần và các ghi chú học bù/tuần hủy. Không suy luận giờ học bù thành lịch cố định.

## Các hàm chính

- `fetchClassesForCourse`: tìm đúng mã môn và tải toàn bộ các dòng lớp.
- `uniqueClasses`: loại dòng trùng mã đăng ký.
- `buildCourseOptions`: tạo các lựa chọn đơn hoặc cặp LEC/LAB.
- `parseScheduleSessions`: parse giờ tuần và bỏ ghi chú lịch đặc biệt.
- `findValidSchedules`: backtracking theo thứ tự môn, ưu tiên ngày/ca sớm và trả lịch chính cùng dữ liệu đã lọc.
- `findBackupsForCombo`: tìm lớp dự phòng nhiều chỗ hơn cho các môn `<= 5` chỗ, ưu tiên lớp cùng giờ và không trùng lịch.
- `buildTxtExport` / `buildExcelExport`: xuất lịch đã chọn dạng văn bản (kèm chú thích `# Backup:` nếu có) hoặc Excel có định dạng, cột tự căn độ rộng và lịch sắp theo thứ.

## Tham khảo quy trình DTU

- [Courses.duytan.edu.vn](https://courses.duytan.edu.vn/)
- [Sổ tay sinh viên DTU, mục đăng ký tín chỉ](https://med.duytan.edu.vn/media/63764/so-tay-sv-khoa-y.pdf#page=6): lập lịch dự kiến, lấy mã đăng ký lớp, kiểm tra trùng giờ/lịch và chỗ còn.
- [Thông báo đăng ký HK I 2026–2027](https://files01.duytan.edu.vn/svruploads/ktienghan-duytan/uploads/files/639224660457890797-Thong-bao-ve-viec-dang-ky-hoc-phan-HK-I-NH-26-27.pdf#page=3): yêu cầu sinh viên tự kiểm tra lịch; nêu giới hạn việc dùng công cụ bên thứ ba để đăng ký.

Hãy tuân thủ quy định của trường về công cụ bên thứ ba và kiểm tra kết quả trên MyDTU.

