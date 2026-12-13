# DTU Planner

Tiện ích Chrome giúp sinh viên Duy Tân tra cứu lớp, xếp thời khóa biểu và chuẩn bị danh sách đăng ký trên MyDTU. Phiên bản 2.1.0.

[Hướng dẫn PDF](../output/pdf/DTU-Planner.pdf) · [Đăng ký và xử lý lỗi](../DANG_KY.md) · [Sơ đồ mã nguồn](../SO_DO.md)

## Cài đặt

- Tải mã nguồn từ GitHub bằng Code > Download ZIP rồi giải nén. Nếu đã có bản sao Git, mở thư mục dự án.
- Mở chrome://extensions, bật Chế độ dành cho nhà phát triển và chọn Tải tiện ích đã giải nén. Chọn thư mục chứa manifest.json. Không cần chạy lệnh build.
- Ghim DTU Planner lên thanh công cụ. Sau mỗi lần cập nhật, bấm Tải lại trên thẻ tiện ích rồi tải lại trang MyDTU.

## Tính năng

- Tra cứu lớp theo năm học, học kỳ và mã môn. Đọc giờ, tuần, phòng, cơ sở, giảng viên và số chỗ còn tại thời điểm tra cứu.
- Xếp lịch theo tổng tín chỉ và thứ tự ưu tiên. Ghép lý thuyết với thực hành, xét tuần hủy và ưu tiên cơ sở gần khi hai ca cách nhau tối đa 90 phút.
- Giải thích môn bị loại, ví dụ hết chỗ, thiếu lớp cùng nhóm hoặc trùng giờ với một lớp đã chọn.
- Xuất Excel để xem lịch, TXT để nạp mã đăng ký hoặc ZIP chứa cả hai tệp.
- Sắp xếp hàng đợi theo số chỗ, chọn lớp dự phòng, lưu tiến độ và xem nhật ký từng lớp.

## Trước khi sử dụng

Đây là tiện ích độc lập. Hãy kiểm tra quy định của trường về công cụ bên thứ ba trước khi dùng. Nút Đăng ký gửi yêu cầu thật từ phiên MyDTU của bạn. Việc tìm lịch, tải tệp hoặc nạp danh sách chưa gửi đăng ký.

## Xếp lịch

- Mở DTU Planner, chọn Tiện ích và kiểm tra Năm học, Học kỳ. Kỳ được gợi ý theo ngày nên có thể khác kỳ bạn muốn đăng ký.
- Nhập mã môn cách nhau bằng dấu phẩy, ví dụ POS 351, ENG 337, CS 464. Hoặc bấm .txt để đọc tệp có một mã mỗi dòng. Dòng bắt đầu bằng # được bỏ qua.
- Đặt môn quan trọng lên đầu và môn thay thế ở cuối. Có thể nhập danh sách 30–40 tín chỉ. Tiện ích tra cứu tất cả mã trước khi chọn lịch.
- Bấm Tìm & Xếp lịch. Đọc tổng tín chỉ, các môn bị loại và lịch từng buổi. Mở Excel để xem lại trước khi nạp danh sách.

## Giới hạn tín chỉ

- Kỳ chính tối đa 19 tín chỉ, hoặc 20 khi có một môn thể dục 1 tín chỉ. Tiện ích nhận diện theo mã ES kèm số, trừ ES 100. Kỳ hè tối đa 11 tín chỉ.
- Chỉ xếp môn có số tín chỉ nguyên từ 1 đến 4. Một cặp LEC và LAB cùng môn chỉ tính tín chỉ một lần. Không áp dụng học vượt hay hạn mức riêng của hệ quốc tế.
- Tổng chỉ tính lịch vừa xếp. Hãy đối chiếu với môn đã đăng ký, hàng đợi cũ, môn tiên quyết và hạn mức cá nhân trên MyDTU.

## Cách đọc kết quả

- Nếu hiện 6/8 môn và 14/19 tín chỉ, hai môn chưa được chọn. Xem lý do từng môn trước khi bổ sung mã khác. Số 19 là trần của lịch, không phải số tín chắc chắn đạt được.
- Hai lớp cùng giờ có thể học nếu khác tuần. Ví dụ lớp học tuần 21–30 và hủy tuần 26–28 sẽ còn tuần 21–25 và 29–30. Kiểm tra riêng lịch bù và dã ngoại trên trang trường.
- Khi cùng tổng tín chỉ, môn đầu danh sách được ưu tiên. Nếu có cảnh báo giới hạn tìm kiếm, lịch có thể chưa tối ưu. Thử rút gọn danh sách rồi xếp lại.

## Nạp danh sách và đăng ký

- Đăng nhập MyDTU, mở trang đăng ký môn học có danh sách lớp. Bấm Mở trang riêng trong tiện ích và giữ tab MyDTU gốc mở.
- Từ kết quả ở Tiện ích, bấm Nạp vào Đăng ký. Nếu đã lưu TXT đăng ký, vào Đăng ký và bấm Nạp TXT. Tệp này chứa mã lớp dài, khác tệp mã môn dùng để tìm lịch.
- Kiểm tra sinh viên, năm, kỳ và từng mã lớp. Bấm Ít chỗ trước để sắp xếp lại hàng đợi. Số sau @ là số chỗ lúc tra cứu, có thể đã thay đổi.
- Xem lớp dự phòng gợi ý cho lớp còn tối đa 5 chỗ. Khi lớp chính đầy, tiện ích có thể gửi lớp dự phòng đã chọn. Chọn Không tự đổi lớp nếu muốn tự quyết định.
- Khi được phép đăng ký, bấm Tải lại để lấy ảnh, tự nhập Captcha và bấm Đăng ký. Theo dõi Nhật ký đăng ký và kiểm tra kết quả cuối trên MyDTU.

## Nếu gặp lỗi

- Không đọc được thông tin sinh viên hoặc học kỳ, hãy kiểm tra phiên đăng nhập, mở đúng trang có nút đăng ký và tải lại tab MyDTU.
- Nếu mất kết nối hoặc thấy trạng thái cần đối chiếu, kiểm tra danh sách lớp đã đăng ký trên MyDTU trước khi thử lại. Xóa một dòng trong tiện ích không hủy lớp trên hệ thống trường.
- Hàng đợi và nhật ký được lưu trong trình duyệt. Không chia sẻ tệp đăng ký, ảnh Captcha, mã sinh viên hoặc dữ liệu phiên đăng nhập khi báo lỗi.

## Kiểm thử và bảo trì

Dùng Node.js 24 tại thư mục dự án. Ba lệnh sau chạy cục bộ với dữ liệu mô phỏng, không gửi đăng ký.

~~~sh
node tests/review-scheduling.test.mjs
node tests/exhaustive.mjs
node tests/review-benchmark.mjs
~~~

Xem [luồng xử lý](SO_DO.md), [bảng tra lỗi](DANG_KY.md#bảng-tra-lỗi) và [đối chiếu các bản cũ](COMPARISON.md).

## Tham khảo
