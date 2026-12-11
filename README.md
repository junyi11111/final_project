# 동아리·학과 장비 대여 서비스

학생이 장비를 신청하고 관리자가 승인·수령·반납을 처리하는 웹서비스입니다.
(초급프로젝트 · 웹서비스설계 Term Project 공동 프로젝트 — 상세 README는 작성 중)

- 프런트엔드: React (Vite) — `client/`
- API 서버: Node.js (Express) + Firebase Admin SDK — `server/`
- 인증: Firebase Authentication (이메일/비밀번호), 데이터: Cloud Firestore
- 권한: Firestore Security Rules (`firestore.rules`) + 서버 API 검사
