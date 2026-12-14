# DTU Planner

Tiện ích Chrome giúp sinh viên Duy Tân tra cứu lớp, xếp thời khóa biểu và chuẩn bị danh sách đăng ký trên MyDTU. Phiên bản 2.1.0.

[Hướng dẫn PDF](output/pdf/DTU-Planner.pdf) · [Đăng ký và xử lý lỗi](DANG_KY.md) · [Sơ đồ mã nguồn](SO_DO.md)

## Cài đặt

- Tải mã nguồn từ GitHub bằng **Code > Download ZIP** rồi giải nén (nếu đã có bản sao Git, mở trực tiếp thư mục dự án).
- Mở `chrome://extensions` (hoặc `coccoc://extensions`, `edge://extensions`), bật **Chế độ dành cho nhà phát triển** và chọn **Tải tiện ích đã giải nén**. Chọn đúng thư mục chứa `manifest.json`. Không cần chạy lệnh build.
- Ghim **DTU Planner** lên thanh công cụ. Sau mỗi lần cập nhật, bấm **Tải lại** trên thẻ tiện ích rồi tải lại trang MyDTU.

![Tải ZIP từ GitHub](img/guide/01_download_zip.png)
![Tải tiện ích đã giải nén](img/guide/03_load_extension.png)

## Tính năng

- Tra cứu lớp theo năm học, học kỳ và mã môn. Đọc giờ, tuần, phòng, cơ sở, giảng viên và số chỗ còn tại thời điểm tra cứu.
- Xếp lịch theo tổng tín chỉ và thứ tự ưu tiên. Ghép lý thuyết với thực hành, xét tuần hủy và ưu tiên cơ sở gần khi hai ca cách nhau tối đa 90 phút.
- Giải thích môn bị loại, ví dụ hết chỗ, thiếu lớp cùng nhóm hoặc trùng giờ với một lớp đã chọn.
- Xuất Excel để xem lịch, TXT để nạp mã đăng ký hoặc ZIP chứa cả hai tệp.
- Sắp xếp hàng đợi theo số chỗ, chọn lớp dự phòng, lưu tiến độ và xem nhật ký từng lớp.

## Trước khi sử dụng

Đây là tiện ích độc lập. Hãy kiểm tra quy định của trường về công cụ bên thứ ba trước khi dùng. Nút Đăng ký gửi yêu cầu thật từ phiên MyDTU của bạn. Việc tìm lịch, tải tệp hoặc nạp danh sách chưa gửi đăng ký.

## Xếp lịch

- Mở DTU Planner, chọn tab **Tiện ích** (có thể tra cứu và xếp lịch từ bất kỳ tab nào, trước khi mở MyDTU) và kiểm tra **Năm học**, **Học kỳ**. Kỳ được gợi ý theo ngày nên có thể khác kỳ bạn muốn đăng ký.
- Nhập mã môn cách nhau bằng dấu phẩy, ví dụ `POS 351, ENG 337, CS 464`. Hoặc bấm **.txt** để đọc tệp có một mã mỗi dòng. Dòng bắt đầu bằng `#` được bỏ qua.
- Đặt môn quan trọng lên đầu và môn thay thế ở cuối. Có thể nhập danh sách 30–40 tín chỉ. Tiện ích tra cứu tất cả mã trước khi chọn lịch.
- Bấm **Tìm & Xếp lịch**. Đọc tổng tín chỉ, các môn bị loại và lịch từng buổi. Bấm **Excel + TXT (.zip)** (giải nén để lấy file Excel và `dang_ky_dtu.txt`) hoặc **Excel** để xem lại trước khi nạp danh sách.

![Giao diện 2 tab DTU Planner](img/guide/04_tabs_overview.png)
![Nạp tệp mã môn .txt](img/guide/05_course_txt_and_import.png)
![Kết quả xếp lịch đề xuất](img/guide/06_schedule_result.png)

## Giới hạn tín chỉ

- Kỳ chính tối đa 19 tín chỉ, hoặc 20 khi có một môn thể dục 1 tín chỉ. Tiện ích nhận diện theo mã ES kèm số, trừ ES 100. Kỳ hè tối đa 11 tín chỉ.
- Chỉ xếp môn có số tín chỉ nguyên từ 1 đến 4. Một cặp LEC và LAB cùng môn chỉ tính tín chỉ một lần. Không áp dụng học vượt hay hạn mức riêng của hệ quốc tế.
- Tổng chỉ tính lịch vừa xếp. Hãy đối chiếu với môn đã đăng ký, hàng đợi cũ, môn tiên quyết và hạn mức cá nhân trên MyDTU.

