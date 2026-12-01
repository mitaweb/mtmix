## MTMix 0.3.0 — mượt hơn, nhẹ hơn

- Ghi hình / Stream dùng bộ mã hoá H.264 phần cứng của card đồ hoạ; FFmpeg chỉ đóng gói, không mã hoá lại. CPU khi ghi giảm khoảng 80%.
- Trình duyệt web / tệp HTML truyền khung hình qua GPU (không sao chép); input không hiển thị thì vẽ chậm lại để tiết kiệm.
- Khi đang Ghi / Stream: máy không ngủ, không tắt màn hình, MTMix được ưu tiên CPU.
- Thu nhỏ cửa sổ: Program vẫn chạy cho Ghi / Stream, Preview và ô nhỏ tạm ngừng vẽ.
- Ô input bị khuất (tab khác, cuộn ra ngoài) không vẽ lại.
