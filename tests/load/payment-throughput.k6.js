import http from 'k6/http';
import { check, sleep } from 'k6';

export const options = {
  vus: 10,
  duration: '30s',
  thresholds: {
    http_req_failed: ['rate<0.01'],
    http_req_duration: ['p(95)<250'],
  },
};

export default function () {
  const baseUrl = __ENV.API_URL || 'http://localhost:4000';
  const res = http.get(`${baseUrl}/health`);
  check(res, { 'health 200': (r) => r.status === 200 });
  sleep(0.2);
}
