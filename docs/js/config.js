// ค่าที่หน้าเว็บต้องใช้ เปิดเผยได้ทั้งหมด ห้ามใส่ความลับในไฟล์นี้
const GOOGLE_CLIENT_ID = '';

const API_URLS = {
  test: '',
  prod: '',
};

const ENV = new URLSearchParams(location.search).get('env') === 'test' ? 'test' : 'prod';
const API_URL = API_URLS[ENV];
