import http from "k6/http";
import { check, sleep } from "k6";

const BASE_URL = __ENV.BASE_URL || "http://localhost:3000";

export const options = {
  vus: 20,
  duration: "15s",
  thresholds: {
    http_req_failed: ["rate<0.01"],
    http_req_duration: ["p(95)<500"],
  },
};

export default function () {
  const healthRes = http.get(`${BASE_URL}/health`);
  check(healthRes, {
    "health status is 200": (r) => r.status === 200,
    "health duration < 500ms": (r) => r.timings.duration < 500,
  });

  const homeRes = http.get(`${BASE_URL}/`);
  check(homeRes, {
    "home status is 200": (r) => r.status === 200,
    "home duration < 500ms": (r) => r.timings.duration < 500,
  });

  const productsRes = http.get(`${BASE_URL}/products`);
  check(productsRes, {
    "products status is 200": (r) => r.status === 200,
    "products duration < 500ms": (r) => r.timings.duration < 500,
  });

  sleep(1);
}
