# Kiểm chứng trên code chính

Báo cáo này cập nhật REVIEW.md. Các bài review-scheduling.test.mjs và review-benchmark.mjs đã chuyển sang helper/courseSearch.js. Không dùng bản nháp courseSearch.mjs để đánh giá code chính.

## Dữ liệu và giả định

read-schedule.py đọc toàn bộ lịch A1:F6, các dòng đăng ký A9:A17 và 8 mã TXT. Có 16 buổi, 9 dòng lớp, 6 môn, không trùng theo thứ, giờ và tuần. Không có dòng ứng viên cho DS 371 hoặc CS 434. Tổng 14/19 có trong A8, số tín từng môn không có. Giả lập dùng 2, 2, 3, 3, 3, 2, 1, 3 TC theo thứ tự TXT. Phòng và địa điểm nhiều buổi tạm ghép theo thứ tự xuất hiện, vì file cũ đã gộp. Giờ bảo tàng và tuần hủy POS 351 B lấy từ quy_trinh/4_thong_tin.png. Tất cả lớp của hai môn thiếu đều là giả định, không dùng để đăng ký.

## Kết quả

Mỗi ca chạy nóng 10 lần, đo 100 lần. P95 là thời gian của lần thứ 95 khi sắp từ nhanh đến chậm, chỉ đo bộ xếp lịch. Bản trước là before-simulation.mjs.

| Trường hợp | TC trước | TC sau | P95 sau (ms) |
|---|---:|---:|---:|
| Chỉ nạp lớp có trong Excel | 14 | 14 | 0.323 |
| Hai môn có ca trống | 19 | 19 | 0.336 |
| Cả hai cùng vướng CS 464, thay CS 464 | 16 | 16 | 0.436 |
| DS 371 vướng CS 464, LAB CS 434 vướng CS 252 | 14 | 14 | 0.510 |
| DS 371 hết chỗ, CS 434 có A và B1 | 14 | 14 | 0.231 |
| DS 371 chỉ trùng tuần hủy của POS 351 | 17 | 19 | 0.465 |
| LEC và LAB của CS 434 trùng nhau | 16 | 16 | 0.253 |

Hai nguyên nhân khác nhau tạo ra cùng kết quả thiếu DS 371 và CS 434. Không suy ngược được nguyên nhân thật. Excel mới ghi lý do so với lịch cuối, ví dụ một cặp lớp trùng giờ, không khẳng định mọi lịch đều bất khả thi. Nếu tất cả lớp bị loại, xem thông báo popup. Thời gian học bù và sự kiện riêng cần kiểm tra riêng. Khi cờ giới hạn tìm kiếm bật, kết quả có thể chưa tối ưu.

## Chạy lại từ gốc dự án

- node tests/simulate.mjs dùng schedule.json đã trích xuất và xuất hai file mô phỏng.
- node tests/review-scheduling.test.mjs đạt 15/15.
- node tests/exhaustive.mjs khớp duyệt toàn bộ 500/500 ca nhỏ với 8 môn, mỗi lớp một ca, gồm kỳ hè, GDTC và ưu tiên TXT.
- node tests/review-benchmark.mjs đạt 20/20 với đầu vào 40 TC và 11/11 kỳ hè. Không có ca chạm giới hạn.
- Đã mở lại conflicts.xlsx, xác nhận B6 đúng phòng, cơ sở, tuần còn học và A20 ghi rõ cặp LAB trùng LEC. Chưa thử trực tiếp trên trang DTU.
