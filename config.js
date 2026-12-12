// 여행 지도 설정
// firebase를 null로 두면 메모가 이 기기(브라우저)에만 저장돼요.
// Firebase 웹 앱 설정값을 넣으면 링크를 가진 모든 사람과 실시간으로 공유돼요.
// 아래 값은 공개용 웹 설정이라 비밀번호가 아니에요. 누가 읽고 쓸 수 있는지는 Firebase 보안 규칙이 정해요.
window.TRIP_CONFIG = {
  tripId: "main",
  // 1일차 날짜와 전체 일수 (1/20 바르셀로나 도착 ~ 1/28 헬싱키 출발)
  startDate: "2027-01-20",
  days: 9,
  // 계획은 하나만 사용 (데이터상 이름은 D)
  plans: ["D"],
  start: { lat: 41.3874, lng: 2.1686, zoom: 13 },
  cities: [
    { name: "바르셀로나", lat: 41.3874, lng: 2.1686, zoom: 13 },
    { name: "로바니에미", lat: 66.5039, lng: 25.7294, zoom: 12 },
    { name: "헬싱키", lat: 60.1699, lng: 24.9384, zoom: 13 }
  ],
  firebase: {
    apiKey: "AIzaSyBQT6lXN6Lj2Rcaku4T-5HfMDeQTq2j4DI",
    authDomain: "trip-map-c8252.firebaseapp.com",
    databaseURL: "https://trip-map-c8252-default-rtdb.asia-southeast1.firebasedatabase.app",
    projectId: "trip-map-c8252",
    storageBucket: "trip-map-c8252.firebasestorage.app",
    messagingSenderId: "740418436635",
    appId: "1:740418436635:web:14226dc3c8e03b118f02be"
  }
};
