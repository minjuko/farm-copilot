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
| GitHub Actions (PR #1 HEAD) | 이전 run #82 및 문서 전용 run #83에서 Frontend, Backend, Browser E2E and accessibility 세 job 성공 |

일반 Playwright 테스트는 Django 외부 API를 fixture로 대체한다. 기존 격리 Django 세션·CSRF·소유권 E2E와 fixture 시나리오를 구분한다. 실제 농업 외부 API, YOLO 추론 및 운영 DB는 사용하지 않았다.

## 공개 자료 검토 메모

- 과거 공개 Git 이력에서 AWS Access Key ID 형식 문자열이 발견됐다. 사용자는 관련 AWS 자격증명을 폐기했다고 확인했다. 발견 문자열과 폐기된 자격증명의 동일성은 검증하지 않았고, 스캔한 이력에서 짝을 이루는 Secret Access Key 값은 찾지 못했다. 현재 유효한 자격증명 노출과 구분하며, 추가 IAM 조치나 Git 이력 재작성을 수행하지 않는다.
- `frontend/src/components/templates/user/PrivacyPolicyPage.jsx`의 연락처 표기는 두 위치(158–159행, 217–218행)에 있다. 코드에서 공개 연락처로 표시되지만 개인 연락처인지, 공개 동의 및 출처가 확인되는지 저장소 자료로 판단할 수 없어 수정하지 않았다. 공개 적합성과 근거 확인이 필요하다.
- `backend/chatbot/chatbot_source.csv`는 2026-08 이후 Git 이력에 있으며 질문·답변·출처·출처 유형·URL·수집일 등의 열을 가진다. 런타임 설정과 운영 문서는 CSV 형식 사용을 설명하지만 개별 데이터의 배포 권한이나 원출처 검증은 확인되지 않았다. 데이터 행을 보고서에 복제하지 않았고 권리 확인 전까지 배포 판단을 보류한다.
- 추가 측정 JSON에서는 로컬 절대 경로를 찾지 못했다. 기존 `.env` 및 개인 로컬 파일은 읽거나 내용을 공개하지 않았고 이번 변경에 포함하지 않았다.

### 의존성 감사 참고

2026-12-03 실행 시 전체 의존성 audit은 40건(critical 2, high 20, moderate 9, low 9)이었다. production-only audit은 `react-router-dom`의 직접 의존 경로에서 moderate 1, high 1을 보고했다. npm 제안 수정은 현재 React Router 6에서 major 7로 전환하는 경로였다. 이번 작업 범위의 작은 코드 수정에 의존성 major migration을 섞지 않았으며, `audit fix --force`도 실행하지 않았다. 배포 전 라우트 호환 회귀 검증을 포함한 별도 보안 업데이트가 필요하다.

## 기여 범위

팀 당시 8인 KT AIVLE School 5기 Big Project에서 공통 UI, 인증·커뮤니티·마이페이지, 병해충 진단 및 토양검정 흐름에 참여했다. 수익 예측 최초 구현은 다른 팀원의 작업이다. 이번 작물 선택지 요청 개선과 Provider 기반 토양 화면 이탈 회귀 검증은 개인 후속 작업으로 분리한다. 모델 학습, 진단 정확도 및 운영 사용자 효과는 이번 성과에 포함하지 않는다.

## 2차 최종 검증 (2026-12-03)

Prompt 11에서 확정한 날짜·CI 대상 SHA와 async 경합 회귀 수정은 [추가 심화 분석](prompt11-deep-analysis-2026-12.md)에 정리했다.

### Production build 작물 선택지 API 비교

기준 main SHA `d6b744d008eab5e0f39bc3f892fa555aa9af635f`와 후보 애플리케이션 코드 SHA `76796c2646df495c0e523ef64fa31107321ba310`을 각각 CRA production build로 만들었다. 동일 lockfile과 `REACT_APP_API_BASE_URL=http://localhost:8000` 환경을 사용했다. Node 정적 서버는 `/crop-test` 직접 진입에 `index.html`을 반환하는 SPA fallback을 제공했다. 인증·기능 상태·작물 및 지역 API는 Playwright fixture로 처리하고 다른 외부 origin 요청은 차단했다.

각 버전에서 새 BrowserContext로 5회 실행했다. Chromium 156.0.8078.4, Playwright 1.64.1, Node v22.20.0, npm 10.9.3, viewport 1280×800을 사용했다. 측정 대상은 `GET /prediction/get_crop_names/`뿐이며 지역 및 다른 API는 합산하지 않았다.

| 같은 사용자 흐름의 작물 선택지 API | 기준 production | 후보 production |
| --- | ---: | ---: |
| 첫 화면 진입 | 1회 | 1회 |
| 첫 작물 추가 | +1회 | +0회 |
| 삭제 후 두 번째 작물 추가 | +1회 | +0회 |
| 1회 흐름 총합 (5회 모두 동일) | 3회 | 1회 |

해당 fixture 흐름에서 총 요청은 3회에서 1회로 줄었다(2회 감소, 66.7%). 이는 요청 횟수 결과이며 응답 시간, 외부 API 가용성 또는 운영 사용자 성과를 뜻하지 않는다. production에서는 StrictMode 개발 effect 재실행이 없어 초기 조회는 양쪽 모두 1회였다. 기존 개발 측정 JSON은 유지했고 production 원본은 [crop-options-production.json](farm-copilot-measurements/crop-options-production.json)에 저장했다. 재현 스크립트는 [measure-production-crop-options.mjs](../frontend/e2e/measure-production-crop-options.mjs)이며 원본에 SHA, 도구 버전, fixture, 명령, 시간 및 10개 반복 결과를 기록했다.

원본의 `buildPathLabel` 값은 `baseline/frontend/build`, `candidate/frontend/build`라는 익명 비교 라벨이며 실제 파일 경로가 아니다. 원래 production 측정 시각·SHA·도구 버전·fixture·반복별 횟수와 요약은 보존했다. 재현 스크립트는 로컬에서 실제 전달된 build 경로로 서버를 실행하지만 결과 JSON에는 위 라벨만 기록한다. 수정은 기존 측정 결과를 다시 실행하거나 재구성한 것이 아니다.

### 초기 팀 코드와 현재 코드 비교 (Baseline A)

2024-07-25 팀 저장소 프론트엔드 tag `ffc2bf5567ff399e08bc3771087287afac82341b`와 현재 개선 코드 `76796c2646df495c0e523ef64fa31107321ba310`에서 공통 작물 선택 흐름을 비교했다. 2024 코드의 `/croptest`와 현재 `/crop-test`는 경로 및 인증 구현이 다르지만, 면적·지역·작물 선택 → 작물 추가 → 삭제 → 다른 작물 재추가의 사용자 동작과 `GET /prediction/get_crop_names/` endpoint는 공통이다. 양쪽 모두 인증·작물·지역 응답을 같은 fixture로 제공했고 외부 origin은 차단했다.

별도 historical snapshot 디렉터리에서 당시 `package-lock.json`으로 `npm ci`와 CRA production build를 성공시켰다. 두 앱은 같은 Node `v22.20.0`, npm `10.9.3`, Chromium `156.0.8078.4`, Playwright `1.64.1`, 1280×800 조건을 사용했다. 5회씩 실행하고 baseline/candidate 실행 순서를 회차마다 교차했다. 측정 원본은 [2024→2026 반복 JSON](farm-copilot-measurements/crop-options-2024-vs-2026.json), 재현 스크립트는 [measure-2024-crop-options.mjs](../frontend/e2e/measure-2024-crop-options.mjs)다.

| 동일 사용자 흐름의 작물 선택지 API | 2024 팀 종료 코드 | 2026 개선 코드 |
| --- | ---: | ---: |
| 첫 화면 진입 | 1회 | 1회 |
| 첫 작물 추가 | +1회 | +0회 |
| 삭제 후 다른 작물 재추가 | +1회 | +0회 |
| 총계 중앙값 / 범위 (5회) | 3 / 3–3 | 1 / 1–1 |

공통 흐름에서 선택지 API 요청은 2회 줄었고 66.7% 감소했다. 2024년 코드는 각 작물 추가 후 같은 endpoint를 다시 호출했다. 현재 코드는 첫 화면에서 선택지를 받은 뒤 작물 변경은 클라이언트 상태로 처리하므로 재조회하지 않는다. 이 수치는 endpoint 호출 개수이며 응답 지연, 전체 앱 성능, 운영 API 또는 사용자 체감의 개선을 의미하지 않는다.

CRA build 출력의 main JavaScript gzip 크기는 2024 코드 267.88 kB, 현재 코드 286.8 kB였다. 두 시점은 lockfile, 앱 기능 및 포함된 의존성이 달라 전체 번들 차이를 API 수정의 효과로 귀속하지 않는다. 특히 현재 코드는 기능·공통 UI·검증을 추가한 앱 전체이므로 번들 크기는 개선 주장에 사용하지 않는다. 2024 build는 6개 ESLint 경고로 빌드를 마쳤고, 당시 dependency install audit은 75개 취약점(critical 5, high 39, moderate 17, low 14)을 보고했다. 이는 보존한 historical dependency snapshot의 상태이며 현재 dependency audit과 구분한다.

### LoadingProvider와 테스트 계약

토양 조회 지연 실패, 비료 추천 지연 성공·실패, 화면 unmount, 동시 요청 하나가 끝났을 때 남은 카운터, 종료 함수 idempotency를 검증했다. 신규 통합 테스트는 실제 LoadingProvider를 유지하고 hook 화면만 unmount한다. 기존 `LoadingContext.test.js`가 이미 idempotency와 겹치는 요청 카운터를 검증해 중복 테스트를 추가하지 않았다.

프로덕션 LoadingProvider는 항상 `beginLoading`을 제공한다. `useSoilAnalysis`를 사용하는 화면은 앱의 LoadingProvider 아래에 있으므로 `setIsLoading` fallback은 필요한 production 경로가 아니었다. fallback에 의존한 `SoilTemplate.test.jsx` mock은 `beginLoading` 종료 함수 계약에 맞췄다. HTTP 취소를 구현하거나 주장하지 않았다.

### Profiler, 보안 및 CI

Profiler 후속 계측은 추가하지 않았다. 기존 전체 App 개발 빌드 기록은 탐색 자료이며 렌더 성능 향상의 증거로 사용하지 않는다. SessionDetails 차트 병목을 확인한 바 없어 Chart.js 코드도 바꾸지 않았다.

2026-12-03 production-only audit은 `react-router-dom` moderate 1건, 전이 의존 `react-router` high 1건을 보고했다. Advisory는 [GHSA-wrjc-x8rr-h8h6](https://github.com/advisories/GHSA-wrjc-x8rr-h8h6), [GHSA-337j-9hxr-rhxg](https://github.com/advisories/GHSA-337j-9hxr-rhxg), [GHSA-7m2v-44vx-v55w](https://github.com/advisories/GHSA-7m2v-44vx-v55w), [GHSA-x8j4-g9rr-8j87](https://github.com/advisories/GHSA-x8j4-g9rr-8j87)이며 현재 React Router 6 범위를 포함한다. `npm audit`은 7.18.7을 제안해 이번 범위에서 안전하게 적용할 6.x 수정 경로를 확인하지 못했다. major migration은 별도 보안 유지보수 과제로 남기고 `audit fix --force`는 실행하지 않았다.

기존 PR HEAD `8ec247d0f4c9fe9b798d62ef7adaa15598f8f779`의 CI run #81 (`46931322753`)은 pull_request 이벤트로 확인했고 세 job 모두 성공했다. 애플리케이션 검증 및 문서 반영 HEAD `6c19add099fc23a03028b714c80711dbf0b59a9d`의 run #82 (`47012284375`)와 문서 전용 HEAD `4837548cb6b3a1d5c87c22db712c11ed3531ea8b`의 run #83 (`47016407215`)도 각 세 job이 모두 성공했다. 최종 기존 HEAD `94e595d084a3882f6931821b60b23721cb146795`의 PR CI run #84 (`47017903059`)도 Frontend, Backend, Browser E2E and accessibility 세 job 모두 성공했다. #81–#83은 이전 검증 이력으로 유지하며 #84를 수정 전 최종 기준으로 기록한다. CI 결과는 PR HEAD의 pull_request 실행이며 merge commit 전용 실행으로 해석하지 않는다.

### 최종 로컬 검증

| 검증 | 결과 |
| --- | --- |
| Frontend Jest (커밋 대상 테스트) | 33 suites, 199 tests 통과 |
| Frontend lint / CRA production build | 통과 |
| Django test / system check | 285 tests 중 284 통과, 1 skip / check 통과 |
| Ruff check / format | 통과 |
| Browser E2E | 로컬 45개 중 43개 통과, 2개 skip (격리 Django 세션 검증은 Chromium project only); PR CI #84 성공 |
| 사용자 로컬 전용 테스트 | 미추적 `useSoilAnalysis.test.js`는 전체 Jest에서 제외했고 수정·스테이징하지 않음 |

팀 당시 공통 UI, 병해충 진단·토양검정 참여와 수익 예측 개인 후속 개선은 구분한다. 모델 정확도, 운영 사용자 성과, 실제 외부 API 가용성을 주장하지 않는다.
