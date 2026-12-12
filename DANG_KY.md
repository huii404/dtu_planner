# Đăng ký tín chỉ cá nhân và tra cứu lỗi

Cập nhật 12/12/2026. Đã gộp bản sửa từ `tests/fixed/` vào mã chính và bổ sung trang riêng, ưu tiên, dự phòng, nhật ký. Không cần chạy `tests/registration.patch`. Mã chính nằm ở thư mục chứa [manifest.json](manifest.json).

**Nút Đăng ký gửi yêu cầu thật.** Chỉ dùng khi được phép theo hướng dẫn của trường. Đối chiếu kết quả cuối trên MyDTU, nhất là khi có lỗi hoặc mất kết nối.

## Bắt đầu sau khi cập nhật

1. Trong trang quản lý tiện ích Chrome, tắt bản có nhãn [TEST] nếu đã cài. Reload bản chính rồi tải lại tab MyDTU để cả popup và content script cùng dùng mã mới.
2. Đăng nhập và mở trang đăng ký của MyDTU. Tiện ích tự lấy năm, kỳ và mã khung từ trang/nút Đăng ký; nếu không đọc được năm/kỳ thì có thể bổ sung từ lịch đã chọn hoặc tiêu đề TXT. Không có ô nhập mã khung. Nếu mã khung chưa được nhận diện, hãy mở trang MyDTU có danh sách lớp và nút **Đăng ký**, rồi tải lại trang. Hãy kiểm tra trạng thái thông tin trước khi gửi.
3. Nên chọn **Mở trang riêng** trước khi nhập Captcha. Giữ cả trang riêng lẫn tab MyDTU gốc mở. Có thể đổi tab để làm việc khác. Trang riêng gửi tới đúng tab nguồn, không tự chuyển sang tab MyDTU khác. Chỉ một cửa sổ điều khiển hàng đợi tại một thời điểm trong cùng bản cài.
4. Trong **Tiện ích**, chọn năm và kỳ tương ứng, nhập mã môn như `DS 371, ENG 337`, chọn **Tìm & Xếp lịch**, xem lịch rồi **Nạp vào Đăng ký**. Kiểm tra dòng báo môn lỗi hoặc không xếp được. Có thể nhập trực tiếp mã đăng ký lớp hoặc tệp TXT ở tab **Đăng ký**. Dòng bắt đầu bằng # là chú thích.
5. Lớp mới từ Tiện ích hoặc TXT đã xuất được nạp theo số chỗ tăng dần. Các lớp có sẵn giữ nguyên vị trí. Chỉnh thứ tự bằng ↑ và ↓ hoặc bấm **Ít chỗ trước** để sắp toàn bộ hàng đợi, đưa mã không có số liệu xuống cuối. Với cặp LEC/LAB, số chỗ được tính theo phần còn ít chỗ hơn. Dữ liệu chỗ không cập nhật theo thời gian thực.
6. Nếu muốn, chọn một lớp dự phòng trong danh sách của từng môn. Mặc định không tự đổi. Đọc kỹ mã lớp và giờ học. Bấm **Tải lại** để lấy ảnh, tự nhập Captcha rồi bấm **Đăng ký**. Ô số bên cạnh Captcha là số lần thử lại khi gặp lỗi mạng ở Temp, từ 0 đến 5.
7. Xem tiến độ trên đầu danh sách và **Nhật ký đăng ký** phía dưới. Khi bấm lại, các lớp đã thành công được bỏ qua. Tổng kết cuối lượt chỉ tính các lớp xử lý trong lượt đó.

## Từ TXT mã môn tới Excel và TXT đăng ký

