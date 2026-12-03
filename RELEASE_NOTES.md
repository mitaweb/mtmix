## MTMix 0.4.8 — sửa giật / đứng hình khi xuất ra màn hình 2

- Sửa lỗi: khi xuất Output ra màn hình 2 (nhất là màn hình không dây như spacedesk / skyPC) mà cửa sổ MTMix đang hiển thị, Program và Output đứng hình nhiều giây (thu nhỏ MTMix thì hết). Nguyên nhân: Output được cập nhật 60 lần/giây theo nhịp màn hình chính, màn 2 không nhận kịp làm kẹt việc đưa hình lên màn của cả app. Nay Output cập nhật tối đa 30 lần/giây (đúng nhịp video và ghi hình). Đo thật: trước đứng tới 4,7–6 giây; nay 25 khung/giây, khựng lâu nhất ~0,1 giây.
- Ghi nhật ký hiệu năng (Cài đặt → Chung, mặc định bật): lưu ở Documents\MTMix\logs; thanh dưới hiện "Giật: N lần" khi phát hiện giật, rê chuột để xem nguyên nhân có thể.
