# 농업코파일럿 프론트엔드 채용 근거

## 검증 가능한 성과

1. **클라이언트 상태 변경과 서버 선택지 조회 분리:** Django가 CSV에서 고정 작물 선택지를 제공하는 계약을 확인하고, 작물 추가 때마다 반복되던 목록 API 요청을 제거했다. 같은 fixture의 Playwright 사용자 흐름 5회에서 총 요청 중앙값이 4회에서 2회로 감소했다. React StrictMode 개발 렌더의 첫 2회 요청은 전후에 동일했다.
2. **요청 수명과 전역 로딩 수명 분리:** 토양·비료 요청 완료 시 요청 단위 로딩 종료 함수를 정확히 한 번 호출하게 했다. 실제 LoadingProvider를 유지한 통합 테스트로 화면 이탈 후에도 로딩 카운터가 복구되는 것을 검증했다.
3. **Production 재검증:** 동일한 fixture 흐름을 CRA production build에서 5회씩 비교해 작물 선택지 API 총 요청을 기준 3회에서 후보 1회로 줄였다. 이는 개발 StrictMode 흐름의 4회→2회와 별개의 측정이며, 각 결과와 조건은 [production 반복 원본](farm-copilot-measurements/crop-options-production.json)에 기록했다.
4. **초기 팀 코드 비교 (Baseline A):** 2024-07-25 `original-2024-frontend` tag에서 공통 작물 선택 흐름을 복원해 2026 개선 코드와 각각 production fixture 5회 비교했다. 첫 화면 이후 두 차례 작물 추가·삭제 흐름의 선택지 API 요청 중앙값은 3회에서 1회로 감소했고 매 반복에서 같은 결과였다. 원본과 조건은 [2024→2026 반복 결과](farm-copilot-measurements/crop-options-2024-vs-2026.json)에 기록했다. 경로와 인증 구현 및 dependency lockfile은 달라 공통 interaction의 요청 횟수 비교로 한정한다.

## 이력서 불릿 초안

- React 수익 예측 화면에서 Django가 제공하는 고정 작물 선택지 API가 작물 추가 때마다 재호출되던 흐름을 제거함. 2024 팀 종료 코드와 2026 개선 코드의 공통 production fixture 흐름을 5회 비교해 요청을 매회 3회에서 1회로 줄였고, 별도 2026 기준 main 비교에서도 같은 결과를 확인함.
- 토양 검정 비동기 요청 중 화면 이탈 시 전역 로딩 카운터가 남을 수 있는 경로를 발견해 요청별 종료 함수를 적용하고, 실제 LoadingProvider를 유지하는 회귀 테스트를 추가함.

## 30초 설명

“팀 프로젝트 종료 코드를 기준으로 같은 작물 선택 흐름을 복원하고, 2026년 개선 코드와 production fixture에서 각각 다섯 번 실행했습니다. 작물 선택지 API 요청은 매번 3회에서 1회로 줄었습니다. 작물 추가가 Django CSV의 선택지를 변경하지 않는다는 계약을 확인해 추가 뒤 재조회만 제거했습니다. 별도로 토양 검정 요청 중 화면이 닫히면 전역 로딩 카운터가 남을 수 있는 경로를 찾아 요청별 종료 함수를 적용하고 실제 Provider로 복구를 확인했습니다. 응답 시간이나 운영 사용자 효과는 측정하지 않았습니다.”

## 60초 설명

“2024년 KT AIVLE School Big Project에서 프론트엔드 팀원으로 공통 UI, 인증·커뮤니티·마이페이지와 병해충 진단·토양검정 화면 및 API 연결에 참여했습니다. 수익 예측의 최초 구현자는 다른 팀원이고, 제가 설명하는 수익 예측 개선은 프로젝트 이후 개인 후속 작업입니다. 먼저 작물 이름 endpoint가 서버 CSV에서 고정 목록을 반환한다는 계약을 확인했습니다. 작물 추가는 클라이언트 상태만 바꾸므로 재조회가 필요하지 않아 해당 호출을 제거했습니다. fixture 기반 브라우저 흐름에서 이전·개선 구현을 각각 5회 측정해 작물 추가 과정의 중복 호출을 없앴습니다. 별도로 토양 분석 중 화면 이탈 시 요청 완료가 전역 로딩 상태를 해제하지 못할 수 있는 점을 찾아 요청별 종료 함수를 도입했고, hook mock이 아닌 실제 LoadingProvider로 회귀를 검증했습니다. 실제 외부 농업 API나 모델 추론은 사용하지 않았고, 차트 성능 병목도 이번에는 계측되지 않아 성과로 주장하지 않습니다.”

