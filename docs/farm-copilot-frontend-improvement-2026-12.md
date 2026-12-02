# 프론트엔드 집중 개선 기록 — 2026-12

## 범위와 기준

- 작업 브랜치: `perf/farm-copilot-frontend-portfolio-2026-12`
- 원격 `main` 시작점: `d6b744d008eab5e0f39bc3f892fa555aa9af635f` (작업 시작일 2026-12-02 기준 원격과 일치)
- 기존 토양검정/비료 추천 응답 경합 수정 `fdf6c46`는 기준 SHA에 포함되어 있어 재구현하지 않았다.
- 원격 운영 API·사용자 데이터 대신 Playwright fixture와 로컬 격리 Django/SQLite만 사용했다.

## 발견 및 개선

### 작물 추가는 고정 선택지 API를 다시 호출하지 않도록 변경

`GET /prediction/get_crop_names/`은 `prediction/crop_market_codes.csv`에서 `품목명`을 읽어 `{ crop_names: [...] }`로 반환한다. 작물 추가는 클라이언트 입력 조합만 변경하고 이 CSV나 서버 선택지를 수정하지 않는다. 중복 작물 방지는 기존 `crops` 상태 검사로 처리하고, 삭제 후에도 처음 받아 둔 선택지 목록으로 다시 선택할 수 있었다.

작물 추가 성공 후 같은 목록 endpoint를 호출하던 코드를 제거했다. 선택지 응답 재사용, 중복 검사, 비율 검증 및 선택 컴포넌트 초기화 동작은 유지했다. 오류 후 별도의 재시도 UI는 기존에도 없으며 이 변경으로 추가하지 않았다.

### 토양 화면 이탈 후 전역 로딩 정리

기존 토양/비료 요청은 `LoadingProvider.setIsLoading(true)`로 전역 카운터를 올린 뒤, `finally`에서 `isMounted`일 때만 `false`를 보냈다. 요청 중 화면을 unmount하고 요청이 끝나면 해제 호출이 생략되어 Provider의 `loadingCount`가 남을 수 있었다. 기존 hook mock 테스트는 setter 호출만 확인해 Provider 카운터 누수를 재현하지 못했다.

토양 및 비료 요청은 `beginLoading()`의 요청별 종료 함수를 받아 `finally`에서 한 번 호출한다. 화면별 `isSoilLoading`/`isFertilizerLoading` 상태 업데이트는 기존대로 mount된 동안만 수행한다. 기존 Provider 기능을 사용하며 HTTP 취소를 주장하지 않는다. 실제 `LoadingProvider`를 유지하고 조회 화면만 unmount한 뒤 응답을 정착시키는 회귀 테스트에서 카운터가 `1 → 0`으로 돌아오는 것을 확인했다.

## 작물 선택지 요청 측정

Playwright Chromium, `1280×800`, CRA 개발 서버, 동일 fixture와 사용자 동작을 사용해 이전 코드와 후보 코드를 각각 5회 실행했다. 각 반복은 새 browser context에서 시작했고 저장소 상태를 공유하지 않았다. 실행 원본은 [baseline JSON](farm-copilot-measurements/crop-options-baseline.json), [candidate JSON](farm-copilot-measurements/crop-options-candidate.json), 계산 요약은 [summary JSON](farm-copilot-measurements/crop-options-summary.json)에 있다.

| 동일 흐름의 목록 요청 | 이전 코드 | 개선 코드 |
| --- | ---: | ---: |
| 첫 렌더 | 2회 | 2회 |
| 두 번의 작물 추가 및 삭제 후 재선택 포함 총계 | 4회 | 2회 |
| 반복 5회의 총계 중앙값 / 범위 | 4 / 4–4 | 2 / 2–2 |

이 환경은 React `StrictMode`를 사용하는 개발 빌드라 mount effect를 재실행해 첫 렌더에서 2회 호출한다. 이 초기 동작은 전후 모두 동일하다. 확인된 성과는 추가한 작물당 1회의 중복 목록 요청 제거(이 시나리오 총 요청 50% 감소)이며 개발 StrictMode의 초기 중복을 최적화한 결과로 표현하지 않는다. 이 요청 계측은 사용자 흐름의 성능 참고 자료이지 네트워크 지연이나 사용자 체감 시간 측정은 아니다.

## 차트·Profiler 조사

