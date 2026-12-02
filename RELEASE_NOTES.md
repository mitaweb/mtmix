## MTMix 0.4.5 — sửa lỗi RAM tăng khi phát video

- Sửa lỗi nghiêm trọng: khi phát nhiều video lớn (nhất là video lặp hoặc tua), MTMix đọc lại phần còn lại của file mỗi lần mà không dừng các lần đọc cũ, RAM tăng tới vài GB và làm cả máy (kể cả PowerPoint) giật. Giờ chỉ đọc đúng phần cần, RAM đứng yên (đo: 6 video lớn chạy 2 phút, tăng 1 MB).