## 예상 후속 질문

### 작물 API 호출을 줄여도 최신성이 유지되는 이유는?

현재 `GET /prediction/get_crop_names/`은 `prediction/crop_market_codes.csv`의 `품목명` 열을 반환한다. 작물 추가/삭제는 이 파일이나 Django 저장 데이터를 변경하지 않으며, 예측 제출 API가 지원 작물과 중복을 다시 검증한다. 만약 이후 관리자 기능이 목록을 갱신한다면 화면 진입 시 재조회 또는 명시적 새로고침 정책이 필요하다.

### 초기 팀 코드 요청 수 비교는 어떻게 했나?

2024-07-25 팀 종료 tag와 2026 candidate에서 같은 endpoint 및 사용자 동작을 fixture로 제공했다. 2024 코드는 첫 조회 뒤 두 차례 추가 때 각각 재호출했고, candidate는 화면 진입 시 한 번 조회한 선택지를 클라이언트에서 재사용했다. 각각 새 browser context로 5회 실행했고 총 요청은 매회 3회 대 1회였다. 경로 및 인증 구현과 dependency lockfile이 다르므로 동일 앱 바이너리의 비교는 아니다. 다른 화면의 응답 시간이나 실제 사용자 체감 개선으로 확대 해석하지 않는다.

별도 2026 main→candidate production 반복도 3회에서 1회였고 개발 StrictMode에서는 초기 두 번이 양쪽에 있어 4회에서 2회로 측정됐다. StrictMode 개발 요청을 운영 요청과 혼동하지 않는다.

### loading 종료 함수를 왜 요청별로 보관했나?

`LoadingProvider`는 동시 요청을 카운트한다. 전역 boolean을 각 화면이 독립적으로 false로 설정하면 다른 요청의 로딩을 숨길 수 있다. `beginLoading()`은 카운터를 올리고 idempotent 종료 함수를 반환하므로 각 요청의 `finally`에서 자신의 카운트만 한 번 내릴 수 있다. React 상태 업데이트는 화면이 mount된 경우에만 수행한다.

### 실제 네트워크 요청을 취소했나?

아니다. 요청 취소가 아니라 응답 처리와 전역 로딩 정리를 분리했다. AbortSignal 지원 여부 및 실제 HTTP 취소는 별도 검증 과제다.

### AI 모델이나 예측 정확도를 개선했나?

아니다. 이번 범위는 React 상태/API 수명과 사용자 흐름이다. YOLO, RAG, 예측 모델 학습 및 정확도 개선은 직접 수행한 성과로 말하지 않는다.

## 면접 전 직접 설명할 코드

- `CropPredictionPage.jsx`: 최초 목록 조회, 작물 추가·삭제 로컬 상태, 비율 및 중복 검사
- Django `prediction/views.py`: `get_crop_names` 응답과 예측 요청 지원 작물 검증
- `useSoilAnalysis.js`: 요청별 begin/finish, 오래된 응답 버전 검사, unmount 중 로컬 상태 보호
- `LoadingContext.js`: 카운터 기반 Provider와 idempotent `beginLoading` 종료 함수
- `useSoilAnalysis.loading.test.jsx`: Provider를 유지하고 hook 화면만 unmount하는 테스트 구조
- `frontend/e2e/app.spec.js`와 `docs/farm-copilot-measurements/`: fixture, 반복 조건, 원시 횟수, StrictMode 측정 해석

## AI 보조 사용 범위

AI는 저장소 코드 탐색, 테스트 구성 초안, 반복별 측정 JSON 정리에 보조적으로 사용했다. 구현 판단, API 계약 확인, 실패 테스트 해석과 코드 동작 설명을 직접 검토해야 한다. 생성된 코드나 테스트를 검토 없이 본인 독립 구현으로 표현하지 않는다.

