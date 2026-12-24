// ค่าที่หน้าเว็บต้องใช้ เปิดเผยได้ทั้งหมด ห้ามใส่ความลับในไฟล์นี้
const GOOGLE_CLIENT_ID = '531566331761-fptcg4ikj0b1aleh0qtgedsp5c7njdl1.apps.googleusercontent.com';

const API_URLS = {
  test: 'https://script.google.com/macros/s/AKfycbxPMiA3hXN-ws8A64v-x43m9bwbVoaynVol2R9VEDrP9NW9iArUZU_wv6UORy1qSXcPog/exec',
  prod: 'https://script.google.com/macros/s/AKfycbzRyu7-If-UaUuh9ElXUETdqsaSbQ-r3jBT8nC70q5a5Fz9aHSntS-8JDwkJKxHfRN6/exec',
};

const ENV = new URLSearchParams(location.search).get('env') === 'test' ? 'test' : 'prod';
const API_URL = API_URLS[ENV];