## Cách đọc kết quả

- Nếu hiện 6/8 môn và 14/19 tín chỉ, hai môn chưa được chọn. Xem lý do từng môn trước khi bổ sung mã khác. Số 19 là trần của lịch, không phải số tín chắc chắn đạt được.
- Khi chọn lớp cho từng môn, tiện ích thử các bậc chỗ trống từ cao xuống thấp (11 trở lên, 6–10, 4–5, 3, 2, 1). Với lớp ghép, bậc được tính theo phần còn ít chỗ nhất. Lớp ít chỗ vẫn được xét khi lịch khác không phù hợp. Hàng chờ đăng ký vẫn ưu tiên lớp ít chỗ trước.
- Hai lớp cùng giờ có thể học nếu khác tuần. Ví dụ lớp học tuần 21–30 và hủy tuần 26–28 sẽ còn tuần 21–25 và 29–30. Buổi dã ngoại chưa rõ ngày được ghi chú riêng trên giao diện và Excel. Hãy xác nhận ngày đi với giảng viên nếu có cảnh báo trùng giờ.
- Với mỗi tổng tín chỉ từ cao xuống thấp, tiện ích thử lịch thứ 2–6 trước, sau đó mới cho phép thứ 7 và cuối cùng là Chủ nhật. Trong cùng phạm vi ngày, ưu tiên môn đầu danh sách rồi xét bậc chỗ trống. Một môn cuối tuần ở đầu tệp có thể được thay bằng môn khác để giữ đủ tín chỉ trong tuần. Nếu chạm giới hạn tìm kiếm, lịch có thể chưa tối ưu.

## Nạp danh sách và đăng ký

- Đăng nhập `mydtu.duytan.edu.vn`, mở trang đăng ký môn học có danh sách lớp và nút Đăng ký. Bấm **Mở trang riêng** trong tiện ích (chỉ bật khi đang ở tab MyDTU đã đăng nhập) và giữ tab MyDTU gốc mở.
- Từ kết quả ở **Tiện ích**, bấm **Nạp vào Đăng ký**. Nếu đã lưu ZIP/TXT đăng ký, giải nén và vào tab **Đăng ký** bấm **Nạp TXT** để chọn `dang_ky_dtu.txt`. Tệp này chứa mã lớp dài, khác tệp mã môn dùng để tìm lịch (tab Đăng ký không có ô nhập tay từng mã lớp).
- Kiểm tra sinh viên (nhập **Mã SV** nếu tiện ích không tự đọc được), năm, kỳ và từng mã lớp. Bấm **Ít chỗ trước** để sắp xếp lại hàng đợi. Số sau `@` là số chỗ lúc tra cứu, có thể đã thay đổi.
- Xem lớp dự phòng gợi ý cho lớp còn tối đa 5 chỗ. Khi lớp chính đầy, tiện ích có thể gửi lớp dự phòng đã chọn. Chọn **Không tự đổi lớp** nếu muốn tự quyết định.
- Khi được phép đăng ký, bấm **Tải lại** để lấy ảnh, tự nhập Captcha, chọn số lần thử lại khi lỗi mạng (0–5, mặc định 1) và bấm **Đăng ký**. Theo dõi **Nhật ký đăng ký** và kiểm tra kết quả cuối trên MyDTU.

![Nạp dang_ky_dtu.txt vào tab Đăng ký](img/guide/08_import_reg_txt.png)
![Hàng đợi lớp và Captcha trong tab Đăng ký](img/guide/09_register_queue_full.png)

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


- [Courses.duytan.edu.vn](https://courses.duytan.edu.vn/)
- [Sổ tay sinh viên DTU, mục đăng ký tín chỉ](https://med.duytan.edu.vn/media/63764/so-tay-sv-khoa-y.pdf#page=6): lập lịch dự kiến, lấy mã đăng ký lớp, kiểm tra trùng giờ/lịch và chỗ còn.
- [Thông báo đăng ký HK I 2026–2027](https://files01.duytan.edu.vn/svruploads/ktienghan-duytan/uploads/files/639224660457890797-Thong-bao-ve-viec-dang-ky-hoc-phan-HK-I-NH-26-27.pdf#page=3): yêu cầu sinh viên tự kiểm tra lịch; nêu giới hạn việc dùng công cụ bên thứ ba để đăng ký.

Hãy tuân thủ quy định của trường về công cụ bên thứ ba và kiểm tra kết quả trên MyDTU.