1. Trong **Tiện ích**, nhập TXT mã môn (ví dụ mỗi dòng một mã như `POS 351`, `ENG 337`, `DS 371`). Chọn năm, kỳ rồi bấm **Tìm & Xếp lịch**. Kiểm tra số môn đã xếp và danh sách ưu tiên ngay trên bảng lịch. Môn tra cứu lỗi hoặc không xếp được không có trong file xuất.
2. Chọn **Excel + TXT (.zip)** và giải nén, hoặc tải từng file bằng **Excel** và **TXT đăng ký**. Excel giữ lịch và ghi thứ tự ưu tiên dưới bảng. Nếu một môn thiếu mã hoặc có nhiều mã khác nhau, chỉ xuất Excel để kiểm tra.
3. Trong **Đăng ký**, dùng **Nạp TXT** để đọc `dang_ky_dtu.txt`. Có thể nạp ngay cả khi chưa nhận diện được sinh viên. Nếu kỳ đã xác định khác kỳ trong tệp, thao tác bị chặn. Chỉ mã đăng ký dài được dùng để gửi.

Ví dụ minh họa với dữ liệu giả lập

```text
# DTU-REG/2 74 76
# Mã đăng ký @Số chỗ lúc tra cứu (ít trước)
DS371202602002 @2
# Backup: DS371202602002 -> DS371202602005 @18 | DS 371 B + B1 (cùng giờ)
POS351202602001 @12
```

Giữ dòng đầu gồm phiên bản, mã năm và kỳ. `@2` nghĩa là còn 2 chỗ khi tra cứu. Các dòng cùng số chỗ giữ thứ tự ban đầu. Một cặp LEC/LAB chung mã xuất một dòng. Với môn `<= 5` chỗ tìm được phương án dự phòng hợp lệ, TXT xuất thêm dòng chú thích `# Backup: <mã chính> -> <mã dự phòng> @<chỗ> | <lớp> (cùng giờ)` (hoặc không có `(cùng giờ)` nếu khác khung giờ). Khi nạp lại TXT, hệ thống tự chọn sẵn dự phòng nếu là `(cùng giờ)` và không có lớp nhập tay thiếu lịch chen vào hàng đợi; với dự phòng khác giờ hoặc muốn xem toàn bộ các lớp thay thế, hãy dùng **Nạp vào Đăng ký** trực tiếp từ Tiện ích. Tệp cũ chỉ gồm mã đăng ký vẫn được hỗ trợ nhưng không có số chỗ.

Đọc được cả TXT phiên bản 1 và danh sách mã dài kèm @slot không có tiêu đề. Tệp không tiêu đề không cung cấp năm, kỳ. Nếu thiếu kỳ hãy nạp từ Tiện ích hoặc dùng tệp có tiêu đề. Kiểm tra số nguyên dương sau `@` và các dòng trùng mã. Vì TXT mới không chứa mã môn ngắn, hãy tránh gộp hai tệp có các lớp khác nhau của cùng một môn.

Khi chưa đủ thông tin, danh sách tạm được giữ theo tab MyDTU trong phiên trình duyệt. Chưa thể tải Captcha hoặc gửi đăng ký. Khi bổ sung đủ mã trong cùng giao diện, các lớp tạm được nhập vào hàng đợi, giữ nguyên lớp đã có. Nếu mở lại trên cùng tab và MyDTU đã nhận diện đủ thông tin, chọn **Nạp danh sách tạm** sau khi kiểm tra đúng sinh viên.

### Hàng đợi cũ biến mất

Bản cũ lưu danh sách chung, thiếu ràng buộc với chủ sở hữu tại thời điểm thêm. Bản mới giữ nguyên dữ liệu cũ nhưng không tự nhập lại. Hãy kiểm tra các lớp đã đăng ký trên MyDTU rồi nạp lại những lớp còn thiếu. Với hàng đợi mới, nhập đúng bốn mã để khôi phục. Đổi một mã sẽ chuyển hàng đợi và xóa ảnh Captcha. Không dùng chung hồ sơ Chrome nếu cần cách ly dữ liệu giữa người dùng.

### Lớp dự phòng hoạt động khi nào?

