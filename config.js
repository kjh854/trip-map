// 여행 지도 설정
// firebase를 null로 두면 메모가 이 기기(브라우저)에만 저장돼요.
// Firebase 웹 앱 설정값을 넣으면 링크를 가진 모든 사람과 실시간으로 공유돼요.
window.TRIP_CONFIG = {
  tripId: "main",
  start: { lat: 41.3874, lng: 2.1686, zoom: 13 },
  cities: [
    { name: "바르셀로나", lat: 41.3874, lng: 2.1686, zoom: 13 }
  ],
  firebase: null
};
