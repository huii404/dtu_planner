# Đối chiếu bản Gemini và thử nghiệm độc lập

Bản chạy của extension vẫn dùng helper/courseSearch.js. Thử nghiệm dùng tests/courseSearch.mjs. Chạy từ gốc dự án bằng node tests/review-scheduling.test.mjs và node tests/review-benchmark.mjs. Thư mục này đang bị Git bỏ qua.

## Đối chiếu dữ liệu

TXT có 8 môn. Excel dòng 9–17 có 9 dòng lớp thuộc 6 môn vì IS 401, CS 464, CS 252 có cả LEC và LAB. Dòng 8 ghi 14/19. Không có số tín từng môn hoặc nhật ký tra cứu nên không thể tính lại tổng độc lập hay quy nguyên nhân thiếu DS 371 và CS 434 cho trùng lịch. Cần lưu trạng thái tra cứu, số lớp theo từng bước lọc và cặp trùng cụ thể cho lần chạy sau.

| Ô | Thứ và giờ | Tuần 21–30 | Tuần 33–40 |
|---|---|---|---|
| B2 E2 | T2 T5 07:00–09:00 | CS 464 FIS | IS 401 F |
| C2 F2 | T3 T6 07:00–09:00 | CS 464 FIS1 | IS 401 F1 |
| D3 | T4 07:00–11:15 | — | DS 397 D |
| B4 E4 | T2 T5 09:15–11:15 | ENG 337 D | CS 252 B2 |
| C5 F5 | T3 T6 13:00–15:00 | CS 252 B | — |
| B6 | T2 17:45–21:00 | POS 351 B, hủy tuần 26–28 theo ảnh | — |

Ảnh quy_trinh/4_thong_tin.png xác nhận POS351202602001, phòng 504, Hòa Khánh Nam tòa C, Vũ Thùy Dương. Buổi bảo tàng 13:00–16:15 cần kiểm tra ngày riêng. Không có minh chứng cho POS 151 AB. Các lớp khác chỉ đối chiếu nội bộ bảng. Chưa xác minh HTML trực tiếp hay số chỗ hiện tại.

## Quy tắc và giới hạn

[DTU](https://ktiengtrung.duytan.edu.vn/quy-che-quy-dinh-4uh/quy-trinh-dang-ky-hoc-phan-tin-chi-zzf) yêu cầu tránh trùng giờ và xét điều kiện tiên quyết. [UniTime](https://help.unitime.org/student-scheduling-assistant) minh họa ưu tiên môn và môn thay thế. Trần 19/20 có GDTC, hè 11 theo yêu cầu. Không xử lý học vượt, hệ quốc tế hoặc tự kiểm tra tiên quyết.

Bản thử xét tổng giảm dần, duyệt tập môn theo thứ tự TXT, thử lớp ít lựa chọn trước và quay lui khi trùng cùng thứ, giờ và tuần. Chỉ tối ưu nghỉ cuối tuần sau khi chốt tập môn. Chỉ đổi cơ sở khi cùng lịch, không chặn cơ sở xa. Điểm phạt có thể cao hơn bản cho phép đổi cả giờ. Dừng ở 60.000 bước với cờ truncated, chưa nối cảnh báo vào popup. Không cam kết tối ưu khi cờ bật. Dòng thiếu giờ hoặc mã bị loại khỏi lịch tự động, cần kiểm tra thủ công. Tuần hủy hỗ trợ mẫu T2 dạng Hủy kèm danh sách số. Chưa xử lý ngày học bù riêng, định dạng khác hoặc dữ liệu lệch dòng giữa phòng và giờ. Nhận diện GDTC vẫn dựa vào mã ES một tín trừ ES100.

## Kết quả

15/15 kiểm thử đạt, gồm ca 31 TC trước ra 15 nay đạt 19, giữ môn T7 đầu file khi cùng tổng, hủy tuần theo thứ, dữ liệu thiếu và giao tuần. Test mô phỏng dữ liệu, chưa kiểm thử toàn bộ popup hoặc truy vấn mạng. Benchmark chỉ tính xếp lịch.

| TC đầu vào | Kết quả | Trung bình ms | P95 ms | Phạt cơ sở |
|---|---|---|---|---|
| 19 | 19/20 | 2.022 | 3.680 | 3 |
| 30 | 20/20 | 4.984 | 5.395 | 3 |
| 38 (nhãn cũ 40) | 20/20 | 3.588 | 7.209 | 6 |
| 40 | 20/20 | 3.823 | 5.680 | 6 |
| 16 hè | 11/11 | 0.989 | 1.415 | 2 |

Không ca benchmark nào bật truncated. Ca 40 tăng môn đầu từ 2 lên 4 TC trong bộ 38 TC, có GDTC. Điểm phạt là chỉ số nội bộ, không phải phút di chuyển.