Ví dụ chọn A làm lớp chính và B dự phòng cùng môn. Khi nạp từ Tiện ích, các môn còn `<= 5` chỗ sẽ được tự động chọn sẵn một lớp dự phòng hợp lệ có nhiều chỗ hơn (ưu tiên lớp cùng giờ trước, rồi đến lớp nhiều chỗ nhất). Nếu server báo chính xác “Lớp đã đầy”, “Hết chỗ” hoặc “Lớp đã hết chỗ”, extension kiểm tra lại B với các lớp khác trong hàng đợi. Nếu hợp lệ, B thay A trong hàng đợi rồi được gửi một lần. Nhật ký giữ cả A và B. Nếu B thất bại, hệ thống khôi phục A cùng danh sách lựa chọn và giữ nguyên nhật ký thử B (hoặc chuyển sang `unknown` nếu mất kết nối để đối chiếu trên MyDTU).

- Mỗi môn có tối đa một dự phòng được chọn. Đối với dự phòng thường từ Tiện ích, cả lớp chính, lớp dự phòng và mọi lớp khác trong hàng đợi đều phải có đủ lịch tuần và không trùng giờ (so khớp mã môn chuẩn hóa qua `sameSubject`). Đối với dự phòng `(cùng giờ)` nạp từ TXT, chỉ cho phép đổi tự động khi các lớp khác trong hàng đợi đều từ TXT hoặc có đủ lịch tuần. Không tự chuyển khi hết phiên, sai Captcha, trùng lịch, phản hồi lạ hoặc mất mạng.
- Thiếu lịch của môn khác, kể cả mã nhập tay, sẽ chặn đổi tự động. Nạp lại cùng mã từ Tiện ích để bổ sung lịch và dự phòng cho lớp chưa đăng ký. Lớp đã thành công hoặc cần đối chiếu giữ nguyên trạng thái.
- Kiểm tra trùng giờ chỉ bao phủ lịch tuần trong hàng đợi. Không tự đọc lịch đã đăng ký ngoài danh sách, tuần chẵn/lẻ, lịch bù hay thời gian di chuyển. Lịch Excel phản ánh tổ hợp lúc tra cứu, không cập nhật theo kết quả đổi lớp.

## Bảng tra lỗi

| Dấu hiệu hoặc mã nhật ký | Ý nghĩa và cách xử lý |
|---|---|
| Không tìm thấy tab, không kết nối được | Mở đúng MyDTU, đăng nhập, F5 tab gốc. Nếu tab đã đóng, mở lại extension từ tab mới. Đối chiếu lớp đang gửi trước khi tiếp tục. |
| Trang đăng ký đang mở | Quay lại trang riêng. Đóng trang riêng khi đã hoàn tất nếu muốn điều khiển bằng popup. |
| Không thêm được lớp | Chờ tải xong hàng đợi. Kiểm tra mã trùng, học kỳ, định dạng TXT và phân biệt tệp mã môn để tra cứu với tệp mã đăng ký. |
| Năm hoặc kỳ khác / context | Kiểm tra bộ mã trên trang trường, biểu mẫu và lần tra cứu. Nếu đổi kỳ, tìm lại lịch. Thông tin đọc được trên trang khác dữ liệu sắp gửi sẽ làm dừng lô. |
| captcha | Nhập ảnh mới và bấm lại. Các lớp chưa tới lượt vẫn chờ. Lỗi mạng khi kiểm tra Captcha không tự coi là nhập sai. |
| temp | Bước chuẩn bị lớp không xác nhận thành công. Chưa gửi bước thêm lớp trong lần đó. Kiểm tra kết nối và phiên. Chỉ lỗi mạng hoặc timeout ở Temp mới được thử lại sau 400 ms. |
| HTTP 429 / 503 | Dừng lô. Nếu có Retry-After hợp lệ, content script chờ tới hạn trước khi cho phép gửi tiếp trên tab đó. Không tự chạy lại. Nếu không có hạn, chờ dịch vụ phục hồi. |
| session / chuyển về đăng nhập | Đăng nhập lại, kiểm tra sinh viên và kỳ. Nếu mất phiên sau khi gửi và hiện unknown, đối chiếu trước. |
| rejected / full | Bị từ chối hoặc lớp đầy. Đọc thông báo tại dòng lớp. Chỉ full mới có thể chuyển dự phòng. |
| unknown / Cần đối chiếu | Chưa biết máy chủ đã ghi nhận hay chưa. Không bấm gửi lại liên tục. Kiểm tra MyDTU rồi chọn **Đối chiếu**, nhập **1** nếu đã đăng ký, **0** nếu chắc chắn chưa đăng ký. Hủy nếu chưa xác định. Cả hàng đợi tạm dừng khi còn lớp chưa rõ. |
| ok | Phản hồi khớp mẫu thành công hoặc người dùng xác nhận đã đăng ký. Đối chiếu trên cổng trường nếu có nghi ngờ. |
| Tiện ích báo lỗi năm hoặc kỳ | Chuyển lại tab Tiện ích để tải lại. Nếu một môn tra cứu lỗi, các môn khác vẫn có thể xếp lịch. |