## 2차 최종 검증 근거 (2026-12)

- 동일 lockfile과 fixture를 사용해 기준 main SHA `d6b744d008eab5e0f39bc3f892fa555aa9af635f`와 후보 앱 코드 SHA `76796c2646df495c0e523ef64fa31107321ba310`의 CRA production build를 비교했다.
- Chromium 156.0.8078.4에서 새 BrowserContext로 각각 5회 측정했다. 작물 선택지 API만 분리해 첫 화면/작물 추가/삭제 후 추가 흐름에서 기준은 1+1+1=3회, 후보는 1+0+0=1회였다. 고정 fixture의 호출 수가 2회 줄었다. 원시 결과는 `docs/farm-copilot-measurements/crop-options-production.json`에 있다.
- 실제 LoadingProvider를 유지한 통합 테스트에서 토양·비료 성공/실패 응답, unmount 후 카운터 복구, 동시 요청 유지 계약을 검증했다. `useSoilAnalysis.js`는 Provider가 보장하는 `beginLoading` 종료 계약만 사용한다.
- 최종 로컬 결과: 커밋 대상 Frontend Jest 33 suites/199 tests 통과, lint와 CRA production build 통과, Django 285개 중 284개 통과/1 skip, system check와 Ruff 통과.
- PR #1의 검증 HEAD `6c19add099fc23a03028b714c80711dbf0b59a9d` CI #82와 이를 기록한 문서 전용 HEAD `4837548cb6b3a1d5c87c22db712c11ed3531ea8b` CI #83에서 Frontend, Backend, Browser E2E and accessibility 세 job이 모두 성공했다. 두 결과는 pull_request 이벤트의 HEAD 기준이며 merge commit 전용 결과와 구분했다.
- 이후 기존 PR HEAD `94e595d084a3882f6931821b60b23721cb146795`의 CI #84 (`47017903059`)도 세 job 모두 성공했다. 측정 JSON의 build 경로는 실제 로컬 경로가 아닌 `baseline/frontend/build`, `candidate/frontend/build` 익명 라벨로 표시하며, 이전 측정값은 다시 생성하지 않았다.
- 그 후 현재 branch HEAD `50aabce8bf1b5268556ef84fa0ee9df728556103`는 문서 전용 commit으로 진행됐으며, 해당 SHA와 일치하는 GitHub Actions run은 확인하지 못했다. 따라서 #84 성공을 현재 HEAD의 CI 성공으로 표현하지 않는다. 비교 기준 SHA와 날짜 정정, stale session 응답 경쟁 회귀 수정은 [Prompt 11 추가 분석](prompt11-deep-analysis-2026-12.md)을 참고한다.
- 기존 Profiler 기록은 개발 빌드 1회 탐색 자료로 유지한다. 차트 병목이나 렌더링 성능 향상을 입증하는 근거로 사용하지 않는다.

팀 프로젝트 당시 공통 UI 및 병해충·토양검정 기여와 2026년 수익 예측 개인 후속 개선을 구분한다. 요청 횟수 실험을 응답 시간, 운영 API 가용성, 사용자 성과 또는 모델 정확도로 확대 해석하지 않는다.

## Prompt 14 stale-response guard 대조 검증 (2026-12)

프로젝트 이후 개인 후속 검증에서 `useSessionDetails`의 sequence guard를 임시 격리 checkout으로 제거해 회귀 테스트를 실행했다. guard가 없을 때 5개 테스트가 모두 실패했고, 현재 guard 적용 버전에서는 5/5 통과했다. 검증 대상은 stale route 응답이 화면 상태나 unmount 이후 인증 이동을 덮는 결함이다. 이는 HTTP 취소나 추가 제품 성과를 뜻하지 않는다. 전체 Frontend 회귀에서는 기존 미추적 보호 `useSoilAnalysis.test.js`의 mock 불일치로 5개 테스트가 실패했으며 이를 통과로 표현하지 않는다. Chart.js 실제 브라우저 비용은 측정하지 않아 최적화 성과로 주장하지 않는다. 원본과 테스트 결과는 `docs/prompt14-regression-results-2026-12.md`에 기록했다.