`SessionDetails.jsx`의 비용 차트는 양수인 비용 항목을 내림차순으로 그리고, 가격 시계열은 날짜 정렬 후 다음 날 예측값을 별도 dataset으로 표시한다. `predictionFlow.js`의 기존 정규화는 숫자가 아닌 값과 누락값을 0으로 바꾼다. 이 규칙이 API 계약상 누락을 의미하는지 저장소 코드만으로 확정할 수 없고, 이번 작업에서는 0이 유효한 도메인 값을 임의로 빈 값으로 바꾸지 않았다. 테스트 fixture에서 차트·요약표 값 불일치나 날짜 오류를 재현하지 못해 Chart.js 동작은 수정하지 않았다.

임시 React `<Profiler>`를 App 전체에 두고 작물 입력 화면에서 1회 계측했다. 개발 `StrictMode`에서 전체 App 기준 29 commits, 누적 `actualDuration` 약 313.9ms가 기록됐다([Profiler 원본](farm-copilot-measurements/react-profiler-exploratory.json)). 이는 초기 진입·서비스 상태 조회·작물 입력을 포함한 한 번의 개발 측정이며, 입력 컴포넌트만의 비용도 전후 비교도 아니다. 따라서 렌더링 병목이나 렌더 횟수 개선을 성과로 주장하지 않는다. 이번 시나리오에서는 SessionDetails가 렌더되지 않아 Chart.js 인스턴스 생성/업데이트 수도 측정하지 않았다. 일반 CRA production build는 성공했지만 profiling build와 DevTools Profiler 비교는 수행하지 않았다. 후속 과제는 실제 다작물 세션 fixture를 추가하고 profiling build로 commit duration, chart data/options 참조 변경과 Chart.js 인스턴스 갱신을 비교하는 것이다.

## 검증

| 검사 | 결과 |
| --- | --- |
| Frontend Jest | 저장소 변경분 기준 33 suites, 195 tests 통과. 작업 시작 전 미추적 상태였던 사용자 테스트 1 suite/5 cases를 포함한 로컬 실행은 34 suites, 200 tests 통과 |
| Dependency install | `npm ci` 완료 (1592 packages installed) |
| ESLint | 통과 (`npm run lint`) |
| CRA production build | 통과 (`npm run build`) |
| Browser E2E 전체 | 45개 중 43개 통과, 2개 skip (격리 Django 세션 테스트는 Chromium에서만 실행) |
| Django 전체 테스트 | 285개 중 284개 통과, 1개 skip |
| Django system check | 통과 |
| Ruff lint / format check | 통과 (`ruff check`, `ruff format --check`) |
| npm audit 전체 | 취약점 발견, 아래 보안 참고 |
| npm audit production 의존성 | 취약점 발견, 아래 보안 참고 |
| GitHub Actions (PR #1 HEAD) | GitHub Actions API 조회 시 workflow run과 commit status가 아직 반환되지 않아 원격 CI 결과 미확인 |

일반 Playwright 테스트는 Django 외부 API를 fixture로 대체한다. 기존 격리 Django 세션·CSRF·소유권 E2E와 fixture 시나리오를 구분한다. 실제 농업 외부 API, YOLO 추론 및 운영 DB는 사용하지 않았다.

### 의존성 감사 참고

2026-12-03 실행 시 전체 의존성 audit은 40건(critical 2, high 20, moderate 9, low 9)이었다. production-only audit은 `react-router-dom`의 직접 의존 경로에서 moderate 1, high 1을 보고했다. npm 제안 수정은 현재 React Router 6에서 major 7로 전환하는 경로였다. 이번 작업 범위의 작은 코드 수정에 의존성 major migration을 섞지 않았으며, `audit fix --force`도 실행하지 않았다. 배포 전 라우트 호환 회귀 검증을 포함한 별도 보안 업데이트가 필요하다.

## 기여 범위

팀 당시 8인 KT AIVLE School 5기 Big Project에서 공통 UI, 인증·커뮤니티·마이페이지, 병해충 진단 및 토양검정 흐름에 참여했다. 수익 예측 최초 구현은 다른 팀원의 작업이다. 이번 작물 선택지 요청 개선과 Provider 기반 토양 화면 이탈 회귀 검증은 개인 후속 작업으로 분리한다. 모델 학습, 진단 정확도 및 운영 사용자 효과는 이번 성과에 포함하지 않는다.