## Nhật ký, dữ liệu và giới hạn

Mỗi dòng nhật ký có thời điểm, mã lớp, loại kết quả, tổng thời gian và thời gian từng bước Temp, Add nếu nhận được số liệu. Đơn vị là ms. Tổng thời gian gồm mã hóa, truyền tin và chờ thử lại, không gồm bước kiểm tra Captcha chung. Có thể thấy nhiều Temp trong cùng lượt. Nếu mất kênh tin nhắn thì thiếu số liệu từng bước.

Mỗi dòng lớp giữ tối đa 20 lần thử trong chrome.storage.local theo khóa `queue:v1:<sinh viên>:<khung>:<năm>:<kỳ>`. Xóa dòng xóa cả nhật ký của dòng trong tiện ích, không hủy đăng ký trên MyDTU. Không lưu Captcha, cookie, chuỗi mã hóa hoặc thông báo gốc trong nhật ký. Khi mở trang riêng, bốn mã được chuyển tạm qua chrome.storage.session. Mở lại sau gián đoạn sẽ đổi running thành unknown. Đóng trang điều phối sẽ ngừng vòng lặp, yêu cầu đã gửi có thể vẫn hoàn tất.

## Tra cứu mã nguồn

| File | Vị trí cần xem |
|---|---|
| [popup.js](popup.js) | init, openDashboard và khóa dtu-queue quản lý trang. restoreQueue và savePrefs lưu tiến độ. renderCourses, sortBySlots, moveCourse quản lý ưu tiên. handleRegisterAll, submitCourse, registerWithRetry quyết định luồng gửi. |
| [content-script.js](content-script.js) | extractPageContext đọc dữ liệu. fetchWithTimeout giới hạn 10 giây mỗi yêu cầu kể cả đọc body. handleRegisterClass gọi Temp rồi AddClassProcessing. classifyResult phân loại phản hồi theo mẫu hẹp. |
| [tools.js](tools.js) | loadToolsOptions, parseCourseInputList, initToolsTab và renderScheduleResults xử lý tra cứu, năm/kỳ và nạp tổ hợp. |
| [helper/courseSearch.js](helper/courseSearch.js) | fetchCatalog giới hạn 12 giây. buildCourseOptions ghép LEC/LAB. registrationChoices, findBackupsForCombo, sameSchedule, sameSubject và allowedBackup tạo và kiểm tra dự phòng. findValidSchedules chọn lịch. |
| [popup.html](popup.html), [popup.css](popup.css) | Giao diện dùng chung cho popup và trang riêng. |

### Mã ngành và mã khung

Mã ngành tuyển sinh đại học Khoa học Máy tính của DTU là **7480101**, chuyên ngành có mã **130** theo trang tuyển sinh chính thức. Đây không phải bằng chứng rằng MyDTU dùng 7480101 hoặc 130 làm `curriculumId`/mã khung khi đăng ký tín chỉ. Không nhập hai mã đó vào giao diện đăng ký nếu MyDTU chưa xác nhận.

