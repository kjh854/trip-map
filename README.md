# 여행 지도 메모

여럿이 함께 쓰는 여행 지도예요. 장소를 검색하거나 지도를 탭해서 포스트잇 메모를 붙이고, 일차별로 동선을 이어 볼 수 있어요.

- 지도: OpenStreetMap (Leaflet)
- 장소 검색: Nominatim (OpenStreetMap)
- 공유 저장: Firebase Realtime Database (`config.js`에 설정, 비워 두면 각자의 브라우저에만 저장)

## 파일

- `index.html`: 화면 구성과 스타일
- `app.js`: 지도, 메모, 검색, 저장 기능
- `config.js`: 여행 이름, 시작 위치, 도시 바로가기, Firebase 설정