`curriculumId` là mã nội bộ của chương trình/khung mà MyDTU yêu cầu trong payload đăng ký. README của dự án Python cùng bộ (`G:\Code\extension\mydtu-dangkytinchi\README.md`) hướng dẫn đọc tham số này từ nút **Đăng ký**: số nằm ngay sau `studentId`. Ảnh `imgs/curriculum.jpg` trong dự án đó cho thấy handler dạng `Add_Click(..., studentId, '611', ...)`; bản bundle gốc `Helper-DTU/dist/popup.bundle.js` lại hardcode `700` và có ghi chú “700 or 614”. Các ví dụ khác nhau này xác nhận đây là ID nội bộ có thể thay đổi theo hồ sơ/khung, không phải mã ngành tuyển sinh. Mã ngành Khoa học Máy tính **7480101** và mã chuyên ngành **130** không được dùng thay cho `curriculumId` nếu MyDTU chưa xác nhận. Giao diện không còn ô nhập mã này; tiện ích tự đọc từ handler đăng ký.

Đã tìm ra vì sao bản nâng cấp có thể không tự nhận diện mã này: selector trước đó tìm `AddClass`/`DangKy`, nhưng ảnh hướng dẫn mã gốc cho thấy MyDTU dùng `onclick="Add_Click(...)"`. Selector đã được bổ sung để nhận đúng tên handler đó; parser lấy cặp số theo mẫu `studentId, curriculumId`. Nếu trang hiện tại không có handler/nút đăng ký để đọc thì tiện ích báo chưa đủ thông tin và chặn gửi; không dùng mã đã lưu cũ hoặc yêu cầu đoán. Dropdown ngành đã bị bỏ vì handler chỉ cung cấp số, không có tên ngành để lập danh sách đáng tin cậy.

### Minh chứng dọn mã thừa

Đã tìm tham chiếu trong mã chính, thư mục dist và test cục bộ trước khi xóa, loại trừ bản sao thử nghiệm và patch cũ.

| Phần đã bỏ | Bằng chứng trước khi sửa |
|---|---|
| `buildCsvExport` trong helper/courseSearch.js | Chỉ có khai báo ở dòng 406, không có import hoặc lời gọi. Nút mang ID btn-export-csv thực tế gọi buildExcelExport ở tools.js dòng 381. Đã giữ luồng Excel và đổi ID cho đúng. |
| `lastCourseResults` trong tools.js | Chỉ khai báo ở dòng 13 và gán ở dòng 360, không đọc. Giữ filteredCourseResults vì tests/courseSearch.test.mjs dòng 133 và 141 kiểm tra dữ liệu này. |
| Tham số sendToTab của initToolsTab | Chỉ truyền ở popup.js dòng 565 và nhận ở tools.js dòng 301. Không dùng trong thân hàm. Giữ hàm gửi tin nhắn phục vụ đăng ký. |
| Lọc conflicts lần hai trong renderScheduleResults | Biểu thức loại missingResults đã áp dụng cho excluded ngay phía trên, không có thay đổi dữ liệu ở giữa. |
| .checkbox-row trong popup.css | Chỉ có khai báo CSS, không có phần tử HTML hay đoạn JS nào tạo lớp này. Giữ xy-color-0 tới xy-color-5 vì buildScheduleGrid tạo tên động. |

### Tình trạng kiểm thử

Trong thư mục làm việc có bộ test cục bộ, chạy PowerShell với Node.js 24.

```powershell
.\tests\check-fixed.ps1 -Main
.\tests\check-fixed.ps1 -Snapshot
```

Lần chạy trước thay đổi giao diện mã khung, `check-fixed.ps1 -Main` thất bại: 6/26 test qua, 20 test lỗi. Chưa chạy lại sau thay đổi này; bộ test hiện có vẫn giả định người dùng nhập mã khung, nên cần cập nhật theo luồng tự nhận diện trước khi dùng làm bằng chứng xác minh. Chưa thử giao diện trên Chrome thật hoặc gửi đăng ký thật. Không suy ra tỷ lệ thành công thực tế từ các test. Khi nhận mẫu phản hồi mới, loại bỏ dữ liệu cá nhân, thêm test cho cả thông báo khẳng định lẫn phủ định trước khi sửa classifyResult.
